import { SHEETS, THICKNESS, type Bend, type SheetId } from '@/lib/physics/springback';
import type { Box } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin yerleşimi (saf). Sacın bir kolu tutucunun altında yatay durur, öbürü kalıbın üstünden aşağı bükülür. Arkadaki
 * iletkinin merkezi iki kolun uzantılarının kesiştiği köşedir: üç sac bu köşeden hizalanır, kolun yönü açıyı doğrudan okutur.
 * Açı yatay sağdan (düz sac, 0°) aşağı doğru büyür. Ölçek yalnızca tuvalin boyundan gelir.
 */
export type Point = readonly [x: number, y: number];

/** Kalıbın en uzun teğeti [mm]: 40 mm yarıçap, 120° */
const LONGEST_TANGENT = 40 * Math.tan(Math.PI / 3);
/** Uzun çentiğin boyu ve iletki sayısıyla arası [px] */
export const TICK = 8;
export const NUMBER_GAP = 3;
const HOLDER = 18;
/** Köşenin üstünde kalan yer: tutucu ve adı; halkanın altında kalan yer: "90°" [px] */
const ABOVE = 47;
const BELOW = 25;
/** Merkezin solunda, halkanın yarısından sonra kalan yer: "120°" [px] */
const ASIDE = 34;
/** Açı satırları: başlık ve dört satır [px] */
const ROW = 17;
const ROWS_HEIGHT = 5 * ROW + 6;
const ROWS_WIDTH = 242;
const [ROWS_GAP, EDGE] = [40, 14];
/** Bu genişlikten sonra satırlar sahnenin altında değil yanındadır. */
const BESIDE_FROM = 700;
/** Halkanın bittiği açı [°]: kalıbın en büyük açısının biraz ötesi */
export const RING_END = 124;

export interface Layout {
  width: number;
  height: number;
  font: number;
  /** Milimetre başına piksel */
  mm: number;
  /** İletkinin merkezi */
  apex: Point;
  /** İletkinin yarıçapı ve kalıptaki kolun ucunun merkeze uzaklığı [px] */
  ring: number;
  arm: number;
  rows: { left: number; right: number; head: number; step: number };
}

export function computeLayout(width: number, height: number): Layout {
  const beside = width >= BESIDE_FROM;
  const room = height - ABOVE - BELOW;
  // Genişlikte sırasıyla: 0°'nin çentiği ve "30°" sağ kenara sığar.
  const ring = beside
    ? Math.min(room - 4, (width - ASIDE - ROWS_GAP - ROWS_WIDTH - EDGE) / 1.5)
    : Math.min(room - ROWS_HEIGHT - 6, (width - ASIDE - 12) / 1.5, (width - ASIDE - 37) / 1.366);
  const apex: Point = [ring / 2 + ASIDE, ABOVE];
  const middle = ABOVE + ring / 2;
  return {
    width,
    height,
    font: width < COMPACT_STAGE_BELOW ? 12 : 13,
    mm: (apex[0] - 22) / LONGEST_TANGENT,
    apex,
    ring,
    arm: ring - 5,
    rows: beside
      ? { left: apex[0] + ring + ROWS_GAP, right: width - EDGE, head: middle - 2 * (ROW + 5), step: ROW + 5 }
      : { left: 10, right: width - 10, head: height - ROWS_HEIGHT + ROW / 2 - 2, step: ROW },
  };
}

const rad = (degrees: number): number => (degrees * Math.PI) / 180;
/** Merkezden `r` uzakta, düz durumdan `degrees` dönmüş nokta */
export const polar = ({ apex }: Pick<Layout, 'apex'>, degrees: number, r: number): Point => [
  apex[0] + r * Math.cos(rad(degrees)),
  apex[1] + r * Math.sin(rad(degrees)),
];
/** Merkezi iletkinin merkezi olan yay */
export const arc = (l: Pick<Layout, 'apex'>, from: number, to: number, r: number, steps = 32): Point[] =>
  Array.from({ length: steps + 1 }, (_, i) => polar(l, from + ((to - from) * i) / steps, r));

/** Teğet boyu: bükmenin başladığı ve bittiği yerin köşeye uzaklığı [mm] */
const tangent = ({ angle, radius }: Bend): number => radius * Math.tan(rad(angle) / 2);

/** Orta çizgiden `offset` [px] içeride (merkeze doğru) kalan bükülmüş bölüm: başlangıcından bitişine */
function bendZone(l: Layout, bend: Bend, offset = 0): Point[] {
  const [x, y] = [l.apex[0] - tangent(bend) * l.mm, l.apex[1] + bend.radius * l.mm];
  const r = bend.radius * l.mm - offset;
  return Array.from({ length: 25 }, (_, i): Point => {
    const turned = rad((bend.angle * i) / 24);
    return [x + r * Math.sin(turned), y - r * Math.cos(turned)];
  });
}

/** Sacın orta çizgisi: tutucudaki yatay kol, bükülmüş bölüm, dönen kol. Bükülmüş bölümün ve kolun boyu kalıptakiyle aynıdır. */
export function sheetLine(l: Layout, die: Bend, now: Bend): Point[] {
  const zone = bendZone(l, now);
  const straight = l.arm - tangent(die) * l.mm;
  const [x, y] = zone.at(-1)!;
  return [[0, l.apex[1]], ...zone, [x + straight * Math.cos(rad(now.angle)), y + straight * Math.sin(rad(now.angle))]];
}

export const thicknessOf = (l: Pick<Layout, 'mm'>): number => THICKNESS * l.mm;

/** Kalıbın gövdesi: sacın iç yüzüne oturan köşesi yuvarlak blok */
export function dieBlock(l: Layout, die: Bend): Point[] {
  const inner = thicknessOf(l) / 2;
  const [x, y] = polar(l, die.angle, 0.72 * l.ring);
  const end: Point = [x - inner * Math.sin(rad(die.angle)), y + inner * Math.cos(rad(die.angle))];
  return [[0, l.apex[1] + inner], ...bendZone(l, die, inner), end, [0, end[1]]];
}

/** Yatay kolu kalıba bastıran tutucu: bükmenin başladığı yerde biter */
export function holderBox(l: Layout, die: Bend): Box {
  const bottom = l.apex[1] - thicknessOf(l) / 2;
  return { left: 0, right: l.apex[0] - tangent(die) * l.mm - 1, top: bottom - HOLDER, bottom };
}

export interface Arrow {
  /** Gövde; başın içinde biter */
  shaft: Point[];
  /** Baş: ucu, sonra iki köşesi */
  head: readonly [Point, Point, Point];
}
const HEAD = 8;

export interface Motion {
  die: Bend;
  sheets: Record<SheetId, Bend>;
  /** Yükün bırakılan payı (0-1) */
  released: number;
}
/** En çok geri dönen sacın açısı */
export const outermost = ({ sheets }: Pick<Motion, 'sheets'>): number => Math.min(...SHEETS.map((sheet) => sheets[sheet].angle));

/** Geri yaylanma oku: kalıbın açısından en çok geri dönen kola. Kısa yayda ok çizilmez. */
export function backArrow(l: Layout, s: Motion): Arrow | null {
  const r = 0.55 * l.arm;
  const perPixel = 180 / Math.PI / r;
  const tip = outermost(s) + (thicknessOf(l) / 2 + 1) * perPixel;
  if ((s.die.angle - tip) / perPixel < HEAD + 3) return null;
  const base = tip + HEAD * perPixel;
  return { shaft: arc(l, s.die.angle, base - 2 * perPixel, r, 12), head: [polar(l, tip, r), polar(l, base, r - 4), polar(l, base, r + 4)] };
}

/** Kolu kalıba bastıran yük: boyu, bırakılmamış payla orantılıdır. */
export function loadArrow(l: Layout, s: Motion): Arrow | null {
  const length = Math.min(46, 0.3 * l.arm) * (1 - s.released);
  if (length < HEAD + 2) return null;
  const angle = outermost(s);
  const [x, y] = polar(l, angle, 0.8 * l.arm);
  // Kolun dış yüzünden dışarı
  const [nx, ny] = [Math.sin(rad(angle)), -Math.cos(rad(angle))];
  const at = (out: number, along = 0): Point => [x + nx * out - ny * along, y + ny * out + nx * along];
  const gap = thicknessOf(l) / 2 + 1;
  return { shaft: [at(gap + length), at(gap + HEAD - 2)], head: [at(gap), at(gap + HEAD, 4), at(gap + HEAD, -4)] };
}
