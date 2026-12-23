import type { SuctionRegion } from '@/lib/physics/npsh';
import { NPSH_RANGES, PUMP, regionOf, solveNpsh, type NpshParams } from '@/lib/sim/npsh.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Yatay eksen suyun yoludur (depo, emme borusu, pompa girişi, çark gözü, kanatlar) ve iki
 * çizimde ortaktır. Üstteki kesit pompanın yüksekliğini, alttaki basınç kesiti aynı yerdeki mutlak basınç yükünü
 * gösterir: birimi metre su, sıfırı mutlak sıfır basınçtır. İki ölçek de hiçbir kontrolle değişmez.
 */
export type Pixel = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Suyun yolundaki yerler [px] */
  x: { tank: number; inlet: number; eye: number };
  /** Tesisat kesiti: su yüzeyinin yeri, ölçek [px/m], alt kenar ve pompanın yarıçapı [px] */
  section: { surface: number; scale: number; bottom: number; pump: number };
  /** Basınç kesiti: üst kenar, mutlak sıfırın yeri, ölçek [px/m] ve alt kenar */
  chart: { top: number; zero: number; scale: number; bottom: number };
  /** Yer adlarının satırı: iki çizimin arası */
  names: number;
}

/** Basınç kesitinin gösterdiği yükler [m]: en alçak vadinin altından (−1,67) en yüksek girişin üstüne (13,33) */
const HEAD = { min: -1.95, max: 13.9 } as const;
const NAMES = 18;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const roomy = width >= 760;
  const pump = compact ? width * 0.085 : roomy ? 42 : 34;
  const eye = width * (compact ? 0.61 : 0.635);
  const inlet = eye - pump * (compact ? 1.45 : 2.6);
  const tank = width * (compact ? 0.22 : 0.17);
  const split = Math.round(height * 0.34);
  const scale = (height - split - NAMES) / (HEAD.max - HEAD.min);
  const top = split + NAMES;
  const { min, max } = NPSH_RANGES.z;
  const lift = (split - 2 * pump - 8) / (max - min);
  return {
    width,
    height,
    compact,
    font: compact ? 12 : roomy ? 15 : 13,
    x: { tank, inlet, eye },
    section: { surface: pump + 4 + max * lift, scale: lift, bottom: split - 2, pump },
    chart: { top, zero: top + HEAD.max * scale, scale, bottom: height },
    names: split + NAMES / 2,
  };
}

/** Basınç yükünün [m] tuvaldeki yeri */
export const headY = ({ chart }: Layout, head: number): number => chart.zero - head * chart.scale;
/** Su yüzeyine göre yüksekliğin [m] kesitteki yeri */
export const heightY = ({ section }: Layout, z: number): number => section.surface - z * section.scale;

/** Emme borusunun ekseni: deponun yüzeye yakın çeperinden pompa girişine düz bir hat */
export const pipeAxis = (l: Layout, z: number): readonly [Pixel, Pixel] => [[l.x.tank - 1, l.section.surface + 10], [l.x.inlet, heightY(l, z)]];

/** Kanatlarda basınç yükü vadinin dibinden bu kadar yükselir [m]; yamacın biçimi şematiktir, ölçeği değil. */
const RISE = 23;
const RISE_POWER = 1.7;
/** Yamacın yatay ölçeği: basınç `RISE` kadar yükseldiğinde gözden uzaklık, pompanın yarıçapı cinsinden */
const RISE_SPAN = 2.8;

/** Yamaçta, vadinin dibinden `above` metre yukarıdaki yerin x'i */
export const slopeX = (l: Layout, above: number): number => l.x.eye + l.section.pump * RISE_SPAN * (Math.max(0, above) / RISE) ** (1 / RISE_POWER);

/** Sahnenin çizdiği durum: yükler metre su */
export interface SceneState {
  z: number;
  region: SuctionRegion;
  air: number;
  vapor: number;
  /** Girişteki toplam yük; `starved` iken su kaynamasaydı ineceği değer */
  inlet: number;
  /** Boruda kaynamanın başladığı yer (0-1); yalnızca `starved` iken */
  boilsAt: number | null;
  locked: boolean;
  texts: { temperature: string; z: string; air: string; vapor: string; npsha: string; npshr: string; verdict: readonly string[] };
}

/** Suyun yolu boyunca, su hiç kaynamasaydı basınç çizgisinin noktaları; `starved` iken pompaya su gelmez, çizgi girişte biter. */
export function pressurePath(l: Layout, s: SceneState): Pixel[] {
  const { tank, inlet, eye } = l.x;
  const points: Pixel[] = [[0, headY(l, s.air)], [tank, headY(l, s.air)], [inlet, headY(l, s.inlet)]];
  if (s.region === 'starved') return points;
  const bottom = s.inlet - PUMP.required;
  for (let i = 1; i <= 16; i++) {
    const u = i / 16;
    points.push([inlet + (eye - inlet) * u, headY(l, s.inlet - (PUMP.required * (1 - Math.cos(Math.PI * u))) / 2)]);
  }
  const climb = HEAD.max - bottom;
  for (let i = 1; i <= 24; i++) {
    const above = climb * (i / 24) ** RISE_POWER;
    points.push([slopeX(l, above), headY(l, bottom + above)]);
  }
  return points;
}

/** Kaynamanın başladığı ve bittiği yer [px]: basınç çizgisinin buhar basıncı düzeyini kestiği iki yer */
export function boilingSpan(l: Layout, s: SceneState, path: readonly Pixel[] = pressurePath(l, s)): { from: number; to: number } | null {
  if (s.region === 'sound') return null;
  const level = headY(l, s.vapor);
  /** Çizginin düzeyi kestiği ilk yer; `down`: altına inerken */
  const crossing = (down: boolean, after: number): number => {
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!];
      if (b[0] > after && (down ? a[1] <= level && b[1] > level : a[1] > level && b[1] <= level)) return a[0] + ((level - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
    }
    return path.at(-1)![0];
  };
  const from = crossing(true, 0);
  return { from, to: s.region === 'starved' ? l.x.inlet : crossing(false, from) };
}

/** Çizginin `from` ile `to` arasında kalan parçası; uçlar çizginin üstündeki ara noktalardır. */
export function between(path: readonly Pixel[], from: number, to: number): Pixel[] {
  const at = (x: number): Pixel => {
    const i = Math.max(1, path.findIndex((p) => p[0] >= x));
    const [a, b] = [path[i - 1]!, path[i] ?? path.at(-1)!];
    const f = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]);
    return [x, a[1] + f * (b[1] - a[1])];
  };
  return [at(from), ...path.filter(([x]) => x > from && x < to), at(to)];
}

export interface Bubble {
  x: number;
  y: number;
  r: number;
}

/**
 * Vadideki kabarcıklar: buhar basıncı düzeyi ile çizgi arasında. Vadide soldan sağa doğar, büyür ve yamaca varınca
 * küçülür; boruda kaynayan suda girişe dek büyür. Yerleri yalnızca durumdan çıkar; sayıları ve boyları temsilîdir.
 */
export function bubblesOf(l: Layout, s: SceneState): Bubble[] {
  const span = boilingSpan(l, s);
  if (!span) return [];
  const step = l.compact ? 8 : 12;
  const [level, width] = [headY(l, s.vapor), span.to - span.from];
  const path = pressurePath(l, s);
  const found: Bubble[] = [];
  const columns = Math.max(1, Math.floor(width / step));
  for (let i = 0; i < columns; i++) {
    const u = (i + 0.5) / columns;
    const x = span.from + width * u;
    const floor = between(path, x, x)[0]![1];
    const rows = Math.max(1, Math.floor((floor - level) / step));
    const grow = s.region === 'starved' ? u : Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.08));
    for (let j = 0; j < rows; j++) {
      const r = (step / 2 - 1) * (0.45 + 0.5 * grow) * (j % 2 === i % 2 ? 1 : 0.75);
      const y = level + ((j + 0.5) * (floor - level)) / rows;
      if (floor - level > 2 * r + 1) found.push({ x, y, r });
    }
  }
  return found;
}

/** Bir durumun sahnesi: yükler modelden, yazılar tablonun metniyle aynı */
export function sceneOf(params: NpshParams, q: SimQuantities, locked: boolean, texts: SceneState['texts']): SceneState {
  const { airHead, vaporHead, inletHead, boilsAt } = solveNpsh(params);
  return { z: params.z, region: regionOf(q), air: airHead, vapor: vaporHead, inlet: inletHead, boilsAt, locked, texts };
}
