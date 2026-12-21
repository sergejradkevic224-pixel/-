/**
 * Слой данных (день 8, этап III).
 * Хранение состояния журнала: localStorage браузера, при его
 * отсутствии/ошибке — резервный носитель в памяти (данные живут
 * до перезагрузки, приложение не падает).
 *
 * Обрабатываемые ошибки (официальное задание дня 8):
 *  - отсутствие соединения/доступа к хранилищу (SecurityError, квота);
 *  - неверный формат (битый JSON, нарушение схемы);
 *  - таймаут (на уровне опроса — monitor.js, N1);
 *  - пустые данные (нет ключа — чистый старт, не ошибка).
 */

const KEY = 'pp01.monitor.state.v1';

/** Мини-хранилище в памяти — fallback, API совместим с localStorage. */
function memoryStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

/** Носитель: localStorage, иначе память. Проба — с обработкой отказа. */
export function defaultStore() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('__probe', '1');
      localStorage.removeItem('__probe');
      return localStorage;
    }
  } catch (e) {
    console.warn('[storage] localStorage недоступен, работаем в памяти:', e.message);
  }
  return memoryStore();
}

/** Сохранение состояния. false — ошибка записи (не исключение). */
export function saveState(state, store = defaultStore()) {
  try {
    store.setItem(KEY, JSON.stringify({ version: 1, savedAt: Date.now(), ...state }));
    return true;
  } catch (e) {
    // отсутствие соединения с носителем / превышение квоты
    console.error('[storage] ошибка записи:', e.message);
    return false;
  }
}

/** Валидация поднятого состояния. Бросает Error при нарушении схемы. */
function assertShape(s) {
  if (!s || typeof s !== 'object') throw new Error('не объект');
  if (!Array.isArray(s.incidents)) throw new Error('incidents не массив');
  if (!Array.isArray(s.checks)) throw new Error('checks не массив');
  if (s.lastState !== undefined && (typeof s.lastState !== 'object' || s.lastState === null))
    throw new Error('lastState не объект');
}

/**
 * Загрузка состояния.
 * null — пустые данные (чистый старт) ИЛИ неверный формат (с логом).
 */
export function loadState(store = defaultStore()) {
  let raw;
  try {
    raw = store.getItem(KEY);
  } catch (e) {
    console.error('[storage] ошибка чтения:', e.message);
    return null;
  }
  if (raw === null || raw === undefined || raw === '') return null; // пустые данные
  let parsed;
  try {
    parsed = JSON.parse(raw);           // неверный формат: битый JSON
    assertShape(parsed);
    return parsed;
  } catch (e) {
    console.error('[storage] неверный формат, состояние отброшено:', e.message);
    try { store.removeItem(KEY); } catch { /* уже недоступно */ }
    return null;
  }
}

/** Очистка (например, по команде пользователя). */
export function clearState(store = defaultStore()) {
  try { store.removeItem(KEY); return true; }
  catch (e) { console.error('[storage] ошибка очистки:', e.message); return false; }
}
