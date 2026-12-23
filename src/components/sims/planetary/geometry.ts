import type { Turns } from '@/lib/physics/planetary';
import { RING_TEETH, teethOf, type PlanetaryParams } from '@/lib/sim/planetary.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Uzunluklar modül cinsindendir (z dişli çarkın yarıçapı z/2), merkez (0, 0)'dadır, y yukarı
 * artar ve açılar saat yönünün tersine artar; ekrana `toScreen` çevirir. Çember her durumda aynı olduğu için ölçek
 * hiçbir kontrolle değişmez.
 */
export type Point = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Dişlilerin merkezi [px] ve ölçek [px/modül] */
  gear: { cx: number; cy: number; scale: number };
  /** Tur sayaçlarının alanı: satır aralığı ve satır öbeklerinin arası [px] */
  panel: { x: number; y: number; w: number; line: number; gap: number };
}

/** Diş başı ve dibi [modül] */
const ADDENDUM = 1;
const DEDENDUM = 1.25;
/** Çemberin gövdesinin dış yarıçapı */
export const RIM = RING_TEETH / 2 + 5;

/**
 * Telefonda sayaçlar altta iki öbektir: üç üye yan yana (3 satır), planet ve oran (3 satır). Geniş ekranda sağda alt
 * alta beş öbektir: her üye 2 satır, planet 3, oran 1; dişliler ile sayaçlar birlikte ortalanır.
 */
export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  if (compact) {
    const [line, gap] = [16, 6];
    const strip = 6 * line + gap + 8;
    const box = Math.min(width, height - strip);
    return {
      width,
      height,
      compact,
      font: 12,
      gear: { cx: width / 2, cy: box / 2, scale: (box / 2 - 3) / RIM },
      panel: { x: 3, y: height - strip + 2, w: width - 6, line, gap },
    };
  }
  const roomy = width >= 760;
  const box = Math.min(height, width * 0.6);
  const w = Math.min(roomy ? 230 : 200, width - box - 24);
  const left = (width - box - 16 - w) / 2;
  const line = roomy ? 25 : 20;
  const gap = Math.min(28, (height - 20 - 10 * line) / 4);
  return {
    width,
    height,
    compact,
    font: roomy ? 15 : 13,
    gear: { cx: left + box / 2, cy: height / 2, scale: (box / 2 - 4) / RIM },
    panel: { x: left + box + 16, y: (height - 10 * line - 4 * gap) / 2, w, line, gap },
  };
}

export const toScreen = ({ gear: { cx, cy, scale } }: Layout, [x, y]: Point): Point => [cx + x * scale, cy - y * scale];
export const polar = (radius: number, angle: number, [x, y]: Point = [0, 0]): Point => [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];

const TURN = 2 * Math.PI;
/** Kol yukarıdan başlar; ok da dışarı, yani yukarı bakar. */
const START = Math.PI / 2;

/** Dişin yarı kalınlığı [modül]: bölüm dairesinde π/4, 20° eğimli düz yanlar. Biçim şematik, sayı kesindir. */
const FLANK = Math.tan((20 * Math.PI) / 180);
const HALF_TIP = Math.PI / 4 - ADDENDUM * FLANK;
const HALF_ROOT = Math.PI / 4 + DEDENDUM * FLANK;

/**
 * Bir çarkın çevresi: diş başına dört köşe. `first` ilk dişin ortasının açısıdır. İç dişlide (`inner`) dişler içe
 * bakar: baş dairesi bölüm dairesinden küçüktür.
 */
export function gearOutline(teeth: number, center: Point, first: number, inner = false): Point[] {
  const side = inner ? -1 : 1;
  const [root, tip] = [teeth / 2 - side * DEDENDUM, teeth / 2 + side * ADDENDUM];
  const [halfRoot, halfTip] = [HALF_ROOT / root, HALF_TIP / tip];
  return Array.from({ length: teeth }, (_, i) => {
    const middle = first + (i * TURN) / teeth;
    return [
      polar(root, middle - halfRoot, center),
      polar(tip, middle - halfTip, center),
      polar(tip, middle + halfTip, center),
      polar(root, middle + halfRoot, center),
    ];
  }).flat();
}

const EPSILON = 1e-9;

/** Kolun geçtiği bir çeyrek: kaçıncısı olduğu (0: başlangıç, üstte; 1: solda) ve planetin o andaki turu */
interface Quarter {
  quarter: number;
  turns: number;
}

/**
 * Kolun son dolanmasında geçtiği çeyrekler, eskiden yeniye: kolun turu − 1 ile kolun turu arasında, uçlar hariç (ikisi
 * de planetin şimdiki yeridir). Giriş hiç eksi olmadığı için kol yalnızca saat yönünün tersine döner; kol tutuluyken
 * liste boştur.
 */
export function quartersOf({ arm, planet }: Turns): Quarter[] {
  const marks: Quarter[] = [];
  for (let quarter = Math.max(0, Math.floor(4 * (arm - 1) + EPSILON) + 1); quarter < 4 * arm - EPSILON; quarter++) {
    marks.push({ quarter, turns: (planet * quarter) / (4 * arm) });
  }
  return marks;
}

/** Planetin bir andaki yeri ve okunun yönü [rad] */
export interface PlanetPose {
  /** Kolun açısı */
  arm: number;
  center: Point;
  /** Boyalı okun yönü */
  arrow: number;
}

export interface Pose {
  radius: { sun: number; planet: number; orbit: number };
  /** İlk dişin ortasının açısı */
  first: { sun: number; planet: number; ring: number };
  now: PlanetPose;
  ghosts: PlanetPose[];
}

export function poseOf(params: PlanetaryParams, turns: Turns): Pose {
  const teeth = teethOf(params);
  const orbit = (teeth.sun + teeth.planet) / 2;
  const at = (arm: number, planet: number): PlanetPose => {
    const angle = START + arm * TURN;
    return { arm: angle, center: polar(orbit, angle), arrow: START + planet * TURN };
  };
  // Başlangıçta güneşin bir dişi planete bakar, planetin o yanında boşluk vardır; çemberinki planetin öbür yanına uyar.
  return {
    radius: { sun: teeth.sun / 2, planet: teeth.planet / 2, orbit },
    first: {
      sun: START + turns.sun * TURN,
      planet: START + Math.PI + Math.PI / teeth.planet + turns.planet * TURN,
      ring: START + (teeth.planet % 2 === 0 ? 0 : Math.PI / teeth.ring) + turns.ring * TURN,
    },
    now: at(turns.arm, turns.planet),
    ghosts: quartersOf(turns).map(({ quarter, turns: planet }) => at(quarter / 4, planet)),
  };
}
