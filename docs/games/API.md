# API — игры

У настольных игр, Doom и Quake своего HTTP API нет. Dendy читает ROM уже существующим методом Проводника. Новых маршрутов и таблиц нет.

## Проводник, только Dendy

| Метод | Путь | Кто вызывает | Назначение |
|-------|------|----------------|------------|
| GET | `/api/explorer/download?path=` | `fetchExplorerBytes` | Байты `.nes` или `.zip`. Нужен вход и право читать этот путь |

Выбор файла — клиентский `openExplorerPicker` (`explorer-open-picker`), не отдельный URL.

Двойной щелчок: тип `nes` в `server/src/Explorer/config/file-types.json` отдаёт `openWith: ["dendy"]`. Клиент дополнительно регистрирует расширение `nes` в `openWithRegistry`.

## Хранение только в браузере

| Ключ | Где | Что |
|------|-----|-----|
| `xos.dendy.recent` | localStorage | До 8 путей Проводника |
| `xos.dendy.keys` | localStorage | Раскладка двух игроков |
| `xos.dendy.volume` | localStorage | Громкость 0…1 |
| `xos.dendy.scale` | localStorage | `tv` или `pixel` |
| `xos-dendy` / store `saves` | IndexedDB | `state:<путь>:<слот 1–5>`, `sram:<путь>` |

Doom и Quake после первого запуска держат WAD/PAK в IndexedDB страницы. Ключи создаёт движок во фрейме, сервер их не видит.

## Чего нет

- Загрузки ROM на сервер.
- Списка достижений, рекордов и сетевой игры.
- Отдельной роли `ROLE_GAMES`.
