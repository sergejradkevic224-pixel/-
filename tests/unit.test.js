/**
 * Unit-тесты (день 14, этап IV): 7 ключевых функций — ядро,
 * валидация, слой данных. Быстрые и независимые от внешних сервисов
 * (моки и данные в памяти, без сети). Запуск: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { isUpStatus } from '../src/monitor.js';
import {
  createJournal, validateIncident,
} from '../src/journal.js';
import { validatePeriod, fmtDuration } from '../src/ui.js';
import { saveState, loadState, clearState } from '../src/storage.js';

const D = (ms) => new Date(1700000000000 + ms);
const R = (id, state) => ({ id, state, detail: '', at: 0 });

/* ── 1. isUpStatus: классификация HTTP (M7) ─────────────────── */
test('UNIT-01 isUpStatus: границы 2xx/3xx', () => {
  assert.equal(isUpStatus(200), true);
  assert.equal(isUpStatus(301), true);
  assert.equal(isUpStatus(399), true);
  assert.equal(isUpStatus(400), false);
  assert.equal(isUpStatus(500), false);
  assert.equal(isUpStatus(0), false);
});

/* ── 2. validateIncident: валидация инвариантов ─────────────── */
test('UNIT-02 validateIncident: валидный закрытый — ок', () => {
  const inc = { id: 'i', serviceId: 's', startAt: D(0), endAt: D(5000), durationMs: 5000 };
  assert.equal(validateIncident(inc), inc);
});
test('UNIT-03 validateIncident: нарушения ловятся', () => {
  const bad = [
    { id: 'i', serviceId: 's', startAt: D(1000), endAt: D(500), durationMs: -500 }, // endAt<startAt
    { id: 'i', serviceId: 's', startAt: D(0), endAt: D(1000), durationMs: 7 },      // duration ≠ разнице
    { id: 'i', serviceId: 's', startAt: D(0), endAt: null, durationMs: 1 },         // открытый с длительностью
    { id: '', serviceId: 's', startAt: D(0), endAt: null, durationMs: null },       // нет id
    null,
  ];
  for (const b of bad) assert.throws(() => validateIncident(b), Error);
});

/* ── 4. Машина состояний журнала: applyResults (M4) ─────────── */
test('UNIT-04 журнал: переходы down/up без сети', () => {
  const j = createJournal();
  j.applyResults([R('s', 'down')], D(0));
  assert.equal(j.listIncidents().length, 1);
  assert.equal(j.isOpen('s'), true);
  j.applyResults([R('s', 'down')], D(1000));
  assert.equal(j.listIncidents().length, 1, 'down→down без дубля');
  j.applyResults([R('s', 'up')], D(4000));
  assert.equal(j.listIncidents()[0].durationMs, 4000);
  assert.equal(j.isOpen('s'), false);
  j.applyResults([R('s', 'up')], D(5000));
  assert.equal(j.listIncidents().length, 1, 'up→up без новых');
  assert.equal(j.closeIncident('s', D(6000)), null, 'закрытие без открытого');
  assert.equal(j.getState('s'), 'up');
});

/* ── 5. computeStats: вычисления доступности ────────────────── */
test('UNIT-05 computeStats: uptime и края', () => {
  const j = createJournal();
  assert.equal(j.computeStats().uptimePct, null, 'нет данных → null');
  j.applyResults([R('a', 'up'), R('b', 'up')], D(0));
  j.applyResults([R('a', 'up'), R('b', 'down')], D(1000));
  const st = j.computeStats();
  assert.equal(st.checks, 4);
  assert.equal(st.upChecks, 3);
  assert.equal(st.uptimePct, 75);
  assert.equal(st.incidents, 1);
  assert.equal(st.openIncidents, 1);
});

/* ── 6. validatePeriod: валидация периода на уровне UI ──────── */
test('UNIT-06 validatePeriod: границы периода', () => {
  assert.equal(validatePeriod('', '').ok, false, 'пустые даты');
  assert.equal(validatePeriod('2026-12-17', '2026-12-16').ok, false, 'от > до');
  const same = validatePeriod('2026-12-17', '2026-12-17');
  assert.equal(same.ok, true, 'от = до допустимо');
  assert.equal(new Date(same.from).getHours(), 0, 'from — начало суток');
  assert.equal(new Date(same.to).getHours(), 23, 'to — конец суток');
});

/* ── 7. fmtDuration + слой данных: сериализация/отказ ───────── */
test('UNIT-07a fmtDuration: формат и края', () => {
  assert.equal(fmtDuration(0), '00:00:00');
  assert.equal(fmtDuration(null), '—');
  assert.equal(fmtDuration(3661000), '01:01:01');
});

test('UNIT-07b storage: roundtrip, битый формат, отказ записи', () => {
  const mem = new Map();
  const store = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  const state = {
    incidents: [{ id: 'i', serviceId: 's', startAt: 1700000000000, endAt: null, durationMs: null }],
    checks: [{ id: 's', at: 1700000000000, state: 'down', detail: 'x' }],
    lastState: { s: 'down' },
  };
  assert.equal(saveState(state, store), true);
  const loaded = loadState(store);
  assert.equal(loaded.incidents.length, 1);
  assert.equal(loaded.lastState.s, 'down');

  mem.set('pp01.monitor.state.v1', '{битый json');
  assert.equal(loadState(store), null, 'битый JSON → null');
  assert.equal(mem.has('pp01.monitor.state.v1'), false, 'ключ очищен');

  mem.set('pp01.monitor.state.v1', JSON.stringify({ incidents: 'x', checks: [] }));
  assert.equal(loadState(store), null, 'нарушение схемы → null');

  assert.equal(loadState({ getItem: () => { throw new Error('denied'); } }), null, 'отказ чтения → null');
  const failing = { setItem: () => { throw new Error('quota'); }, getItem: () => null, removeItem: () => {} };
  assert.equal(saveState(state, failing), false, 'отказ записи → false, без исключения');
  assert.equal(clearState(store), true);
});
