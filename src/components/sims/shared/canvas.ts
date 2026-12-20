/**
 * Tuvale çizen görünümlerin ortak parçaları: site renklerinin okunması, renk hesabı ve
 * halelenmiş yazı. Hangi simülasyonun çizildiğinden bağımsızdır; sahneye özgü her şey
 * (yerleşim, ölçek, çizim sırası) görünümün kendi `renderer.ts` dosyasındadır.
 */
export interface Theme {
  text: string;
  muted: string;
  border: string;
  surface: string;
  staticColor: string;
  staticDeep: string;
  staticPale: string;
  dynamic: string;
  elevation: string;
  loss: string;
  /** İşaretli dilim (süreklilik): aynı hacmin izlendiği vurgu; hiçbir terimin rengi değildir */
  mark: string;
  warn: string;
  bad: string;
}

export type Rgb = readonly [number, number, number];

/** Tuvalde bir metnin, sütunun ya da bölgenin kapladığı dikdörtgen [px]. */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Yazının genişliği [px]: tuvalin ölçümü (`ctx.measureText`), yazı boyu ve kalınlığıyla. */
export type Measure = (text: string, size: number, weight: number) => number;

/**
 * Tuvale yazılan bir metnin kutusu: `x` hizalamaya (`textAlign`), `y` taban çizgisine (`textBaseline`,
 * alt kenar ya da orta) göredir.
 */
export function textBox(
  x: number,
  y: number,
  width: number,
  size: number,
  align: 'left' | 'center' | 'right',
  baseline: 'bottom' | 'middle' = 'bottom',
): Box {
  const left = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
  const top = baseline === 'bottom' ? y - size : y - size / 2;
  return { left, right: left + width, top, bottom: top + size };
}

/** İki kutu, aralarında yatayda `padX`, dikeyde `padY` boşluk kalmayacak kadar yakın mı? */
export function overlaps(a: Box, b: Box, padX: number, padY = padX): boolean {
  return a.left < b.right + padX && a.right > b.left - padX && a.top < b.bottom + padY && a.bottom > b.top - padY;
}

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
/** Vurgulanmayan katmanların saydamlığı: bir terim öne çıkarılınca ötekiler bu kadar solar. */
export const DIM_ALPHA = 0.2;
/**
 * Sıvının üstüne çizilen ince işaretlerin (akış izleri, oklar) koyu kılıfı. Sıvının tonu basınçla
 * en açık maviden en koyusuna değişir; kılıf olmadan açık renkli işaret açık mavinin üstünde
 * kaybolur (turuncu iz için kontrast 1,5:1'de kalır).
 */
export const CASING = 'rgb(6 18 31 / 0.55)';
/** Sahnenin zemin rengi (görünümün `.stage` kutusu); etiketlerin arkasındaki hale bu renktedir. */
export const BACKDROP = '#0c1324';

export function readTheme(element: Element): Theme {
  const style = getComputedStyle(element);
  const v = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    text: v('--text', '#e8edf7'),
    muted: v('--muted', '#a3b0cb'),
    border: v('--border', '#2a3757'),
    surface: v('--surface', '#121a2e'),
    staticColor: v('--c-static', '#6aa8ff'),
    staticDeep: v('--c-static-deep', '#1d4ed8'),
    staticPale: v('--c-static-pale', '#cfe1ff'),
    dynamic: v('--c-dynamic', '#ff9d4d'),
    elevation: v('--c-elevation', '#5fd38d'),
    loss: v('--c-loss', '#8e9bb5'),
    mark: v('--c-mark', '#f472b6'),
    warn: v('--warn', '#fbbf24'),
    bad: v('--bad', '#ff7b7b'),
  };
}

export function parseHex(color: string): Rgb {
  const hex = color.replace('#', '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  const n = Number.parseInt(full, 16);
  if (full.length !== 6 || Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `a` ile `b` arasında, `t` (0-1 arasına sıkıştırılır) oranındaki renk. */
export function mix(a: Rgb, b: Rgb, t: number): string {
  const c = Math.min(1, Math.max(0, t));
  const ch = (i: 0 | 1 | 2) => Math.round(a[i] + (b[i] - a[i]) * c);
  return `rgb(${ch(0)} ${ch(1)} ${ch(2)})`;
}

export function withAlpha(color: string, alpha: number): string {
  const [r, g, b] = parseHex(color);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

/**
 * Metni, arkasında zemin renginde bir haleyle yazar. Değer etiketleri eğrilerin
 * ve çizgilerin geçtiği yerde durur; halesiz metnin ortasından geçen eğri, üstü
 * çizili (yani "geçersiz") bir değer gibi okunur.
 */
export function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number): void {
  // Sonlu olmayan `maxWidth` ile tuval hiçbir şey çizmez; sınır yoksa bağımsız değişken verilmez.
  const limit = maxWidth !== undefined && Number.isFinite(maxWidth) ? [maxWidth] : [];
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = BACKDROP;
  ctx.strokeText(text, x, y, ...limit);
  ctx.restore();
  ctx.fillText(text, x, y, ...limit);
}
