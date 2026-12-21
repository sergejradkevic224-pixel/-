/**
 * Опрос сервисов по расписанию (день 6, WBS 2.3).
 * M2 — интервал из конфигурации; M7 — таймаут, сетевая ошибка
 * или HTTP вне 2xx/3xx ⇒ «недоступен».
 */

/** HTTP 2xx/3xx ⇒ доступен (M7). */
export function isUpStatus(code) {
  return code >= 200 && code < 400;
}

/** Одна проверка одного сервиса с таймаутом. */
export async function checkService(svc, { timeoutSec = 3, baseUrl = '' } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutSec * 1000);
  try {
    const res = await fetch(baseUrl + svc.url, {
      signal: ctrl.signal,
      cache: 'no-store',
      redirect: 'follow',
    });
    const up = isUpStatus(res.status);
    return {
      id: svc.id,
      state: up ? 'up' : 'down',
      detail: `HTTP ${res.status}`,
      at: Date.now(),
    };
  } catch (e) {
    const reason = e.name === 'AbortError' ? 'таймаут' : 'сетевая ошибка';
    return { id: svc.id, state: 'down', detail: reason, at: Date.now() };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Монитор: опрос всех сервисов раз в checkIntervalSec.
 * onTick(results, date) вызывается после каждого опроса.
 * Защита от наложения опросов, если сервисы отвечают дольше интервала.
 */
export function createMonitor(config, { onTick, baseUrl = '' } = {}) {
  let timer = null;
  let inFlight = false;
  let lastResults = [];

  async function tick() {
    if (inFlight) return lastResults; // защита от наложения
    inFlight = true;
    try {
      const opts = { timeoutSec: config.timeoutSec, baseUrl };
      const results = await Promise.all(
        config.services.map((s) => checkService(s, opts)),
      );
      lastResults = results;
      if (onTick) onTick(results, new Date());
      return results;
    } finally {
      inFlight = false;
    }
  }

  return {
    /** Первый опрос сразу, далее — по интервалу (M2). */
    start() {
      if (!timer) timer = setInterval(tick, config.checkIntervalSec * 1000);
      return tick();
    },
    stop() {
      clearInterval(timer);
      timer = null;
    },
    /** Ручной опрос (для кнопки «Проверить сейчас», S1). */
    checkNow: tick,
    getLast: () => lastResults,
  };
}
