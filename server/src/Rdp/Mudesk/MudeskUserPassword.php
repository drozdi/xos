<?php

namespace Rdp\Mudesk;

use MuDesk\Users;

final class MudeskUserPassword
{
    public static function derive(int $userId, string $ssoSecret): string
    {
        $hex = hash_hmac('sha256', $ssoSecret, 'xos-mudesk-user:'.$userId);
        if (!Users::validPassword($hex)) {
            $hex = hash_hmac('sha256', $ssoSecret, 'xos-mudesk-user:pad:'.$userId)
                .hash('crc32b', (string) $userId);
        }

        return $hex;
    }
}
