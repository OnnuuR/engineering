import { amplitudeRatio, decibels, straightLine, type LowPass } from '@/lib/physics/bode';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Merdiven: genlik eğrisinin alanı, solda dB, sağda onun söylediği kat; iki ekseni de sabittir.
 * Dalgalar: girişin ve çıkışın aynı zaman aralığındaki (iki tur) iki paneli, aralarında duvar. Çubuklar: iki genlik,
 * tek DOĞRUSAL ölçekte; girişin çubuğu ölçeğin bütünüdür.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Pixel = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  /** Yazı boyu [px] */
  font: number;
  /** Merdiven: rayları sol ve sağ kenarı, basamakları `RUNGS` */
  plot: Rect;
  input: Rect;
  output: Rect;
  /** Duvarların durduğu yerin ortası, 1 s'lik zaman sabitinin kalınlığı ve iki duvarın arası [px] */
  wall: { center: number; perSecond: number; gap: number };
  /** İki genlik çubuğu; `w` girişin boyudur */
  bars: { x: number; w: number; h: number; input: number; output: number };
}

/** Genlik ekseninin basamakları [dB] */
export const RUNGS = [0, -20, -40, -60, -80] as const;
export const OMEGA_TICKS = [0.1, 1, 10, 100] as const;
/** Dalga panellerinin yatay ekseni zamandır, sağ sonrası; ölçeği frekansla değişir ve hep iki tur gösterilir. */
export const TURNS = 2;
/** Çubukların altındaki cetvelin işaretleri: genlik oranı ve dB karşılığı */
export const RULER = [
  { ratio: 1, text: '0 dB' },
  { ratio: 0.5, text: '−6 dB' },
  { ratio: 0.1, text: '−20 dB' },
] as const;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const edge = compact ? 6 : 10;
  const row = font + 5;

  // Çubuklar ve cetvel en altta.
  const barH = compact ? 12 : 14;
  const output = height - row - 4 - barH;
  const input = output - 6 - barH;
  const bars = { x: edge + 3.6 * font, w: width - 2 * edge - 7.6 * font, h: barH, input, output };

  // Merdivenin solunda dB, sağında katlar.
  const [left, right] = [3.4 * font, 5.6 * font];
  const head = row + 9;
  const roomy = width >= 700;
  const [perSecond, gap] = [roomy ? 32 : 22, roomy ? 26 : 20];
  const between = 2 * perSecond + gap + (roomy ? 24 : 14);
  const waves = (from: number, y: number, tallest: number) => {
    const w = (width - edge - from - between) / 2;
    const h = Math.min(tallest, 1.6 * w);
    const top = y - h / 2;
    return {
      input: { x: from, y: top, w, h },
      output: { x: width - edge - w, y: top, w, h },
      wall: { center: (from + width - edge) / 2, perSecond, gap },
    };
  };
  if (compact) {
    const h = 58;
    const y = input - 12 - row - h;
    const plot: Rect = { x: left, y: head, w: width - left - right, h: y - 2 * row - 8 - head };
    return { width, height, font, plot, ...waves(edge, y + h / 2, h), bars };
  }
  const bottom = input - 14;
  const plot: Rect = { x: left, y: head, w: 0.57 * width - left - right, h: bottom - row - head };
  return { width, height, font, plot, ...waves(plot.x + plot.w + right + 8, (head + bottom) / 2, 200), bars };
}

const DECADES = Math.log10(OMEGA_TICKS.at(-1)! / OMEGA_TICKS[0]);
export const omegaX = (l: Layout, omega: number): number => l.plot.x + (l.plot.w * Math.log10(omega / OMEGA_TICKS[0])) / DECADES;
export const dbY = (l: Layout, db: number): number => l.plot.y + (l.plot.h * db) / RUNGS.at(-1)!;

/** Genlik eğrisi, dekat başına kırk noktayla */
export const curveOf = (l: Layout, system: LowPass): Pixel[] =>
  Array.from({ length: 40 * DECADES + 1 }, (_, i) => {
    const omega = OMEGA_TICKS[0] * 10 ** (i / 40);
    return [omegaX(l, omega), dbY(l, decibels(amplitudeRatio(omega, system)))];
  });

/** Köşeli yaklaşık çizim: düzlük, köşe, yokuş */
export const straightOf = (l: Layout, system: LowPass): Pixel[] =>
  [OMEGA_TICKS[0], system.corner, OMEGA_TICKS.at(-1)!].map((omega) => [omegaX(l, omega), dbY(l, straightLine(omega, system))]);

const FULL = 2 * Math.PI * TURNS;
/** Dalganın genliği [px], genlik oranı 1 iken */
const swing = (panel: Rect): number => panel.h / 2 - 2;
/** Açının [rad] paneldeki yatay yeri */
export const angleX = (panel: Rect, angle: number): number => panel.x + (panel.w * angle) / FULL;
/** ratio·sin(θ + phase): yukarı artıdır; eksi faz dalgayı sağa, yani sonraya kaydırır. */
const waveY = (panel: Rect, ratio: number, phase: number, angle: number): number =>
  panel.y + panel.h / 2 - swing(panel) * ratio * Math.sin(angle + phase);
export const waveOf = (panel: Rect, ratio: number, phase: number): Pixel[] =>
  Array.from({ length: 121 }, (_, i) => {
    const angle = (FULL * i) / 120;
    return [angleX(panel, angle), waveY(panel, ratio, phase, angle)];
  });
/** Dalganın ilk tepesi: sin(θ + φ) = 1 */
export const crestOf = (panel: Rect, ratio: number, phase: number): Pixel => {
  const angle = Math.PI / 2 - phase;
  return [angleX(panel, angle), waveY(panel, ratio, phase, angle)];
};

/** Duvarlar: kalınlıkları zaman sabitiyle orantılıdır, sıfırı sıfırdır. */
export function wallsOf(l: Layout, system: LowPass): Rect[] {
  const { center, perSecond, gap } = l.wall;
  const w = perSecond / system.corner;
  const from = center - (system.stages * w + (system.stages - 1) * gap) / 2;
  return Array.from({ length: system.stages }, (_, i) => ({ x: from + i * (w + gap), y: l.input.y - 2, w, h: l.input.h + 4 }));
}

/** İki duvar birbirinden uzaktır, araları ölçekle çizilmez: aradaki yatay çizgiyi iki eğik çentik keser. Tek duvarda yoktur. */
export function breakOf(l: Layout, system: LowPass): Pixel[][] {
  const [first, second] = wallsOf(l, system);
  if (!first || !second) return [];
  const y = l.input.y + l.input.h / 2;
  const [from, to] = [first.x + first.w, second.x];
  const [left, right] = [(from + to) / 2 - 3, (from + to) / 2 + 3];
  const notch = (x: number): Pixel[] => [[x - 2.5, y + 7], [x + 2.5, y - 7]];
  return [[[from, y], [left, y]], notch(left), notch(right), [[right, y], [to, y]]];
}
