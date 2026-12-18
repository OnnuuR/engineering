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
  const readerTop = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const before = slot.getBoundingClientRect().bottom;
  slot.setAttribute('data-ready', '');
  const shift = releaseShift(before, slot.getBoundingClientRect().bottom, readerTop);
  if (shift !== 0) window.scrollBy({ top: shift, behavior: 'instant' });
}

/**
 * Ada hazır: görünüm yerleşti (Svelte DOM'u yazdı), iki kare sonra yuvası bırakılır. İlk karede
 * görünüm çizim alanını ölçer ve tuvalini kurar, ikincisinde yerleşim kesindir.
 */
export function releaseHoldAfterFrames(node: Element | null | undefined): void {
  const slot = node?.closest('[data-hold]');
  if (!slot) return;
  requestAnimationFrame(() => requestAnimationFrame(() => releaseHold(slot)));
}

/** Sayfadaki bütün yuvalar, ada hazır olmasa da `HOLD_TIMEOUT_MS` sonra bırakılır. */
export function releaseHoldsLater(root: ParentNode = document): void {
  setTimeout(() => {
    for (const slot of root.querySelectorAll('[data-hold]')) releaseHold(slot);
  }, HOLD_TIMEOUT_MS);
}

/**
 * Yenilemede ve geri/ileri gezinmede tarayıcı eski konumu ilk boyamadan önce okunan öğeye göre geri
 * yükler; yuvalar tutulurken bu doğrudur. Chrome ise sayfa yüklenince (sayfa o arada kendisi
 * kaydırmadıysa) kayıtlı piksel konumunu bir kez daha uygular. O piksel, yuvaların bırakılmış hâline
 * göredir; yuva hâlâ ayrılan yüksekliğindeyken okunan satır, iki boyun farkı kadar (telefonda yüzlerce
 * piksel) kayardı ve bırakmada da orada kalırdı. Yükleme anında tutulan bir yuva varsa ve sayfa bir konuma
 * yüklenmişse konum açık bir kaydırmayla (bir piksel geri, bir piksel ileri; aynı görevde, boyanmaz)
 * sabitlenir: tarayıcı sayfanın kendi kaydırdığı konumu ezmez.
 */
export function keepRestoredScroll(): void {
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (navigation?.type !== 'reload' && navigation?.type !== 'back_forward') return;
  const keep = (): void => {
    if (window.scrollY <= 0 || !document.querySelector('[data-hold]:not([data-ready])')) return;
    window.scrollBy({ top: -1, behavior: 'instant' });
    window.scrollBy({ top: 1, behavior: 'instant' });
  };
  if (document.readyState === 'complete') keep();
  else addEventListener('load', keep, { once: true });
}
