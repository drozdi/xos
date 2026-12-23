# RDP

Удалённый рабочий стол Windows в окне xos. Пароль хранится в БД xos (шифрование). Браузер подключается через **MuDeskClient** (PHP, без guacd).

Доступ: `ROLE_RDP`. Админка сетей: `ROLE_RDP_ROOT` или `ROLE_ROOT`. Код: `server/src/Rdp`, `server/mudesk`, `client/src/apps/rdp`.

## Сценарий

1. Пользователь сохраняет подключение (хост, учётка, пароль). `RdpHostPolicy` проверяет зону и сети CIDR.
2. При открытии окна: `POST /api/rdp/sessions` → синхронизация managed-подключения в MuDesk → `launch_url` (`/mudesk/xos-sso.php?token=…`).
3. SSO входит в MuDesk, сохраняет пароль подключения, редирект на `#/s/{conn}` — поток RDP из `rdp.php`.

## Установка MuDesk

```bash
node scripts/install-mudesk.mjs
```

- `server/mudesk/config.php` (из sample), права на `server/mudesk/data/`
- Первый визит `/mudesk/` — мастер администратора MuDesk (отдельно от xos)
- `RDP_TRANSPORT=mudesk`, `MUDESK_SSO_SECRET` в `server/.env`

## Legacy

`POST /api/rdp/gateway/ticket` и `rdp-gateway` + guacd остаются в коде для совместимости, в UI xos не используются.

См. [TZ.md](TZ.md), [API.md](API.md).
