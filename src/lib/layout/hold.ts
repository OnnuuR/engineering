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

/** Ada hiç hazır olmazsa (parçası inmedi, beklenmeyen bir hata) yuva en geç bu süre sonra bırakılır. */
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
 * yerleşince biter (`releaseHoldAfterFrames`); ada hiç gelmezse `LATE_FOLLOW_MS` sonra.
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
  const timer = setTimeout(() => stop(), LATE_FOLLOW_MS);
  const stop = (): void => {
    check();
    resized.disconnect();
    clearTimeout(timer);
    following.delete(slot);
    if (following.size === 0) document.documentElement.style.removeProperty('overflow-anchor');
  };
  following.set(slot, { check, stop });
  document.documentElement.style.setProperty('overflow-anchor', 'none');
  resized.observe(slot);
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
    }),
  );
}

/**
 * Sayfadaki bütün yuvalar, ada hazır olmasa da `HOLD_TIMEOUT_MS` sonra bırakılır. Adası henüz
 * yerleşmemiş yuvanın sonraki boy değişimi okunan satırı oynatmaz (`followLateGrowth`).
 */
export function releaseHoldsLater(root: ParentNode = document): void {
  setTimeout(() => {
    for (const slot of root.querySelectorAll('[data-hold]')) {
      const late = !slot.hasAttribute('data-settled');
      releaseHold(slot);
      if (late) followLateGrowth(slot);
    }
  }, HOLD_TIMEOUT_MS);
}

/**
 * Yenilemede ve geri/ileri gezinmede tarayıcı eski konumu ayrıştırma sırasında, ilk boyamadan önce
 * okunan öğeye göre geri yükler; yuvalar tutulurken bu doğrudur. Chrome ise yükleme biterken kayıtlı
 * piksel konumunu bir kez daha uygulayabilir. O piksel yuvaların bırakılmış hâline göredir; yuva hâlâ
 * ayrılan yüksekliğindeyken okunan satır iki boyun farkı kadar (yüzlerce piksel) kayardı ve bırakmada
 * da orada kalırdı (kaydırma sabitlemesi onu yanlış yerinde tutar).
 *
 * Sayfa betiği çalıştığında (ayrıştırma bitti, ilk geri yükleme yapıldı) sayfa en üstte değilse ve bir
 * yuva tutuluyorsa, okurun gördüğü alanın üst kenarındaki öğe ve yeri not edilir. Yuvalar tutulduğu
 * sürece her kaydırmada öğe yerinden oynadıysa geri kaydırılır; kaydırma olayı boyamadan önce gelir,
 * yanlış konum ekrana çıkmaz. Yalnızca o süre içindir: son yuva bırakılınca, okur sayfaya dokununca
 * (tekerlek, dokunma, tuş, işaretçi) ya da `HOLD_TIMEOUT_MS` dolunca biter. Yuvaların bırakılması
 * öğeyi oynatmaz (`releaseHold`), düzeltmeyle çakışmaz. İlk geri yükleme sayfa yeterince uzamadığı
 * için yüklemeye kaldıysa konum henüz 0'dır; dokunulmaz.
 */
export function keepRestoredScroll(): void {
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (navigation?.type !== 'reload' && navigation?.type !== 'back_forward') return;
  if (window.scrollY <= 0 || !isHeld()) return;
  const top = readerTop();
  const hit = document.elementFromPoint(window.innerWidth / 2, Math.min(top + 1, window.innerHeight - 1));
  // Tutulan yuvanın içindeki öğe ada canlanınca değişir; yuvanın kendisi yerinde durur.
  const anchor = hit?.closest('[data-hold]:not([data-ready])') ?? hit;
  if (!anchor) return;
  const at = anchor.getBoundingClientRect().top;
  // Açık bir kaydırma (bir piksel geri, bir piksel ileri; aynı görevde, boyanmaz) tarayıcının bekleyen
  // geri yüklemesini çoğu zaman iptal eder. Yükleme olayında ve hemen ardından da yapılır.
  const nudge = (): void => {
    if (!isHeld() || window.scrollY <= 0) return;
    window.scrollBy({ top: -1, behavior: 'instant' });
    window.scrollBy({ top: 1, behavior: 'instant' });
  };
  nudge();
  const done = new AbortController();
  const { signal } = done;
  const stop = () => done.abort();
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
    addEventListener(type, stop, { capture: true, passive: true, signal });
  }
  addEventListener(
    'scroll',
    () => {
      if (!isHeld()) return stop();
      const shift = anchor.getBoundingClientRect().top - at;
      if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: 'instant' });
    },
    { passive: true, signal },
  );
  addEventListener('load', nudge, { once: true, signal });
  addEventListener('pageshow', nudge, { once: true, signal });
  setTimeout(stop, HOLD_TIMEOUT_MS);
}
