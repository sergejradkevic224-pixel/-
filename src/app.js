/**
 * Мониторинг доступности сервисов — точка входа.
 * День 4: каркас, роутинг. День 5: config.json. День 6: опрос и статусы.
 * Модули далее: journal (7), notify (8), report (9), ui (10).
 */
import { loadConfig } from './config.js';
import { createMonitor } from './monitor.js';
import { createJournal } from './journal.js';
import { loadState, saveState } from './storage.js';

let monitor = null;
/** Ядро: журнал инцидентов и история проверок (день 7). */
const journal = createJournal();
window.__journal = journal; // доступ из консоли для ручного чек-листа

// Слой данных (день 8): восстановление состояния после перезагрузки
const savedState = loadState();
if (savedState) {
  const rep = journal.restoreState(savedState);
  console.info(`[storage] восстановлено: инцидентов ${rep.incidents}, ` +
    `проверок ${rep.checks}, пропущено ${rep.skipped}`);
}

/** Отрисовка результатов опроса: карточки, время, сводная пилюля (M3). */
function renderResults(results, ts) {
  const timeStr = ts.toLocaleTimeString('ru-RU');
  for (const r of results) {
    const card = document.querySelector(`.service-card[data-id="${r.id}"]`);
    if (!card) continue;
    card.classList.remove('service-card--up', 'service-card--down', 'service-card--unknown');
    card.classList.add(`service-card--${r.state}`);
    card.querySelector('.service-card__status').textContent =
      r.state === 'up' ? 'доступен' : `недоступен · ${r.detail}`;
    card.querySelector('.service-card__time').textContent = `проверено: ${timeStr}`;
  }
  document.getElementById('last-check').textContent = `последняя проверка: ${timeStr}`;

  const downs = results.filter((r) => r.state === 'down').length;
  const pill = document.getElementById('overall-status');
  pill.classList.remove('pill--up', 'pill--down', 'pill--unknown');
  if (downs === 0) {
    pill.classList.add('pill--up');
    pill.textContent = 'все доступны';
  } else {
    pill.classList.add('pill--down');
    pill.textContent = `недоступно: ${downs}`;
  }
}

/** Рисует карточки сервисов из конфигурации (статус — «не проверен»). */
async function initDashboard() {
  const grid = document.getElementById('service-grid');
  try {
    const cfg = await loadConfig();
    grid.innerHTML = '';
    for (const s of cfg.services) {
      const card = document.createElement('div');
      card.className = 'service-card service-card--unknown';
      card.dataset.id = s.id;
      card.innerHTML =
        '<div class="service-card__name"></div>' +
        '<div class="service-card__status">не проверен</div>' +
        '<div class="service-card__time">последняя проверка: —</div>';
      card.querySelector('.service-card__name').textContent = s.name;
      grid.appendChild(card);
    }
    // M2/M3/M7: опрос по интервалу; ядро фиксирует переходы (M4);
    // после каждого опроса состояние сохраняется слоем данных (день 8)
    monitor = createMonitor(cfg, {
      onTick: (results, ts) => {
        journal.applyResults(results, ts);
        saveState(journal.exportState());
        renderResults(results, ts);
      },
    });
    monitor.start();
  } catch (e) {
    // N6: ошибка конфигурации не роняет страницу
    grid.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'empty-state';
    p.textContent = `Ошибка конфигурации: ${e.message}`;
    grid.appendChild(p);
  }
}

const VIEWS = ['dashboard', 'journal', 'report'];

function showView(name) {
  if (!VIEWS.includes(name)) name = 'dashboard';
  for (const v of VIEWS) {
    const el = document.getElementById(`view-${v}`);
    const active = v === name;
    el.hidden = !active;
    el.classList.toggle('is-active', active);
  }
  document.querySelectorAll('.tabs__tab').forEach((tab) => {
    tab.classList.toggle('is-active', tab.dataset.view === name);
  });
}

function currentViewFromHash() {
  const m = (location.hash || '').match(/^#\/(\w+)$/);
  return m ? m[1] : 'dashboard';
}

function initRouter() {
  window.addEventListener('hashchange', () => showView(currentViewFromHash()));
  showView(currentViewFromHash());
}

function initClock() {
  const el = document.getElementById('clock');
  const tick = () => { el.textContent = new Date().toLocaleString('ru-RU'); };
  tick();
  setInterval(tick, 1000);
}

document.addEventListener('DOMContentLoaded', () => {
  initRouter();
  initClock();
  initDashboard();
  // TODO (дни 6–10): опрос по расписанию, журнал, уведомления, отчёт, UI
});
