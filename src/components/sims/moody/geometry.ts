import { LAMINAR_BELOW, TURBULENT_ABOVE, colebrook } from '@/lib/physics/moody';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: boru duvarına tutulmuş büyüteç ve Moody diyagramı. Büyütecin ölçeği ve diyagramın eksenleri
 * sabittir, hiçbir kontrolle değişmez. Çevrintilerin yeri ve boyu şematiktir; durumdan belirlenimli olarak çıkar.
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
  compact: boolean;
  font: number;
  /** Büyütecin penceresi; alt kenarı duvarın yüzeyidir */
  lens: Rect;
  wall: Rect;
  plot: Rect;
  /** Büyütecin ölçeği [px/mm] */
  scale: number;
}

/** Pencerede görünen yükseklik [mm] */
export const WINDOW = 0.5;
export const RE_AXIS = { min: 1e2, max: 1e6, ticks: [1e2, 1e3, 1e4, 1e5, 1e6] } as const;
export const F_AXIS = { min: 0.01, max: 0.3, ticks: [0.01, 0.03, 0.1, 0.3] } as const;
/** Soluk eğrilerin bağıl pürüzleri; ilki pürüzsüz borudur */
export const REFERENCE_ROUGHNESS = [0, 0.001, 0.005] as const;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  // Sol pay iki çizimin sayılarına (mm ve f), sağ pay eğrilerin ε/D değerlerine ayrılır.
  const [left, right, top, thickness] = [46, 50, 26, 18];
  const column = compact ? width - 6 : Math.round(width * 0.46);
  const lens = { x: left, y: top, w: column - left, h: compact ? 200 : height - top - thickness - 30 };
  const wall = { x: left, y: lens.y + lens.h, w: lens.w, h: thickness };
  const plotX = compact ? left : column + 54;
  const plotY = compact ? wall.y + wall.h + 48 : 52;
  return {
    width,
    height,
    compact,
    font: width < 600 ? 12 : 13,
    lens,
    wall,
    plot: { x: plotX, y: plotY, w: width - right - plotX, h: height - 42 - plotY },
    scale: lens.h / WINDOW,
  };
}

/** Duvardan `mm` yukarının tuvaldeki yeri */
export const lensY = (l: Layout, mm: number): number => l.wall.y - mm * l.scale;

const along = (value: number, { min, max }: { min: number; max: number }): number => Math.log(value / min) / Math.log(max / min);
export const reX = (l: Layout, re: number): number => l.plot.x + l.plot.w * along(re, RE_AXIS);
export const fY = (l: Layout, f: number): number => l.plot.y + l.plot.h * (1 - along(f, F_AXIS));
export const place = (l: Layout, re: number, f: number): Pixel => [reX(l, re), fY(l, f)];

/** 64/Re doğrusu, diyagrama girdiği yerden laminer sınırına */
export const LAMINAR_LINE = [64 / F_AXIS.max, LAMINAR_BELOW].map((re) => [re, 64 / re] as const);
/** Bir borunun türbülanslı eğrisi [Re, f] */
export const roughnessCurve = (relativeRoughness: number): Array<readonly [number, number]> =>
  Array.from({ length: 41 }, (_, i) => {
    const re = TURBULENT_ABOVE * (RE_AXIS.max / TURBULENT_ABOVE) ** (i / 40);
    return [re, colebrook(re, relativeRoughness)] as const;
  });
export const REFERENCE_CURVES = REFERENCE_ROUGHNESS.map((k) => ({ k, points: roughnessCurve(k) }));

/** Durağan, tekrarlanabilir dağınıklık: 0 ile 1 arasında */
const jitter = (n: number): number => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

export interface Stone {
  x: number;
  y: number;
  r: number;
  outline: Pixel[];
}

/** Duvarda yan yana duran, tepesi tam `eps` [mm] yüksekte çakıllar; ortadaki yerinde büyür. */
export function stones(l: Layout, eps: number): Stone[] {
  const r = (eps * l.scale) / 2;
  if (!(r > 0)) return [];
  const middle = l.lens.x + l.lens.w / 2;
  const count = Math.ceil((l.lens.w / 2 + r) / (2 * r));
  return Array.from({ length: 2 * count + 1 }, (_, i) => {
    const [x, y] = [middle + (i - count) * 2 * r, l.wall.y - r];
    const turn = 2 * Math.PI * jitter(i - count);
    const outline = Array.from({ length: 48 }, (_, k): Pixel => {
      const angle = (2 * Math.PI * k) / 48;
      // Yanları biraz yenmiş bir daire: tepe noktası (90°) hep tam dairenin üstündedir.
      const radius = r * (1 - 0.14 * Math.cos(angle) ** 2 * (0.5 + 0.5 * Math.sin(2 * angle + turn)));
      return [x + radius * Math.cos(angle), y - radius * Math.sin(angle)];
    });
    return { x, y, r, outline };
  }).filter((stone) => stone.x + r > l.lens.x && stone.x - r < l.lens.x + l.lens.w);
}

/** "akış →" yazısının yeri; çevrintiler oraya girmez. */
export const flowTag = (l: Layout): Rect => ({ x: l.lens.x + 4, y: l.lens.y + 3, w: 84, h: 20 });

export interface Eddy {
  x: number;
  y: number;
  r: number;
}

/**
 * Çevrintiler (şematik): sakin tabakanın ve pürüzün üstünde sıralanır, duvardan uzaklaştıkça büyür. Tabakadan taşan
 * çakılların arasında da birer tane döner. Laminer akışta (`sublayer` sonsuz) hiç yoktur.
 */
export function eddies(l: Layout, sublayer: number, eps: number): Eddy[] {
  const found: Eddy[] = [];
  const { lens, scale } = l;
  const tag = flowTag(l);
  // İki komşu çakılın arasına, tepelerinin hizasında oturan daire: çakılın dörtte biri boyunda.
  if (eps * 0.74 > sublayer && Number.isFinite(sublayer)) {
    const pebbles = stones(l, eps);
    for (const [i, { x, y, r }] of pebbles.entries()) {
      const small = r * 0.23;
      if (i > 0 && small >= 3 && x - r - small > lens.x + 1 && x - r + small < lens.x + lens.w - 1) found.push({ x: x - r, y: y - 0.75 * r, r: small });
    }
  }
  // Sıraların yarıçapı [mm]: sığmayan sıra çizilmez, artan boşluk sıralara eşit dağılır.
  const start = Math.max(sublayer * 1.08, eps * 1.02) + 0.004;
  const sizes: number[] = [];
  let room = WINDOW - 0.012 - start;
  while (sizes.length < 12) {
    const size = Math.max(sizes.at(-1) ?? 0, Math.min((WINDOW - room) * 0.42, 0.07));
    if (!(2 * size <= room)) break;
    sizes.push(size);
    room -= 2 * size;
  }
  if (sizes.length === 0 && room > 0.02) {
    sizes.push(room / 2);
    room = 0;
  }
  let low = start;
  for (const [row, size] of sizes.entries()) {
    const r = size * scale;
    const y = lensY(l, low + size);
    low += 2 * size + room / sizes.length;
    if (r < 3) continue;
    const count = Math.max(1, Math.floor(lens.w / (2.5 * r)));
    const cell = lens.w / count;
    for (let i = 0; i < count; i++) {
      const x = lens.x + cell * (i + 0.5) + (cell / 2 - r - 1) * (2 * jitter(31 * row + i) - 1) * 0.9;
      if (x - r < tag.x + tag.w && y - r < tag.y + tag.h) continue;
      found.push({ x, y, r });
    }
  }
  return found;
}

/** Laminer akışın katmanları: pürüzün üstünden kıvrılarak geçer, yukarıda düzleşir. */
export function layers(l: Layout, eps: number): Pixel[][] {
  const { lens, scale } = l;
  const middle = lens.x + lens.w / 2;
  const wave = (eps > 0 ? eps : 1) * scale;
  return [0.06, 0.12, 0.18, 0.24, 0.3, 0.36, 0.42]
    .filter((height) => height > eps + 0.02)
    .map((height) => {
      const lift = eps > 0 ? 0.1 * eps * Math.exp((eps - height) / (0.35 * eps)) : 0;
      return Array.from({ length: Math.floor(lens.w / 4) + 1 }, (_, i): Pixel => {
        const x = lens.x + (lens.w * i) / Math.floor(lens.w / 4);
        return [x, lensY(l, height + lift * Math.cos((2 * Math.PI * (x - middle)) / wave))];
      });
    });
}
