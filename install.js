// Web version only: installing the app and working without internet.
window.AiflyInstaller = (() => {
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const it = { offer: !app, ios, prompt: null, listen: (f) => { tell = f; }, ask: async () => { const p = it.prompt; it.prompt = null; if (p) { await p.prompt(); await p.userChoice; } } };
  let tell = () => {};
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); it.prompt = e; tell(); });
  addEventListener('appinstalled', () => { it.offer = false; it.prompt = null; tell(); });
  // Ask the browser not to clear saved progress when it needs space.
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}));
  return it;
})();
