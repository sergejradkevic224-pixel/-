/**
 * UI-слой (день 9, этап III): журнал, отчёт, валидация форм, CSV.
 * Навигация — app.js (hash), экраны см. index.html.
 */

const pad = (n) => String(n).padStart(2, '0');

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
  const from = new Date(`${fromStr}T00:00:00`);
  const to = new Date(`${toStr}T23:59:59.999`);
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
