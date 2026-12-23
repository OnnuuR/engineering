import { bowRadius, restOn, treeSpacing, yieldStrength, type Arc, type Point } from '@/lib/physics/dislocation';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Üstte kayma düzleminin bir penceresi (tepeden, gerçek ölçekte; boyu 1 µm orman ve altında dar bir
 * şerit, eni ekrana göre), altta aynı eksende iki çubuk: uygulanan gerilme ve akma dayanımı. Ölçekler durumla değişmez.
 */
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Pixel = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Kayma düzleminin penceresi */
  pane: Rect;
  /** Pencerenin ölçeği [px/µm] ve eni [µm] */
  scale: number;
  span: number;
  stress: Rect;
  strength: Rect;
  /** Çubukların ortak ekseninin yazıları */
  axis: number;
}

const PAD = 8;
/** Pencerenin üstündeki yazı satırı ve altındaki çubuklar [px] */
const HEAD = 26;
const FOOT = 70;
const BAR = 18;
/** Ormanın önünde, ipin geldiği ağaçsız şerit [µm] */
const STRIP = 0.05;
/** Çubukların ortak ekseni [MPa] */
export const STRESS_AXIS = { max: 400, ticks: [0, 100, 200, 300, 400], compactTicks: [0, 200, 400] } as const;
/** Ölçek çubuğunun boyu [µm] */
const SCALE_BAR = 0.2;

export function computeLayout(width: number, height: number): Layout {
  const pane: Rect = { x: PAD, y: HEAD, w: width - 2 * PAD, h: height - HEAD - FOOT };
  const scale = pane.h / (1 + STRIP);
  const bar = (row: number): Rect => ({ x: PAD, y: pane.y + pane.h + 10 + row * (BAR + 3), w: pane.w, h: BAR });
  const strength = bar(1);
  return {
    width, height, compact: width < COMPACT_STAGE_BELOW, font: width < 600 ? 12 : 13,
    pane, scale, span: pane.w / scale, stress: bar(0), strength, axis: strength.y + BAR + 11,
  };
}

export const place = ({ pane, scale }: Layout, [x, y]: Point): Pixel => [pane.x + x * scale, pane.y + pane.h - (y + STRIP) * scale];
export const stressX = ({ stress }: Layout, value: number): number => stress.x + (stress.w * value) / STRESS_AXIS.max;

/** Sağ üst köşedeki ölçek çubuğu ve arkasındaki koyu kutu, mikroskop görüntülerindeki gibi; kutu yazısından dar olmaz. */
export function scaleBar({ pane, scale }: Layout): { box: Rect; bar: Rect } {
  const bar = SCALE_BAR * scale;
  const w = Math.max(bar + 14, 74);
  const box: Rect = { x: pane.x + pane.w - w - 7, y: pane.y + 8, w, h: 29 };
  return { box, bar: { x: box.x + (w - bar) / 2, y: box.y + 20, w: bar, h: 3 } };
}

/** Bir çevrimin yaylarından, pencerenin bütün eninde ipin noktaları [µm]; değdiği ağaçlar da noktalardandır. */
function trace(arcs: readonly Arc[], { span, pane }: Layout): Point[] {
  const start = arcs[0]!.from[0];
  const n = Math.ceil(pane.w / 2);
  const xs = [...Array.from({ length: n + 1 }, (_, i) => (i * span) / n), ...arcs.map(({ from }) => from[0] % span)].sort((a, b) => a - b);
  return xs.map((x): Point => {
    const at = x < start ? x + span : x;
    const { from, centre } = arcs.find(({ to }) => at <= to[0]) ?? arcs.at(-1)!;
    const radius = Math.hypot(from[0] - centre[0], from[1] - centre[1]);
    return [x, centre[1] + Math.sqrt(Math.max(0, radius ** 2 - (at - centre[0]) ** 2))];
  });
}

/** Duran ip: σ₀ aşılmadıysa şeritte düz yatar, aşıldıysa ilk ağaçlara dayanıp aralarında şişer. */
export function restingRope(l: Layout, trees: readonly Point[], stress: number): Point[] {
  const radius = bowRadius(stress);
  const arcs = Number.isFinite(radius) ? restOn(trees, l.span, radius) : null;
  return arcs ? trace(arcs, l) : [[0, -STRIP / 2], [l.span, -STRIP / 2]];
}

/**
 * Yürüyen ip, `front` yüksekliğindeyken [µm]: düz ilerler, tam üstünden geçtiği ağaçlar onu kısa süre geride tutar. Eğrilik
 * yarıçapı akma dayanımındakidir: ip ağaçtan o anda kopar.
 */
export function movingRope(l: Layout, trees: readonly Point[], density: number, front: number): Point[] {
  const drag = 0.12 * treeSpacing(density);
  const held = trees.filter(([, y]) => y > front - drag && y < front);
  // Düz bölüm, aralığı 20 nm'den dar bir ağaç sırası gibi yuvarlanır.
  const steps = Math.ceil(l.span / 0.02);
  const row = Array.from({ length: steps }, (_, i): Point => [(i * l.span) / steps, front]);
  const arcs = held.length > 0 ? restOn([...held, ...row], l.span, bowRadius(yieldStrength(density))) : null;
  return arcs ? trace(arcs, l) : [[0, front], [l.span, front]];
}

/** Kaymış bölge: ipin arkasında kalan alan, pencerenin alt kenarına kadar */
export const slipped = (l: Layout, rope: readonly Point[]): Pixel[] => [
  ...rope.map((point) => place(l, point)),
  [l.pane.x + l.pane.w, l.pane.y + l.pane.h],
  [l.pane.x, l.pane.y + l.pane.h],
];

/** Ağacın yarıçapı [px]: ölçekli değildir, orman sıklaşınca küçülür ki aralar görünsün. */
export const treeSize = ({ scale }: Layout, density: number): number => Math.min(5, Math.max(1.6, 0.2 * treeSpacing(density) * scale));
