# RDP — техническое задание (актуально)

Браузерный RDP на **MuDeskClient** (`server/mudesk`): долгий HTTP/WebSocket-поток из PHP, без guacd.

Этап 1. xos хранит подключения и политику хостов; MuDesk выполняет протокол RDP. SSO: краткоживущий токен `MUDESK_SSO_SECRET`, пользователи MuDesk создаются автоматически по логину xos.

Поля подключения (размер, clipboard, drive, security) маппятся в managed-подключения MuDesk при каждом открытии сессии.

Legacy: guacamole/guacd и билеты шлюза не входят в основной UX.
