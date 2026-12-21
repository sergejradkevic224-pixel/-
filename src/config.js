/**
 * Загрузка и валидация конфигурации (день 5, WBS 2.2).
 * Источник — config.json (N4: конфигурация вне кода).
 */

let cached = null;

function validate(c) {
  if (!c || typeof c !== 'object') throw new Error('конфигурация — не объект');
  if (!Number.isFinite(c.checkIntervalSec) || c.checkIntervalSec <= 0)
    throw new Error('checkIntervalSec должен быть > 0');
  if (!Number.isFinite(c.timeoutSec) || c.timeoutSec <= 0)
    throw new Error('timeoutSec должен быть > 0');
  if (!Array.isArray(c.services) || c.services.length === 0)
    throw new Error('services — непустой массив');
  for (const s of c.services) {
    if (!s.id || typeof s.id !== 'string') throw new Error('у сервиса нет id');
    if (!s.name || typeof s.name !== 'string') throw new Error(`нет name у ${s.id}`);
    if (!s.url || typeof s.url !== 'string') throw new Error(`нет url у ${s.id}`);
  }
}

/** Читает config.json; при ошибке — бросает исключение (обрабатывает UI, N6). */
export async function loadConfig(url = 'config.json') {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`config.json: HTTP ${res.status}`);
  const raw = await res.json();
  validate(raw);
  cached = raw;
  return raw;
}

/** Последняя успешная конфигурация (или null). */
export function getConfig() {
  return cached;
}
