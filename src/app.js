/**
 * Мониторинг доступности сервисов — точка входа.
 * Дни 4–8: каркас, config, опрос, ядро, данные. День 9: UI-слой
 * (журнал, отчёт, валидация форм) и уведомления M5.
 */
import { loadConfig } from './config.js';
import { createMonitor } from './monitor.js';
import { createJournal } from './journal.js';
import { loadState, saveState } from './storage.js';
import { createNotify } from './notify.js';
import {
  renderJournal, renderReport, validatePeriod, buildCSV, downloadCSV,
  renderResults, initClock, dayStart, dayEnd,
} from './ui.js';

let monitor = null;
let serviceNames = {};   // id → имя для журнала/отчёта
let lastReportPeriod = null;
let currentJournalFilter = {}; // текущие фильтры журнала (DEF-001, день 10)
let paused = false;
/** Перерисовка журнала по требованию (смена вкладки); назначается в bindUi. */
let refreshJournal = () => {};

/** Имя сервиса по id (DRY: бейджи, баннер, журнал, CSV). */
const nameOf = (id) => serviceNames[id] ?? id;
/** Имена недоступных из результатов опроса (M5). */
const downNamesFromResults = (results) =>
  results.filter((r) => r.state === 'down').map((r) => nameOf(r.id));
/** Имена недоступных из состояния ядра (восстановление, DEF-002). */
const downNamesFromJournal = (services) =>
  services.filter((s) => journal.getState(s.id) === 'down').map((s) => nameOf(s.id));

const notify = createNotify();
/** Ядро: журнал инцидентов и история проверок (дни 7–8). */
const journal = createJournal({
  onIncidentStart: () => notify.incidentStart(), // M5: звук при down
  onIncidentEnd: () => notify.incidentEnd(),
});
window.__journal = journal; // доступ из консоли для ручного чек-листа

// Слой данных (день 8): восстановление состояния после перезагрузки
const savedState = loadState();
if (savedState) {
  const rep = journal.restoreState(savedState);
  console.info(`[storage] восстановлено: инцидентов ${rep.incidents}, ` +
    `проверок ${rep.checks}, пропущено ${rep.skipped}`);
}

/** Привязка UI-форм к ядру (день 9): фильтры журнала, отчёт, CSV. */
function bindUi(cfg) {
  serviceNames = Object.fromEntries(cfg.services.map((s) => [s.id, s.name]));

  // Фильтры журнала (S3): сервис + период
  const sel = document.getElementById('filter-service');
  sel.innerHTML = '';
  const optAll = document.createElement('option');
  optAll.value = '';
  optAll.textContent = 'все сервисы';
  sel.appendChild(optAll);
  for (const s of cfg.services) {
    const o = document.createElement('option');
    o.value = s.id;
    o.textContent = s.name;
    sel.appendChild(o);
  }
  const fFrom = document.getElementById('filter-from');
  const fTo = document.getElementById('filter-to');
  const readJournal = () => {
    currentJournalFilter = {
      service: sel.value || undefined,
      from: dayStart(fFrom.value),
      to: dayEnd(fTo.value),
    };
    renderJournal(journal, serviceNames, currentJournalFilter);
  };
  sel.addEventListener('change', readJournal);
  fFrom.addEventListener('change', readJournal);
  fTo.addEventListener('change', readJournal);
  refreshJournal = readJournal;
  readJournal();

  // Отчёт за период (M6) + экспорт CSV
  const rFrom = document.getElementById('report-from');
  const rTo = document.getElementById('report-to');
  const msg = document.getElementById('report-msg');
  const btnExport = document.getElementById('btn-export-csv');
  btnExport.disabled = true;
  document.getElementById('btn-report').addEventListener('click', () => {
    const v = validatePeriod(rFrom.value, rTo.value);
    if (!v.ok) {
      msg.textContent = `Период не задан: ${v.error}`;
      msg.classList.add('is-error');
      return;
    }
    msg.classList.remove('is-error');
    lastReportPeriod = { from: v.from, to: v.to };
    renderReport(journal, lastReportPeriod);
    msg.textContent = `Отчёт за период ${rFrom.value} — ${rTo.value} сформирован.`;
    btnExport.disabled = false;
  });
  btnExport.addEventListener('click', () => {
    if (!lastReportPeriod) {
      msg.textContent = 'Сначала сформируйте отчёт.';
      return;
    }
    downloadCSV('monitor-report.csv', buildCSV(journal, lastReportPeriod, serviceNames));
    msg.textContent = 'CSV выгружен (monitor-report.csv).';
  });

  // S1/S2 (день 10): ручной опрос и пауза мониторинга
  const btnCheck = document.getElementById('btn-check-now');
  const btnPause = document.getElementById('btn-pause');
  btnCheck.disabled = false;
  btnPause.disabled = false;
  btnCheck.addEventListener('click', async () => {
    btnCheck.disabled = true;
    btnCheck.textContent = 'Проверка…';
    try {
      await monitor?.checkNow();
    } finally {
      btnCheck.textContent = 'Проверить сейчас';
      btnCheck.disabled = false;
    }
  });
  btnPause.addEventListener('click', () => {
    const lastEl = document.getElementById('last-check');
    if (!paused) {
      monitor?.stop();
      paused = true;
      btnPause.textContent = '▶ Продолжить';
      lastEl.textContent = 'мониторинг на паузе';
    } else {
      paused = false;
      btnPause.textContent = '⏸ Пауза';
      monitor?.start(); // первый опрос сразу + интервал
    }
  });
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
    bindUi(cfg);
    // DEF-002: восстановленные инциденты показываем сразу, не дожидаясь
    // первого опроса (открытые down в баннере)
    notify.update(downNamesFromJournal(cfg.services));
    // M2/M3/M7: опрос по интервалу; ядро фиксирует переходы (M4);
    // слой данных сохраняет состояние; UI и уведомления обновляются (M5).
    // Оптимизация (день 15): DOM скрытых вкладок не трогаем —
    // обновление происходит при переключении (showView → refresh).
    monitor = createMonitor(cfg, {
      onTick: (results, ts) => {
        journal.applyResults(results, ts);
        saveState(journal.exportState());
        renderResults(results, ts);
        notify.update(downNamesFromResults(results)); // M5
        if (!document.getElementById('view-journal').hidden) {
          renderJournal(journal, serviceNames, currentJournalFilter);
        }
        if (lastReportPeriod && !document.getElementById('view-report').hidden) {
          renderReport(journal, lastReportPeriod);
        }
      },
    });
    monitor.start();
  } catch (e) {
    // N6: ошибка конфигурации не роняет страницу + состояние «ошибка»
    // с возможностью повторить загрузку (день 10)
    grid.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'empty-state';
    p.textContent = `Ошибка конфигурации: ${e.message}`;
    grid.appendChild(p);
    const retry = document.createElement('button');
    retry.className = 'btn';
    retry.textContent = 'Повторить загрузку';
    retry.addEventListener('click', () => initDashboard());
    grid.appendChild(retry);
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
  // вкладка открыта после паузы обновлений (день 15) — догоняем данные
  if (name === 'journal') refreshJournal();
  if (name === 'report' && lastReportPeriod) renderReport(journal, lastReportPeriod);
}

function currentViewFromHash() {
  const m = (location.hash || '').match(/^#\/(\w+)$/);
  return m ? m[1] : 'dashboard';
}

function initRouter() {
  window.addEventListener('hashchange', () => showView(currentViewFromHash()));
  showView(currentViewFromHash());
}

document.addEventListener('DOMContentLoaded', () => {
  initRouter();
  initClock();
  initDashboard();
});
