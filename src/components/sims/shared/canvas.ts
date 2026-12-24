import { symbolParts } from '@/lib/symbols';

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

type Draw = 'strokeText' | 'fillText';

/**
 * Yazıyı, arkasında zemin renginde bir haleyle yazdırır: `write` önce hale, sonra dolgu için çağrılır. Değer
 * etiketleri eğrilerin ve çizgilerin geçtiği yerde durur; halesiz metnin ortasından geçen eğri, üstü
 * çizili (yani "geçersiz") bir değer gibi okunur.
 */
function withHalo(ctx: CanvasRenderingContext2D, write: (draw: Draw) => void): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = BACKDROP;
  write('strokeText');
  ctx.restore();
  write('fillText');
}

/** Alt simgesiz metni haleyle yazar; yazı tipini, hizayı ve rengi çağıran kurar. Alt simgeli etiketi `writeLabel` yazar. */
export function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number): void {
  // Sonlu olmayan `maxWidth` ile tuval hiçbir şey çizmez; sınır yoksa bağımsız değişken verilmez.
  const limit = Number.isFinite(maxWidth) ? [maxWidth] : [];
  withHalo(ctx, (draw) => ctx[draw](text, x, y, ...limit));
}

/** Alt simgenin boyu [px]: HTML'deki `sub` ile aynı kat (0,75; global.css), ama 9 px'in altına inmez. */
export const subSize = (size: number): number => Math.max(9, 0.75 * size);
/** Alt simgenin satırın ortasından inişi, yazı boyunun katı olarak; taban çizgisine göre yaklaşık 0,15 em eder. */
const SUB_DROP = 0.24;

/** Etiketin tek yazı tipiyle yazılan bir parçası; `drop` satırın ortasından inişidir. */
type Run = [text: string, font: string, width: number, drop: number];

/** Metnin soldan sağa parçaları, her biri kendi yazı tipiyle ölçülmüş (alt simge küçük boyla). */
const runsOf = (ctx: CanvasRenderingContext2D, text: string, size: number, weight: number): Run[] =>
  symbolParts(text).map((part, i) => {
    const font = `${weight} ${i % 2 ? subSize(size) : size}px ${FONT}`;
    ctx.font = font;
    return [part, font, ctx.measureText(part).width, i % 2 ? size * SUB_DROP : 0];
  });

const widthOf = (runs: readonly Run[]): number => runs.reduce((sum, [, , width]) => sum + width, 0);

/** Tuvalin yazı ölçüsü; `placeLabels` bunu alır. Alt simge kendi boyuyla sayılır: genişlik, `writeLabel`in yazdığıdır. */
export const measureIn =
  (ctx: CanvasRenderingContext2D): Measure =>
  (text, size, weight) =>
    widthOf(runsOf(ctx, text, size, weight));

/** Yeri belli bir etiket: `x` hizaya, `y` satırın ortasına göredir. `maxWidth`ten geniş yazı ona sıkıştırılır. */
export interface WrittenLabel {
  text: string;
  x: number;
  y: number;
  align: 'left' | 'center' | 'right';
  size: number;
  weight?: number;
  maxWidth?: number;
}

/**
 * Etiketi alt simgeleriyle (`T_H`), arkasında haleyle yazar. `halo: false`: yazı açık renkli bir şeklin üstündedir, hale orada
 * leke olurdu. Tuvalin yazı tipini, hizasını ve dolgu rengini değiştirir; ardından yazan kod kendininkini kurar.
 */
export function writeLabel(
  ctx: CanvasRenderingContext2D,
  { text, x, y, align, size, weight = 400, maxWidth = Infinity }: WrittenLabel,
  color: string,
  halo = true,
): void {
  const runs = runsOf(ctx, text, size, weight);
  const natural = widthOf(runs);
  const squeeze = Math.min(1, maxWidth / natural);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  // Bütün parçaların halesi dolgularından önce çizilir; sırayla çizilseydi alt simgenin halesi tabanın kenarını örterdi.
  const write = (draw: Draw): void => {
    let left = x - { left: 0, center: 0.5, right: 1 }[align] * natural * squeeze;
    for (const [part, font, width, drop] of runs) {
      ctx.font = font;
      ctx[draw](part, left, y + drop, ...(squeeze < 1 ? [width * squeeze] : []));
      left += width * squeeze;
    }
  };
  if (halo) withHalo(ctx, write);
  else write('fillText');
}
