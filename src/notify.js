/**
 * Уведомления (M5, день 9): визуальное — баннер, звуковое — WebAudio
 * (без внешних файлов: oscillator, стерео-норма не нужна).
 * Баннер управляется по фактическому списку недоступных сервисов
 * (на каждом опросе), звук — только при новом переходе в «недоступен».
 */

export function createNotify() {
  let ctx = null;

  function beep() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = ctx || new AC();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880; // A5 — заметный сигнал
      const t0 = ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.55);
    } catch (e) {
      console.warn('[notify] звук недоступен:', e.message);
    }
  }

  const banner = () => document.getElementById('alert-banner');

  return {
    /** Новый инцидент: звук (визуал обновит update на ближайшем опросе). */
    incidentStart() { beep(); },
    incidentEnd() {},
    /** Синхронизация баннера с фактическим списком недоступных (M5). */
    update(downNames) {
      const b = banner();
      if (!b) return;
      if (downNames.length) {
        b.textContent = `⚠ Сервис недоступен: ${downNames.join(', ')}`;
        b.hidden = false;
      } else {
        b.hidden = true;
      }
    },
  };
}
