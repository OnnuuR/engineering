import { ABSORBED, ROOM } from '@/lib/sim/refrigeration.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Isı asansörünün saf yerleşimi. Düşey eksen sıcaklıktır (−30 ile 60 °C, sabit ölçek). Solda dolabın içi, sağda
 * mutfak birer kattır; akışkanın iki durağı (buharlaştırıcı, kondenser) kendi sıcaklığındadır. Okların kalınlığı
 * enerjiyle orantılıdır; `perKilojoule` yalnızca tuvalin genişliğinden gelir.
 */
export type Pixel = readonly [x: number, y: number];

export interface Span {
  left: number;
  right: number;
}

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Sıcaklık ekseni: `top` 60 °C'nin, `bottom` −30 °C'nin yüksekliği */
  axis: { x: number; top: number; bottom: number };
  /** Katlar: dolabın içi ve mutfak */
  fridge: Span;
  kitchen: Span;
  /** Kısılma vanasının borusu ve asansör boşluğunun ekseni */
  valveX: number;
  shaftX: number;
  /** Akışkanın durakları */
  evaporator: Span;
  condenser: Span;
  perKilojoule: number;
  /** Ok başının en büyük boyu ve gövdeden iki yana taşması */
  head: { height: number; overhang: number };
  /** Mutfağa dökülen okun gövdesinin sol kenarı: alınan ısının şeridi hep oradadır, iş sağına eklenir. */
  outletX: number;
  /** Alttaki iki satır: enerjilerin toplamı ve COP */
  sumY: number;
  copY: number;
  sumFont: number;
}

export const SCALE = { min: -30, max: 60, ticks: [-30, 0, 30, 60] } as const;
/** Bir turda mutfağa verilebilecek en büyük ısı [kJ]: buharlaşma −30, yoğuşma 60 °C, verim %70 */
const MOST_REJECTED = 197;
/**
 * Durağın ve katın kalınlığı [px]. Isının geçtiği yüzler sıcaklığın tam yüksekliğindedir: dolabın katı 4 °C'nin
 * üstünde, mutfağınki 25 °C'nin altında durur; buharlaştırıcı kendi sıcaklığının altına, kondenser üstüne çizilir.
 */
export const CAR = 12;
export const FLOOR = 4;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const x = compact ? 36 : 46;
  const left = x + 6;
  const right = width - (compact ? 6 : 14);
  const span = right - left;
  const perKilojoule = Math.min(0.9, 0.00174 * span);
  const load = ABSORBED * perKilojoule;
  const fridge = { left, right: left + 0.21 * span };
  const kitchen = { left: left + 0.583 * span, right };
  const valveX = left + 0.35 * span;
  const shaftX = left + 0.478 * span;
  const head = compact ? { height: 16, overhang: 5 } : { height: 20, overhang: 9 };
  return {
    width,
    height,
    compact,
    font: compact ? 12 : 13,
    axis: { x, top: 44, bottom: height - (compact ? 74 : 80) },
    fridge,
    kitchen,
    valveX,
    shaftX,
    evaporator: { left, right: shaftX + load / 2 + head.overhang },
    condenser: { left: valveX - 8, right },
    perKilojoule,
    head,
    // Telefonda ok sola dayanır: simgesine sağında yer kalır.
    outletX: compact ? kitchen.left + head.overhang : (kitchen.left + kitchen.right - MOST_REJECTED * perKilojoule) / 2,
    sumY: height - (compact ? 29 : 33),
    copY: height - (compact ? 12 : 13),
    sumFont: compact ? 12 : 15,
  };
}

/** Sıcaklığın yüksekliği [px] */
export const tempY = (l: Layout, t: number): number => l.axis.bottom - ((t - SCALE.min) * (l.axis.bottom - l.axis.top)) / (SCALE.max - SCALE.min);

/** Blok ok: gövdesi `left`-`right`, `from`tan `to`ya; başı gövdeden iki yana taşar. */
export interface BlockArrow extends Span {
  from: number;
  /** Başın başladığı yükseklik */
  neck: number;
  tip: Pixel;
  /** Başın tabanı */
  base: Span;
}

function blockArrow({ head: { height, overhang } }: Layout, { left, right }: Span, from: number, to: number): BlockArrow {
  const head = Math.min(height, 0.55 * Math.abs(to - from));
  return { left, right, from, neck: to - Math.sign(to - from) * head, tip: [(left + right) / 2, to], base: { left: left - overhang, right: right + overhang } };
}

/** Akışkanın ve enerjinin durumu: iki sıcaklık ve kompresörün işi [kJ] */
export interface Flow {
  tb: number;
  ty: number;
  w: number;
}

const centered = (x: number, width: number): Span => ({ left: x - width / 2, right: x + width / 2 });

/** Dolabın içinden buharlaştırıcıya dökülen ısı */
export const intakeArrow = (l: Layout, { tb }: Flow): BlockArrow =>
  blockArrow(l, centered((l.fridge.left + l.fridge.right) / 2, ABSORBED * l.perKilojoule), tempY(l, ROOM.fridge), tempY(l, tb));

/** Kompresörün işi: buharlaştırıcıdan kondensere, yukarı */
export const workArrow = (l: Layout, { tb, ty, w }: Flow): BlockArrow => blockArrow(l, centered(l.shaftX, w * l.perKilojoule), tempY(l, tb), tempY(l, ty));

/** Kondenserden mutfağa dökülen ısı; gövdenin solu alınan ısı, `split`in sağı iştir. */
export function outletArrow(l: Layout, { ty, w }: Flow): BlockArrow & { split: number } {
  const split = l.outletX + ABSORBED * l.perKilojoule;
  return { ...blockArrow(l, { left: l.outletX, right: split + w * l.perKilojoule }, tempY(l, ty), tempY(l, ROOM.kitchen)), split };
}
