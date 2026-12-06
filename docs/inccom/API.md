# API — доходы и расходы

Префикс `/api/IncCom`. Роль `ROLE_INCCOM`. Список: `{ items, total, page, size, pages }`.

Клиент ФНС: `https://irkkt-mobile.nalog.ru:8888`. Сумма в QR: `s=4850.00`. Секреты: `INCCOM_FNS_CLIENT_SECRET`, `INCCOM_FNS_SECRET`.

## Сессия

| Метод | Путь | Назначение |
|-------|------|------------|
| POST | `/api/IncCom/auth/register` | Регистрация |
| GET | `/api/IncCom/auth/me` | Текущий пользователь |
| POST | `/api/IncCom/auth/login` | Вход |
| GET | `/api/IncCom/auth/login` | Описание входа |
| POST | `/api/IncCom/auth/logout` | Выход |
| POST | `/api/IncCom/token/refresh` | Обновление токена, cookie `xos_app_refresh` |

Стол входит общим `/api/login`.

## Счета и категории

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/api/IncCom/accounts` | Список. Фильтры: `type`, `currency` |
| POST | `/api/IncCom/accounts` | Создать. Автор становится мастером |
| GET | `/api/IncCom/accounts/{id}` | Карточка. Номер только у мастера |
| PUT, PATCH | `/api/IncCom/accounts/{id}` | Изменить. Только мастер |
| DELETE | `/api/IncCom/accounts/{id}` | Удалить, если нет операций |
| POST | `/api/IncCom/accounts/{id}/users` | Добавить участника |
| DELETE | `/api/IncCom/accounts/{id}/users/{userId}` | Убрать участника |
| GET | `/api/IncCom/accounts/{accountId}/categories` | Категории. Фильтры: `type`, автор |
| POST | `/api/IncCom/accounts/{accountId}/categories` | Создать |
| POST | `/api/IncCom/accounts/{accountId}/categories/copy` | Копировать. Дубль имени пропускается |
| PUT, PATCH | `/api/IncCom/accounts/{accountId}/categories/{id}` | Изменить. Автор или мастер |
| DELETE | `/api/IncCom/accounts/{accountId}/categories/{id}` | Удалить, если нет операций |

Счёт по умолчанию: `PUT /api/user-data`, код `inccom.defaultAccountId`.

## Операции и переводы

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/api/IncCom/transactions` | Список. Счёт, тип, категория, даты, `mcc`, автор |
| POST | `/api/IncCom/transactions` | Создать |
| GET | `/api/IncCom/transactions/{id}` | Карточка |
| PUT, PATCH | `/api/IncCom/transactions/{id}` | Изменить. Только автор |
| DELETE | `/api/IncCom/transactions/{id}` | Удалить. Только автор |
| POST | `/api/IncCom/transactions/{id}/receipt/fetch` | Сохранить чек |
| POST | `/api/IncCom/transactions/{id}/receipt/apply-items` | Разложить чек в строки |
| GET | `/api/IncCom/transfers` | Переводы. Счета и даты |
| POST | `/api/IncCom/transfers` | Создать. Одна валюта у обоих счетов |
| GET | `/api/IncCom/transfers/{id}` | Карточка |
| PUT, PATCH | `/api/IncCom/transfers/{id}` | Изменить. Только автор |
| DELETE | `/api/IncCom/transfers/{id}` | Удалить. Только автор |

Тело расхода: `type`, `accountId`, `categoryId`, `date`, `comment`, `amount`, `isManualAmount`, `items[]` (`itemId` или `name`), `fn`, `fd`, `fp`, `fpd`, `mcc`. Сумма обязательна, если строк нет.

## Товары и ФНС

| Метод | Путь | Назначение |
|-------|------|------------|
| GET | `/api/IncCom/items` | Товары. Категория и поиск |
| POST | `/api/IncCom/items` | Создать. Имя уникально у владельца |
| GET | `/api/IncCom/items/{id}` | Карточка |
| PUT, PATCH | `/api/IncCom/items/{id}` | Изменить |
| DELETE | `/api/IncCom/items/{id}` | Удалить, если нет строк |
| GET | `/api/IncCom/item-categories` | Дерево. Родитель и поиск по словам |
| POST | `/api/IncCom/item-categories` | Создать |
| GET | `/api/IncCom/item-categories/{id}` | Карточка |
| PUT, PATCH | `/api/IncCom/item-categories/{id}` | Изменить |
| DELETE | `/api/IncCom/item-categories/{id}` | Удалить, если нет товаров |
| GET | `/api/IncCom/fns/credentials` | Телефон, без токена |
| POST | `/api/IncCom/fns/auth/request` | SMS. Тело `{ phone }`. Ответ ФНС `204` |
| POST | `/api/IncCom/fns/auth/verify` | Код. Тело `{ phone, code }` |
| DELETE | `/api/IncCom/fns/credentials` | Сбросить привязку |
| POST | `/api/IncCom/receipts/preview` | Чек без записи в операцию |

Тело чека: `fn`, `fd`, `fp`, `fpd`, `amount`, `date`, `t`, `n`, `type`. Ответ: `check`, `ticket`, `items`.
