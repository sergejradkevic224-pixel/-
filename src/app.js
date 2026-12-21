/**
 * Мониторинг доступности сервисов — точка входа (день 4: каркас, роутинг).
 * Модули: config (5), monitor (6), journal (7), notify (8), report (9), ui (10).
 */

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
  // TODO (дни 5–10): загрузка config.json, опрос, журнал, уведомления, отчёт
});
