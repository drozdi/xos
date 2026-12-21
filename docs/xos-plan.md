# План оптимизации и новых приложений для XOS (`drozdi/xos`)

Все пути файлов, названия классов, хуков, маршрутов API и пакетов сверены с веткой `master` репозитория [drozdi/xos](https://github.com/drozdi/xos).

## Базовые проверки (запускать до и после каждой задачи)

```bash
# Сервер
cd server && php bin/console doctrine:schema:validate && vendor/bin/phpunit && vendor/bin/phpstan analyse

# Клиент
cd client && npx tsc --noEmit && npm test && npm run build && node scripts/check-bundle-size.mjs
```

---

## Рекомендуемый порядок внедрения

1. **Быстрые победы (1–2 дня):** `A8` (backoff доски) → `A5` (дельта desktop-state) → `A9` (`knip` + PWA) → `A7` (пагинация `AbstractRepository`).
2. **Ощутимый прирост UX и скорости:** `A4` (окна `contentKey` + эффекты `Rnd`) → `A3` (старт `registerApps`) → `A2` (виртуализация `TableData`) → `A1` (VNC через `guacd`).
3. **Календарь и новые приложения:** `A6` (повторы календаря) → `B1` (Центр уведомлений) → `B4` (Закладки и сессии) → `B5` (Медиа-галерея) → `B3` (Трекер времени) → `B2` (Карта инфраструктуры).

---

# Часть A. План по оптимизации (9 задач)

## A1. VNC: перевод с покадрового PNG-поллинга на поток через `guacd` / WebSocket

**Цель:** Убрать схему, где на каждый клик и каждые 2 секунды PHP заново открывает TCP к VNC, проходит RFB handshake и кодирует весь экран в PNG. Переиспользовать уже работающий в проекте стек `guacd` + `rdp-gateway` + `guacamole-common-js` (как в RDP).

**Файлы:**
- `rdp-gateway/index.mjs`
- `server/src/Ops/Controller/VncController.php`
- `server/src/Ops/Service/VncClient.php`
- `client/src/core/api/endpoints/opsApi.ts`
- `client/src/apps/vnc/VncSession.tsx` *(создать)*
- `client/src/apps/vnc/VncApp.tsx`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Бэкенд: выдача одноразового билета).** Открой `server/src/Ops/Controller/VncController.php` и добавь 2 маршрута по образцу RDP-шлюза (`/api/rdp/gateway/ticket`):
  - `POST /api/ops/vnc/{id}/ticket` — проверяет доступ пользователя к `OpsLink` с `kind = 'vnc'`, резолвит IP хоста с проверкой через `PublicHost` / `RDP_DENY_CIDRS` (защита от SSRF), кладёт одноразовый токен в `cache.app` (TTL 60 сек) с payload `{ protocol: 'vnc', host, port, password, resolved_ip, user_id, connection_id, node: { host: RDP_GUACD_HOST, port: 4822 } }` и возвращает `{ ticket, gateway_url: RDP_GATEWAY_PUBLIC_URL }`.
  - `POST /api/ops/vnc/gateway/redeem` — проверяет заголовок `X-Gateway-Secret === RDP_GATEWAY_SECRET`, забирает и сразу удаляет билет из кэша и отдаёт JSON с параметрами подключения.
- [ ] **Шаг 2 (Шлюз `rdp-gateway`).** Открой `rdp-gateway/index.mjs` (функция `open()`, строки 86–134):
  - Добавь поддержку query-параметра `?kind=vnc` (по умолчанию `rdp`): при `kind=vnc` ходи на `${api}/api/ops/vnc/gateway/redeem`.
  - В `connectInstruction(elements, argNames, creds)` для протокола `vnc` передавай `hostname`, `port`, `password` (без RDP-полей `username`/`domain`/`security`) и пробрасывай `select,3.vnc;`.
- [ ] **Шаг 3 (Клиентский API).** В `client/src/core/api/endpoints/opsApi.ts` добавь метод:
  ```ts
  vncTicket: async (id: number) => {
    const { data } = await apiClient.post(`/api/ops/vnc/${id}/ticket`);
    return z.object({ ticket: z.string(), gateway_url: z.string().nullable() }).parse(data);
  }
  ```
- [ ] **Шаг 4 (Клиентская сессия).** Создай `client/src/apps/vnc/VncSession.tsx` по образцу `client/src/apps/rdp/RdpSession.tsx`:
  - Вызови `opsApi.vncTicket(link.id)`.
  - Сделай **динамический** импорт `const Guacamole = (await import('guacamole-common-js')).default;` (чтобы не сломать 250 КБ startup-бюджет).
  - Подключи `new Guacamole.WebSocketTunnel(\`${gateway_url}?kind=vnc&ticket=${encodeURIComponent(ticket)}\`)`, повесь `Guacamole.Mouse` и `Guacamole.Keyboard`, в cleanup `useEffect` вызови `client?.disconnect()` и `keyboard.reset()`.
- [ ] **Шаг 5 (Fallback в `VncApp.tsx`).** В `client/src/apps/vnc/VncApp.tsx`:
  - Если `gateway_url` не `null`, рендери `<VncSession link={link} />`.
  - Если `gateway_url === null` (обычный PHP-хостинг без Docker), оставь текущий `<Screen link={link} />`, но в `setInterval` вызывай `requestFrame({})` только при `!frame.isPending`.

**Критерии проверки:**
- [ ] Поднят `docker compose up -d`, открыто приложение `vnc`.
- [ ] В DevTools → Network → WS видна одна WebSocket-сессия, а `POST /api/ops/vnc/{id}/frame` исчезли.
- [ ] `cd client && node scripts/check-bundle-size.mjs` проходит без ошибок.

---

## A2. Виртуализация длинных таблиц в `TableData.tsx` через `react-window`

**Цель:** Убрать рендер всех строк таблицы сразу (`nodes.map(...)`) и подключить уже установленный `react-window` (`^2.5.6`).

**Файлы:**
- `client/src/components/table/type.ts`
- `client/src/components/table/DataTable.tsx`
- `client/src/components/table/TableData.tsx`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Пропсы).** В `client/src/components/table/type.ts` добавь в `TableDataProps` и `DataTableProps` опциональные поля `virtualized?: boolean` (по умолчанию `false`) и `rowHeight?: number` (по умолчанию `40`). В `DataTable.tsx` пробрось их в `<TableData>`.
- [ ] **Шаг 2 (Условие включения).** В `TableData.tsx` включай виртуализацию только для длинных плоских таблиц:
  ```ts
  const useVirtual = Boolean(virtualized && !groupKeys?.length && nodes.length > 50);
  ```
- [ ] **Шаг 3 (Высота контейнера).** На обёртку списка вокруг `<Loading>` (строка ~915) повесь `useElementSize()` из `@mantine/hooks`, чтобы получить реальную высоту области списка.
- [ ] **Шаг 4 (Рендер через `react-window`).** При `useVirtual === true`:
  - Отрендери sticky-шапку колонок (`display: flex` с теми же ширинами из `columnWidths`).
  - Тело таблицы замени на компонент `List` из `react-window` v2 (`rowCount={nodes.length}`, `rowHeight={rowHeight}`, `overscanCount={8}` — проверь точный экспорт в `node_modules/react-window/dist/index.d.ts`, т.к. в v2 API отличается от v1 `FixedSizeList`).
  - Внутри виртуальной строки рендери те же `TableBodyCellSlot<T>` в flex-строке с `style` из `react-window`.
- [ ] **Шаг 5 (Включение в тяжёлых каталогах).** Включи `virtualized` в `main-audit`, `device-devices`, `iblock-elements`.

**Критерии проверки:**
- [ ] На каталоге со 100+ строками (или тестовом массиве 2000 строк с `withPagination={false}`) в DOM одновременно находится ~20–30 строк.
- [ ] `cd client && npm test` (включая `client/src/components/table/__test__`) проходит.

---

## A3. Облегчение старта каталога приложений (`registerApps.ts` / `Desktop.tsx`)

**Цель:** Убрать одновременную загрузку всех ~125 `apps/*/index.ts` при входе на рабочий стол, чтобы открытые окна появлялись сразу, а каталог догружался в фоне.

**Файлы:**
- `client/src/core/desktop/Desktop.tsx`
- `client/src/core/appManager/registerApps.ts`
- `client/src/core/taskbar/StartMenu.tsx`
- `client/vite.config.ts` *(опционально)*

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Порядок старта в `Desktop.tsx`).** В `client/src/core/desktop/Desktop.tsx` (строки 59–66) поменяй порядок:
  - Сначала вызови `await restoreFromHistory()` (`launchApp()` внутри `useAppManager.ts` уже умеет точечно вызывать `loadAppManifest(appId)` только для нужных окон).
  - `registerAllApps()` запускай в фоне через `requestIdleCallback` (с fallback `setTimeout(..., 300)`).
- [ ] **Шаг 2 (Батчевая загрузка и `ensureCatalogLoaded`).** В `client/src/core/appManager/registerApps.ts`:
  - Замени один общий `Promise.all` на 125 динамических импортов на батчевую загрузку по 12–16 чанков за раз.
  - Экспортируй `ensureCatalogLoaded()` и вызывай её в `StartMenu.tsx` (при открытии «Пуска») и `ShellSearch.tsx` (`Ctrl+K`), если каталог ещё не догрузился.
- [ ] **Шаг 3 (Опционально: один ленивый чанк манифестов).** В `client/vite.config.ts` (`rollupOptions.output.manualChunks`) сложи только `apps/*/index.ts` (без `*App.tsx`, которые за `React.lazy`) в один чанк `app-manifests`, чтобы вместо 125 HTTP-запросов уходил 1 запрос.

**Критерии проверки:**
- [ ] В DevTools → Network (Disable cache → F5) до открытия «Пуска» грузятся только манифесты открытых окон.
- [ ] `cd client && npm run build && node scripts/check-bundle-size.mjs` проходит.

---

## A4. `Window.tsx` и `WindowManager.tsx`: убрать remount по `contentKey` и лишние эффекты `Rnd`

**Цель:** Перестать пересоздавать рамку окна при обновлении контента, не терять локальные настройки окон и убрать лишние перерисовки от виджетов.

**Файлы:**
- `client/src/core/windowManager/Window.tsx`
- `client/src/core/windowManager/WindowManager.tsx`
- `client/src/core/context/AppContext.tsx`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Убрать `key={rndKey}` с `<Rnd>`).** В `Window.tsx` (строки 557 и 617) удали `const rndKey = ...` и убери `key={rndKey}` с `<Rnd>`.
- [ ] **Шаг 2 (Не терять prefs при `contentKey`).** В `WindowManager.tsx` (строка 103) оставь смену `key={content.contentKey}` только для реального сброса `WindowErrorBoundary` после падения. Для мягкого обновления данных передавай `refreshTick: content.contentKey` через `AppContext` или используй `queryClient.invalidateQueries()`, а prefs приложений храни в `userData` или в zustand-сторе по `instanceKey`.
- [ ] **Шаг 3 (Свести 3 `useEffect` в 1).** В `Window.tsx` (строки 218–326) объедини 3 перекрывающихся эффекта (`updateSize`/`updatePosition`/`emitWindowResize`) в один эффект с `lastSyncedRef` (`{ x, y, width, height }`), вызывая методы `Rnd` и `emitWindowResize` только при реальном изменении чисел.
- [ ] **Шаг 4 (Убрать `MutationObserver` у виджетов).** В `Window.tsx` (строки 239–277) удали `MutationObserver` с `{ childList: true, subtree: true }` (который срабатывает на каждый тик часов) и оставь только `ResizeObserver`.

**Критерии проверки:**
- [ ] В React DevTools Profiler с открытым `widget-clock` и 3–4 окнами `WindowComponent` не перерисовывается каждую секунду.
- [ ] Drag, resize, maximize, snap и переключение мобильного/десктопного брейкпоинта работают без скачков.

---

## A5. `desktopStatePersister.ts` и `useAppManager.ts`: дельта `PATCH` и отказ от `flush()` на каждый close

**Цель:** Перестать отправлять весь `PUT /api/desktop-state` целиком на каждое закрытие окна.

**Файлы:**
- `server/src/App/Controller/ApiDesktopStateController.php`
- `server/src/App/Service/DesktopStateService.php`
- `client/src/core/api/endpoints/desktopState.ts`
- `client/src/core/settings/desktopStatePersister.ts`
- `client/src/core/appManager/useAppManager.ts`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Бэкенд: `PATCH /api/desktop-state`).** В `ApiDesktopStateController.php` рядом с `PUT ''` добавь `#[Route('', name: 'patch', methods: ['PATCH'])]`, принимающий `{ set?: { USER?, APP?, WIN? }, remove?: { USER?, APP?, WIN? } }`. В `DesktopStateService` добавь `patch(User $user, array $delta)` — применяет только изменённые/удалённые ключи. Старый `PUT` оставь для совместимости и `pagehide`.
- [ ] **Шаг 2 (Клиентский API).** В `client/src/core/api/endpoints/desktopState.ts` добавь `patch(delta)` → `apiClient.patch('/api/desktop-state', delta)`.
- [ ] **Шаг 3 (Трекинг изменений).** В `desktopStatePersister.ts` добавь `dirtySet` и `dirtyRemove` (`Map<SettingCategory, Set<string>>`), отмечай изменённые/удалённые ключи и в `flush()` отправляй `desktopStateApi.patch(delta)` вместо полного `save()`.
- [ ] **Шаг 4 (Убрать немедленный `flush()` при закрытии окна).** В `client/src/core/appManager/useAppManager.ts` (строки 93–101) удали `await getDesktopStatePersister().flush();`, оставь только `getDesktopStatePersister().schedule();` (дебаунс 2.5с объединит закрытия, а при раннем закрытии вкладки сработает `flushOnPageHide()` из `Desktop.tsx`, строка 33).

**Критерии проверки:**
- [ ] Быстрое закрытие 5 окон подряд отправляет 1 компактный `PATCH /api/desktop-state` вместо 5 полных `PUT`.
- [ ] После F5 закрытые окна не появляются снова.

---

## A6. Календарь: хранение серий повторов (`rrule`) вместо десятков отдельных событий

**Цель:** Хранить повторяющееся событие одной строкой в `calendar_event` и разворачивать вхождения на клиенте через уже настроенный шим `client/src/shims/rrule.ts`.

**Файлы:**
- `server/src/Calendar/Entity/CalendarEvent.php`
- `server/migrations/` *(новая миграция)*
- `server/src/Calendar/Service/CalendarManager.php` и `CalendarEventRepository.php`
- `server/src/Calendar/Controller/CalendarController.php`
- `client/src/core/api/endpoints/calendarApi.ts`
- `client/src/features/calendar/mappers.ts` и форма события в `client/src/features/calendar/components/`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Сущность и миграция).** В `CalendarEvent.php` добавь 3 поля:
  - `rrule` (`?string`, `length: 255`, nullable — RFC 5545, например `FREQ=WEEKLY;BYDAY=MO,WE,FR`),
  - `recurrenceUntil` (`?\DateTimeInterface`, `recurrence_until`, nullable, с индексом),
  - `exdates` (`?array`, `Types::JSON`, nullable — даты удалённых одиночных вхождений).
  - Выполни `php bin/console make:migration && php bin/console doctrine:migrations:migrate`.
- [ ] **Шаг 2 (Выборка в API).** В `CalendarEventRepository` для `POST /api/calendar/events/query` выбирай обычные события как раньше, а повторяющиеся (`rrule IS NOT NULL`) по условию `start_at <= :end AND (recurrence_until IS NULL OR recurrence_until >= :start)`. Добавь 3 поля в DTO.
- [ ] **Шаг 3 (Разворачивание на клиенте).** В `calendarApi.ts` добавь `rrule`, `recurrence_until`, `exdates` в `calendarEventSchema` и `CalendarEventWritePayload`. В `mappers.ts` напиши `expandRecurringEvent(event, rangeStart, rangeEnd)`: вызывай `rrulestr(event.rrule, { dtstart: new Date(event.start_at) }).between(rangeStart, rangeEnd, true)` (импорт из `'rrule'`), выкидывай `exdates`, формируй элементы с `uid: \`own-${event.id}-${isoDate}\``.
- [ ] **Шаг 4 (UI формы).** В модалке события добавь Select «Повтор» (нет / день / неделя / месяц / год) и поле «Повторять до». При удалении одного повтора добавляй дату в `exdates` через `PUT /api/calendar/events/{id}`.

**Критерии проверки:**
- [ ] Ежедневное событие без даты окончания занимает ровно 1 строку в таблице `calendar_event`.
- [ ] При листании календаря вперёд на месяцы событие отображается каждый день.

---

## A7. `AbstractRepository.php`: унификация пагинации (`page`/`size`)

**Цель:** Убрать ловушку в `AbstractRepository.php` (строки 116–119), где `$offset = 1` работает как номер страницы и даёт отрицательный SQL `OFFSET` при `$offset = 0`, и унифицировать всё через `server/src/App/Http/PageQuery.php`.

**Файлы:**
- `server/src/AbstractRepository.php`
- Контроллеры/менеджеры, вызывающие `findFilter()` / `getQueryBuilder()`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Найти все вызовы).** Выполни `rg -n "findFilter\(|getQueryBuilder\(" server/src` и выпиши места с 4-м аргументом.
- [ ] **Шаг 2 (Безопасный метод в `AbstractRepository.php`).**
  - Добавь `const MAX_LIMIT = 200;`.
  - В `getQueryBuilder()` зажимай `$limit` до `MAX_LIMIT` и считай смещение через `max(0, $limit * (max(1, $offset) - 1))`.
  - Добавь `findPage(array $filters = [], array $sort = [], int $page = 1, int $size = 50, string $n = 'en'): array` и `getPageQueryBuilder(...)` с clamp `$page >= 1`, `$size` в `1..200`, `setFirstResult(($page - 1) * $size)`. Пометь `findFilter` как `@deprecated`.
- [ ] **Шаг 3 (Перевод контроллеров).** В найденных контроллерах замени ручное чтение параметров на `$pq = PageQuery::fromRequest($request);` и вызов `$repo->findPage(..., $pq['page'], $pq['size'])`.

**Критерии проверки:**
- [ ] Юнит-тест в `server/tests/` проверяет `findPage` (page 1/2, `size=5000` → 200) и старый `getQueryBuilder(..., 20, 0)` (без отрицательного offset).
- [ ] `cd server && vendor/bin/phpunit && vendor/bin/phpstan analyse` проходят.

---

## A8. Доска (`Board`): backoff для fallback-поллинга и пауза при скрытой вкладке

**Цель:** Убрать жёсткий опрос `GET /api/board/boards/{id}/changes` каждые 5 секунд без Mercure, когда на доске ничего не меняется или вкладка неактивна.

**Файлы:**
- `client/src/features/board/hooks/useBoardChangesPolling.ts`
- `client/src/features/board/hooks/useBoardRealtime.ts`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Видимость вкладки).** В `useBoardChangesPolling.ts` добавь state `isVisible` с подпиской на `document.addEventListener('visibilitychange', ...)`. При `!isVisible` ставь `refetchInterval: false`; при возврате на вкладку сразу делай `queryClient.invalidateQueries({ queryKey: queryKeys.board.changes(boardId) })` и сбрасывай шаг на `0`.
- [ ] **Шаг 2 (Экспоненциальный backoff).** Замени `POLL_MS = 5000` на `const BACKOFF_MS = [5_000, 10_000, 20_000, 30_000];` и `const [step, setStep] = useState(0);`. В `useEffect` на `changesQuery.data`: при `data.has_changes === true` → `setStep(0)`, при `false` → `setStep((s) => Math.min(s + 1, BACKOFF_MS.length - 1))`. Передай `refetchInterval: isVisible ? BACKOFF_MS[step] : false`.
- [ ] **Шаг 3 (Backoff для SSE).** В `useBoardRealtime.ts` в цикле переподключения SSE замени `setTimeout(r, 3000)` на `Math.min(30_000, 3000 * 2 ** attempt)` (сброс `attempt = 0` при успешном событии).

**Критерии проверки:**
- [ ] Без Mercure за минуту простоя интервал `/changes` вырастает `5s → 10s → 20s → 30s`.
- [ ] При переключении вкладки запросы останавливаются; при возврате сразу уходит 1 запрос и интервал сбрасывается на `5s`.

---

## A9. Бандл и зависимости: `vite-plugin-pwa` и чистка через `knip`

**Цель:** Удалить неиспользуемые пакеты (`react-icons` и найденное `knip`) и подключить либо удалить `vite-plugin-pwa`.

**Файлы:**
- `client/vite.config.ts`
- `client/package.json`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (`knip`).** Запусти `cd client && npm run knip`. Проверь `rg "from 'react-icons" client/src` — если 0 совпадений, удали `npm uninstall react-icons`. Удали лишние экспорты/файлы из отчёта `knip`.
- [ ] **Шаг 2 (`vite-plugin-pwa`).**
  - **Если PWA нужен:** подключи `VitePWA(...)` в `client/vite.config.ts` с обязательными правилами:
    ```ts
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
        runtimeCaching: [{ urlPattern: /^\/api\//, handler: 'NetworkOnly' }],
      },
      manifest: { name: 'XOS', short_name: 'XOS', display: 'standalone', start_url: '/' },
    })
    ```
  - **Если PWA не нужен:** `npm uninstall vite-plugin-pwa`.
- [ ] **Шаг 3 (Анализ бандла).** Запусти `cd client && npm run build && node scripts/check-bundle-size.mjs && npm run analyze` и проверь `client/public/stats.html`.

**Критерии проверки:**
- [ ] `npm run knip`, `npx tsc --noEmit`, `npm test`, `check-bundle-size.mjs` зелёные.
- [ ] Если включён PWA: Service Worker зарегистрирован, а `/api/*` идут по `NetworkOnly`.

---

# Часть B. Пошаговые спецификации 5 новых приложений

> **Общая памятка по регистрации любого нового приложения в XOS:**
> 1. Создай папку `client/src/apps/<app-id>/` с `index.ts` (манифест `AppManifest` + `React.lazy(() => import('./...App'))`) и `<Name>App.tsx`. `registerApps.ts` найдёт её автоматически через `import.meta.glob('../../apps/*/index.ts')`.
> 2. Иконку добавь в `client/src/apps/shared/AppIcons.tsx` (лёгкий inline `<svg>`).
> 3. Если нужен свой защищённый бэкенд-модуль (`ROLE_<MODULE>`), добавь его в `server/src/App/Security/ProtectedAppModules.php` и `client/src/core/auth/protectedApps.ts`, создай `server/src/<Module>/setting.json` и выполни `php bin/console main:claimant:sync`. Все 5 MVP ниже работают поверх существующих API и `/api/user-data`.

---

## B1. Центр уведомлений (`notifications-center`)

**Цель:** Полноценное окно-лента поверх существующего `NotificationCenterButton.tsx`, собирающее события из `DueNotifyWatcher` (Todo, Board, Inbox), **напоминаний Календаря** и локальных напоминаний, с поиском, фильтрами, snooze и настройками источников.

**Файлы:**
- `client/src/core/notifications/shellNotificationsStore.ts`
- `client/src/core/notifications/DueNotifyWatcher.tsx`
- `client/src/core/notifications/NotificationCenterButton.tsx`
- `client/src/apps/notifications-center/index.ts` *(создать)*
- `client/src/apps/notifications-center/NotificationsCenterApp.tsx` *(создать)*
- `client/src/apps/shared/AppIcons.tsx`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Стор уведомлений).** В `shellNotificationsStore.ts`:
  - Добавь `'calendar_reminder'` в `ShellNotificationKind`.
  - В `ShellNotification` добавь `snoozedUntil?: string | null` и `dueAt?: string | null`.
  - Увеличь `MAX_ITEMS` с `50` до `200`.
  - Добавь экшены `remove(id)`, `snooze(id, minutes)` (ставит `snoozedUntil` и `read = true`) и `markKindRead(kind)`.
- [ ] **Шаг 2 (Подключить Календарь).** В `DueNotifyWatcher.tsx`:
  - Импортируй `calendarApi` (`@/core/api/endpoints/calendarApi`) и `canUseCalendar` (`@/features/calendar/calendarAccess`).
  - Добавь `useQuery` для `calendarApi.queryEvents({ start, end })` с `enabled: canUseCalendar()` и `refetchInterval: POLL_MS`.
  - Для событий, до `start_at` которых от `-15` до `+30` минут, пушь уведомление с `kind: 'calendar_reminder'`, `dedupeKey: \`cal:${event.id}:${event.start_at}\``, `launch: { appId: 'calendar', instanceKey: 'default', props: { date: event.start_at } }`.
  - Читай включённые источники из `userData.getOptional('notifications.prefs')`.
- [ ] **Шаг 3 (Манифест).** Создай `client/src/apps/notifications-center/index.ts` (`id: 'notifications-center'`, `name: 'Центр уведомлений'`, `defaultSize: { width: 760, height: 560 }`, `startMenuGroup: 'tools'`, `singleInstance: true`).
- [ ] **Шаг 4 (UI окна).** В `NotificationsCenterApp.tsx`:
  - Верхняя панель: поиск (`TextInput`), `SegmentedControl` («Все / Непрочитанные / Отложенные»), кнопки «Прочитать все» и «Настройки» (модалка с `Switch` по источникам → `userData.upsert({ code: 'notifications.prefs', value })`).
  - Левая колонка: фильтры по источникам с бейджами непрочитанных (Все, Todo, Board, Inbox, Календарь, Напоминания).
  - Правая колонка: лента с группировкой по дням («Сегодня / Вчера / Ранее») и кнопками «Открыть» (`markRead` + `launchApp`), «Отложить» (15 мин / 1 час / завтра), «Удалить».
- [ ] **Шаг 5 (Кнопка в таскбаре).** В `NotificationCenterButton.tsx` добавь в шапку поповера кнопку «Открыть центр» → `launchApp('notifications-center')`.

**Критерии проверки:**
- [ ] События из Календаря, Todo/Board и Inbox появляются в своих фильтрах.
- [ ] Клик открывает нужное приложение и помечает запись прочитанной; snooze переносит запись в «Отложенные».

---

## B2. Интерактивная карта инфраструктуры на `cytoscape` (`infra-map`)

**Цель:** Визуальный граф серверов, Docker-контейнеров, SSH/RDP/VNC и туннелей на уже установленных `cytoscape` + `react-cytoscapejs` (как в PKB `GraphView.tsx`) с запуском сессий по клику.

**Файлы:**
- `client/src/features/infra-map/buildInfraGraph.ts` *(создать)*
- `client/src/features/infra-map/infraGraphStyles.ts` *(создать)*
- `client/src/apps/infra-map/index.ts` *(создать)*
- `client/src/apps/infra-map/InfraMapApp.tsx` *(создать)*
- `client/src/apps/ssh/SshApp.tsx`
- `client/src/apps/vnc/VncApp.tsx`
- `client/src/apps/shared/AppIcons.tsx`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Запуск по ID в `SshApp.tsx` и `VncApp.tsx`).** По образцу `client/src/apps/rdp/RdpApp.tsx` (строки 112–116) читай `props?.connectionId` в `SshApp.tsx` и `props?.linkId` в `VncApp.tsx` через `useAppContext()`, чтобы сразу открывать нужное подключение.
- [ ] **Шаг 2 (Сборка графа).** В `buildInfraGraph.ts` (с проверкой прав доступа) загрузи `sshApi.list()`, `rdpApi.list()`, `opsApi.list('docker')`, `opsApi.list('vnc')`, `opsApi.list('tunnel')`, `opsApi.list('db')`:
  - Группируй узлы по нормализованному `host` (родительский compound-узел `host:<ip>`), сервисы привяжи через `parent`.
  - Туннели рисуй направленными рёбрами от SSH-бастиона к целевому хосту.
  - Контейнеры (`opsApi.containers(dockerId)`) подгружай по кнопке «Раскрыть контейнеры» на узле Docker.
  - Сохранённые позиции и ручные связи храни в `userData` (`code: 'infra-map.layout'`).
- [ ] **Шаг 3 (Стили и тёмная тема).** В `infraGraphStyles.ts` повтори паттерн `readDocumentColorScheme` / `subscribeDocumentColorScheme` из `client/src/features/pkb/components/GraphView.tsx`. Задай цвета по `kind` (`host`, `ssh`, `rdp`, `vnc`, `docker`, `container` `running`/`exited`, `db`).
- [ ] **Шаг 4 (UI окна).** В `InfraMapApp.tsx`:
  - Верхняя панель: выбор раскладки (`cose`, `breadthfirst`, `grid`, `preset`), фильтры по типам, поиск с `cy.fit(node)`, кнопки «Обновить», «Сохранить раскладку», zoom.
  - Центр: `<CytoscapeComponent />` (клик — выбрать в инспекторе, двойной клик — открыть приложение).
  - Справа: инспектор узла с кнопками `launchApp('ssh' | 'rdp' | 'vnc' | 'docker', { props: ... })`.
- [ ] **Шаг 5 (Манифест).** Создай `client/src/apps/infra-map/index.ts` (`id: 'infra-map'`, `name: 'Карта инфраструктуры'`, `startMenuGroup: 'system'`, `defaultSize: { width: 1080, height: 700 }`, `singleInstance: true`).

**Критерии проверки:**
- [ ] Подключения с одинаковым `host` сгруппированы в один хост-контейнер, туннели рисуются стрелками.
- [ ] Клик «Открыть SSH/RDP/VNC» запускает нужную сессию; раскладка сохраняется; `check-bundle-size.mjs` проходит.

---

## B3. Трекер времени / Помодоро (`time-tracker`) с Todo, Habits и IncCom

**Цель:** Помодоро-таймер и секундомер с привязкой к задачам Todo, автоотметкой привычки в Habits и биллингом часов в IncCom.

**Файлы:**
- `client/src/features/time-tracker/timeTrackerStore.ts` *(создать)*
- `client/src/features/time-tracker/timeTrackerStorage.ts` *(создать)*
- `client/src/apps/time-tracker/index.ts` *(создать)*
- `client/src/apps/time-tracker/TimeTrackerApp.tsx` *(создать)*
- `client/src/apps/shared/AppIcons.tsx`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Стойкий стор таймера).** Создай `timeTrackerStore.ts` на `zustand` + `persist` (`name: 'xos-time-tracker-active'`). Храни временные метки (`mode`, `phase`, `startedAt`, `pausedElapsedMs`, `durationMs`, `todoListId`, `todoItemId`, `todoLabel`, `projectTag`, `hourlyRate`), а не тикающие секунды — чтобы таймер не сбивался при закрытии окна.
- [ ] **Шаг 2 (Хранилище сессий).** В `timeTrackerStorage.ts` сохраняй завершённые сессии в `/api/user-data` помесячно (`code: \`time-tracker.sessions.${YYYY-MM}\``). Поля: `{ id, startedAt, endedAt, durationSec, mode, todoListId?, todoItemId?, todoLabel?, projectTag, hourlyRate?, inccomTransactionId? }`.
- [ ] **Шаг 3 (Связка с Todo).** Подгружай списки через `todoApi.lists()` (`/api/todo/lists`), дай выбрать задачу перед стартом и показать кнопку «Отметить задачу выполненной» после завершения сессии.
- [ ] **Шаг 4 (Связка с Habits).** Посмотри формат хранения в `client/src/apps/habits/HabitsApp.tsx` (через `userData`). В настройках трекера дай выбрать привычку и дневную цель в минутах; при достижении цели автоматически отмечай привычку на сегодня и показывай тост.
- [ ] **Шаг 5 (Связка с IncCom).** При `canUseIncCom()` и заданной `hourlyRate` во вкладке «Отчёт / Биллинг» группируй неоплаченные сессии по `projectTag`, считай сумму и по кнопке «Провести доход в IncCom» (после выбора счёта/категории) отправляй `POST /api/IncCom/transactions` (`server/src/IncCom/Controller/TransactionsController.php`, строка 264). Вернувшийся `id` записывай в `inccomTransactionId` этих сессий.
- [ ] **Шаг 6 (UI окна).** В `TimeTrackerApp.tsx` сделай 3 вкладки: **Таймер** (`RingProgress`, выбор режима/задачи/проекта, сигнал через Web Audio API), **Журнал** (список, ручное добавление, правка/удаление), **Аналитика** (график по дням/проектам на `recharts` + биллинг).
- [ ] **Шаг 7 (Манифест).** Создай `client/src/apps/time-tracker/index.ts` (`id: 'time-tracker'`, `name: 'Трекер времени'`, `startMenuGroup: 'tools'`, `defaultSize: { width: 780, height: 580 }`, `singleInstance: true`).

**Критерии проверки:**
- [ ] 1-минутный Помодоро корректно завершается даже если закрыть окно на время отсчёта.
- [ ] Сессия сохраняется после F5; проведение в IncCom создаёт транзакцию и помечает сессию оплаченной.

---

## B4. Менеджер закладок и сохранённых сессий (`browser-bookmarks`) для `browser-proxy`

**Цель:** Папки/теги закладок, динамическая «Новая вкладка» и сохранение/восстановление наборов открытых окон браузера поверх `/api/browser/proxy`.

**Файлы:**
- `client/src/features/browser/bookmarksStore.ts` *(создать)*
- `client/src/apps/browser/BrowserApp.tsx`
- `client/src/apps/browser/BrowserNewTab.tsx`
- `client/src/apps/browser-bookmarks/index.ts` *(создать)*
- `client/src/apps/browser-bookmarks/BrowserBookmarksApp.tsx` *(создать)*
- `client/src/apps/shared/AppIcons.tsx`

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Хранилище).** В `bookmarksStore.ts` опиши `zod`-схемы (`BookmarkFolder`, `BrowserBookmark` с `pinned` и `tags`, `BrowserSession` с `urls`) и хук `useBrowserBookmarks()` поверх `userData` (`'browser.bookmarks'` и `'browser.sessions'`).
- [ ] **Шаг 2 (Доработка `BrowserApp.tsx`).**
  - Читай `props?.url` из `useAppContext()` и при монтировании сразу вызывай `navigate(String(props.url))`.
  - При каждом переходе обновляй `useWmStore.getState().updateWindow(windowId, { props: { ...props, url: pageUrl } })`.
  - В адресную строку добавь кнопку-звёздочку (`IconStar` / `IconStarFilled`) для добавления/удаления текущего URL в закладки.
- [ ] **Шаг 3 (Динамическая «Новая вкладка»).** В `BrowserNewTab.tsx` показывай закреплённые (`pinned === true`) закладки пользователя (с fallback на текущие `QUICK_LINKS`) и кнопку «Все закладки» → `launchApp('browser-bookmarks')`.
- [ ] **Шаг 4 (UI менеджера).** В `BrowserBookmarksApp.tsx` сделай 2 вкладки:
  - **Закладки:** слева дерево папок (CRUD), справа поиск, добавление, импорт/экспорт JSON; клик открывает `launchApp('browser', { instanceKey: crypto.randomUUID(), props: { url: bookmark.url } })`.
  - **Сессии:** кнопка «Сохранить открытые окна» собирает `Object.values(useWmStore.getState().windows).filter((w) => w.appId === 'browser' && w.props?.url)`; «Открыть сессию» запускает окна (лимит до 8 окон).
- [ ] **Шаг 5 (Манифест).** Создай `client/src/apps/browser-bookmarks/index.ts` (`id: 'browser-bookmarks'`, `name: 'Закладки'`, `startMenuGroup: 'tools'`, `defaultSize: { width: 820, height: 560 }`, `singleInstance: true`).

**Критерии проверки:**
- [ ] Закреплённая закладка появляется на «Новой вкладке» браузера.
- [ ] Сохранённая сессия из 2+ окон браузера восстанавливает все окна с их URL через `/api/browser/proxy`.

---

## B5. Медиа-галерея / просмотрщик альбомов (`media-gallery`) поверх Explorer и Яндекс.Диска

**Цель:** Фото/видео-галерея по всем дискам Проводника (`home://`, общие диски, Яндекс.Диск `yandex_disk`) с ленивыми миниатюрами, лайтбоксом, слайд-шоу и открытием в готовых `explorer-image-viewer` / `explorer-video-player`.

> **Важно:** `id: 'galleries'` уже занят приложением IBlock (`client/src/apps/galleries/index.ts`). Новое приложение должно иметь **`id: 'media-gallery'`**.

**Файлы:**
- `client/src/features/media-gallery/mediaGalleryUtils.ts` *(создать)*
- `client/src/apps/media-gallery/index.ts` *(создать)*
- `client/src/apps/media-gallery/MediaGalleryApp.tsx` *(создать)*
- `client/src/apps/media-gallery/MediaThumb.tsx` *(создать)*
- `client/src/apps/media-gallery/MediaLightbox.tsx` *(создать)*
- `client/src/apps/shared/AppIcons.tsx`
- *(Опционально для ускорения превью)* `server/src/Explorer/Controller/ExplorerController.php` (`GET /api/explorer/thumb?path=...&w=320`)

**Пошаговая инструкция:**
- [ ] **Шаг 1 (Утилиты и альбомы).** В `mediaGalleryUtils.ts` задай `IMAGE_EXTS` и `VIDEO_EXTS`, хранение закреплённых папок-альбомов в `userData` (`'media-gallery.albums'`). Для дисков и папок используй готовые `fetchExplorerConfig()` и `fetchExplorerList(path)` из `client/src/features/explorer/explorerApi.ts`.
- [ ] **Шаг 2 (Ленивые миниатюры).** В `MediaThumb.tsx` оберни карточку в `IntersectionObserver` (`rootMargin: '200px'`) и вызывай готовый `useExplorerMediaUrl(entry.path)` (`client/src/features/explorer/useExplorerMediaUrl.ts`) только когда карточка вошла в экран. Для видео рендери постер-заглушку с иконкой Play, не скачивая ролик целиком.
- [ ] **Шаг 3 (Лайтбокс и слайд-шоу).** В `MediaLightbox.tsx`:
  - Фото через `useExplorerMediaUrl`, видео через `<video controls autoPlay />`.
  - Клавиатура: `ArrowLeft` / `ArrowRight` — листание, `Escape` — закрыть, `Space` — слайд-шоу (4 сек).
  - Кнопки: «Открыть в просмотрщике» → `openVfsPathWithApp(isVideo ? 'explorer-video-player' : 'explorer-image-viewer', activeEntry.path)` (`client/src/features/explorer/openWithRegistry.ts`) и «Скачать» → `getExplorerDownloadUrl(activeEntry.path)`.
- [ ] **Шаг 4 (Основной экран).** В `MediaGalleryApp.tsx`:
  - Слева: закреплённые «Альбомы» + все «Диски» из `fetchExplorerConfig()` (включая Яндекс.Диск).
  - Сверху: фильтр «Все / Фото / Видео», сортировка, размер плитки (S / M / L), кнопка «Слайд-шоу».
  - Центр: хлебные крошки, подпапки и сетка `<MediaThumb />`.
- [ ] **Шаг 5 (Манифест).** Создай `client/src/apps/media-gallery/index.ts` (`id: 'media-gallery'`, `name: 'Медиа-галерея'`, `wmGroup: 'explorer'`, `startMenuGroup: 'tools'`, `requiredRole: 'explorer'`, `canAccess: canReadExplorer`, `defaultSize: { width: 1020, height: 680 }`, `singleInstance: false`).

**Критерии проверки:**
- [ ] В папке с 30+ фото на `home://` и Яндекс.Диске нижние миниатюры не качаются до прокрутки.
- [ ] Лайтбокс листается стрелками, «Открыть в просмотрщике» запускает `explorer-image-viewer` / `explorer-video-player`.
- [ ] Закреплённый альбом переживает F5; старое приложение `galleries` работает без конфликтов.
