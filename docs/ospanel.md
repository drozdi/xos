# Open Server Panel (OSPanel)

Проект рассчитан на каталог `OSPanel\home\xos`. Домен в панели: **xos** (совпадает с именем папки).

Документация OSPanel: [wiki](https://github.com/OSPanel/OpenServerPanel/wiki/Документация).

## Первый запуск

В фрагментах `.osp/Apache/*.conf` комментарии только через `#` (не `;`) — иначе Apache не стартует и домены не попадут в DNS/HOSTS.

**HOSTS:** OSP перезаписывает только блок между `OPEN SERVER PANEL: START/END`. Записи вида `example.local` / `xos` появляются, когда **запущен HTTP-модуль проекта** (меню → включить модули, Apache). Если в блоке только `mysql-8.4` и `php-8.3` — Apache/домены не поднялись. Ручные строки внутри блока OSP сотрёт. При блокировке `hosts` антивирусом — `C:\OSPanel\bin\ospanel_sys_prep_tool.exe` в доверенные или настройки → использовать HOSTS / Unbound.

1. Перезапустить Open Server Panel после клонирования репозитория.
2. В меню проекта **xos** выбрать версии **Apache** и **PHP** (в `project.ini` — `PHP-8.5`; смена — `php_engine` в `.osp/project.ini`).
3. **Включить модули проекта** (MySQL по `DATABASE_URL` в `server/.env`).
4. Настроить `server/.env` (БД `mysql-8.4.local` или свой хост OSPanel).

### MySQL не стартует

**Часовой пояс:** в логе `Illegal or unknown default time zone 'Etc/GMT-3'` — в `C:\OSPanel\config\MySQL-8.4\default\settings.ini` укажите `time_zone = +03:00` (не `auto`/`Etc/GMT-3`), пересоберите конфиг модуля в OSPanel и снова `mysql-repair-datadir.cmd`.

**Повреждённый datadir:** в `C:\OSPanel\logs\MySQL-8.4.log` ошибка `Table 'mysql.user' doesn't exist` — недоинициализирован `data\MySQL-8.4\default` (часто после сбойного initialize).

1. Остановить **MySQL-8.4** в OSPanel.
2. `osp project xos` → выполнить **`mysql-repair-datadir.cmd`** (полная переинициализация, данные сбросятся).
3. Запустить MySQL-8.4 в OSPanel.
4. **`mysql-init-xos.cmd`** — создаёт БД `xos` и прогоняет миграции.
5. Собрать фронт: `cd client && npm ci && npm run build` или из среды проекта `osp project xos` → `xos-build.cmd`.
6. Открыть в браузере: **https://xos/** (пункт меню «Открыть проект»).

Если **refresh** возвращает `token`, а следующие `/api/*` — **401**: в корневом `.htaccess` должен быть проброс `Authorization` в `HTTP_AUTHORIZATION` (уже в репозитории). `server/public/.htaccess` — только для Docker.

## Маршрутизация

Document root = корень репозитория (`web_root = {base_dir}`). Правила в корневом [`.htaccess`](../.htaccess).

При **`http_engine = Apache`** (как в `project.ini`) OSP **не** подключает `.osp/apache/xos.conf`. Доп. настройки VirtualHost — файл `C:\OSPanel\modules\Apache\conf\custom\xos.conf` (образец: [.osp/apache/xos.custom.conf.example](../.osp/apache/xos.custom.conf.example)). Файл должен быть **обычным UTF-8 текстом**; битая кодировка ломает vhost. После правки — пересобрать/перезапустить Apache в OSPanel. `AllowOverride All` для `web_root` уже задано шаблоном OSP.

Если **`/api` отдаёт 500**, а не JSON — это уже PHP/Symfony (`composer install` в `server/` с dev-зависимостями при `APP_ENV=dev`), не отсутствие rewrite.

| Путь | Назначение |
|------|------------|
| `/api`, `/uploads` | `server/public/index.php` (Symfony) |
| `/assets/*`, SPA | `client/dist` |

Перед работой в браузере нужна сборка клиента в `client/dist` (`npm run build`). В production-режиме Vite использует `client/.env.production` (`VITE_API_URL` пустой — запросы на тот же хост).

## Режим разработки

**Вариант A — только OSPanel (проще):** после изменений UI — `npm run build` в `client/`, обновить страницу.

**Вариант B — Vite HMR:** в `client/` запустить `npm run dev`. В `.osp/project.ini` раскомментировать `backend_enabled = on` и `backend_port = 5173`, перезапустить OSPanel. Трафик на домен xos пойдёт на Vite; `/api` проксируется на `localhost:8000` (см. `client/vite.config.ts`). Symfony при этом нужно поднять отдельно (`php -S` или Apache только для API — по ситуации).

**Вариант C — только Vite:** `http://localhost:5173` + API на `8000` (`client/.env.development`).

## Консоль проекта

```text
osp project xos
cd server && php bin/console ...
```

Каталог `.osp/bin` добавлен в PATH при активации среды (`xos-build.cmd`).

## Безопасность

Корневой `.htaccess` не отдаёт произвольные файлы репозитория — только API, статику `client/dist` и SPA fallback.