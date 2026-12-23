import { FORCE, solvePlate, type Plate } from '@/lib/physics/couple';
import { RANGES } from '@/lib/sim/couple.sim';
import type { Box } from '../shared/canvas';
import type { Pt } from '../statics/geometry';

/**
 * Levha, iki kuvvet ve momentlerin şeritleri: saf geometri. Ekran koordinatı: x sağa, y aşağı [px].
 * Bütün katlar aynı yatay ölçeği kullanır. Bir şeridin eni moment kolu, boyu kuvvettir; alanı momenttir ve
 * toplam çubuğunun alanıyla doğrudan karşılaştırılır. Ölçek durumdan duruma değişmez, yalnızca kutuyla değişir.
 */
export const PLATE_HEIGHT = 56;
/** Cıvatanın (altıgen) ve karşı momentinin yayının yarıçapı */
export const BOLT = 18;
export const REACTION_ARC = 22;
/** Levhanın ve uç konumdaki cıvatanın merkezinin çizim alanının kenarına uzaklığı: yay levhanın içinde kalır. */
export const PLATE_INSET = 5;
const EDGE = 31;
/** Yazı satırının boyu ve çizimle arası */
const ROW = 18;
const GAP = 5;
const PAD = 8;
/** Toplam çubuğunu üstündeki satırdan ayıran boşluk */
const BREAK = 12;

export interface Band {
  top: number;
  bottom: number;
}
export interface Layout {
  width: number;
  height: number;
  /** 1 m [px] ve 1 N [px] */
  metre: number;
  newton: number;
  /** Levhanın ortası (x = 0) */
  origin: number;
  /** Üstte sağdaki kuvvetin, altta soldaki kuvvetin katı; en altta toplam */
  right: Band;
  plate: Band;
  left: Band;
  total: Band;
  /** Üç yazı satırının taban çizgisi */
  rows: { right: number; left: number; total: number };
}

export function layoutOf(width: number, height: number): Layout {
  const fixed = 2 * PAD + 3 * (ROW + GAP) + PLATE_HEIGHT + BREAK;
  const force = (height - fixed) / 3;
  const band = (top: number, size: number): Band => ({ top, bottom: top + size });
  const right = band(PAD + ROW + GAP, force);
  const plate = band(right.bottom, PLATE_HEIGHT);
  const left = band(plate.bottom, force);
  const total = band(left.bottom + GAP + ROW + BREAK, force);
  const baseline = (top: number) => top + ROW * 0.75;
  return {
    width,
    height,
    metre: (width - 2 * EDGE) / (RANGES.x.max - RANGES.x.min),
    newton: force / FORCE,
    origin: width / 2,
    right,
    plate,
    left,
    total,
    rows: { right: baseline(PAD), left: baseline(left.bottom + GAP), total: baseline(total.bottom + GAP) },
  };
}

export type Sign = 1 | -1 | 0;
export interface Strip extends Box {
  id: 'right' | 'left';
  /** Artı: levhayı saat yönünün tersine döndürür */
  sign: Sign;
  /** Şeridin kuvvetin çizgisindeki ve cıvatadaki kenarı */
  line: number;
  bolt: number;
}
export interface Mark {
  id: 'right' | 'left' | 'reaction';
  /** Okun kuyruğu; levhanın kenarındadır */
  at: Pt;
  uy: 1 | -1;
  length: number;
}
export interface Total extends Box {
  sign: Sign;
  /** Çiftte iki şeridin birleştiği yer (cıvata çizgilerin arasındayken) */
  seam: number | null;
}
export interface Scene {
  bolt: Pt;
  /** Etki çizgilerinin yeri */
  lines: { right: number; left: number | null };
  marks: Mark[];
  strips: Strip[];
  total: Total;
  /** Büyük şeritten düşülen parça: toplam çubuğunun yanında, silik durur */
  cancelled: Box | null;
  /** Cıvatanın levhaya uyguladığı karşı momentin yönü */
  reaction: Sign;
}

/** Durumun çizimi. Enler modelin kolundan ve momentinden gelir, yerler etki çizgisinden başlar. */
export function sceneOf(l: Layout, plate: Plate): Scene {
  const at = (x: number) => l.origin + x * l.metre;
  const { right, left, moment } = solvePlate(plate);
  const bolt = { x: at(plate.x), y: (l.plate.top + l.plate.bottom) / 2 };
  const lines = { right: at(plate.d / 2), left: left && at(-plate.d / 2) };
  const span = (from: number, width: number, band: Band): Box => ({ left: Math.min(from, from + width), right: Math.max(from, from + width), ...band });
  // Kayan nokta artığı sıfır kolu bir yöne çevirmesin.
  const signOf = (value: number): Sign => (Math.abs(value) < 1e-9 ? 0 : value > 0 ? 1 : -1);
  const strip = (id: Strip['id'], line: number, { arm, moment: own }: { arm: number; moment: number }, band: Band): Strip => {
    const width = arm * l.metre * Math.sign(bolt.x - line);
    return { id, sign: signOf(own), line, bolt: line + width, ...span(line, width, band) };
  };
  const length = FORCE * l.newton;
  const strips = [strip('right', lines.right, right, l.right)];
  const marks: Mark[] = [{ id: 'right', at: { x: lines.right, y: l.plate.top }, uy: -1, length }];
  if (left && lines.left !== null) {
    strips.push(strip('left', lines.left, left, l.left));
    marks.push({ id: 'left', at: { x: lines.left, y: l.plate.bottom }, uy: 1, length });
  } else {
    marks.push({ id: 'reaction', at: { x: bolt.x, y: l.plate.bottom }, uy: 1, length });
  }

  const sign = signOf(moment);
  const width = (Math.abs(moment) / FORCE) * l.metre;
  // Çiftin çubuğu soldaki çizgiden başlar; tek kuvvetinki sağdaki çizgiden cıvataya doğru uzanır.
  const total = lines.left === null ? span(lines.right, -sign * width, l.total) : span(lines.left, width, l.total);
  const inside = lines.left !== null && bolt.x > lines.left + 0.5 && bolt.x < lines.right - 0.5;
  const minus = strips.length > 1 ? strips.find((entry) => entry.sign < 0) : undefined;
  return {
    bolt,
    lines,
    marks,
    strips,
    total: { ...total, sign, seam: inside ? bolt.x : null },
    cancelled: minus ? { left: minus.left, right: minus.right, ...l.total } : null,
    reaction: (sign === 0 ? 0 : -sign) as Sign,
  };
}

export interface Turn {
  /** SVG yolu: yay */
  arc: string;
  /** Ok ucunun köşeleri; ilki ucudur */
  head: [Pt, Pt, Pt];
}
const SWEEP = 270;

/**
 * Dönme yayı: ok ucu üsttedir, saat yönünün tersinde sola, saat yönünde sağa bakar. Açılar matematikteki gibi
 * (saat yönünün tersi artı) ölçülür; ekranda y aşağı olduğundan SVG'nin süpürme bayrağı terstir.
 */
export function turnArc(c: Pt, r: number, sign: 1 | -1, head: number): Turn {
  const end = 90 + sign * 8;
  const on = (degrees: number, radius = r): Pt => ({ x: c.x + radius * Math.cos((degrees * Math.PI) / 180), y: c.y - radius * Math.sin((degrees * Math.PI) / 180) });
  const [from, to] = [on(end - sign * SWEEP), on(end)];
  // Uç, yayın bittiği yerdeki teğet boyuncadır.
  const slope = (end * Math.PI) / 180;
  const tip = { x: to.x - sign * head * Math.sin(slope), y: to.y - sign * head * Math.cos(slope) };
  const n = (value: number) => value.toFixed(2);
  return {
    arc: `M${n(from.x)} ${n(from.y)}A${r} ${r} 0 1 ${sign === 1 ? 0 : 1} ${n(to.x)} ${n(to.y)}`,
    head: [tip, on(end, r + head * 0.6), on(end, r - head * 0.6)],
  };
}

/** Altıgen cıvata başı */
export const hexagon = (c: Pt, r: number): Pt[] =>
  Array.from({ length: 6 }, (_, i) => ({ x: c.x + r * Math.cos((i * Math.PI) / 3), y: c.y + r * Math.sin((i * Math.PI) / 3) }));

export const pointsOf = (points: ReadonlyArray<Pt>): string => points.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
