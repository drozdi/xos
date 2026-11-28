# API — доходы и расходы

Префикс `/api/IncCom`. Роль `ROLE_INCCOM`.

Клиент ФНС: `https://irkkt-mobile.nalog.ru:8888`. Заголовок `sessionId` после обновления refresh-токена. `Device-Id` — UUID из `inccom_user_fns_credential.device_id`. Сумма в QR: `s=4850.00`, не копейки.

## Сессия

| Метод | Путь | Назначение |
|-------|------|------------|
| POST | `/api/IncCom/auth/register` | Регистрация |
| GET | `/api/IncCom/auth/me` | Текущий пользователь |
| POST | `/api/IncCom/auth/login` | Вход |
| GET | `/api/IncCom/auth/login` | Описание входа |
| POST | `/api/IncCom/auth/logout` | Выход |
| POST | `/api/IncCom/token/refresh` | Обновление токена, cookie `xos_app_refresh` |

Стол XOS ходит общим `/api/login`.

## Счета и категории

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/api/IncCom/accounts` | Список, включая чужие счета с доступом |
| POST | `/api/IncCom/accounts` | Создать |
| GET | `/api/IncCom/accounts/{id}` | Карточка |
| PUT, PATCH | `/api/IncCom/accounts/{id}` | Изменить |
| DELETE | `/api/IncCom/accounts/{id}` | Удалить |
| POST | `/api/IncCom/accounts/{id}/users` | Добавить участника |
| DELETE | `/api/IncCom/accounts/{id}/users/{userId}` | Убрать участника |
| GET | `/api/IncCom/accounts/{accountId}/categories` | Категории счёта |
| POST | `/api/IncCom/accounts/{accountId}/categories` | Создать категорию |
| POST | `/api/IncCom/accounts/{accountId}/categories/copy` | Скопировать категории |
| PUT, PATCH | `/api/IncCom/accounts/{accountId}/categories/{id}` | Изменить |
| DELETE | `/api/IncCom/accounts/{accountId}/categories/{id}` | Удалить |

Счёт по умолчанию — не поле счёта. Это ключ user-data `inccom.defaultAccountId`: `PUT /api/user-data` с телом `{ "code": "inccom.defaultAccountId", "value": 12 }`. `value: null` сбрасывает выбор.

## Операции и переводы

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/api/IncCom/transactions` | Список. Фильтры: счёт, тип, даты, категория |
| POST | `/api/IncCom/transactions` | Создать |
| GET | `/api/IncCom/transactions/{id}` | Карточка |
| PUT, PATCH | `/api/IncCom/transactions/{id}` | Изменить |
| DELETE | `/api/IncCom/transactions/{id}` | Удалить |
| POST | `/api/IncCom/transactions/{id}/receipt/fetch` | Забрать чек и сохранить `receipt_json` |
| POST | `/api/IncCom/transactions/{id}/receipt/apply-items` | Разложить сохранённый чек в строки и пересчитать сумму |
| GET | `/api/IncCom/transfers` | Переводы |
| POST | `/api/IncCom/transfers` | Создать |
| GET | `/api/IncCom/transfers/{id}` | Карточка |
| PUT, PATCH | `/api/IncCom/transfers/{id}` | Изменить |
| DELETE | `/api/IncCom/transfers/{id}` | Удалить |

Тело расхода:

- `type`: `expense` или `income`
- `accountId`, `categoryId`, `date` (ISO), `comment`
- `isManualAmount`: при `true` пишется `amount`, сумма строк её не заменяет
- `items[]`: `itemId` существующего товара либо `name` нового. Новый создаётся при сохранении
- `fn`, `fd`, `fp`, `fpd`, `mcc` — необязательно
- `deviceId` — необязательно. Пустое значение не требует ключа `device_id`

Сумма обязательна, если строк нет. Проверка без пакета `symfony/expression-language`.

## Номенклатура и ФНС

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/api/IncCom/items` | Номенклатура |
| POST | `/api/IncCom/items` | Создать |
| GET | `/api/IncCom/items/{id}` | Карточка |
| PUT, PATCH | `/api/IncCom/items/{id}` | Изменить |
| DELETE | `/api/IncCom/items/{id}` | Удалить |
| GET | `/api/IncCom/item-categories` | Категории номенклатуры |
| POST | `/api/IncCom/item-categories` | Создать |
| GET | `/api/IncCom/item-categories/{id}` | Карточка |
| PUT, PATCH | `/api/IncCom/item-categories/{id}` | Изменить |
| DELETE | `/api/IncCom/item-categories/{id}` | Удалить |
| GET | `/api/IncCom/fns/credentials` | `{ configured, phone }`. Токен не отдаётся |
| POST | `/api/IncCom/fns/auth/request` | Тело `{ phone }`. ФНС отвечает `204` без JSON |
| POST | `/api/IncCom/fns/auth/verify` | Тело `{ phone, code }`. Сохраняет refresh-токен |
| DELETE | `/api/IncCom/fns/credentials` | Сбросить привязку |
| POST | `/api/IncCom/receipts/preview` | Чек без записи в операцию |

Тело предпросмотра и fetch: `fn`, `fd`, `fp`, `fpd`, `amount`, `date`, `t`, `n`, `type`. Ответ: `check`, `ticket`, `items` (название, количество, цена). `429` — ограничение частоты, повторный запрос SMS его продлевает.

Переменные: `INCCOM_FNS_CLIENT_SECRET`, `INCCOM_FNS_SECRET`.
