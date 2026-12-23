/**
 * Eş ve sert bilyelerden kurulu kristal yığınları (saf işlevler). Uzunluklar atom yarıçapı R cinsindendir.
 *
 * Yığın üst üste katlardır. YMK ve SPH'nin katı sıkı kattır: aralığı 2R olan üçgen örgü. HMK'ninki kenarı a = 4R/√3 olan
 * kare örgüdür; aynı kattaki bilyeler değmez. Eksenler: y bir bilye sırası boyunca, x ona dik (kat kaymaları bu yönde
 * görünür), z yukarı.
 */
export type Structure = 'hmk' | 'ymk' | 'sph';
/** Katın yatay yeri: aynı harfli katlar birbirinin tam üstündedir. */
export type Letter = 'A' | 'B' | 'C';
type Point = readonly [x: number, y: number];
export type Vector = readonly [x: number, y: number, z: number];

const ROOT3 = Math.sqrt(3);
/** Küplerin kenarı: HMK'de bilyeler hacim köşegeninde değer (4R = a√3), YMK'de yüz köşegeninde (4R = a√2). */
const BCC_EDGE = 4 / ROOT3;
const FCC_EDGE = 2 * Math.SQRT2;
/** Sıkı katın bir sonrakine uzaklığı: üç bilyenin çukuruna oturan dördüncü, düzgün dörtyüzlünün tepesidir. */
const CLOSE_GAP = Math.sqrt(8 / 3);

interface Stack {
  /** İstif sırası; başa döner */
  order: readonly Letter[];
  /** Bilye sıralarının aralığı, sıradaki bilyelerin aralığı, tek numaralı sıraların y kayması */
  dx: number;
  dy: number;
  stagger: number;
  /** Katların aralığı */
  gap: number;
  /** Üst üste iki katın birbirine göre x kayması */
  step: number;
}
const CLOSE = { dx: ROOT3, dy: 2, stagger: 1, gap: CLOSE_GAP, step: 1 / ROOT3 } as const;
const STACK: Readonly<Record<Structure, Stack>> = {
  hmk: { order: ['A', 'B'], dx: BCC_EDGE, dy: BCC_EDGE, stagger: 0, gap: BCC_EDGE / 2, step: BCC_EDGE / 2 },
  ymk: { order: ['A', 'B', 'C'], ...CLOSE },
  sph: { order: ['A', 'B'], ...CLOSE },
};
/** Sıkı katın üç yeri: A'nın kendisi ve bıraktığı iki çeşit çukur */
const CLOSE_SHIFT: Readonly<Record<Letter, Point>> = { A: [0, 0], B: [1 / ROOT3, 1], C: [2 / ROOT3, 0] };
const shiftOf = (structure: Structure, letter: Letter): Point =>
  structure === 'hmk' ? (letter === 'A' ? [0, 0] : [BCC_EDGE / 2, BCC_EDGE / 2]) : CLOSE_SHIFT[letter];

export const isClosePacked = (structure: Structure): boolean => structure !== 'hmk';
export const rowGap = (structure: Structure): number => STACK[structure].dx;
export const layerGap = (structure: Structure): number => STACK[structure].gap;

/** 0'dan sayılan katın harfi */
export function letterAt(structure: Structure, layer: number): Letter {
  const { order } = STACK[structure];
  return order[((layer % order.length) + order.length) % order.length]!;
}

/**
 * Yandan bakınca katın ilk kata göre x kayması; her bilye alttakine değen eğik bir sıra kurar. YMK'de kayma hep aynı
 * yanadır (sıra düz), öbürlerinde bir ileri bir geridir (zikzak).
 */
export const driftAt = (structure: Structure, layer: number): number => STACK[structure].step * (structure === 'ymk' ? layer : layer % 2);

/** Bir pencere [R] */
export interface Frame {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function latticeIn({ dx, dy, stagger }: Pick<Stack, 'dx' | 'dy' | 'stagger'>, [sx, sy]: Point, reach: number, frame: Frame): Point[] {
  const points: Point[] = [];
  for (let i = Math.ceil((frame.left - reach - sx) / dx); i * dx + sx <= frame.right + reach; i++) {
    const y0 = sy + (i % 2 === 0 ? 0 : stagger);
    for (let j = Math.ceil((frame.top - reach - y0) / dy); j * dy + y0 <= frame.bottom + reach; j++) points.push([i * dx + sx, j * dy + y0]);
  }
  return points;
}

/** Katın, pencereye değen bilyelerinin merkezleri */
export const ballsIn = (structure: Structure, letter: Letter, frame: Frame): Point[] =>
  latticeIn(STACK[structure], shiftOf(structure, letter), 1, frame);

/**
 * Alttan üste düz ve açık kalan yolların merkezleri. Sıkı katta iki çeşit çukur vardır; kullanılmayan harfin çukurları
 * açık kalır, üç harf de kullanılınca yol kalmaz. HMK'de tek katta karelerin ortası, sonra kenarların ortası açıktır.
 */
export function openingsIn(structure: Structure, layers: number, frame: Frame): Point[] {
  const used = new Set(Array.from({ length: layers }, (_, k) => letterAt(structure, k)));
  if (structure !== 'hmk') return (['B', 'C'] as const).filter((letter) => !used.has(letter)).flatMap((letter) => latticeIn(CLOSE, CLOSE_SHIFT[letter], 0, frame));
  if (!used.has('B')) return latticeIn(STACK.hmk, shiftOf('hmk', 'B'), 0, frame);
  return ([[BCC_EDGE / 2, 0], [0, BCC_EDGE / 2]] as const).flatMap((shift) => latticeIn(STACK.hmk, shift, 0, frame));
}

/** Merkezleri `d` uzaklıktaki iki dairenin örtüştüğü alan (R = 1) */
const lens = (d: number): number => 2 * Math.acos(d / 2) - (d / 2) * Math.sqrt(4 - d * d);

/**
 * Katlara dik ışığın geçtiği alanın payı: hiçbir bilyenin örtmediği alan. İki katta örtülen alan, bilye başına bir A ve
 * bir B dairesinden her B'nin değdiği A'larla örtüşmesi (sıkı katta 3, HMK'de 4) çıkarılarak bulunur. Sonraki kat yeni bir
 * harf getirmezse alan değişmez; üç harf birlikte bütün alanı örter (her nokta bir merkeze en çok 2R/3 uzaktadır).
 */
export function openShare(structure: Structure, layers: number): number {
  const { order, dx, dy, step } = STACK[structure];
  const kinds = Math.min(layers, order.length);
  const area = dx * dy;
  if (kinds === 1) return 1 - Math.PI / area;
  if (kinds === 3) return 0;
  const covered = 2 * Math.PI - (structure === 'hmk' ? 4 * lens(step * Math.SQRT2) : 3 * lens(2 * step));
  return 1 - covered / area;
}

/** Bir atoma düşen hacim: kattaki payı çarpı katların aralığı [R³] */
export const volumePerAtom = (structure: Structure): number => STACK[structure].dx * STACK[structure].dy * STACK[structure].gap;
/** Doluluk oranı (atomik dolgu faktörü): bilyenin hacmi bölü ona düşen hacim. Büyük bir kristal içindir. */
export const packing = (structure: Structure): number => (4 * Math.PI) / 3 / volumePerAtom(structure);

/** A katındaki bir bilyeye değen bilyeler, ondan uzaklıklarıyla. Büyük bir kristalin içi içindir. */
export function neighbours(structure: Structure): Vector[] {
  const frame: Frame = { left: -2, right: 2, top: -2, bottom: 2 };
  return [-1, 0, 1].flatMap((layer) =>
    ballsIn(structure, letterAt(structure, layer), frame)
      .map(([x, y]): Vector => [x, y, layer * layerGap(structure)])
      .filter((v) => Math.abs(Math.hypot(...v) - 2) < 1e-9),
  );
}

const cross = ([a, b, c]: Vector, [d, e, f]: Vector): Vector => [b * f - c * e, c * d - a * f, a * e - b * d];
const dot = ([a, b, c]: Vector, [d, e, f]: Vector): number => a * d + b * e + c * f;

/** Sıkı katların durduğu yönler: bir bilyenin altı komşusunu birden taşıyan düzlemlerin birim normalleri */
export function closePlanes(structure: Structure): Vector[] {
  const near = neighbours(structure);
  const normals: Vector[] = [];
  for (const p of near)
    for (const q of near) {
      const n = cross(p, q);
      const size = Math.hypot(...n);
      if (size < 1e-9) continue;
      const unit: Vector = [n[0] / size, n[1] / size, n[2] / size];
      if (near.filter((r) => Math.abs(dot(r, unit)) < 1e-9).length !== 6) continue;
      if (!normals.some((known) => Math.abs(Math.abs(dot(known, unit)) - 1) < 1e-9)) normals.push(unit);
    }
  return normals;
}

/** Birim hücrenin kenarı [R]; SPH'de altıgen tabanın kenarı */
export const cellEdge = (structure: Structure): number => (structure === 'hmk' ? BCC_EDGE : structure === 'ymk' ? FCC_EDGE : 2);

interface UnitCell {
  atoms: ReadonlyArray<{ at: Vector; letter: Letter }>;
  edges: ReadonlyArray<readonly [Vector, Vector]>;
  /** Hücreyi kesen eğik sıkı katlar (YMK): köşeleri ve harfi */
  planes: ReadonlyArray<{ corners: readonly Vector[]; letter: Letter }>;
}

const BIT = [0, 1] as const;
/** Küpün köşeleri ve kenarları */
function cube(a: number): { corners: Vector[]; edges: Array<readonly [Vector, Vector]> } {
  const corners = BIT.flatMap((x) => BIT.flatMap((y) => BIT.map((z): Vector => [a * x, a * y, a * z])));
  const edges = corners.flatMap((p, i) => corners.slice(i + 1).filter((q) => Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - a) < 1e-9).map((q) => [p, q] as const));
  return { corners, edges };
}

/**
 * Birim hücre, bilyeleri katlarının harfiyle. HMK'nin küpü ve SPH'nin altıgen prizması yığındaki gibi durur: katlar
 * yataydır. YMK'nin sıkı katları ise küpün hacim köşegenine diktir; harf, köşegen boyunca kaçıncı katta olunduğunu söyler.
 */
export function unitCell(structure: Structure): UnitCell {
  if (structure === 'sph') {
    const ring: Point[] = [[0, 2], [ROOT3, 1], [ROOT3, -1], [0, -2], [-ROOT3, -1], [-ROOT3, 1]];
    const at = ([x, y]: Point, z: number): Vector => [x, y, z];
    const top = 2 * CLOSE_GAP;
    const base = [0, top].flatMap((z) => [[0, 0] as const, ...ring].map((p) => ({ at: at(p, z), letter: 'A' as const })));
    const middle = ([[1 / ROOT3, 1], [1 / ROOT3, -1], [-2 / ROOT3, 0]] as const).map((p) => ({ at: at(p, CLOSE_GAP), letter: 'B' as const }));
    const edges = ring.flatMap((p, i) => {
      const next = ring[(i + 1) % ring.length]!;
      return [[at(p, 0), at(next, 0)] as const, [at(p, top), at(next, top)] as const, [at(p, 0), at(p, top)] as const];
    });
    return { atoms: [...base, ...middle], edges, planes: [] };
  }
  const a = cellEdge(structure);
  const { corners, edges } = cube(a);
  if (structure === 'hmk') {
    const centre: Vector = [a / 2, a / 2, a / 2];
    return { atoms: [...corners.map((at) => ({ at, letter: 'A' as const })), { at: centre, letter: 'B' }], edges, planes: [] };
  }
  const h = a / 2;
  const faces: Vector[] = BIT.flatMap((side): Vector[] => [[a * side, h, h], [h, a * side, h], [h, h, a * side]]);
  // Köşegen, arkadaki sol alt köşeden öndeki sağ üst köşeye iner: eğik çizimde sıkı katlar okura dönük üçgenlerdir.
  const letterOf = ([x, y, z]: Vector): Letter => letterAt('ymk', Math.round((x + a - y + z) / a));
  return {
    atoms: [...corners, ...faces].map((at) => ({ at, letter: letterOf(at) })),
    edges,
    planes: [
      { corners: [[0, 0, 0], [a, a, 0], [0, a, a]], letter: 'B' },
      { corners: [[a, 0, 0], [0, 0, a], [a, a, a]], letter: 'C' },
    ],
  };
}

/** Avogadro sayısı [1/mol], elle yapılan hesabın basamaklarıyla */
export const AVOGADRO = 6.022e23;
export interface Metal {
  name: string;
  /** Atom yarıçapı [nm] */
  radius: number;
  /** Mol kütlesi [g/mol] */
  molar: number;
}
/** Her yapının örnek metali, oda sıcaklığında. Yarıçaplar ders kitaplarında yaygın değerlerdir. */
export const METAL: Readonly<Record<Structure, Metal>> = {
  hmk: { name: 'demir', radius: 0.124, molar: 55.85 },
  ymk: { name: 'alüminyum', radius: 0.143, molar: 26.98 },
  sph: { name: 'magnezyum', radius: 0.16, molar: 24.31 },
};

/** Örnek metalin kusursuz kristalinin yoğunluğu [g/cm³]; 1 nm³ = 10⁻²¹ cm³ */
export function density(structure: Structure): number {
  const { radius, molar } = METAL[structure];
  return molar / (AVOGADRO * volumePerAtom(structure) * radius ** 3 * 1e-21);
}
