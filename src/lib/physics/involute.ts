/**
 * Evolvent düz dişli çifti (saf). Uzunluklar mm, açılar radyandır. Düzlem ekran düzenindedir: x sağa, y aşağı,
 * artan açı saat yönünde. 1. dişli (döndüren) solda, merkezi (0, 0); 2. dişli sağda, merkezi (a′, 0).
 *
 * İki temel dairenin ortak teğeti N₁N₂ kavrama hattıdır; konum hat üstünde N₁'den ölçülen `s` ile verilir.
 * Diş başı yüksekliği m, diş dibi derinliği 1,25m'dir; profil kaydırma yoktur. Bölüm dairesinde diş kalınlığı
 * hatvenin yarısıdır: anma eksen aralığında diş boşluğu sıfırdır.
 */
export const MODULE = 4;
export const ROOT_DEPTH = 1.25;

export type Point = readonly [x: number, y: number];

export interface PairInput {
  z1: number;
  z2: number;
  /** Takımın kavrama açısı [rad] */
  alpha: number;
  /** Eksen aralığının anma değerinden sapması [mm] */
  shift: number;
  module?: number;
}

export interface Gear {
  teeth: number;
  /** Bölüm, temel, baş ve dip dairesinin yarıçapı */
  pitch: number;
  base: number;
  tip: number;
  root: number;
  /** Bir dişin temel dairede kapladığı açı */
  baseTooth: number;
}

export interface GearPair {
  gears: readonly [Gear, Gear];
  /** Anma ve çalışma eksen aralığı */
  nominalCenter: number;
  center: number;
  /** Çalışma kavrama açısı α′ */
  angle: number;
  basePitch: number;
  /** N₁N₂ uzunluğu */
  tangentLength: number;
  /** Değmenin başladığı ve bittiği yer (N₁'den) */
  start: number;
  end: number;
  contactRatio: number;
  /** Çalışma yuvarlanma dairesinde ölçülen diş boşluğu */
  backlash: number;
  /** ω₁/ω₂: temel daireler aynı ipi aynı hızla sarar */
  ratio: number;
}

/** Evolvent fonksiyonu: tan φ − φ */
export const inv = (phi: number): number => Math.tan(phi) - phi;

/** Temel daireden çözülen ipin ucu; `t` çözülen açıdır, `start` ipin ucunun daireye değdiği açı. */
export function involutePoint(base: number, start: number, t: number): Point {
  const a = start - t;
  return [base * (Math.cos(a) - t * Math.sin(a)), base * (Math.sin(a) + t * Math.cos(a))];
}

function gearOf(teeth: number, m: number, alpha: number): Gear {
  const pitch = (m * teeth) / 2;
  return { teeth, pitch, base: pitch * Math.cos(alpha), tip: pitch + m, root: pitch - ROOT_DEPTH * m, baseTooth: Math.PI / teeth + 2 * inv(alpha) };
}

export function solvePair({ z1, z2, alpha, shift, module: m = MODULE }: PairInput): GearPair {
  const gears = [gearOf(z1, m, alpha), gearOf(z2, m, alpha)] as const;
  const [g1, g2] = gears;
  const nominalCenter = g1.pitch + g2.pitch;
  const center = nominalCenter + shift;
  const angle = shift === 0 ? alpha : Math.acos((g1.base + g2.base) / center);
  const basePitch = Math.PI * m * Math.cos(alpha);
  const tangentLength = center * Math.sin(angle);
  const start = tangentLength - Math.sqrt(g2.tip ** 2 - g2.base ** 2);
  const end = Math.sqrt(g1.tip ** 2 - g1.base ** 2);
  return {
    gears,
    nominalCenter,
    center,
    angle,
    basePitch,
    tangentLength,
    start,
    end,
    contactRatio: (end - start) / basePitch,
    backlash: 2 * center * (inv(angle) - inv(alpha)),
    ratio: g2.base / g1.base,
  };
}

/** Kavrama hattının N₁ ucu ve N₁'den N₂'ye birim yönü. */
export function lineOfAction({ gears, angle }: GearPair): { from: Point; dir: Point } {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return { from: [gears[0].base * c, -gears[0].base * s], dir: [s, c] };
}

export function pointOnLine(pair: GearPair, s: number): Point {
  const { from, dir } = lineOfAction(pair);
  return [from[0] + s * dir[0], from[1] + s * dir[1]];
}

/** Hattın eksenler doğrusunu kestiği yer: yuvarlanma noktası */
export const pitchDistance = ({ gears, angle }: GearPair): number => gears[0].base * Math.tan(angle);

/**
 * Değmesi hattın `s` noktasında olan iki dişin, temel dairedeki başlangıç açıları. `s` ilerledikçe 1. dişlininki
 * s/r_b1 kadar artar, 2. dişlininki s/r_b2 kadar azalır: oran her konumda r_b2/r_b1'dir.
 */
export function flankStarts({ gears, angle, tangentLength }: GearPair, s: number): readonly [number, number] {
  return [-angle + s / gears[0].base, Math.PI - angle + (tangentLength - s) / gears[1].base];
}

/** Hatve içindeki yer (`phase`, 0-1) verilince o anda değen noktalar [N₁'den, mm]. */
export function contactsAt({ start, end, basePitch }: GearPair, phase: number): number[] {
  const found: number[] = [];
  for (let s = start + (phase - Math.floor(phase)) * basePitch; s <= end + 1e-9; s += basePitch) found.push(s);
  return found;
}

/** Dişin yan yüzünün `radius` yarıçapındaki açısı, başlangıç açısından geriye doğru; temel dairenin altında 0. */
export function flankInset({ base }: Gear, radius: number): number {
  return radius <= base ? 0 : inv(Math.acos(base / radius));
}

const FLANK_STEPS = 8;
/** Çevre: her diş iki evolvent yan yüz, baş ve dip yayı. Açılar merkeze göre, noktalar (yarıçap, açı). */
export function toothProfile(gear: Gear): ReadonlyArray<readonly [radius: number, angle: number]> {
  const from = Math.max(gear.base, gear.root);
  const radii = Array.from({ length: FLANK_STEPS + 1 }, (_, i) => from + ((gear.tip - from) * i) / FLANK_STEPS);
  const back = -gear.baseTooth;
  return [
    [gear.root, back + flankInset(gear, gear.root)],
    ...radii.map((r) => [r, back + flankInset(gear, r)] as const),
    ...radii.toReversed().map((r) => [r, -flankInset(gear, r)] as const),
    [gear.root, -flankInset(gear, gear.root)],
  ];
}

/** Bütün çevre, merkezi (0, 0)'da; `start` bir dişin çalışan yüzünün başlangıç açısıdır. */
export function gearOutline(gear: Gear, start: number): Point[] {
  const profile = toothProfile(gear);
  const step = (2 * Math.PI) / gear.teeth;
  return Array.from({ length: gear.teeth }, (_, k) => profile.map(([r, a]): Point => [r * Math.cos(start + k * step + a), r * Math.sin(start + k * step + a)])).flat();
}
