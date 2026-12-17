<?php

namespace App\Controller;

use App\Security\UserScopeResolver;
use Doctrine\ORM\EntityManagerInterface;
use Main\Entity\User;
use Main\Repository\UserRepository;
use Main\Service\ClaimantManager;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;
use Symfony\Component\Validator\Validator\ValidatorInterface;

#[Route('/api/account', name: 'api_app_account_')]
class ApiAccountController extends AbstractController
{
    #[Route('', name: 'detail', methods: ['GET'])]
    public function detail(#[CurrentUser] ?User $user): JsonResponse
    {
        if (null === $user) {
            return $this->json([
                'message' => 'missing credentials',
            ], Response::HTTP_UNAUTHORIZED);
        }

        return $this->json([
            'id' => $user->getId(),
            'email' => $user->getEmail(),
            'alias' => $user->getAlias(),
            'second_name' => $user->getSecondName(),
            'first_name' => $user->getFirstName(),
            'patronymic' => $user->getPatronymic(),
            'description' => $user->getDescription(),
            'date_register' => $user->getDateRegister('Y-m-d H:m:s'),
            'tutor' => $user->getParent() ? $user->getParent()->getAlias() : '',
            'last_login' => $user->getLastLogin('Y-m-d H:m:s'),
            'x_timestamp' => $user->getXTimestamp('Y-m-d H:m:s'),
        ]);
    }

    #[Route('/map', name: 'map', methods: ['GET'])]
    public function map(ClaimantManager $cm): JsonResponse
    {
        $ret = [];
        foreach ($cm->getMap() as $k => $v) {
            $ret[$k] = $v['map-access'] ?? [];
        }

        return $this->json($ret);
    }

    #[Route('/accesses', name: 'accesses', methods: ['GET'])]
    public function accesses(#[CurrentUser] ?User $user, UserScopeResolver $userScopeResolver): JsonResponse
    {
        return $this->json($userScopeResolver->resolve($user));
    }

    #[Route('/roles', name: 'roles', methods: ['GET'])]
    public function roles(#[CurrentUser] ?User $user): JsonResponse
    {
        return $this->json($user->getRoles());
    }

    #[Route('/options', name: 'options', methods: ['GET'])]
    public function options(#[CurrentUser] ?User $user): JsonResponse
    {
        return $this->json($user->getOptions());
    }

    #[Route('/options', name: 'options_update', methods: ['PUT', 'PATCH'])]
    public function updateOptions(#[CurrentUser] ?User $user, Request $request, EntityManagerInterface $entityManager): JsonResponse
    {
        $user->setOptions($request->toArray());
        $entityManager->flush();

        return $this->json($user->getOptions());
    }

    #[Route('', name: 'update', methods: ['PUT', 'PATCH'])]
    public function update(Request $request, EntityManagerInterface $entityManager, ValidatorInterface $validator, UserPasswordHasherInterface $passwordHasher, #[CurrentUser] ?User $user): JsonResponse
    {
        if (null === $user) {
            return $this->json([
                'message' => 'missing credentials',
            ], Response::HTTP_UNAUTHORIZED);
        }

        $ar = $request->toArray();
        $entityManager->getConnection()->beginTransaction();
        $email = trim((string) ($ar['email'] ?? ''));
        $user->setEmail('' === $email ? null : $email);
        $user->setAlias($ar['alias'] ?: '');
        $user->setSecondName($ar['second_name'] ?: '');
        $user->setFirstName($ar['first_name'] ?: '');
        $user->setPatronymic($ar['patronymic'] ?: '');
        $user->setDescription($ar['description'] ?: '');
        $errors = [];
        $wantsPasswordChange = !empty($ar['password']) || !empty($ar['confirm_password']) || !empty($ar['old_password']);
        if ($wantsPasswordChange) {
            if (empty($ar['old_password'])) {
                $errors['old_password'] = 'Укажите текущий пароль';
            } elseif (!$passwordHasher->isPasswordValid($user, (string) $ar['old_password'])) {
                $errors['old_password'] = 'Неверный текущий пароль';
            }
            if (empty($ar['password'])) {
                $errors['password'] = 'Укажите новый пароль';
            } elseif (($ar['confirm_password'] ?? null) != $ar['password']) {
                $errors['password'] = 'Пароли не совпадают';
            } elseif (mb_strlen((string) $ar['password']) < 6) {
                $errors['password'] = 'Пароль должен быть не короче 6 символов';
            }
        }
        $vErrors = $validator->validate($user);
        if (count($errors) > 0 || count($vErrors) > 0) {
            foreach ($vErrors as $error) {
                $errors[$error->getPropertyPath()] = $error->getMessage();
            }
            $entityManager->getConnection()->rollBack();

            return $this->json($errors, Response::HTTP_BAD_REQUEST);
        }
        if (!empty($ar['password']) && ($ar['confirm_password'] ?? null) == $ar['password']) {
            $hashedPassword = $passwordHasher->hashPassword($user, $ar['password']);
            $users = $entityManager->getRepository(User::class);
            if (!$users instanceof UserRepository) {
                throw new \LogicException('User repository is not available');
            }
            $users->upgradePassword($user, $hashedPassword);
        }
        $entityManager->flush();
        $entityManager->getConnection()->commit();

        return $this->json($user->getId(), Response::HTTP_CREATED);
    }
}
