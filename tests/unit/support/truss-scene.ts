import { BACKDROP, type Box, type Measure, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { computeLayout, type Layout } from '@/components/sims/truss/geometry';
import { drawScene } from '@/components/sims/truss/renderer';
import { stage } from '@/components/sims/truss/stage';
import { sceneTexts } from '@/components/sims/truss/text';
import { trussSim, type TrussParams } from '@/lib/sim/truss.sim';
import { recordingCanvas, type DrawnShape, type DrawnText } from './recording-canvas';
import { cutPlace } from './truss-joints';

/**
 * Kafes sahnesinin çizim kaydı: oklar, raptiye, kesim çizgisi ve yazıların kaçınması gereken her şey, ürünün
 * geometrisinden değil tuvale giden çağrılardan okunur.
 */
export const INK = { tension: '#ff8800', compression: '#0000ff', pin: '#ff00aa', cut: '#ffff00', external: '#ffffff', muted: '#aaaaaa', border: '#222222' } as const;
const THEME = {
  text: INK.external, muted: INK.muted, border: INK.border, surface: '#111111', dynamic: INK.tension, staticColor: INK.compression, mark: INK.pin, warn: INK.cut,
} as Theme;

export type Spot = readonly [x: number, y: number];
export interface DrawnArrow {
  color: string;
  alpha: number;
  tail: Spot;
  tip: Spot;
  width: number;
}

export const layoutAt = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));

export interface Drawing {
  l: Layout;
  texts: DrawnText[];
  shapes: DrawnShape[];
  /** Üstteki köprünün ve büyütmenin okları: uç üçgeni ile hemen ardından çizilen gövde */
  over: DrawnArrow[];
  zoom: DrawnArrow[];
  said: string[];
}

const plain = (text: string) => text.replace(/\s/g, ' ');

interface Options {
  width?: number;
  /** Tarayıcının ölçtüğü tuval boyu; verilmezse CSS'in o genişlikte verdiği */
  height?: number;
  locked?: boolean;
  measure?: Measure;
  /** Kesimin ara yeri [m]; verilmezse kesim durduğu yerdedir. Yazılar o yerin kestiği çaprazınkidir. */
  x?: number;
  open?: number;
}

export function drawTruss(p: TrussParams, { width = 330, height, locked = false, measure, x = cutPlace(p.cut), open = locked ? 0 : 1 }: Options = {}): Drawing {
  const l = height === undefined ? layoutAt(width) : computeLayout(width, height);
  const { ctx, recording } = recordingCanvas();
  if (measure) {
    ctx.measureText = (text: string) => {
      const [weight, size] = ctx.font.split(' ');
      return { width: measure(text, parseFloat(size!), Number(weight)) } as TextMetrics;
    };
  }
  drawScene(ctx, l, { x, a: p.a, seek: p.seek, locked, open, texts: sceneTexts(trussSim.solve({ ...p }), p.seek) }, THEME);
  const { texts, shapes } = recording;
  // Büyütmenin çerçevesi üstteki köprüden sonra çizilir; ondan sonraki oklar büyütmenindir.
  const card = shapes.findIndex(({ color }) => color === INK.border);
  const arrowsIn = (from: number, to: number): DrawnArrow[] =>
    shapes.slice(from, to).flatMap((head, i, part) => {
      const shaft = part[i + 1];
      if (head.kind !== 'fill' || head.points.length !== 3 || shaft?.kind !== 'stroke' || shaft.points.length !== 2 || shaft.color !== head.color) return [];
      return [{ color: head.color, alpha: head.alpha, tail: shaft.points[0]!, tip: head.points[0]!, width: shaft.lineWidth }];
    });
  return { l, texts, shapes, over: arrowsIn(0, card), zoom: arrowsIn(card, shapes.length), said: texts.map(({ text }) => plain(text)) };
}

/** Kaydedilen dairenin merkezi (yay, kutusunun iki köşesiyle kaydedilir) */
export const centreOf = ({ left, right, top, bottom }: Box): Spot => [(left + right) / 2, (top + bottom) / 2];
/** Raptiyenin başı: pembe dolu daire */
export const pinsOf = ({ shapes }: Drawing): Spot[] => shapes.filter(({ kind, color, points }) => kind === 'fill' && color === INK.pin && points.length === 2).map(centreOf);

/** İki doğrunun kesişimi; paralelse `null` */
export function crossingOf([a, b]: readonly [Spot, Spot], [c, d]: readonly [Spot, Spot]): Spot | null {
  const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const cross = ux * vy - uy * vx;
  if (Math.abs(cross) < 1e-6 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return null;
  const s = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / cross;
  return [a[0] + s * ux, a[1] + s * uy];
}

const crosses = (box: Box, [ax, ay]: Spot, [bx, by]: Spot, pad: number): boolean => {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
  for (let i = 0; i <= steps; i++) {
    const [x, y] = [ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps];
    if (x > box.left - pad && x < box.right + pad && y > box.top - pad && y < box.bottom + pad) return true;
  }
  return false;
};

/**
 * Yazıların birbirine, tuvalin kenarına ve çizilen şekillere binmeleri. Yalnızca ayrılmış sağ parça (saydamlığı 0,31'in
 * altında) yazının arkasından geçebilir. Yazılar verilmezse kaydın kendi yazılarıdır; tarayıcı testi gerçek yazı tipiyle
 * ölçülmüş kutuları verir.
 */
export function clashesOf({ l, shapes, texts: own }: Drawing, texts: ReadonlyArray<{ text: string } & Box> = own): string[] {
  const found = new Set<string>();
  const solid = shapes.filter(({ alpha, color }) => alpha > 0.31 && color !== BACKDROP && color !== INK.border && !color.startsWith('rgb(255 255 255 / 0.0'));
  const discs = solid.filter(({ kind, points }) => kind === 'fill' && points.length <= 3);
  // Daire iki köşeyle kaydedilir: dolgusu kutu olarak sayılır, çevresi çizgi sayılmaz.
  const rims = new Set(shapes.filter(({ kind, points }) => kind === 'fill' && points.length === 2).map(({ points }) => points.join()));
  const lines = solid.filter(({ kind, points }) => kind === 'stroke' && !rims.has(points.join()));
  texts.forEach((a, i) => {
    const name = plain(a.text);
    if (a.left < 0 || a.right > l.width || a.top < 0 || a.bottom > l.height) found.add(`"${name}" tuvalin dışında`);
    for (const b of texts.slice(i + 1)) if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) found.add(`"${name}" × "${plain(b.text)}"`);
    for (const { left, right, top, bottom, color } of discs) if (a.left < right && a.right > left && a.top < bottom && a.bottom > top) found.add(`"${name}" × dolu ${color}`);
    for (const { points, color, lineWidth } of lines) if (points.some((p, k) => k > 0 && crosses(a, points[k - 1]!, p, lineWidth / 2 - 1))) found.add(`"${name}" × çizgi ${color}`);
  });
  return [...found];
}
