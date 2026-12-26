# XOS: повторное изучение, оптимизация «всего» и проект мобильной версии

Репозиторий: `drozdi/xos`, ветка `master`. Изучено удалённо (GitHub API и raw.githubusercontent.com), без клонирования.
Состояние на 26.12.2026. Последний коммит: `3e23f45ab3` от 23.12.2026, 11:55 МСК.

> **Ограничение от 26.12.2026:** удалённые рабочие столы (RDP), VNC и кэширование через Apache пока не трогаем. Эти части остаются как есть. Пункты про них убраны из плана работ.


---

## 0. Коротко

- С 20 декабря в `master` попало 5 коммитов. Главный из них, `1fc04c4cc5` от 21.12 («Ship the XOS plan…»), выполнил почти весь прошлый план: 9 оптимизаций и 5 новых приложений.
- Полностью сделаны: A3 (старт каталога), A6 (повторы календаря), A7 (пагинация), A8 (опрос доски).
- Сделаны частично: A1 (VNC через guacd), A2 (виртуализация таблиц), A4 (окна), A5 (desktop-state), A9 (зависимости). Что осталось, описано ниже.
- Все 5 приложений из части B добавлены: `notifications-center`, `infra-map`, `time-tracker`, `browser-bookmarks`, `media-gallery`.
- 23.12 RDP перевели с Guacamole/guacd на **MuDeskClient** (PHP, клиент в iframe).
- Новые находки по оптимизации, самые важные:
  1. В `Dockerfile` включён только `a2enmod rewrite`. `mod_deflate`/`mod_brotli` не включены, сжатия ответа может не быть. Это не про кэш: правила `Cache-Control` в Apache не меняем.
  2. Свёрнутые окна размонтируются (`selectVisibleWindowIds` отбрасывает `minimized`). Теряется состояние приложения. Окна RDP и VNC при этом не трогаем: их поведение оставляем как есть.
  3. Миниатюры в `media-gallery` скачивают **оригинал** файла через `/api/explorer/content`. Ответа без кэша, тип всегда `application/octet-stream`.
  4. `DueNotifyWatcher` раз в 60 с делает до 4 запросов, в том числе тяжёлый `calendarApi.queryEvents`, и не останавливается на скрытой вкладке.
  5. `launchApp` после каждого запуска окна делает `schedule()` **и** сразу `await flush()`.
- Мобильная версия: отдельная «телефонная оболочка» внутри того же клиента. Домашний экран с сеткой приложений и виджетами, одно приложение на весь экран, нижняя панель навигации, переключатель открытых приложений, жесты. Включается автоматически при ширине до 767 px или вручную в настройках. Подробно в части 3.

---

## 1. Что изменилось с 20 декабря

| Дата (МСК) | Коммит | Что сделано |
|---|---|---|
| 20.12 22:18 | `d1de0f7ed1` | `registerApps.ts`: манифесты грузятся пачками, добавлены повторы. Причина: «A burst of script requests made the host answer with an HTML error page». Плюс правка `.htaccess` для `/retro` и исправление карточки пользователя. |
| 21.12 22:33 | `1fc04c4cc5` | Реализация прошлого плана: VNC через шлюз, виртуализация таблиц, окна, PATCH desktop-state, rrule календаря, пагинация, backoff доски, чистка knip, 5 новых приложений, много индексов БД, удаление мёртвого кода IncCom. В репозиторий добавлен `docs/xos-plan.md`. |
| 22.12 12:34 | `f20ee538f0` | Идемпотентные миграции, запасная миграция для `calendar_event`, логи API, `.htaccess`. |
| 23.12 11:34 | `5288a79ed7` | RDP через MuDeskClient вместо Guacamole/stream: `server/mudesk`, SSO `xos-sso`, `RdpMudeskSession.tsx`. |
| 23.12 11:55 | `3e23f45ab3` | Освобождение слотов RDP MuDesk при закрытии вкладки (`DELETE /api/rdp/sessions`). |

Ещё 17.12 добавили ретро-игры: `dendy`, `doom`, `doom2`, `quake`, `quake2` (каталог `client/static/retro`).

### 1.1. Статус пунктов плана от 20 декабря

| Пункт | Статус | Что видно в коде сейчас | Что осталось |
|---|---|---|---|
| A1. VNC → guacd/WebSocket | **Частично** | Есть `client/src/apps/vnc/VncSession.tsx` (Guacamole WebSocket, `kind=vnc`), `server/src/Ops/Service/VncGatewayTicketService.php`, `VncGatewayPublicController.php`, поддержка `kind=vnc` в `rdp-gateway/index.mjs`. Если шлюза нет, работает старый PNG-режим `Screen`. | `Workspace` в `VncApp.tsx` запрашивает `opsApi.vncTicket(link.id)` только чтобы узнать, есть ли `gateway_url`, а потом `VncSession` запрашивает билет **второй раз**. Первый билет пропадает. PNG-режим на хостинге без guacd остаётся покадровым. |
| A2. Виртуализация таблиц | **Частично, но другим способом** | Основной путь: `useWindowedRows` в `client/src/components/table/ui/body/index.tsx`. Для плоских таблиц больше 50 строк рендерятся только видимые строки плюс строки-распорки. Дополнительно есть `VirtualTableBody.tsx` на `react-window`, включается пропом `virtualized`. | `virtualized` по умолчанию `false`, а `DataTable.tsx` этот проп не пробрасывает. Группированные таблицы рендерятся целиком (так задумано). Стоит проверить на реальных данных, что `useWindowedRows` правильно находит скролл-контейнер внутри окна. |
| A3. Старт каталога | **Сделано** | `Desktop.tsx`: сначала `restoreFromHistory()`, потом `registerAllApps()` в `requestIdleCallback` (или через 300 мс). `registerApps.ts`: пачки по `MANIFEST_BATCH = 12`, `importWithRetry` (4 попытки). `StartMenu.tsx` и `ShellSearch.tsx` вызывают `ensureCatalogLoaded()`. | Остаётся около 130 отдельных чанков манифестов (добавились новые приложения и ретро-игры). Можно объединить их в один чанк, см. N6. |
| A4. Окна: `contentKey` и `Rnd` | **Почти сделано** | `key` у `<Rnd>` убран. В `WindowManager.tsx` контент пересоздаётся по локальному `resetKey` только при сбросе из `WindowErrorBoundary`, а `contentKey` передаётся как `refreshTick`. `MutationObserver` у виджетов убран. Три эффекта синхронизации сведены в один с `lastSyncedRef`. | Остался отдельный эффект для maximized (строки ~260–276 `Window.tsx`), который дублирует общий эффект. Эффект разметки drag-handles всё ещё зависит от `contentKey`. |
| A5. desktop-state PATCH | **Почти сделано** | Есть `PATCH /api/desktop-state` (`ApiDesktopStateController::patch`, `DesktopStateService::patch`). В `DesktopStatePersister` есть `dirtySet`/`dirtyRemove`/`markSet`/`markRemove`. При закрытии окна остался только `schedule()`. | 1) `launchApp` всё ещё делает `await flush()` после запуска (строки 225–226 `useAppManager.ts`). 2) `takeDelta()` очищает dirty-наборы **до** отправки. Если PATCH упал, изменения теряются, а следующий flush отправит полный PUT. 3) PATCH возвращает полный снимок. 4) `flushOnPageHide` шлёт полный PUT. |
| A6. Повторы календаря | **Сделано** | `CalendarEvent`: `rrule`, `recurrence_until`, `exdates`, индекс `IDX_CALENDAR_EVENT_UNTIL`. Миграции `Version20261220230000` и `Version20261222120000`. На клиенте `expandRecurringEvent` в `mappers.ts` через `rrule`. | Запрос `findInRange` соединяет shares и groupShares без `DISTINCT`, возможны дубли событий (см. N9). |
| A7. Пагинация | **Сделано** | `AbstractRepository::MAX_LIMIT = 200`, `max(1, $offset)`, `findPage`, `getPageQueryBuilder`, `fetchList`, `findFilter` помечен `@deprecated`. `PageQuery::fromListPayload` и `applyToList`. | Старые вызовы `findFilter` ещё есть, это нормально. |
| A8. Доска: backoff | **Сделано** | `useBoardChangesPolling.ts`: `BACKOFF_MS = [5s, 10s, 20s, 30s]`, пауза при `visibilityState === 'hidden'`, сброс при возврате. `useBoardRealtime.ts`: задержка `min(30s, 3000 * 2^attempt)`. | Можно распространить ту же идею на `DueNotifyWatcher` (N5). |
| A9. Зависимости и PWA | **Частично** | Удалены `@tanstack/react-db`, `@tanstack/query-db-collection`, `@tanstack/react-query-devtools`, `@tanstack/react-table`, `@yudiel/react-qr-scanner`, `clsx`, `embla-carousel*`, `eslint-plugin-react-refresh`, `globals`, `@types/diff`. Конфиг `knip.json` стал строже. | `vite-plugin-pwa` просто **удалён**, PWA не включён. `client/static/sw.js` и `registerSW.js` теперь «глушилки»: они удаляют кэши и снимают регистрацию service worker. `react-icons` остался в зависимостях. |
| B1–B5. Новые приложения | **Сделаны** | Папки `client/src/apps/notifications-center`, `infra-map`, `time-tracker`, `browser-bookmarks`, `media-gallery` и их features. `DueNotifyWatcher` теперь опрашивает и календарь. | Качество реализации новых приложений разобрано в N4, N11. |

Дополнительно 21.12 в сущности добавили индексы: Board (списки, карточки, метки, участники), IBlock (свойства, значения, шаринги), IncCom, `main_audit_log`, PKB (`FTIDX_pkb_note_search` FULLTEXT по `title, body_excerpt`), RDP, Samba, SSH, Todo, SchoolTask. Миграция `Version20261221010000` выравнивает схему.

---

## 2. Оптимизация: что делать дальше

Обозначения: **N#** — новая находка, **A#** — остаток пункта из прошлого плана. Приоритет: 🔴 высокий, 🟠 средний, 🟢 низкий.

### Сводная таблица

| # | Область | Суть | Приоритет |
|---|---|---|---|
| N1 | Кэш статики Apache | Не трогаем: кэширование через Apache оставляем как есть | — |
| N2 | Сжатие | В Docker не включены deflate/brotli | 🔴 |
| N3 | Окна | Свёрнутое окно размонтируется и теряет состояние. RDP и VNC не трогаем | 🔴 |
| N4 | Медиа | Миниатюры галереи качают оригиналы, нет кэша и превью | 🔴 |
| N5 | Сеть | `DueNotifyWatcher`: 4 запроса в минуту, в том числе в фоне | 🟠 |
| N6 | Старт | ~130 чанков манифестов, можно объединить | 🟠 |
| N7 | desktop-state | `flush()` на каждый запуск, потеря dirty при ошибке PATCH | 🟠 |
| N8 | VNC | Не трогаем: VNC оставляем как есть | — |
| N9 | БД | Календарь: дубли из-за JOIN, слабый индекс диапазона | 🟠 |
| N10 | CSS старта | `@mantine/dates` и `@mantine/schedule` в `main.tsx` | 🟠 |
| N11 | Мобильные | `100vh`, нет `viewport-fit=cover`, «Пуск» 680 px | 🔴 для телефона |
| N12 | CI | Docker-сборка без `tsc`, нет проверки на мобильных размерах | 🟢 |
| N13 | Зависимости | `react-icons`, `guacamole-common-js` (нужен только VNC) | 🟢 |
| N14 | Офлайн | Сообщение про «кэш Service Worker» устарело | 🟢 |
| A2/A4/A5/A9 | Остатки прошлого плана | См. таблицу 1.1. Остаток A1 (VNC) не трогаем | 🟠 |

---

### N1 Кэш статики Apache — не трогаем

По решению от 26.12.2026 кэширование через Apache оставляем как есть. Файлы `.htaccess` и `server/public/.htaccess` и заголовки `Cache-Control` в этом плане не меняются.

---

### N2 🔴 Сжатие ответов

**Где:** `Dockerfile`, строка 17: `a2enmod rewrite`. Модули `deflate`/`brotli` не включаются. В `.htaccess` нет `mod_deflate`.

**Почему плохо:** JS и CSS без gzip/brotli весят в 3–4 раза больше. Бюджет старта в `client/scripts/check-bundle-size.mjs` считается в gzip (250 KB), но если сервер отдаёт без сжатия, пользователь получает несжатый размер.

**Шаги:**
1. В `Dockerfile` после `a2enmod rewrite` добавь `a2enmod deflate headers expires` (и `brotli`, если модуль есть в образе).
2. В оба `.htaccess` добавь:
   ```
   <IfModule mod_deflate.c>
     AddOutputFilterByType DEFLATE text/html text/css application/javascript application/json image/svg+xml
   </IfModule>
   ```
3. На FTP-хостинге проверь в панели, включено ли сжатие.

**Проверка:** `curl -sI -H 'Accept-Encoding: gzip, br' https://<хост>/assets/<файл>.js | grep -i content-encoding` → `gzip` или `br`.

---

### N3 🔴 Свёрнутые окна размонтируются

**Где:** `client/src/core/windowManager/windowSelectors.ts`:
```ts
export function selectVisibleWindowIds(state) {
  return Object.values(state.windows).filter((w) => !w.minimized).map((w) => w.id);
}
```
`WindowManager.tsx` рендерит только эти id.

**Почему плохо:** при сворачивании окно исчезает из DOM, компонент приложения размонтируется.
- Теряется несохранённое состояние: черновик письма, позиция прокрутки, открытая вкладка.
- SSH-терминал переподключается.
- Окна RDP и VNC в эту правку не входят: удалённые рабочие столы и VNC пока оставляем как есть.
- На телефоне переключение между приложениями будет постоянным, поэтому для мобильной версии это критично.

**Шаги:**
1. В `windowSelectors.ts` добавь `selectMountedWindowIds`: все окна, включая свёрнутые.
2. В `WindowManager.tsx` рендерь `selectMountedWindowIds`, а свёрнутое окно прячь через `display: none` (или `visibility: hidden` + `position: absolute`) на обёртке `<Rnd>` в `Window.tsx`. Не размонтируй его.
3. Чтобы не держать в памяти десятки скрытых окон, введи лимит: держать смонтированными последние N свёрнутых (например, 5), остальные размонтировать. Для `ssh` и `sftp` лимит не применять. Окна `rdp` и `vnc` не переводи на новое поведение: оставь их текущее размонтирование при сворачивании.
4. Для скрытых окон приостанови таймеры и опросы: передай в `AppContext` флаг `visible`.

**Проверка:**
- Открой SSH-терминал, выполни команду, сверни окно, разверни: вывод на месте, переподключения нет.
- Открой RDP и VNC, сверни и разверни: поведение такое же, как до правки.
- Набери текст в заметке, сверни и разверни: текст на месте.

---

### N4 🔴 Миниатюры медиа-галереи качают оригиналы

**Где:**
- `client/src/apps/media-gallery/MediaThumb.tsx`: `useExplorerMediaUrl(visible && kind === 'image' ? path : null)`.
- `client/src/features/explorer/useExplorerMediaUrl.ts`: `apiClient.get('/api/explorer/content', { responseType: 'blob' })`.
- `server/src/Explorer/Controller/ExplorerController.php`, `streamFile()`: отдаёт файл целиком, `Content-Type: application/octet-stream`, без `Cache-Control`/`ETag`.

**Почему плохо:** плитка 120 px скачивает фото на 5–15 МБ. Ленивая загрузка через `IntersectionObserver` уменьшает число запросов, но не размер. На телефоне это медленно и дорого по трафику. При повторном открытии папки всё качается снова.

**Шаги:**
1. Сервер: добавь `GET /api/explorer/thumb?path=...&w=240` в `ExplorerController`.
   - Для локальных дисков уменьшай картинку через GD или Imagick до ширины `w` (разрешить только 120/240/480).
   - Для Яндекс.Диска используй поле `preview` из ответа API Диска (превью там есть) или параметр `preview_size`.
   - Отдавай `Content-Type: image/webp` (или jpeg) и `Cache-Control: private, max-age=86400`, плюс `ETag` по пути, размеру и mtime. При совпадении `If-None-Match` отвечай `304`.
   - Кэшируй готовые миниатюры на диске в `var/thumbs/<sha1>.webp`.
2. Клиент: в `MediaThumb.tsx` запрашивай `/api/explorer/thumb` вместо оригинала. Оригинал грузи только в лайтбоксе `MediaLightbox.tsx`.
3. Сделай общий кэш object URL в памяти (`Map<path+size, url>` с лимитом, например 300 записей, и `revokeObjectURL` при вытеснении), чтобы при возврате в папку не качать заново.
4. В `MediaGalleryApp.tsx` сетка `<Group>` рендерит все плитки папки. При 1000 фото это 1000 DOM-узлов. Для больших папок используй виртуализированную сетку (например, `Grid` из `react-window`, он уже в зависимостях).

**Проверка:**
- Открой папку с 50 фото по 5 МБ. В Network размер каждого превью должен быть десятки КБ, а не мегабайты.
- Повторное открытие папки: ответы `304` или из кэша.
- Прокрутка папки с 1000 фото держит 60 FPS.

---

### N5 🟠 `DueNotifyWatcher`: лишние фоновые запросы

**Где:** `client/src/core/notifications/DueNotifyWatcher.tsx`, `POLL_MS = 60_000`. Четыре `useQuery`: `todoApi.dueItems`, `boardApi.dueCards`, `inboxApi.list('inbox')`, `calendarApi.queryEvents`. Ни у одного нет `refetchIntervalInBackground: false` в явном виде, и ни один не делает backoff. `calendarApi.queryEvents` возвращает события за интервал, а для повторов ещё и серии.

**Почему плохо:** каждая открытая вкладка XOS шлёт до 4 запросов в минуту круглосуточно, даже если пользователь ничего не делает. На телефоне это расход батареи и трафика.

**Шаги:**
1. Вынеси общий хук `useVisiblePolling()` по образцу `useBoardChangesPolling.ts`: возвращает `false`, когда `document.visibilityState === 'hidden'`.
2. Передай во все 4 запроса `refetchInterval: visible ? POLL_MS : false` и `refetchIntervalInBackground: false`.
3. Увеличь интервал до 2–3 минут, если за последние опросы ничего не изменилось (backoff 60 → 120 → 180 с).
4. Для календаря запрашивай узкое окно (например, от −15 минут до +2 часов), если API позволяет.

**Проверка:** сверни вкладку на 5 минут, в Network не должно быть запросов `due`/`inbox`/`events/query`. Вернись: один запрос сразу.

---

### N6 🟠 Объединить чанки манифестов

**Где:** `client/src/core/appManager/registerApps.ts`: `import.meta.glob('../../apps/*/index.ts')`. Папок приложений сейчас около 140.

**Почему:** пачки по 12 решают проблему 429, но всё равно получается ~12 последовательных волн запросов. На мобильной сети с большой задержкой это долго.

**Шаги:**
1. Создай `client/scripts/build-app-catalog.mjs` (или Vite-плагин). Он собирает из каждого `apps/*/index.ts` только метаданные без компонента и иконки-компонента: `id`, `name`, `startMenuGroup`, `shellRole`, `requiredRole`, `singleInstance`, `minSize`. Результат — `app-catalog.json`.
   - Проще: хранить метаданные в отдельном файле `apps/<id>/meta.ts` без импорта компонента, а `index.ts` собирать из `meta.ts` и `lazy`.
2. «Пуск» и поиск читают каталог одним запросом, а `loadAppManifest(appId)` грузит настоящий манифест только при запуске.
3. Проверку `check-bundle-size.mjs` дополни: каталог не должен попадать в стартовый entry.

**Проверка:** после входа до открытия «Пуска» в Network нет запросов `index-*.js` манифестов, кроме окон из истории. При открытии «Пуска» — один запрос каталога.

---

### N7 🟠 desktop-state: остатки

**Где:** `client/src/core/appManager/useAppManager.ts` (строки 223–227), `client/src/core/settings/desktopStatePersister.ts` (`takeDelta`, `flush`).

**Шаги:**
1. В `launchApp` убери `await getDesktopStatePersister().flush();`, оставь `schedule()`. Запуск окна не обязан ждать сервер.
2. В `flush()` не очищай dirty-наборы до успешного ответа. Сделай копию `pending = takeDeltaSnapshot()`, отправь, и только после успеха удали отправленные ключи. При ошибке верни их в dirty.
3. На сервере `DesktopStateService::patch` возвращает `buildSnapshot($user)`. Добавь режим ответа `{ ok: true }` (например, по заголовку или параметру `?compact=1`), чтобы не гонять весь снимок.
4. `flushOnPageHide` шлёт полный PUT через `keepalive`. У `keepalive` лимит тела около 64 КБ. Если снимок большой, отправляй PATCH-дельту.

**Проверка:** открой 5 приложений подряд: в Network нет немедленных запросов сохранения после каждого, есть один PATCH через ~2,5 с. Отключи сеть, передвинь окно, включи сеть: изменение доходит до сервера.

---

### N8 VNC — не трогаем

По решению от 26.12.2026 VNC оставляем как есть. Двойной запрос билета и PNG-режим не меняем.

---

### N9 🟠 Календарь: дубли и индекс

**Где:** `server/src/Calendar/Repository/CalendarEventRepository.php`, `findInRange()`:
```php
->leftJoin('c.shares', 's')
->leftJoin('c.groupShares', 'gs')
->leftJoin('gs.group', 'g')
->leftJoin('g.users', 'ug')
->andWhere('c.owner = :user OR s.user = :user OR ug.user = :user')
```

**Почему:** соединение «один ко многим» может вернуть одно событие несколько раз, если календарь расшарен нескольким пользователям или группам. `DISTINCT` нет.

**Шаги:**
1. Добавь `$qb->distinct()` или замени JOIN на `EXISTS`-подзапросы.
2. Индекс `IDX_CALENDAR_EVENT_RANGE (start_at, end_at)` не включает `calendar_id`. Для выборки по календарям пользователя полезнее составной `(calendar_id, start_at)`. Проверь через `EXPLAIN` на реальной базе.
3. Проверь, что `rrule` валидируется при сохранении (`CalendarManager`), иначе битое правило сломает `rrulestr` на клиенте.

**Проверка:** расшарь календарь двум пользователям и группе, запроси события: каждое событие в ответе один раз.

---

### N10 🟠 CSS в точке входа

**Где:** `client/src/main.tsx`:
```ts
import '@mantine/core/styles.css';
import '@mantine/dates/styles.css';
import '@mantine/schedule/styles.css';
import '@mantine/notifications/styles.css';
```

**Почему:** стили календаря (`@mantine/schedule`) и выбора дат (`@mantine/dates`) грузятся до входа, хотя нужны только календарю и формам с датами.

**Шаги:**
1. Перенеси импорт `@mantine/schedule/styles.css` в модуль календаря (`client/src/features/calendar/components/CalendarShell.tsx` и standalone-календарь).
2. `@mantine/dates/styles.css` перенеси в приложения, которые используют `DatePicker`/`DateInput` (или оставь, если их много и они в старте).
3. Убедись, что стили не дублируются и порядок не ломает оформление.

**Проверка:** `npm run build && node scripts/check-bundle-size.mjs` — стартовый gzip уменьшился. Календарь выглядит как раньше.

---

### N11 🔴 Мобильные ограничения текущей оболочки

Подробно в части 3. Коротко:
- `Layout.tsx`: `height: '100vh'`, `width: '100vw'`. На мобильных браузерах `100vh` больше видимой области из-за адресной строки, низ экрана обрезается.
- `client/index.html`: `viewport` без `viewport-fit=cover`, нет учёта «чёлки» и нижней полосы iPhone.
- `StartMenuPanel.tsx`: фиксированные `680×520`. На экране 360–390 px меню не помещается.
- `RunningApps.tsx`: `overflow: hidden`, кнопки окон просто обрезаются.
- `100vw` добавляет горизонтальную прокрутку, если есть вертикальный скроллбар.

---

### N12 🟢 CI и сборка

- `Dockerfile` собирает клиент командой `npx vite build`, без `tsc --noEmit`. Ошибки типов могут попасть в Docker-образ. CI их ловит, но образ можно собрать и без CI. Замени на `npm run build`.
- В CI Playwright запускает только `smoke`, `theme-switch`, `calculator-loop`. Добавь проект Playwright с `devices['Pixel 7']` и `devices['iPhone 13']` для мобильной оболочки (часть 3, этап 6).
- `client/knip.json`: схема указана для `knip@5`, а установлен `knip@^6`. Обнови ссылку на схему.

---

### N13 🟢 Зависимости

- `react-icons` всё ещё в `dependencies`. Запусти `cd client && npm run knip`. Если пакет не используется, удали его.
- `guacamole-common-js`, `rdp-gateway` и guacd не трогаем: они относятся к VNC и удалённому доступу, которые пока оставляем как есть.

---

### N14 🟢 Устаревшее сообщение об офлайне

`Layout.tsx` при офлайне показывает: «Вы офлайн. Данные API могут быть из кэша Service Worker.» Но service worker сейчас отключён (`client/static/sw.js` удаляет кэши). Исправь текст на «Вы офлайн. Изменения сохранятся и отправятся, когда появится сеть», если работает `offlineOutbox.ts`, или просто «Вы офлайн».

---

### Остатки прошлого плана

- **A1 (VNC):** не трогаем, оставляем как есть.
- **A2:** решить, нужен ли `VirtualTableBody` на `react-window`, если `useWindowedRows` уже работает. Если не нужен, удалить его, чтобы не держать два механизма.
- **A4:** убрать дублирующий эффект maximized в `Window.tsx`.
- **A5:** см. N7.
- **A9:** решить судьбу PWA вместе с мобильной версией (часть 3, раздел 3.5 и этап 6).

---

## 3. Мобильная версия XOS

### 3.1. Что уже есть сейчас

| Место | Как ведёт себя на телефоне |
|---|---|
| `client/src/core/windowManager/Window.tsx` | `MOBILE_BREAKPOINT = '(max-width: 767px)'`. На телефоне каждое окно растягивается на весь экран (`isMaximizedLayout = isMobile \|\| maximized`), заголовок 44 px, кнопки 44 px. Перетаскивание и изменение размера отключены. |
| `client/src/core/layout/Layout.tsx` | Ставит `data-xos-mobile="1"` и класс `body.xos-mobile`. Есть отдельная настройка `layout.mobileView` (по умолчанию `'h m f'`). Размер `100vh`/`100vw`. |
| `client/src/core/taskbar/Taskbar.tsx` | Та же нижняя панель высотой 48 px: «Пуск», список окон, уведомления, часы. |
| `client/src/core/taskbar/startMenu/StartMenuPanel.tsx` | Фиксированный размер 680×520 px: боковая панель + список + плитки. На телефоне не помещается. |
| `client/src/core/desktop/DesktopSurface.tsx` | Меню виджетов открывается правой кнопкой мыши (`onContextMenu`). На телефоне правой кнопки нет. |
| `docs/APP_IDEAS.md` | «Mobile shell app — Отдельный тонкий клиент под телефон (сейчас адаптив окна)». |
| `server/mudesk/docs/MOBILE-KEYBOARD.md` | У MuDesk уже есть документация по экранной клавиатуре на телефоне. Пригодится для RDP. |
| Standalone-приложения | `App.tsx` умеет открывать `inccom`, `schooltask`, `calendar` без оболочки (`resolveStandaloneApp`). Это готовый образец «приложение без рабочего стола». |

**Вывод:** сейчас телефон получает «десктоп, где все окна развёрнуты». Нет домашнего экрана, нет удобного переключения, «Пуск» не влезает, виджеты управляются только мышью.

### 3.2. Концепция: «XOS Mobile»

Одна кодовая база. Тот же клиент, те же API, те же приложения. Меняется только оболочка.

**Когда включается:**
- автоматически, если ширина ≤ 767 px **или** устройство сенсорное и ширина ≤ 900 px в портретной ориентации;
- вручную в Настройках: «Режим интерфейса: Авто / Компьютер / Телефон» (настройка `USER` `shell.mode`).

**Главные экраны:**

1. **Домашний экран (Home)**
   - Сверху: строка поиска (открывает `ShellSearch`), аватар/настройки, колокольчик уведомлений.
   - Сетка закреплённых приложений 4 колонки, иконка 56 px, подпись под ней. Долгое нажатие — меню «Открепить», «Переместить».
   - Ниже или на второй странице: виджеты одной колонкой (часы, погода, сегодня, напоминания). Страницы виджетов листаются свайпом влево/вправо (сейчас это Ctrl+Alt+стрелки).
   - Свайп вверх или кнопка «Все приложения» открывает список всех приложений.

2. **Все приложения (App Library)**
   - Полноэкранный список с поиском сверху, группы как в «Пуске» (`START_MENU_GROUP_LABELS`), сворачиваемые.
   - Строка высотой 48 px, иконка + название. Долгое нажатие — «Закрепить на главном».

3. **Экран приложения**
   - Приложение на весь экран. Сверху компактная шапка 48 px: «‹ Назад» (на домашний экран или к предыдущему экрану приложения), название, «⋯» (меню окна, бывшее контекстное меню окна), «▢» переключатель.
   - Нижнее меню окна приложения (`AppShell`/`AppTopMenu`) превращается в горизонтально прокручиваемые вкладки или в нижнюю панель действий.

4. **Переключатель приложений (Switcher)**
   - Карточки открытых окон, как в Android/iOS. Свайп вверх по карточке закрывает приложение. Кнопка «Закрыть все».
   - Для этого окна должны оставаться смонтированными при «сворачивании» (см. N3).

5. **Нижняя панель навигации (Bottom Nav)**, 56 px + безопасная зона:
   - «Домой», «Приложения», «Поиск», «Уведомления» (со счётчиком), «Открытые» (со счётчиком).
   - Заменяет `Taskbar`.

**Жесты:**
- Свайп от левого края вправо — «назад» (закрыть модалку, вернуться на уровень выше, иначе на домашний экран).
- Свайп вверх от нижнего края — переключатель приложений.
- Свайп вниз от верхнего края внутри приложения — обновить данные приложения.
- Долгое нажатие — контекстное меню (замена правой кнопки).
- Щипок — масштаб в просмотрщиках фото и PDF. RDP и VNC не меняем.

**Кнопка «Назад» телефона (Android) и жест iOS:** связать с историей через `history.pushState`, чтобы системная «назад» закрывала верхний слой (модалку, лайтбокс, меню), а не выходила из XOS.

### 3.3. Как адаптировать приложения

| Группа | Приложения | Что сделать на телефоне |
|---|---|---|
| Списки и каталоги | `device-*`, `iblock-*`, `main-*`, `notes`, `contacts`, `inbox` | Таблицу превращать в список карточек. В `TableData.tsx` уже есть карточный `layout` (`SimpleGrid` с `Card`, строки 92–116), он включается, когда передан `breakpoint` и экран ему соответствует (строки 135 и 384). На телефоне передавай `breakpoint`. Фильтры — в выезжающую снизу панель (bottom sheet). |
| Двухпанельные | `explorer`, `pkb`, `board`, `media-gallery`, `browser-bookmarks`, `settings` | Показывать одну панель за раз: список → деталь, «назад» возвращает к списку. Боковую панель открывать как выдвижной ящик (Drawer). У `media-gallery` боковая колонка 180 px (`w={180}`) на телефоне съедает половину экрана. |
| Доска | `board` | Одна колонка на экран, свайп между колонками, перенос карточки через меню «Переместить в…» вместо drag-and-drop. |
| Редакторы | `pkb`, `explorer-notepad`, `notes` | Панель форматирования над клавиатурой, учёт `visualViewport` при открытой клавиатуре. |
| Терминалы | `ssh`, `sftp` | Дополнительная панель клавиш (Esc, Tab, Ctrl, стрелки) над клавиатурой. |
| Удалёнка | `rdp`, `vnc` | Не трогаем, оставляем как есть. |
| Календарь | `calendar` | Вид «День» или «Повестка» по умолчанию, свайп между днями. |
| Финансы | `inccom`, `inccom-qr` | Уже есть standalone-режим. На телефоне — нижние вкладки: Журнал, Добавить, Обзор. QR-сканер — крупная кнопка. |
| Виджеты | `widget-*` | На домашнем экране одной колонкой, ширина 100%. |
| Игры | `chess`, `snake`, ретро-игры | Сенсорное управление. Ретро-игры — экранный геймпад. |
| Новые | `notifications-center`, `time-tracker`, `infra-map` | Одна колонка; у карты инфраструктуры — жесты масштаба и нижняя карточка узла. |

### 3.4. Технические требования для телефона

- **Высота экрана:** `100dvh` вместо `100vh`, запасной вариант `100vh`.
- **Безопасные зоны:** `viewport-fit=cover` в `index.html` и `padding: env(safe-area-inset-*)` у шапки и нижней панели.
- **Размер касания:** минимум 44×44 px для всех кнопок.
- **Шрифт в полях ввода:** не меньше 16 px, иначе iOS увеличивает страницу при фокусе.
- **Клавиатура:** слушать `window.visualViewport` и поднимать нижние панели над клавиатурой.
- **Производительность:**
  - сначала N2 (сжатие). Кэш Apache (N1) не меняем;
  - не грузить каталог всех приложений до открытия «Все приложения»;
  - списки виртуализировать (`useWindowedRows` уже есть);
  - миниатюры (N4);
  - остановить фоновые опросы на скрытой вкладке (N5).
- **Сеть:** учитывать медленный интернет. Показывать скелетоны, не блокировать интерфейс.

### 3.5. Установка как приложение (PWA)

Сейчас PWA выключен специально: `client/static/sw.js` снимает регистрацию и чистит кэши, а `vite-plugin-pwa` удалён. Кэширование через Apache не меняем, поэтому PWA не должен опираться на правку `.htaccess`. Для телефона установка на домашний экран полезна, но делать её надо аккуратно.

**Шаги:**
1. Добавить `manifest.webmanifest`: `name: "XOS"`, `display: "standalone"`, `start_url: "/"`, иконки 192/512, `theme_color: "#15171e"`.
2. Вернуть `vite-plugin-pwa` или написать свой маленький service worker.
3. Правила кэша:
   - `index.html` — только из сети, кэш лишь как запасной вариант офлайн (`NetworkFirst`);
   - `/assets/*` — `CacheFirst` (имена с хэшем);
   - `/api/*` и `/uploads/*` — `NetworkOnly`;
   - `/mudesk/*`, `/retro/*` — не перехватывать.
4. При обновлении версии показывать «Доступна новая версия — обновить».

### 3.6. Поэтапный план реализации (подробно)

#### Этап 0. Подготовка (полдня)
1. Создай ветку `feature/mobile-shell`.
2. Запусти базовые проверки: `cd client && npx tsc --noEmit && npm test && npm run build && node scripts/check-bundle-size.mjs`.
3. Открой `client` в DevTools в режиме телефона (iPhone 12, Pixel 7) и запиши, что сейчас неудобно: «Пуск», переключение окон, виджеты.

#### Этап 1. Определение режима и базовые стили (1 день)
**Файлы:**
- создать `client/src/core/shell/useShellMode.ts`;
- создать `client/src/core/shell/ShellModeContext.tsx`;
- изменить `client/index.html`, `client/src/styles/globals.css`, `client/src/core/layout/Layout.tsx`, `client/src/core/desktop/Desktop.tsx`.

**Шаги:**
1. `useShellMode.ts`: читает настройку `USER` `shell.mode` (`'auto' | 'desktop' | 'mobile'`, по умолчанию `'auto'`). В режиме `auto` возвращает `'mobile'`, если `useMediaQuery('(max-width: 767px)')` истинно. Возвращает `'mobile' | 'desktop'`.
2. `ShellModeContext.tsx`: провайдер и хук `useIsMobileShell()`.
3. `index.html`: поменяй viewport на
   `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />`.
   Добавь `<meta name="apple-mobile-web-app-capable" content="yes" />`.
4. `globals.css`: добавь переменные
   ```css
   :root {
     --xos-safe-top: env(safe-area-inset-top, 0px);
     --xos-safe-bottom: env(safe-area-inset-bottom, 0px);
     --xos-app-height: 100vh;
   }
   @supports (height: 100dvh) { :root { --xos-app-height: 100dvh; } }
   ```
5. `Layout.tsx`: замени `height: '100vh'` на `height: 'var(--xos-app-height)'`, `width: '100vw'` на `width: '100%'`.
6. `Desktop.tsx`: оберни содержимое в `ShellModeProvider`. Если режим `mobile`, рендерить `<MobileShell />` вместо `Layout + DesktopSurface + WindowManager + Taskbar`.

**Проверка:** на ширине 390 px появляется мобильная оболочка (пока пустая), на 1280 px — обычный стол. Переключение «Режим интерфейса» в настройках работает. Низ экрана не обрезается в Safari на iPhone.

#### Этап 2. Каркас мобильной оболочки (2–3 дня)
**Файлы (создать):**
- `client/src/core/mobile/MobileShell.tsx` — корневой компонент;
- `client/src/core/mobile/mobileNavStore.ts` — zustand-стор навигации;
- `client/src/core/mobile/MobileHome.tsx` — домашний экран;
- `client/src/core/mobile/MobileAppLibrary.tsx` — все приложения;
- `client/src/core/mobile/MobileAppScreen.tsx` — экран открытого приложения;
- `client/src/core/mobile/MobileSwitcher.tsx` — переключатель;
- `client/src/core/mobile/MobileBottomNav.tsx` — нижняя панель;
- `client/src/core/mobile/MobileTopBar.tsx` — верхняя шапка;
- `client/src/core/mobile/mobile.css` — стили.

**Шаги:**
1. `mobileNavStore.ts`:
   ```ts
   type MobileView = 'home' | 'library' | 'app' | 'switcher' | 'notifications';
   interface MobileNavState {
     view: MobileView;
     activeWindowId: string | null;
     stack: MobileView[];      // для кнопки «назад»
     go(view: MobileView): void;
     openWindow(windowId: string): void;
     back(): void;
   }
   ```
2. `MobileShell.tsx`:
   - сверху `MobileTopBar`, в середине текущий экран по `view`, снизу `MobileBottomNav`;
   - монтирует `DueNotifyWatcher`, `LocalRemindersWatcher`, `ShellSearch` так же, как `Desktop.tsx`;
   - вызывает `restoreFromHistory()` и `registerAllApps()` так же, как `Desktop.tsx`.
3. `MobileHome.tsx`:
   - закреплённые приложения из `USER` `startMenu.pinnedApps` (тот же ключ, что в `StartMenuPanel.tsx`, `START_MENU_SETTING_KEYS.pinnedApps`);
   - если закреплённых нет, показать первые 8 доступных из `AppRegistry.getAvailable()`;
   - сетка `SimpleGrid cols={4}`;
   - ниже виджеты: переиспользуй логику `desktopWidgets.ts` (`DESKTOP_WIDGETS_SETTING_KEY`), но рисуй их списком на всю ширину, без `Rnd`.
4. `MobileAppLibrary.tsx`:
   - `ensureCatalogLoaded()` при открытии;
   - поиск `TextInput`;
   - группы по `startMenuGroup`, названия из `START_MENU_GROUP_LABELS`;
   - нажатие — `launchApp(appId)`, затем `openWindow(windowId)`.
5. `MobileAppScreen.tsx`:
   - берёт активное окно из `useWmStore`;
   - рендерит содержимое так же, как `AppWindowContent` в `WindowManager.tsx` (`CoreApiProvider`, `AppProvider`, `Suspense`, `AppShell`), но без `Rnd`, без заголовка окна;
   - сверху своя шапка: «‹», название (`window.title`), «⋯», «▢».
6. `MobileSwitcher.tsx`: карточки всех окон из `useWmStore` и `useAppManager.running`. Нажатие — открыть, свайп вверх или «×» — закрыть через `getWindowApi(id)?.close()`.
7. `MobileBottomNav.tsx`: 5 кнопок, высота 56 px + `var(--xos-safe-bottom)`, каждая кнопка не меньше 44 px.

**Проверка:**
- На телефоне виден домашний экран с иконками.
- Нажатие на иконку открывает приложение на весь экран.
- «Домой» возвращает на домашний экран, приложение остаётся в «Открытых».
- «Все приложения» показывает группы и поиск.

#### Этап 3. Окна на телефоне без размонтирования (1–2 дня)
**Файлы:** `windowSelectors.ts`, `WindowManager.tsx`, `MobileShell.tsx`, `useWmStore.ts`.

**Шаги:**
1. Сначала сделай N3: свёрнутые окна не размонтируются.
2. В мобильной оболочке все открытые окна держи смонтированными в скрытом контейнере, а видимым делай только `activeWindowId` (`display: none` для остальных).
3. Геометрию окон с телефона **не сохраняй** в `WIN`, иначе на компьютере окна откроются на весь экран или со странными размерами. В `persistWindow.ts` пропускай запись, если режим мобильный. Либо храни мобильное состояние отдельно (`USER` `mobile.lastApp`).
4. При переходе с телефона на компьютер (поворот планшета, изменение ширины) окна должны вернуться к сохранённой десктопной геометрии.

**Проверка:** открой SSH на телефоне, уйди на домашний экран, вернись — сессия жива. RDP и VNC ведут себя как раньше. Открой тот же аккаунт на компьютере — расположение окон не изменилось.

#### Этап 4. Жесты и системная «назад» (1–2 дня)
**Файлы:** создать `client/src/core/mobile/useMobileGestures.ts`, `client/src/core/mobile/useHistoryBack.ts`, `client/src/core/mobile/LongPressMenu.tsx`.

**Шаги:**
1. `useHistoryBack.ts`: при открытии слоя (приложение, меню, лайтбокс, переключатель) вызывай `history.pushState({ xos: layer }, '')`. На `popstate` закрывай верхний слой через `back()` из `mobileNavStore`.
2. `useMobileGestures.ts` на `pointerdown/pointermove/pointerup`:
   - начало у левого края (x < 24 px), движение вправо больше 60 px — `back()`;
   - начало у нижнего края, движение вверх больше 60 px — открыть переключатель.
3. `LongPressMenu.tsx`: если палец держат 500 мс без движения, открыть меню. Использовать для иконок на главном экране и вместо `onContextMenu` у `DesktopSurface.tsx`.

**Проверка:** на Android системная «назад» закрывает приложение XOS и возвращает на домашний экран, а не закрывает браузер. Долгое нажатие на иконку показывает «Открепить».

#### Этап 5. Адаптация приложений (постепенно, 1–2 недели)
**Порядок по пользе на телефоне:** `todo`/заметки → `calendar` → `inccom` → `inbox` → `explorer` → `media-gallery` → `board` → `pkb` → `notifications-center` → `ssh`. Приложения `rdp` и `vnc` не адаптируем: удалённые рабочие столы и VNC пока оставляем как есть.

**Общие шаги для каждого приложения:**
1. Получи режим: `const isMobile = useIsMobileShell();`. Если приложение должно реагировать на ширину **окна**, а не экрана, используй container queries: в `window-breakpoints.css` уже есть `container-name: window` и `data-window-width`.
2. Двухпанельный экран: если `isMobile`, показывай одну панель; храни «текущий уровень» в состоянии; «‹» возвращает.
3. Таблицы: если `isMobile`, передавай в `TableData` проп `breakpoint` (например `breakpoint="sm"`), тогда включится готовый карточный `layout`.
4. Модалки: на телефоне `fullScreen` (`Modal` из Mantine поддерживает `fullScreen`) или bottom sheet.
5. Кнопки действий: не меньше 44 px.

**Отдельно:**
- `media-gallery`: боковую колонку `w={180}` на телефоне прятать в Drawer; сетка 3 колонки.
- `board`: одна колонка, свайп, меню «Переместить».
- `ssh`: панель дополнительных клавиш. Размер терминала пересчитывать через `@xterm/addon-fit` при изменении `visualViewport`.
- `rdp` и `vnc`: не меняем.

**Проверка для каждого приложения:** на ширине 360 px нет горизонтальной прокрутки, все кнопки нажимаются пальцем, можно вернуться назад.

#### Этап 6. PWA, тесты, производительность (2–3 дня)
1. Сделай N2 (сжатие). Кэш Apache не меняем.
2. PWA по разделу 3.5.
3. Playwright: добавь `client/e2e/mobile.spec.ts` и проекты `Pixel 7`, `iPhone 13` в конфиг Playwright. Сценарии: вход → домашний экран → открыть приложение → назад → переключатель → закрыть.
4. Lighthouse Mobile: цель Performance ≥ 80, доступность ≥ 90.
5. Проверка на реальных устройствах: Android Chrome, iPhone Safari, установленное PWA.

#### Этап 7. Документация
1. Создай `docs/mobile/README.md`: режимы, экраны, жесты, как адаптировать новое приложение.
2. Обнови `docs/APP_IDEAS.md`: пункт «Mobile shell app» перенести в описание сделанного, когда будет готово.

### 3.7. Критерии приёмки мобильной версии

- [ ] На ширине ≤ 767 px открывается мобильная оболочка, на широком экране — обычный стол.
- [ ] Домашний экран: закреплённые приложения, виджеты, поиск.
- [ ] Любое приложение открывается на весь экран и закрывается или сворачивается без потери состояния.
- [ ] Переключатель показывает все открытые приложения.
- [ ] Системная кнопка «назад» работает правильно.
- [ ] Нет горизонтальной прокрутки на ширине 360 px.
- [ ] Нижняя панель не перекрывается полосой iPhone и экранной клавиатурой.
- [ ] Раскладка окон на компьютере не ломается после работы с телефона.
- [ ] Все проверки CI зелёные, стартовый бандл в пределах 250 KB gzip.

---

## 4. Рекомендуемый порядок работ

Не трогаем: RDP, VNC и кэширование через Apache.

1. N2 (сжатие) — если сжатие действительно выключено.
2. N3 (свёрнутые окна), без изменения поведения RDP и VNC.
3. N4 (миниатюры) и N5 (фоновые опросы).
4. Остатки A5/N7, N9, N10.
5. Мобильная версия: этапы 1–4, затем адаптация приложений без RDP и VNC, затем PWA.

