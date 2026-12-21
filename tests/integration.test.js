/**
 * Интеграционные тесты (день 11): взаимодействие приложения
 * с тестовым контуром. Требуется запущенный `npm start` (порт 8080).
 * Запуск: npm test
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const base = 'http://localhost:8080';
let apiWasDown = false;

before(async () => {
  // гарантируем, что api поднят к началу прогона
  await fetch(`${base}/dev/up?name=api`, { method: 'POST' });
});

after(async () => {
  if (apiWasDown) await fetch(`${base}/dev/up?name=api`, { method: 'POST' });
});

test('INT-01: GET /config.json — 200 и валидная схема конфигурации', async () => {
  const r = await fetch(`${base}/config.json`);
  assert.equal(r.status, 200);
  const c = await r.json();
  assert.ok(Array.isArray(c.services) && c.services.length > 0, 'services — непустой массив');
  assert.ok(c.checkIntervalSec > 0, 'checkIntervalSec > 0');
  assert.ok(c.timeoutSec > 0, 'timeoutSec > 0');
  for (const s of c.services) {
    assert.ok(s.id && s.name, 'у сервиса есть id и name');
    assert.ok(s.url.startsWith('/svc/'), 'url — относительный путь /svc/');
  }
});

test('INT-02: GET / — HTML с контейнером дашборда', async () => {
  const r = await fetch(`${base}/`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  const html = await r.text();
  assert.ok(html.includes('id="service-grid"'), 'есть #service-grid');
  assert.ok(html.includes('src/app.js'), 'подключена точка входа');
});

test('INT-03: статика модулей доступна (css/js)', async () => {
  const css = await fetch(`${base}/css/style.css`);
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  const js = await fetch(`${base}/src/app.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
});

test('INT-04: прокси → живой сервис: /svc/portal/ = 200', async () => {
  const r = await fetch(`${base}/svc/portal/`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Портал/);
});

test('INT-05: контракт ошибки: /svc/reports/ = 500 (тестовый режим)', async () => {
  const r = await fetch(`${base}/svc/reports/`);
  assert.equal(r.status, 500);
});

test('INT-06: управление контуром: down → 502, up → 200 (восстановление)', async () => {
  apiWasDown = true;
  try {
    const down = await fetch(`${base}/dev/down?name=api`, { method: 'POST' });
    assert.equal(down.status, 200);
    const broken = await fetch(`${base}/svc/api/`);
    assert.equal(broken.status, 502, 'прокси отдаёт 502 при недоступном сервисе');
  } finally {
    const up = await fetch(`${base}/dev/up?name=api`, { method: 'POST' });
    assert.equal(up.status, 200);
    apiWasDown = false;
    const ok = await fetch(`${base}/svc/api/`);
    assert.equal(ok.status, 200, 'сервис восстановлен');
  }
});

test('INT-07: /dev/state — JSON-состояние всех сервисов', async () => {
  const r = await fetch(`${base}/dev/state`);
  assert.equal(r.status, 200);
  const st = await r.json();
  for (const id of ['portal', 'api', 'reports']) {
    assert.ok(id in st, `ключ ${id} присутствует`);
    assert.ok(['up', 'down'].includes(st[id]), 'значение up/down');
  }
});

test('INT-08: неизвестный сервис прокси → 404', async () => {
  const r = await fetch(`${base}/svc/nope/`);
  assert.equal(r.status, 404);
});
