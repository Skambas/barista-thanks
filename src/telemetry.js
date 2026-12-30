/** Анонімна телеметрія без cookies і персональних даних. Ніколи не кидає помилок. */
export function trackEvent(type, extra = {}) {
  try {
    const payload = { type };
    if (Number.isInteger(extra?.phraseId) && extra.phraseId > 0) {
      payload.phraseId = extra.phraseId;
    }
    const json = JSON.stringify(payload);
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([json], { type: 'application/json' });
      if (navigator.sendBeacon('/api/event', blob)) return;
    }
    if (typeof fetch === 'function') {
      fetch('/api/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    /* ignore */
  }
}
