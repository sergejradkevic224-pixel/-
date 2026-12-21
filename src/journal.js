/**
 * Ядро бизнес-логики (день 7, этап III).
 * Сущности: CheckResult, Incident. Операции CRUD над инцидентами,
 * валидация инвариантов предметной области, вычисления (длительность,
 * доступность).
 *
 * Инварианты (M4):
 *  - на сервис — не более одного открытого инцидента;
 *  - переход down→down не создаёт второй инцидент;
 *  - endAt ≥ startAt; durationMs = endAt − startAt;
 *  - закрытый инцидент не перезакрывается.
 */

let seq = 0;
const uid = () => `inc-${Date.now().toString(36)}-${++seq}`;

/** Ограничение истории (защита памяти/квоты хранилища). */
const MAX_CHECKS = 3000;
const MAX_INCIDENTS = 1000;

/** Валидация инцидента (доменное правило). Бросает Error при нарушении. */
export function validateIncident(inc) {
  if (!inc || typeof inc !== 'object') throw new Error('инцидент: не объект');
  if (!inc.id || typeof inc.id !== 'string') throw new Error('инцидент: нет id');
  if (!inc.serviceId || typeof inc.serviceId !== 'string')
    throw new Error('инцидент: нет serviceId');
  const s = +inc.startAt;
  if (!Number.isFinite(s)) throw new Error('инцидент: startAt не число');
  if (inc.endAt === null || inc.endAt === undefined) {
    if (inc.durationMs !== null && inc.durationMs !== undefined)
      throw new Error('инцидент: открытый не может иметь durationMs');
    return inc;
  }
  const e = +inc.endAt;
  if (!Number.isFinite(e)) throw new Error('инцидент: endAt не число');
  if (e < s) throw new Error('инцидент: endAt раньше startAt');
  if (inc.durationMs !== e - s)
    throw new Error('инцидент: durationMs ≠ endAt − startAt');
  return inc;
}

/**
 * Журнал: принимает результаты опроса, ведёт инциденты и историю.
 * @param {{onIncidentStart?: Function, onIncidentEnd?: Function}} hooks
 */
export function createJournal(hooks = {}) {
  const incidents = new Map();      // id → Incident  (Create/Read/Delete)
  const checks = [];                // CheckResult[]  (история, Read)
  const lastState = new Map();      // serviceId → 'up' | 'down'
  const openByService = new Map();  // serviceId → incidentId

  function startIncident(serviceId, at) {
    if (openByService.has(serviceId)) return incidents.get(openByService.get(serviceId));
    const inc = validateIncident({
      id: uid(), serviceId, startAt: at, endAt: null, durationMs: null,
    });
    incidents.set(inc.id, inc);
    openByService.set(serviceId, inc.id);
    hooks.onIncidentStart?.(inc);
    return inc;
  }

  function closeIncident(serviceId, at) {
    const id = openByService.get(serviceId);
    if (!id) return null; // закрыть нечего — не ошибка
    const inc = incidents.get(id);
    if (+at < +inc.startAt) throw new Error('инцидент: закрытие раньше старта');
    inc.endAt = at;
    inc.durationMs = +at - +inc.startAt;
    validateIncident(inc);
    openByService.delete(serviceId);
    hooks.onIncidentEnd?.(inc);
    return inc;
  }

  /** Приём результатов опроса: состояние + переходы (Create/Update). */
  function applyResults(results, ts = new Date()) {
    for (const r of results) {
      const prev = lastState.get(r.id) ?? null;
      lastState.set(r.id, r.state);
      checks.push({ id: r.id, at: ts, state: r.state, detail: r.detail });
      if (prev !== 'down' && r.state === 'down') startIncident(r.id, ts);
      else if (prev === 'down' && r.state === 'up') closeIncident(r.id, ts);
    }
    if (checks.length > MAX_CHECKS) checks.splice(0, checks.length - MAX_CHECKS);
    if (incidents.size > MAX_INCIDENTS) {
      const closed = [...incidents.values()]
        .filter((i) => i.endAt !== null)
        .sort((a, b) => +a.endAt - +b.endAt);
      for (const i of closed.slice(0, incidents.size - MAX_INCIDENTS)) {
        incidents.delete(i.id);
      }
    }
  }

  /** Экспорт для слоя данных: даты → метки мс (JSON-дружелюбно). */
  function exportState() {
    return {
      incidents: [...incidents.values()].map((i) => ({
        ...i, startAt: +i.startAt, endAt: i.endAt === null ? null : +i.endAt,
      })),
      checks: checks.map((c) => ({ ...c, at: +c.at })),
      lastState: Object.fromEntries(lastState),
    };
  }

  /**
   * Восстановление из слоя данных (день 8). Некорректные записи
   * пропускаются; открытый инцидент без состояния down отбрасывается
   * (инвариант). Возвращает отчёт {incidents, checks, skipped}.
   */
  function restoreState(state) {
    const rep = { incidents: 0, checks: 0, skipped: 0 };
    lastState.clear();
    for (const [k, v] of Object.entries(state.lastState || {})) {
      if (v === 'up' || v === 'down') lastState.set(k, v);
    }
    incidents.clear();
    openByService.clear();
    for (const raw of state.incidents || []) {
      try {
        const inc = {
          ...raw,
          startAt: new Date(+raw.startAt),
          endAt: raw.endAt === null || raw.endAt === undefined ? null : new Date(+raw.endAt),
        };
        validateIncident(inc);
        if (inc.endAt === null) {
          if (lastState.get(inc.serviceId) !== 'down' || openByService.has(inc.serviceId)) {
            rep.skipped++; continue; // несовместимо с инвариантами
          }
          openByService.set(inc.serviceId, inc.id);
        }
        incidents.set(inc.id, inc);
        rep.incidents++;
      } catch { rep.skipped++; }
    }
    checks.length = 0;
    for (const c of state.checks || []) {
      try {
        if (!c.id || !Number.isFinite(+c.at) || (c.state !== 'up' && c.state !== 'down'))
          throw new Error('схема CheckResult');
        checks.push({ id: c.id, at: new Date(+c.at), state: c.state, detail: String(c.detail ?? '') });
        rep.checks++;
      } catch { rep.skipped++; }
    }
    checks.sort((a, b) => +a.at - +b.at);
    if (checks.length > MAX_CHECKS) checks.splice(0, checks.length - MAX_CHECKS);
    return rep;
  }

  /** Read: список инцидентов с фильтрами (сервис, период, открытость). */
  function listIncidents({ service, from, to, open } = {}) {
    const f = from ? +from : -Infinity;
    const t = to ? +to : Infinity;
    return [...incidents.values()]
      .filter((i) => (service ? i.serviceId === service : true))
      .filter((i) => +i.startAt >= f && +i.startAt <= t)
      .filter((i) => (open === undefined ? true : (i.endAt === null) === open))
      .sort((a, b) => +b.startAt - +a.startAt);
  }

  const getIncident = (id) => incidents.get(id) ?? null;

  /** Delete: удаление записи журнала (открытый — освобождает сервис). */
  function removeIncident(id) {
    const inc = incidents.get(id);
    if (!inc) return false;
    if (inc.endAt === null) openByService.delete(inc.serviceId);
    return incidents.delete(id);
  }

  /** Read: история проверок за период. */
  function listChecks({ service, from, to } = {}) {
    const f = from ? +from : -Infinity;
    const t = to ? +to : Infinity;
    return checks.filter((c) =>
      (!service || c.id === service) && +c.at >= f && +c.at <= t);
  }

  /** Вычисления предметной области: сводка за период (M6-ядро). */
  function computeStats({ from, to } = {}) {
    const cs = listChecks({ from, to });
    const up = cs.filter((c) => c.state === 'up').length;
    const incs = listIncidents({ from, to });
    return {
      checks: cs.length,
      upChecks: up,
      downChecks: cs.length - up,
      incidents: incs.length,
      openIncidents: incs.filter((i) => i.endAt === null).length,
      uptimePct: cs.length ? Math.round((up / cs.length) * 10000) / 100 : null,
    };
  }

  return {
    applyResults, startIncident, closeIncident,
    listIncidents, getIncident, removeIncident,
    listChecks, computeStats, exportState, restoreState,
    getState: (serviceId) => lastState.get(serviceId) ?? null,
    isOpen: (serviceId) => openByService.has(serviceId),
  };
}
