# Руководство разработчика (developer guide)

Модуль мониторинга доступности сервисов — задание №27, ПМ.01.
Веб без фреймворков и серверной части; тестовый контур — локальный.

## 1. Требования и быстрый старт

- Node.js **20+** (используются `node:test`, `fetch`, ES-модули),
  Git, современный браузер.
- Один корень: статика и тестовые сервисы обслуживает один процесс.

```bash
git clone <repo> && cd <repo>
npm start            # http://localhost:8080
npm test             # unit-тесты (без контура, <1 с)
npm run test:integration  # INT-01…08, контур должен быть запущен
npm run test:all     # всё вместе
```

Секретов нет; production-данные не используются (N2).

## 2. Структура проекта

```
index.html                  — разметка: дашборд, журнал, отчёт
css/style.css               — стили, токены статусов (--up/--down/--unknown)
config.json                 — сервисы, интервал, таймаут (вне кода, N4)
package.json                — скрипты запуска/тестов (type: module)
src/
  app.js                    — точка композиции: роутинг, мониторинг, связка
  config.js                 — чтение и валидация config.json
  monitor.js                — опрос (AbortController, классификация M7)
  journal.js                — ядро: инциденты, CRUD, валидация, stats
  storage.js                — слой данных: localStorage + fallback в память
  notify.js                 — M5: баннер + WebAudio-сигнал
  ui.js                     — view-функции, формы, CSV, валидация периодов
scripts/dev/webserver.js    — статика + reverse-proxy /svc/* + /dev/* (контур)
tests/
  unit.test.js              — юниты 7 функций (npm test)
  integration.test.js       — INT-01…08 (нужен контур)
docs/                       — документация практики по дням + guides
```

## 3. Архитектура и поток данных

Три слоя (подробно — `docs/day4/Архитектура.md`):

```
UI (ui.js, app.js-view) ←→ Бизнес-логика (monitor, journal, notify)
        ↕                            ↕
   localStorage ← storage.js ← exportState/restoreState
```

Один цикл (каждые `checkIntervalSec`):
`monitor.tick → fetch(/svc/*) → journal.applyResults → saveState →
renderResults + notify.update (+ renderJournal/Report, если вкладка
видима)`.

Ключевые инварианты (ломать нельзя, тесты охраняют):
- инцидент: не более одного открытого на сервис; `durationMs =
  endAt − startAt`; закрытый не перезакрывается;
- «доступен» = HTTP **2xx/3xx**, иначе недоступен (таймаут/сеть/код);
- ошибка конфигурации/хранилища не роняет страницу (N6).

## 4. Конфигурация и тестовый контур

**config.json:**
```json
{ "checkIntervalSec": 10, "timeoutSec": 3,
  "services": [ { "id": "portal", "name": "…", "url": "/svc/portal/" } ] }
```
`url` — **относительный** (один origin с прокси). Новый сервис:
добавить в `config.json` + в `SERVICES` внутри
`scripts/dev/webserver.js` (порт мок-сервиса).

**Управление контуром (только dev):**
| Вызов | Эффект |
|-------|--------|
| `POST /dev/down?name=<id>` | мок-сервис перестаёт слушать порт → прокси 502 |
| `POST /dev/up?name=<id>` | вернуть (повторный up безопасен) |
| `GET /dev/state` | JSON-состояние всех сервисов |

## 5. Тесты

| Команда | Что | Зависимости |
|---------|-----|-------------|
| `npm test` | unit: классификация, инварианты ядра, stats, периоды, storage | нет |
| `npm run test:integration` | контракт config/статика/прокси/`/dev` | `npm start` |
| `npm run test:all` | 16 тестов | контур |

Регрессионный «набор практики» (85 проверок) — в
`docs/day15/Отчёт_о_рефакторинге.md` §3. Тесты быстрые и
независимы от внешних сервисов (моки в памяти).

## 6. Соглашения

- ES-модули (`type: module`), 2 пробела, без зависимостей в рантайме;
- view-код — в `ui.js`, композиция/события — в `app.js`,
  доменные правила — в `journal.js` (SRP);
- каждый день — коммит + push; теги: `day1…day18` по дням,
  `stage1…stage5` по этапам указаний;
- дефекты фиксируются в `docs/day10/Дефекты.md` с приоритетом
  (blocker/critical/major/minor).

## 7. Границы проекта (вне реализации)

Серверная часть и БД, почта/мессенджеры, роли и авторизация,
production-сервисы. Экспорт CSV и персистентность — на стороне
браузера.
