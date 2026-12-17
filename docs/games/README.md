# Игры

Окна без роли и без таблиц на сервере. Манифесты в `client/src/apps/<id>/index.ts`, группа меню «Пуск» — `games`. Общая оболочка ретро-FPS — `client/src/features/retro`, Dendy — `client/src/features/dendy`.

Доступ: любой вошедший пользователь. `requiredRole` не задаётся.

## Настольные

| ID | Название | Где логика |
|----|----------|------------|
| `chess` | Шахматы | `client/src/apps/chess` |
| `solitaire` | Косынка | `client/src/apps/solitaire` |
| `minesweeper` | Сапёр | `client/src/apps/minesweeper` |
| `game-2048` | 2048 | `client/src/apps/game-2048` |
| `sudoku` | Судоку | `client/src/apps/sudoku` |
| `memory` | Память | `client/src/apps/memory` |
| `snake` | Змейка | `client/src/apps/snake` |
| `tic-tac-toe` | Крестики-нолики | `client/src/apps/tic-tac-toe` |

Партия живёт в памяти окна. Закрытие окна партию сбрасывает. Сервер о ходе не знает.

## Doom и Quake

| ID | Название | Данные | Движок |
|----|----------|--------|--------|
| `doom` | Doom | `client/static/retro/data/freedoom1.wad` | PrBoom, `static/retro/dwasm` |
| `doom2` | Doom II | `freedoom2.wad` | тот же PrBoom |
| `quake` | Quake | shareware `quake/pak0.pak` | `static/retro/qwasm` |
| `quake2` | Quake II | демо `quake2/pak0.pak` | Yamagi, `static/retro/qwasm2` |

Полных коммерческих WAD и PAK в репозитории нет. Окно само читает файл из `static`, кладёт копию в IndexedDB и поднимает WASM во фрейме. Пока окно не в фокусе, ввод не захватывается. Сворачивание ставит цикл и звук на паузу. Закрытие снимает фрейм.

Кнопка «Клавиши» у этих окон нет: управление — мышь и клавиатура самого движка после клика по картинке.

Лицензии движков и свободных данных: `client/static/retro/NOTICE.txt`.

## Dendy (NES)

Окно `dendy`, название «Dendy (NES)». Эмулятор `jsnes` подключается отдельным чанком, не в стартовом бандле.

ROM в репозиторий не входит. Файл выбирается в Проводнике (`open-picker`, расширения `nes` и `zip`) или двойным щелчком по `.nes`. Байты читаются `GET /api/explorer/download`. Заголовок iNES проверяется до старта. Недавние пути — `localStorage` `xos.dendy.recent`. Раскладка — `xos.dendy.keys`. Слоты и SRAM — IndexedDB `xos-dendy`, ключ равен пути в Проводнике.

Пока окно не в фокусе или открыта панель «Клавиши», кадры и звук стоят. Закрытие останавливает `requestAnimationFrame` и закрывает `AudioContext`.

См. [TZ.md](TZ.md), [API.md](API.md).
