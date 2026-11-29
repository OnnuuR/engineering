/**
 * Servis çalışanı kaydı ve "yeni sürüm hazır" bildirimi.
 * Güncelleme kullanıcı onaylıdır: yeni sürüm arka planda iner, sayfa ancak
 * kullanıcı "Yenile"ye basınca değişir. Böylece simülasyonla uğraşan biri
 * sayfanın altından çekilmesiyle karşılaşmaz.
 *
 * Servis çalışanı sekmeler arasında ortaktır. Bir sekmede onaylanan sürüm öbür
 * sekmeleri de devralır ve eski sürümün dosyalarını ön-önbellekten siler; o
 * sekmelerdeki belge eski kalır. Onlar da yenilenmez (aynı söz geçerli), ama
 * bildirimleri açık ve düğmeleri çalışır durumda kalır. Eski belgenin sonradan
 * isteyeceği dosyalar (ekrana girince canlanan bölümler, kart kaydı) artık
 * önbellekte olmadığı için bildirim bunu da söyler; yoksa çalışmayan bir bölümü
 * "Yenile" düğmesine bağlayan hiçbir şey olmazdı.
 */
const STALE_MESSAGE = 'Site güncellendi. Sayfayı yenileyene kadar bazı bölümler çalışmayabilir.';

async function register(): Promise<void> {
  const toast = document.getElementById('sw-toast');
  const button = toast?.querySelector<HTMLButtonElement>('[data-sw-reload]');
  const message = toast?.querySelector<HTMLElement>('[data-sw-message]');
  if (!toast || !button) return;

  const { Workbox } = await import('workbox-window');
  const wb = new Workbox('/sw.js');
  let registration: ServiceWorkerRegistration | undefined;
  /** Bu sekmede "Yenile"ye basıldı; yeni çalışan devralınca sayfa yenilenecek. */
  let accepted = false;
  // workbox-window'un `isUpdate` bayrağı kayıt anında sabitlenir: ilk ziyarette açık
  // kalan sekmede sonraki güncellemeler için de `false` kalır. Denetim burada izlenir.
  let controlled = navigator.serviceWorker.controller !== null;

  const prompt = () => {
    toast.hidden = false;
    button.disabled = false;
  };

  wb.addEventListener('waiting', prompt);

  wb.addEventListener('controlling', () => {
    // İlk kurulumda da devralma olur (clientsClaim); o an belge zaten günceldir.
    const firstInstall = !controlled;
    controlled = true;
    if (accepted) window.location.reload();
    // Güncellemeyi başka bir sekme onayladı: bu belge artık eski sürüm.
    else if (!firstInstall) {
      if (message) message.textContent = STALE_MESSAGE;
      toast.dataset.stale = '';
      prompt();
    }
  });

  button.addEventListener('click', () => {
    button.disabled = true;
    if (registration?.waiting) {
      accepted = true;
      wb.messageSkipWaiting();
    } else {
      // Bekleyen sürüm başka bir sekmede çoktan etkinleşti; atlatılacak bekleme yok.
      window.location.reload();
    }
  });

  registration = await wb.register();
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Kayıt, sayfanın ilk çizimiyle yarışmasın.
  window.addEventListener('load', () => {
    register().catch((error: unknown) => {
      console.warn('Servis çalışanı kaydedilemedi:', error);
    });
  });
}
