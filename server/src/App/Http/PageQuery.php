<?php

namespace App\Http;

use Symfony\Component\HttpFoundation\Request;

/**
 * Canonical list window is page/size. Legacy limit/offset is still accepted.
 */
final class PageQuery
{
    /**
     * @return array{page: int, size: int, limit: int, offset: int}
     */
    public static function fromRequest(Request $request, int $defaultSize = 50, int $maxSize = 200): array
    {
        if ($request->query->has('page') || $request->query->has('size')) {
            $page = max(1, (int) $request->query->get('page', 1));
            $size = max(1, min($maxSize, (int) $request->query->get('size', $defaultSize)));

            return [
                'page' => $page,
                'size' => $size,
                'limit' => $size,
                'offset' => ($page - 1) * $size,
            ];
        }

        $limit = (int) $request->query->get('limit', $defaultSize);
        $offset = max(0, (int) $request->query->get('offset', 0));
        $size = $limit > 0 ? min($maxSize, $limit) : $defaultSize;
        $page = intdiv($offset, $size) + 1;

        return [
            'page' => $page,
            'size' => $size,
            'limit' => $limit,
            'offset' => $offset,
        ];
    }

    /**
     * List POST bodies use limit as page size and offset as a 1-based page.
     * page/size are accepted as the canonical window.
     *
     * @param array<string, mixed> $payload
     *
     * @return array{page: int, size: int, limit: int, offset: int}
     */
    public static function fromListPayload(array $payload, int $defaultSize = 50, int $maxSize = 200): array
    {
        $hasPage = array_key_exists('page', $payload);
        $hasSize = array_key_exists('size', $payload);
        $hasLimit = array_key_exists('limit', $payload);

        if ($hasPage || ($hasSize && !$hasLimit)) {
            $page = max(1, (int) ($payload['page'] ?? $payload['offset'] ?? 1));
            $raw = (int) ($payload['size'] ?? $payload['limit'] ?? $defaultSize);
            $limit = $raw > 0 ? max(1, min($maxSize, $raw)) : $raw;

            return [
                'page' => $page,
                'size' => $limit > 0 ? $limit : $defaultSize,
                'limit' => $limit,
                'offset' => $page,
            ];
        }

        $limit = (int) ($payload['limit'] ?? $defaultSize);
        if ($limit > 0) {
            $limit = min($maxSize, $limit);
        }
        $page = max(1, (int) ($payload['offset'] ?? 1));

        return [
            'page' => $page,
            'size' => $limit > 0 ? $limit : $defaultSize,
            'limit' => $limit,
            'offset' => $page,
        ];
    }

    /**
     * @param array<string, mixed> $req
     *
     * @return array<string, mixed>
     */
    public static function applyToList(array $req, int $defaultSize = 50, int $maxSize = 200): array
    {
        $page = self::fromListPayload($req, $defaultSize, $maxSize);
        $req['page'] = $page['page'];
        $req['size'] = $page['size'];
        $req['limit'] = $page['limit'];
        $req['offset'] = $page['offset'];

        return $req;
    }
}
