<?php

namespace App\Tests\Controller;

use App\Tests\AuthWebTestCase;
use Doctrine\ORM\EntityManagerInterface;
use Main\Entity\User;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

class MainUserApiTest extends AuthWebTestCase
{
    public function testUserListRequiresAuthentication(): void
    {
        $client = static::createClient();

        $client->request(
            'POST',
            '/api/main/user/list',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            json_encode(['t' => 'list', 'limit' => 20, 'offset' => 1], JSON_THROW_ON_ERROR)
        );

        self::assertResponseStatusCodeSame(401);
    }

    public function testUserListReturnsItemsAndContentRange(): void
    {
        $client = static::createClient();
        $this->prepareAuthDatabase($client);
        /** @var \Doctrine\ORM\EntityManagerInterface $entityManager */
        $entityManager = $client->getContainer()->get(\Doctrine\ORM\EntityManagerInterface::class);
        $user = $entityManager->getRepository(User::class)->findOneBy(['login' => self::TEST_LOGIN]);
        self::assertInstanceOf(User::class, $user);
        $user->setRoles(['ROLE_ADMIN', 'ROLE_MAIN_USER_ROOT']);
        $entityManager->flush();

        $loginPayload = $this->login($client);

        $client->request(
            'POST',
            '/api/main/user/list',
            [],
            [],
            array_merge($this->authHeaders($loginPayload['token']), [
                'CONTENT_TYPE' => 'application/json',
            ]),
            json_encode([
                't' => 'list',
                'limit' => 20,
                'offset' => 1,
                'sortBy' => [['key' => 'login', 'order' => 'ASC']],
                'filters' => ['ou' => -1, 'group' => -1],
            ], JSON_THROW_ON_ERROR)
        );

        self::assertResponseIsSuccessful();

        $contentRange = $client->getResponse()->headers->get('Content-Range');
        self::assertNotNull($contentRange);
        self::assertStringContainsString('items', $contentRange);

        /** @var list<array{id: int, login: string, alias: string}> $items */
        $items = json_decode($client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);

        self::assertIsArray($items);
        self::assertGreaterThanOrEqual(1, count($items));
        self::assertArrayHasKey('id', $items[0]);
        self::assertArrayHasKey('login', $items[0]);
        self::assertArrayHasKey('alias', $items[0]);
        self::assertSame(self::TEST_LOGIN, $items[0]['login']);
    }

    public function testUserSelectRequiresAuthentication(): void
    {
        $client = static::createClient();

        $client->request(
            'POST',
            '/api/main/user/select',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            json_encode(['limit' => 20, 'offset' => 1], JSON_THROW_ON_ERROR)
        );

        self::assertResponseStatusCodeSame(401);
    }

    public function testUserSelectAvailableForAuthenticatedUserWithoutMainRole(): void
    {
        $client = static::createClient();
        $this->prepareAuthDatabase($client);
        $this->createTestUser($client, 'basic_user', 'basic_password', [User::ROLE_USER]);

        $loginPayload = $this->login($client, 'basic_user', 'basic_password');

        $client->request(
            'POST',
            '/api/main/user/select',
            [],
            [],
            array_merge($this->authHeaders($loginPayload['token']), [
                'CONTENT_TYPE' => 'application/json',
            ]),
            json_encode([
                'limit' => 20,
                'offset' => 1,
                'sortBy' => [['key' => 'login', 'order' => 'ASC']],
                'filters' => ['ou' => -1, 'group' => -1],
            ], JSON_THROW_ON_ERROR)
        );

        self::assertResponseIsSuccessful();

        /** @var list<array{value: int, label: string}> $items */
        $items = json_decode($client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);

        self::assertSame([], $items);

        $client->request(
            'POST',
            '/api/main/user/select',
            [],
            [],
            array_merge($this->authHeaders($loginPayload['token']), [
                'CONTENT_TYPE' => 'application/json',
            ]),
            json_encode([
                'limit' => 20,
                'offset' => 1,
                'filters' => ['q' => 'basic_user'],
            ], JSON_THROW_ON_ERROR)
        );

        self::assertResponseIsSuccessful();
        /** @var list<array{value: int, label: string}> $found */
        $found = json_decode($client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);
        self::assertCount(1, $found);
        self::assertSame('basic_user', $found[0]['label']);
        self::assertStringNotContainsString('@', $found[0]['label']);
    }

    public function testRootCanChangeUserPassword(): void
    {
        $client = static::createClient();
        $this->prepareAuthDatabase($client);
        /** @var EntityManagerInterface $entityManager */
        $entityManager = $client->getContainer()->get(EntityManagerInterface::class);
        $actor = $entityManager->getRepository(User::class)->findOneBy(['login' => self::TEST_LOGIN]);
        self::assertInstanceOf(User::class, $actor);
        $actor->setRoles(['ROLE_ROOT']);
        $target = $this->createTestUser($client, 'pwd_target', 'old_password', [User::ROLE_USER]);
        $entityManager->flush();

        $loginPayload = $this->login($client);
        $client->request(
            'PUT',
            '/api/main/user/'.$target->getId(),
            [],
            [],
            array_merge($this->authHeaders($loginPayload['token']), [
                'CONTENT_TYPE' => 'application/json',
            ]),
            json_encode([
                'login' => 'pwd_target',
                'alias' => self::TEST_ALIAS,
                'email' => 'pwd_target@example.com',
                'password' => 'new_secret',
                'confirm_password' => 'new_secret',
            ], JSON_THROW_ON_ERROR)
        );

        self::assertResponseStatusCodeSame(201);

        $entityManager->clear();
        $updated = $entityManager->getRepository(User::class)->find($target->getId());
        self::assertInstanceOf(User::class, $updated);
        /** @var UserPasswordHasherInterface $passwordHasher */
        $passwordHasher = $client->getContainer()->get(UserPasswordHasherInterface::class);
        self::assertTrue($passwordHasher->isPasswordValid($updated, 'new_secret'));
        self::assertFalse($passwordHasher->isPasswordValid($updated, 'old_password'));
        self::assertStringStartsWith('$', (string) $updated->getPassword());
    }

    public function testPasswordMismatchReturnsMessage(): void
    {
        $client = static::createClient();
        $this->prepareAuthDatabase($client);
        /** @var EntityManagerInterface $entityManager */
        $entityManager = $client->getContainer()->get(EntityManagerInterface::class);
        $actor = $entityManager->getRepository(User::class)->findOneBy(['login' => self::TEST_LOGIN]);
        self::assertInstanceOf(User::class, $actor);
        $actor->setRoles(['ROLE_ROOT']);
        $target = $this->createTestUser($client, 'pwd_target', 'old_password', [User::ROLE_USER]);
        $entityManager->flush();

        $loginPayload = $this->login($client);
        $client->request(
            'PUT',
            '/api/main/user/'.$target->getId(),
            [],
            [],
            array_merge($this->authHeaders($loginPayload['token']), [
                'CONTENT_TYPE' => 'application/json',
            ]),
            json_encode([
                'login' => 'pwd_target',
                'alias' => self::TEST_ALIAS,
                'email' => 'pwd_target@example.com',
                'password' => 'new_secret',
                'confirm_password' => 'other_secret',
            ], JSON_THROW_ON_ERROR)
        );

        self::assertResponseStatusCodeSame(400);
        /** @var array{message: string, violations: array<string, string>} $body */
        $body = json_decode($client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('Некорректные данные', $body['message']);
        self::assertArrayHasKey('password', $body['violations']);

        $entityManager->clear();
        $updated = $entityManager->getRepository(User::class)->find($target->getId());
        self::assertInstanceOf(User::class, $updated);
        /** @var UserPasswordHasherInterface $passwordHasher */
        $passwordHasher = $client->getContainer()->get(UserPasswordHasherInterface::class);
        self::assertTrue($passwordHasher->isPasswordValid($updated, 'old_password'));
    }
}
