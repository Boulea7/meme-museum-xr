// Four independent visibility signals gate play (ported from echo-garden's
// proven lifecycle.mjs). `page` is a document-like EventTarget with .hidden;
// `host` is a window-like EventTarget. The optional Android host dispatches
// 'meme-background' / 'meme-foreground' on window.
export function watchVisibility(page, host, interrupt, onForeground) {
  let session = null;
  let nativeVisible = true;
  let pagePresent = true;
  const available = () =>
    nativeVisible && pagePresent && !page.hidden &&
    (!session || session.visibilityState === 'visible');
  let wasAvailable = available();
  const check = () => {
    const nowAvailable = available();
    if (!nowAvailable) interrupt();
    else if (!wasAvailable) onForeground?.();
    wasAvailable = nowAvailable;
  };

  function end() {
    if (!session) return;
    session.removeEventListener('visibilitychange', check);
    session.removeEventListener('end', end);
    session = null;
    interrupt();
  }

  page.addEventListener('visibilitychange', check);
  host.addEventListener('pagehide', () => { pagePresent = false; interrupt(); });
  host.addEventListener('pageshow', () => { pagePresent = true; check(); });
  host.addEventListener('meme-background', () => { nativeVisible = false; interrupt(); });
  host.addEventListener('meme-foreground', () => { nativeVisible = true; check(); });

  return {
    available,
    watch(next) {
      if (next === session) return;
      if (session) end();
      session = next;
      session.addEventListener('visibilitychange', check);
      session.addEventListener('end', end);
      check();
    },
  };
}
