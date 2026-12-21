/**
 * UI-слой (день 9, этап III): журнал, отчёт, валидация форм, CSV.
 * Навигация — app.js (hash), экраны см. index.html.
 */

const pad = (n) => String(n).padStart(2, '0');

/** Границы суток для полей type=date (DRY: используются валидацией и фильтрами). */
export const dayStart = (str) => (str ? new Date(`${str}T00:00:00`) : undefined);
export const dayEnd = (str) => (str ? new Date(`${str}T23:59:59.999`) : undefined);

export function fmtDateTime(d) {
  const x = new Date(d);
  return `${pad(x.getDate())}.${pad(x.getMonth() + 1)}.${x.getFullYear()} ` +
    `${pad(x.getHours())}:${pad(x.getMinutes())}:${pad(x.getSeconds())}`;
}

export function fmtDuration(ms) {
  if (ms === null || ms === undefined) return '—';
  const s = Math.floor(ms / 1000);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Список инцидентов в таблицу журнала (с фильтрами S3). */
export function renderJournal(journal, names, { service, from, to } = {}) {
  const tbody = document.getElementById('journal-body');
  if (!tbody) return;
  const rows = journal.listIncidents({ service, from, to });
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-state">Инцидентов нет</td></tr>';
    return;
  }
  const frag = document.createDocumentFragment();
  for (const i of rows) {
    const tr = document.createElement('tr');
    const cells = [
      names[i.serviceId] ?? i.serviceId,
      i.endAt === null ? 'открыт' : 'закрыт',
      fmtDateTime(i.startAt),
      i.endAt === null ? '—' : fmtDateTime(i.endAt),
      i.endAt === null ? '—' : fmtDuration(i.durationMs),
    ];
    for (const c of cells) {
      const td = document.createElement('td');
      td.textContent = c;
      tr.appendChild(td);
    }
    frag.appendChild(tr);
  }
  tbody.replaceChildren(frag);
}

/**
 * Валидация периода на уровне UI: обе даты, корректный формат,
 * «от» ≤ «до». from — начало суток, to — конец суток.
 */
export function validatePeriod(fromStr, toStr) {
  if (!fromStr || !toStr) return { ok: false, error: 'заполните обе даты' };
  const from = dayStart(fromStr);
  const to = dayEnd(toStr);
  if (Number.isNaN(+from) || Number.isNaN(+to)) return { ok: false, error: 'неверная дата' };
  if (+from > +to) return { ok: false, error: 'дата «от» позже даты «до»' };
  return { ok: true, from, to };
}

/** Карточки отчёта: проверки, инциденты, доступность (M6). */
export function renderReport(journal, period) {
  const st = journal.computeStats(period);
  document.getElementById('stat-checks').textContent = st.checks;
  document.getElementById('stat-incidents').textContent =
    st.incidents + (st.openIncidents ? ` (${st.openIncidents} отк.)` : '');
  document.getElementById('stat-uptime').textContent =
    st.uptimePct === null ? '—' : `${st.uptimePct} %`;
  return st;
}

/** CSV отчёта: сводка + строки инцидентов (BOM для Excel). */
export function buildCSV(journal, period, names) {
  const st = journal.computeStats(period);
  const lines = [
    'Сводка за период',
    `Проверок;${st.checks}`,
    `Инцидентов;${st.incidents}`,
    `Доступность, %;${st.uptimePct ?? ''}`,
    '',
    'Сервис;Событие;Начало;Восстановление;Длительность_сек',
  ];
  for (const i of journal.listIncidents(period)) {
    const dur = i.durationMs === null ? '' : Math.round(i.durationMs / 1000);
    lines.push([
      names[i.serviceId] ?? i.serviceId,
      i.endAt === null ? 'открыт' : 'закрыт',
      fmtDateTime(i.startAt),
      i.endAt === null ? '' : fmtDateTime(i.endAt),
      dur,
    ].join(';'));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

/** Скачивание CSV через Blob (без сервера). */
export function downloadCSV(filename, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Отрисовка дашборда: карточки, время последней проверки, сводная
 * пилюля (M3). Перенесена из app.js (SRP: view-код — в UI-слое).
 */
export function renderResults(results, ts) {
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

/** Часы в подвале (view-код, SRP — перенесены из app.js). */
export function initClock() {
  const el = document.getElementById('clock');
  const tick = () => { el.textContent = new Date().toLocaleString('ru-RU'); };
  tick();
  setInterval(tick, 1000);
}
