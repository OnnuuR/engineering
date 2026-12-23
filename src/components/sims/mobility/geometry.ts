import type { Count, Pose } from '@/lib/physics/mobility';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: mekanizmanın kutusu ve sayımın satırı. İki ölçek de sabittir: mekanizmanınki bütün
 * zincirlerin gezdiği alandan, satırınki en kalabalık sayımdan (15 boncuk) gelir; hiçbir kontrolle değişmez.
 */
export type Point = readonly [x: number, y: number];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Bütün zincirlerin ve izlerin gezdiği alan [cm]; birim testi hareketin tümünü bununla karşılaştırır. */
export const EXTENT = { left: -3, right: 10, bottom: -5.5, top: 7.65 } as const;
/** En kalabalık sayımın boncukları: halkada dört hareketli çubuk, bir de ara çubuk */
const MOST_BEADS = 15;
/** Çubuk kalınlığının ve mafsal halkasının kutudaki payı [px] */
const MARGIN = 7;

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  linkage: Rect;
  /** Mekanizmanın ölçeği [px/cm] */
  scale: number;
  /** Sayımın satırları: her biri yazının ya da işaretin orta yüksekliği [px] */
  board: { x: number; pitch: number; radius: number; motorRadius: number; caps: number; beads: number; motors: number; brought: number; taken: number; rest: number };
  motorRadius: number;
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  /** Yan yana düzenin dar hâlinde sayımın yazılarına yer kalsın diye mekanizma ve yazı küçülür. */
  const roomy = width >= 640;
  const font = roomy ? 14 : 12;
  const title = font + 12;
  const [cmWide, cmHigh] = [EXTENT.right - EXTENT.left, EXTENT.top - EXTENT.bottom];
  const scaleIn = (w: number, h: number) => Math.min((w - 2 * MARGIN) / cmWide, (h - 2 * MARGIN) / cmHigh);
  const motorRadius = compact ? 9 : 12;
  /** Satırın yükseklikleri boncuk aralığına ve yazı boyuna bağlıdır; `top` ilk yazının üstüdür. */
  const boardAt = (x: number, top: number, pitch: number) => {
    const radius = pitch * 0.3;
    const gap = compact ? 5 : 11;
    const brought = top + font / 2;
    const caps = brought + font / 2 + gap + 3;
    const beads = caps + 3 + gap + radius;
    const motors = beads + radius + gap + motorRadius;
    const taken = motors + motorRadius + gap + font / 2;
    // Yan yana iki motor birbirine binmez.
    return { x, pitch, radius, motorRadius: Math.min(motorRadius, pitch * 0.46), brought, caps, beads, motors, taken, rest: taken + font + gap };
  };
  if (compact) {
    const x = 10;
    const pitch = (width - 2 * x) / MOST_BEADS;
    const tall = boardAt(x, 0, pitch).rest + font / 2 + 6;
    const linkage = { x: 0, y: title, w: width, h: height - title - tall };
    return { width, height, compact, font, linkage, scale: scaleIn(linkage.w, linkage.h), board: boardAt(x, height - tall, pitch), motorRadius };
  }
  const h = height - title;
  // Yükseklik izin verdikçe büyür; satıra en az genişliğin yarısı kalır.
  const scale = scaleIn(width * (roomy ? 0.5 : 0.46), h);
  const linkage = { x: 4, y: title, w: Math.round(scale * cmWide + 2 * MARGIN), h };
  const x = linkage.x + linkage.w + 24;
  const pitch = Math.min(34, (width - x - 12) / MOST_BEADS);
  const tall = boardAt(x, 0, pitch).rest + font / 2;
  return { width, height, compact, font, linkage, scale, board: boardAt(x, (height - tall) / 2, pitch), motorRadius };
}

export type Project = (point: Point) => Point;

/** Gezilen alanın ortası kutunun ortasındadır; gövde her durumda aynı yerdedir. */
export function projectOf({ linkage: { x, y, w, h }, scale }: Layout): Project {
  const x0 = x + w / 2 - (scale * (EXTENT.left + EXTENT.right)) / 2;
  const y0 = y + h / 2 + (scale * (EXTENT.top + EXTENT.bottom)) / 2;
  return ([px, py]) => [x0 + scale * px, y0 - scale * py];
}

/** Dört Çubuk sayfasındaki roller ve sonradan eklenenler (halkanın beşinci çubuğu, ara çubuk) */
export type Role = 'input' | 'coupler' | 'output' | 'added' | 'ground';

export interface Bar {
  role: Role;
  from: Point;
  to: Point;
}

const RING_ROLES: Readonly<Record<number, readonly Role[]>> = {
  3: ['input', 'coupler'],
  4: ['input', 'coupler', 'output'],
  5: ['input', 'coupler', 'added', 'output'],
};

/** Hareketli çubuklar, sayım satırındaki sırayla: halka boyunca, en sonda ara çubuk. */
export function movingBars({ ring, brace }: Pose): Bar[] {
  const bars = RING_ROLES[ring.length]!.map((role, i): Bar => ({ role, from: ring[i]!, to: ring[i + 1]! }));
  return brace ? [...bars, { role: 'added', from: brace[0], to: brace[1] }] : bars;
}

/**
 * Sayım satırı. Her hareketli çubuk üç boncuk getirir, her mafsal sıradaki ikisini siler. `rest`: silinmeyen boncuklar.
 * Mafsallar getirilenden çok alıyorsa son çizginin altında boncuk yoktur (`empty`).
 */
export function tallyOf({ links, joints, brought, taken }: Pick<Count, 'links' | 'joints' | 'brought' | 'taken'>) {
  return {
    groups: Array.from({ length: links - 1 }, (_, i) => [3 * i, 3 * i + 2] as const),
    beads: Array.from({ length: brought }, (_, i) => i),
    strikes: Array.from({ length: joints }, (_, i) => [2 * i, 2 * i + 1] as const),
    rest: Array.from({ length: Math.max(0, brought - taken) }, (_, i) => taken + i),
    empty: Array.from({ length: Math.max(0, taken - brought) }, (_, i) => brought + i),
  };
}

/** Satırdaki boncuğun yeri [px] */
export const beadX = ({ board }: Layout, index: number): number => board.x + board.pitch * (index + 0.5);
