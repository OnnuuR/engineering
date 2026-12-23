/**
 * Adanın yuvası (`[data-hold]`) ada hazır olana dek ayrılan yüksekliğinde tutulur ve taşan kısmı
 * kırpılır (stil: kavram şablonu, `:not([data-ready])`); ada canlanırken içinde olan biten sayfanın
 * geri kalanını oynatmaz. Hazır olunca yuva bir kez bırakılır (`data-ready`) ve gerçek boyuna geçer.
 *
 * Yuva okurun gördüğü yerin üstündeyse boy farkı okunan satırı kaydırırdı: fark ölçülür ve sayfa
 * o kadar kaydırılır. Ölçü yuvanın alt kenarının ekrandaki yeridir, bırakmadan önce ve sonra. Kaydırma
 * sabitlemesi olan tarayıcı (Chrome, Firefox) farkı zaten kendisi kapatır, ölçülen fark sıfırdır;
 * olmayanda (Safari) düzeltmeyi bu kaydırma yapar. Yuva görünür alandaysa (ilk ziyaret, sayfanın başı)
 * kaydırılmaz: okur yuvanın içine bakıyordur, içerik yerinde kalır.
 */

/** Ada hiç hazır olmazsa (parçası ya da simülasyonun tanımı inmedi, beklenmeyen bir hata) yuva en geç bu süre sonra bırakılır. */
export const HOLD_TIMEOUT_MS = 5000;

/** Okurun gördüğü alanın üst kenarı [px]: sayfanın kaydırma payı (yapışkan çubukların altı). */
function readerTop(): number {
  return parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
}

const isHeld = (): boolean => document.querySelector('[data-hold]:not([data-ready])') !== null;

/**
 * Bırakmanın ardından gereken kaydırma [px]. `before`/`after`: yuvanın alt kenarının ekrandaki yeri
 * bırakmadan önce ve sonra; `readerTop`: okurun gördüğü alanın üst kenarı (yapışkan çubukların altı).
 * Yuva o kenarın üstünde bitmiyorsa ya da fark bir pikselden küçükse 0.
 */
export function releaseShift(before: number, after: number, readerTop: number): number {
  if (before > readerTop) return 0;
  const shift = after - before;
  return Math.abs(shift) >= 1 ? shift : 0;
}

/** Yuvayı bırakır (bir kez; bırakılmışsa bir şey yapmaz). */
export function releaseHold(slot: Element | null | undefined): void {
  if (!slot || slot.hasAttribute('data-ready')) return;
  const before = slot.getBoundingClientRect().bottom;
  slot.setAttribute('data-ready', '');
  const shift = releaseShift(before, slot.getBoundingClientRect().bottom, readerTop());
  if (shift !== 0) window.scrollBy({ top: shift, behavior: 'instant' });
}

/**
 * Geç gelen ada: yuva süre dolunca bırakıldı, ada sonra yerleşir ve yuvanın boyu o zaman değişir.
 * Bırakmadaki kural burada da geçerlidir: yuva okurun gördüğü alanın üstündeyse sayfa ölçülen boy
 * farkı kadar kaydırılır (`releaseShift`). Gözlem yalnızca bu yuvanın kendi boyunadır ve ada
 * yerleşince biter (`releaseHoldAfterFrames`), adanın parçası inemezse o anda (`releaseHoldsLater`); ada
 * hiç gelmezse `LATE_FOLLOW_MS` sonra.
 *
 * O süre boyunca tarayıcının kaydırma sabitlemesi kapalıdır (`overflow-anchor: none`): sabitleme
 * farkı bazen kapatır, bazen kapatmaz (Chrome'da yenilemede ada geç gelince kapatmadı, okunan satır
 * yüzlerce piksel kaydı). Açık kalsaydı kapattığı farkı betik bir kez daha kaydırırdı.
 */
export const LATE_FOLLOW_MS = 60_000;

interface Follower {
  /** Boy farkını hemen ölçer ve gerekiyorsa kaydırır. */
  check: () => void;
  stop: () => void;
}

const following = new Map<Element, Follower>();

/**
 * Bir yuvanın beklenmesi bitti (ada yerleşti ya da geç gelen adanın gözlemi bitti): bekleyen
 * `releaseHoldsLater` hata dinleyicisini kaldırıp kaldıramayacağına bakar.
 */
const waitEnded = new Set<() => void>();
const notifyWaitEnded = (): void => {
  for (const check of [...waitEnded]) check();
};

function followLateGrowth(slot: Element): void {
  if (following.has(slot) || typeof ResizeObserver === 'undefined') return;
  let height = slot.getBoundingClientRect().height;
  const check = (): void => {
    const box = slot.getBoundingClientRect();
    const shift = releaseShift(box.bottom - (box.height - height), box.bottom, readerTop());
    height = box.height;
    if (shift !== 0) window.scrollBy({ top: shift, behavior: 'instant' });
  };
  const resized = new ResizeObserver(check);
  // Ada yuvaya bağlanınca (yedek içerik gider, yer tutucu gelir; etkileri stil yazar) fark DOM'un
  // değiştiği görevde, sonraki karenin `requestAnimationFrame` işlerinden önce kapatılır. Boy
  // gözlemcisi bunu ancak bir kare sonra görüyordu: 1280x800'de okunan satır bir kare 69 px kaydı.
  const changed = new MutationObserver(check);
  const timer = setTimeout(() => stop(), LATE_FOLLOW_MS);
  const stop = (): void => {
    check();
    resized.disconnect();
    changed.disconnect();
    clearTimeout(timer);
    following.delete(slot);
    if (following.size === 0) document.documentElement.style.removeProperty('overflow-anchor');
    notifyWaitEnded();
  };
  following.set(slot, { check, stop });
  document.documentElement.style.setProperty('overflow-anchor', 'none');
  resized.observe(slot);
  changed.observe(slot, { childList: true, attributes: true, subtree: true });
}

/**
 * Ada hazır: görünüm yerleşti (Svelte DOM'u yazdı), iki kare sonra yuvası bırakılır. İlk karede
 * görünüm çizim alanını ölçer ve tuvalini kurar, ikincisinde yerleşim kesindir. Yuva süre dolunca
 * bırakılmışsa geç gelen adanın boy gözlemi o anda biter.
 */
export function releaseHoldAfterFrames(node: Element | null | undefined): void {
  const slot = node?.closest('[data-hold]');
  if (!slot) return;
  // Yuva süre dolunca bırakıldıysa görünümün gelişi hemen, aynı görevde düzeltilir; gözlemci ancak
  // sonraki karenin yerleşiminde görürdü.
  following.get(slot)?.check();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      releaseHold(slot);
      following.get(slot)?.stop();
      slot.setAttribute('data-settled', '');
      notifyWaitEnded();
    }),
  );
}

/** Adası hiç gelmeyecek yuvalar: adanın kendi parçası ya da beklediği simülasyon tanımı inemedi. */
const failed = new WeakSet<Element>();

/**
 * Adası gelmeyecek yuvanın yedek iletisi artık "yükleniyor" demez: şablonun yazdığı cümleyi
 * (`data-load-failed`) söyler. İleti baştan bir canlı bölgedir (`role="status"`); metni bir kez
 * değişir, yardımcı teknoloji onu bir kez okur. JavaScript kapalıyken bu kod çalışmaz, ileti olduğu
 * gibi kalır.
 */
function showLoadFailure(slot: Element): void {
  const message = slot.querySelector<HTMLElement>('[data-load-failed]');
  if (!message) return;
  message.textContent = message.dataset.loadFailed ?? '';
  message.removeAttribute('data-load-failed');
}

/**
 * Sayfadaki bütün yuvalar, ada hazır olmasa da `HOLD_TIMEOUT_MS` sonra bırakılır. Adası henüz
 * yerleşmemiş yuvanın sonraki boy değişimi okunan satırı oynatmaz (`followLateGrowth`).
 *
 * Adanın kendi parçası inemezse (Astro bir saniye sonra bir kez daha dener) Astro adadan
 * `astro:hydration-error` yayar (kabarcıklanır); sayfanın simülasyon tanımı inemezse de öyle olur, çünkü
 * ada modülü onu bekler (`afterPageSim`). Yuva o anda bırakılır, yedek iletisi inemediğini
 * söyler (`showLoadFailure`) ve geç gelen ada beklenmez. Beklenseydi kaydırma sabitlemesi bütün sayfada 60 s kapalı
 * kalırdı. (Görünümün parçası inemezse ada hata iletisini kendisi gösterir ve yuvayı bırakır.)
 *
 * Hata dinleyicisi, adası gelebilecek yuva kalmayınca kalkar: her yuva yerleşmiş ya da inememişse,
 * süre dolduktan sonra da geç gelen adaların gözlemi bitince. Süre sayacı da o anda durur.
 */
export function releaseHoldsLater(root: ParentNode & EventTarget = document): void {
  const listening = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const waiting = (slot: Element): boolean =>
    timedOut ? following.has(slot) : !slot.hasAttribute('data-settled') && !failed.has(slot);
  const stopIfDone = (): void => {
    if ([...root.querySelectorAll('[data-hold]')].some(waiting)) return;
    listening.abort();
  };
  waitEnded.add(stopIfDone);
  listening.signal.addEventListener('abort', () => {
    waitEnded.delete(stopIfDone);
    clearTimeout(timer);
  });

  root.addEventListener(
    'astro:hydration-error',
    (event) => {
      const slot = (event.target as Element | null)?.closest?.('[data-hold]');
      if (!slot) return;
      failed.add(slot);
      showLoadFailure(slot);
      releaseHold(slot);
      following.get(slot)?.stop();
      stopIfDone();
    },
    { signal: listening.signal },
  );
  timer = setTimeout(() => {
    timedOut = true;
    for (const slot of root.querySelectorAll('[data-hold]')) {
      const late = !slot.hasAttribute('data-settled') && !failed.has(slot);
      releaseHold(slot);
      if (late) followLateGrowth(slot);
    }
    stopIfDone();
  }, HOLD_TIMEOUT_MS);
}

/**
 * Yenilemede ve geri/ileri gezinmede tarayıcı eski konumu ayrıştırma bitince, ilk boyamadan önce
 * okunan öğeye göre geri yükler; yuvalar tutulurken bu doğrudur. Chrome ise yükleme biterken kayıtlı
 * piksel konumunu bir kez daha uygulayabilir. O piksel yuvaların bırakılmış hâline göredir; yuva hâlâ
 * ayrılan yüksekliğindeyken okunan satır iki boyun farkı kadar (yüzlerce piksel) kayardı ve bırakmada
 * da orada kalırdı.
 *
 * İlk geri yükleme olduysa (sayfa en üstte değil) ve bir yuva tutuluyorsa sayfa, bu yükleme için
 * tarayıcının geri yüklemesini kapatır (`history.scrollRestoration = 'manual'`, standart ayar).
 * Konumu betik tutmaz; yalnızca tarayıcının ikinci, yanlış uygulaması olmaz. Ayar yükleme bittikten
 * sonra eski hâline döner: sonraki yenileme ve geri/ileri gezinme yine geri yüklenir. İlk geri
 * yükleme sayfa yeterince uzamadığı için yüklemeye kaldıysa konum henüz 0'dır; ayara dokunulmaz.
 */
export function skipLateRestore(): void {
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (navigation?.type !== 'reload' && navigation?.type !== 'back_forward') return;
  if (window.scrollY <= 0 || !isHeld() || !('scrollRestoration' in history)) return;
  if (history.scrollRestoration !== 'auto') return;
  history.scrollRestoration = 'manual';
  // Ayar hangi yoldan dönerse dönsün (yükleme bitti ya da sayfa bırakıldı) iki dinleyici de kalkar.
  const listening = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const restore = (): void => {
    listening.abort();
    clearTimeout(timer);
    history.scrollRestoration = 'auto';
  };
  addEventListener('pagehide', restore, { once: true, signal: listening.signal });
  // Tarayıcının yükleme sonundaki geri yüklemesi `load` olayının görevinde gelir; ayar ondan sonra döner.
  const afterLoad = (): void => {
    timer = setTimeout(restore, 0);
  };
  if (document.readyState === 'complete') afterLoad();
  else addEventListener('load', afterLoad, { once: true, signal: listening.signal });
}
