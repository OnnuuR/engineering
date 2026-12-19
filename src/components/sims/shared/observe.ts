/**
 * Görünümün çizim alanını izleyen gözlemciler: kutunun boyutu ve ekranın piksel oranı. İkisi de
 * tuvalin piksel boyutunu belirler; görünüm `onMount` içinde kurar, dönüşte söker.
 */

/** Tuvalin piksel oranının üst sınırı. */
export const MAX_DPR = 2;

export interface StageSize {
  width: number;
  height: number;
}

/** Tuvalin çizileceği piksel oranı. */
export function canvasPixelRatio(): number {
  return Math.min(MAX_DPR, window.devicePixelRatio || 1);
}

/**
 * Kutunun boyunu CSS verir (`STAGES`, views.ts); tuval ölçülen kutuyu tam piksele aşağı
 * yuvarlayarak doldurur: kesirli bir kutuda da piksel boyutu CSS boyutunun tam katıdır.
 * `onresize` yalnızca yuvarlanmış boyut değişince çağrılır. Dönen işlev gözlemciyi söker.
 */
export function observeStageSize(root: Element, onresize: (size: StageSize) => void): () => void {
  let width = 0;
  let height = 0;
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const nextWidth = Math.floor(entry.contentRect.width);
    const nextHeight = Math.floor(entry.contentRect.height);
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    onresize({ width, height });
  });
  observer.observe(root);
  return () => observer.disconnect();
}

/**
 * Piksel oranı değişince (pencere başka ekrana taşındı, tarayıcı yakınlaştırması) tuvalin
 * piksel boyutu da değişmeli. Sorgu o anki orana bağlıdır; her değişimde yeniden kurulur ve
 * `onchange` çağrılır. `signal` iptal edilince dinleyici kalkar.
 */
export function watchPixelRatio(onchange: () => void, signal: AbortSignal): void {
  window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
    'change',
    () => {
      watchPixelRatio(onchange, signal);
      onchange();
    },
    { once: true, signal },
  );
}
