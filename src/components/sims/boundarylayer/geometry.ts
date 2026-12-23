import {
  PLATE_LENGTH, bottomState, edgeSpeed, pressureRise, reverseDepth, separationPoint, speedShare, thickness, type LayerKind, type PlateFlow,
} from '@/lib/physics/boundarylayer';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin yerleşimi (saf). Üç bant aynı x ekseninde alt alta durur: laminer şerit, türbülanslı şerit, basınç tepesi.
 * Ölçekler yalnızca tuvalin boyundan gelir: hız okları iki şeritte aynı ölçektedir, tepe Pa ile orantılıdır. Şeritlerin
 * düşey ölçeği ayrı ayrı büyütülmüştür; ikisinde de tabaka kendi kalınlık yasasıyla (basınç sabitken) kalınlaşır.
 */
export type Point = readonly [x: number, y: number];
export const KINDS = ['laminar', 'turbulent'] as const satisfies readonly LayerKind[];

/** Kaydırıcıların en büyük değerleri: ölçekleri bunlar belirler. */
const SPEED_FULL = 7;
const RISE_FULL = 25;
/** Taraklar: ilk tarağın yeri ve aralıkları [m]; dişlerin yüzeyden uzaklığı, tabakanın kalınlığına oranla */
const FIRST = 0.1;
const PITCH = 0.18;
export const STATIONS = Array.from({ length: 5 }, (_, i) => FIRST + PITCH * i);
export const TEETH = [0.1, 0.325, 0.55, 0.775, 1];
/** Ok ucu ile sonraki tarak arasında kalan boşluk [px] */
const GAP = 6;

/** Yazı satırının ve levhanın boyu, dişlerin levhanın üst yüzünden payı [px] */
const HEAD = 22;
export const PLATE = 5;
const LIFT = 2;
/** Zımpara şeridinin levha boyunca uzunluğu [m] */
export const GRIT = 0.05;

export interface Strip {
  /** Başlık satırının ortası */
  header: number;
  /** Levhanın üst yüzü */
  plate: number;
  /** Tabakanın levhanın sonundaki boyu [px] */
  tall: number;
}

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  left: number;
  right: number;
  /** Levhanın metresi başına piksel */
  metre: number;
  /** 1 m/s kaç piksel */
  speed: number;
  strips: Record<LayerKind, Strip>;
  /** Tepe: başlık satırı, üstü ve tabanı; `pascal` 1 Pa kaç piksel */
  hill: { header: number; top: number; base: number; pascal: number };
  ticks: number;
}

export function computeLayout(width: number, height: number): Layout {
  const left = 12;
  const right = width - 14;
  const metre = (right - left) / PLATE_LENGTH;
  // Sabit satırlar: üç başlık, iki levha ve altlarındaki boşluk, x ekseninin yazıları.
  const room = height - 2 - 3 * HEAD - 2 * (PLATE + 7) - 22;
  const [first, second, last] = [0.24 * room, 0.35 * room, 0.41 * room];
  const plate1 = 2 + HEAD + first;
  const row2 = plate1 + PLATE + 7;
  const plate2 = row2 + HEAD + second;
  const row3 = plate2 + PLATE + 7;
  const top = row3 + HEAD;
  const base = top + last;
  return {
    width,
    height,
    compact: width < COMPACT_STAGE_BELOW,
    font: width < 600 ? 12 : 13,
    left,
    right,
    metre,
    speed: (PITCH * metre - GAP) / SPEED_FULL,
    strips: {
      laminar: { header: 2 + HEAD / 2, plate: plate1, tall: first - 2 * LIFT },
      turbulent: { header: row2 + HEAD / 2, plate: plate2, tall: second - 2 * LIFT },
    },
    hill: { header: row3 + HEAD / 2, top, base, pascal: last / RISE_FULL },
    ticks: base + 13,
  };
}

export const atX = (l: Layout, x: number): number => l.left + x * l.metre;
export const atRise = (l: Layout, pascal: number): number => l.hill.base - pascal * l.hill.pascal;

/** Tabakanın x'teki boyu [px]: kendi kalınlık yasasıyla orantılı, levhanın sonunda `tall`. */
export const layerHeight = (l: Layout, kind: LayerKind, x: number): number =>
  x <= 0 ? 0 : (l.strips[kind].tall * thickness(kind, SPEED_FULL, x)) / thickness(kind, SPEED_FULL, PLATE_LENGTH);
/** x'te, tabakanın `eta` yüksekliğinin y'si */
const atEta = (l: Layout, kind: LayerKind, x: number, eta: number): number => l.strips[kind].plate - LIFT - eta * layerHeight(l, kind, x);

interface Tooth {
  from: Point;
  /** Okun boyu [px]; eksiyse geri akar */
  length: number;
}
export interface Comb {
  x: number;
  /** Alttan üste; ilki yüzeyin dibi */
  teeth: Tooth[];
  /** Ok uçlarından geçen hız profili, duvardan tabakanın kenarına */
  profile: Point[];
}

const PROFILE_STEPS = 24;
export function combsOf(l: Layout, kind: LayerKind, flow: PlateFlow): Comb[] {
  return STATIONS.map((at) => {
    const state = bottomState(kind, flow, at);
    const full = edgeSpeed(flow, at) * l.speed;
    const x = atX(l, at);
    return {
      x,
      teeth: TEETH.map((eta) => ({ from: [x, atEta(l, kind, at, eta)], length: full * speedShare(kind, state, eta) })),
      profile: Array.from({ length: PROFILE_STEPS + 1 }, (_, i): Point => {
        const eta = (i / PROFILE_STEPS) ** 2;
        return [x + full * speedShare(kind, state, eta), atEta(l, kind, at, eta)];
      }),
    };
  });
}

const SAMPLES = 80;
/** `from` ile `to` arası örnekler [m]; başta sık: tabakanın kenarı da geri akış da orada dik başlar. */
const along = (from: number, to: number): number[] => Array.from({ length: SAMPLES + 1 }, (_, i) => from + (to - from) * (i / SAMPLES) ** 2);

/** Tabakanın kenarı, ön kenardan levhanın sonuna. Türbülanslı tabakanınki dalgalıdır (şematik); dalga içeri doğrudur. */
export function edgeLine(l: Layout, kind: LayerKind): Point[] {
  return along(0, PLATE_LENGTH).map((x) => {
    const wave = kind === 'turbulent' ? 0.05 * Math.sin((x / PLATE_LENGTH) * 9 * Math.PI) ** 2 : 0;
    return [atX(l, x), atEta(l, kind, x, 1 - wave)];
  });
}

/** Levhanın sonundaki kalınlığın ölçüsü: levhadan tabakanın kenarına */
export const thicknessBar = (l: Layout, kind: LayerKind): [Point, Point] => [
  [l.right + 7, l.strips[kind].plate],
  [l.right + 7, atEta(l, kind, PLATE_LENGTH, 1)],
];

/** Geri akan bölgenin tavanı, ayrılma noktasından levhanın sonuna; ayrılma yoksa boş. */
export function reverseLine(l: Layout, kind: LayerKind, flow: PlateFlow): Point[] {
  const at = separationPoint(kind, flow);
  if (at >= PLATE_LENGTH) return [];
  return along(at, PLATE_LENGTH).map((x) => [atX(l, x), atEta(l, kind, x, reverseDepth(kind, bottomState(kind, flow, x)))]);
}

export const hillLine = (l: Layout, flow: PlateFlow): Point[] => along(0, PLATE_LENGTH).map((x) => [atX(l, x), atRise(l, pressureRise(flow, x))]);

/** Ayrılma noktasının tepedeki yeri: akış buraya kadar tırmandı. Levhada ayrılmıyorsa `null`. */
export function climbOf(l: Layout, kind: LayerKind, flow: PlateFlow): Point | null {
  const at = separationPoint(kind, flow);
  return at > PLATE_LENGTH ? null : [atX(l, at), atRise(l, pressureRise(flow, at))];
}
