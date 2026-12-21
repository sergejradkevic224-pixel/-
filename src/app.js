/**
 * Мониторинг доступности сервисов — точка входа.
 * День 4: каркас, роутинг. День 5: чтение config.json, карточки сервисов.
 * Модули далее: monitor (6), journal (7), notify (8), report (9), ui (10).
 */
import { loadConfig } from './config.js';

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
