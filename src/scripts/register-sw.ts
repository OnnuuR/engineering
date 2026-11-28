/**
 * Servis çalışanı kaydı ve "yeni sürüm hazır" bildirimi.
 * Güncelleme kullanıcı onaylıdır: yeni sürüm arka planda iner, sayfa ancak
 * kullanıcı "Yenile"ye basınca değişir. Böylece simülasyonla uğraşan biri
 * sayfanın altından çekilmesiyle karşılaşmaz.
 */
async function register(): Promise<void> {
  const { Workbox } = await import('workbox-window');
  const wb = new Workbox('/sw.js');

  wb.addEventListener('waiting', () => {
    const toast = document.getElementById('sw-toast');
    const button = toast?.querySelector<HTMLButtonElement>('[data-sw-reload]');
    if (!toast || !button) return;
    toast.hidden = false;
    button.addEventListener(
      'click',
      () => {
        button.disabled = true;
        wb.addEventListener('controlling', () => window.location.reload());
        wb.messageSkipWaiting();
      },
      { once: true },
    );
  });

  await wb.register();
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Kayıt, sayfanın ilk çizimiyle yarışmasın.
  window.addEventListener('load', () => {
    register().catch((error: unknown) => {
      console.warn('Servis çalışanı kaydedilemedi:', error);
    });
  });
}
