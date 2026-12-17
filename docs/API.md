# API — продукт

Базовый URL — корень сервера. Кроме входа и обновления токена, методы требуют `Authorization: Bearer <access>`.

Ошибки: `400` с `message` и `violations`, `401` без токена, `403` без права, `404` если запись не найдена.

Схемы тел в OpenAPI не опубликованы. Полный перечень путей: `php bin/console debug:router` или `php bin/console app:openapi:dump` → `server/var/openapi.json`. API модулей — в `docs/<модуль>/API.md`.

## Вход

| Метод | Путь | Назначение |
|-------|------|------------|
| POST | `/api/login` | Логин и пароль. Ответ `{ token, user }`. Refresh — cookie `xos_refresh`, HttpOnly, SameSite=Lax |
| GET | `/api/login-check` | Проверка, что access ещё принят |
| POST | `/api/token/refresh` | Новый access. Cookie уходит сама, тело пустое. Ответ `{ token }` |
| GET | `/api/logout` | Выход и сброс cookie |
| GET | `/api/user` | Краткие данные текущего пользователя |
| GET | `/api/protected` | Проверка, что токен принят |
| GET | `/api/health` | Живость API |

У календаря, школы и IncCom есть собственные `POST /api/<модуль>/auth/login|logout` и `POST /api/<модуль>/token/refresh`. Их refresh — cookie `xos_app_refresh`. Рабочий стол пользуется общим `/api/login` и cookie `xos_refresh`. Cookie `Secure` ставится только по HTTPS.

## Аккаунт и права

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/api/account` | Текущий профиль |
| PUT, PATCH | `/api/account` | Правка профиля и пароля |
| GET | `/api/account/accesses` | Числовые scope пользователя |
| GET | `/api/account/map` | Карта claimants |
| GET | `/api/account/roles` | Роли текущего пользователя |
| GET | `/api/account/options` | Опции профиля |
| PUT, PATCH | `/api/account/options` | Запись опций |
| GET | `/api/scope/map` | Справочник claimants |
| GET | `/api/scope/accesses` | Справочник scope |

## Настройки стола

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/api/desktop-state` | Снимок USER, APP, WIN и последнего пути проводника |
| PUT | `/api/desktop-state` | Запись снимка |
| GET | `/api/settings` | Список ключей |
| GET | `/api/settings/{category}/{key}` | Один ключ |
| POST | `/api/settings` | Создать или заменить ключ |
| DELETE | `/api/settings/{category}/{key}` | Удалить ключ |

Категории снимка: `USER` (тема, виджеты, страница стола), `APP` (`launchHistory`), `WIN` (`{appId}/{windowId}`).

## Данные приложений

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/api/user-data` | Все ключи. Необязательный query `prefix` |
| GET | `/api/user-data/{code}` | Один ключ. Нет ключа — `404` |
| PUT | `/api/user-data` | Тело `{ code, value }` |
| DELETE | `/api/user-data/{code}` | Удалить ключ |

Клиент для необязательных ключей один раз читает весь список и дальше ищет в памяти.

Ключи приложений, которые уже используются: `inccom.defaultAccountId` (счёт нового чека), `inccom.monthBudget` (бюджет месяца в журнале). Значение — JSON. Эти ключи не кладутся в `localStorage`.

## Файлы

| Метод | Путь | Назначение |
|-------|------|------------|
| POST | `/api/main/file/upload` | `multipart`: поле `file` и `module` |
| GET | `/api/main/file/{id}` | Метаданные и скачивание по id |
| GET | `/uploads/{module}/{subDir}/{fileName}` | Прямая отдача загруженного файла |

`module` только из списка: `device`, `common`, `task`, `main`, `board`, `iblock`, `inbox`.

## Прочее оболочки

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/api/browser/proxy?url=` | HTML через SSRF-фильтр. Только http/https, порты 80/443, до 5 МБ |
| GET | `/api/network/egress` | Внешний IP сервера для часов на панели задач |

## Игры

Своего API нет. Dendy читает ROM так: `GET /api/explorer/download?path=`. Подробности — [games/API.md](games/API.md).

## Списки

Новые списки читают `page` и `size`. Старые каталоги (устройства, пользователи, инфоблоки) принимают в теле `limit`, `offset`, `sortBy`, `filters`. Разбор: `App\Http\PageQuery`.
