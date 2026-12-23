import { BEARINGLIFE_RANGES, BEARINGS } from '@/lib/sim/bearinglife.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: üstte sayaçlar, ortada eş rulmanların panosu, altta zaman cetveli. Cetvelin ölçeği sabittir
 * (0-30.000 saat); L₁₀ daha uzunsa bayrak cetvele sığmaz, yerine sağı gösteren bir ok çizilir.
 */
export interface Layout {
  width: number;
  height: number;
  font: number;
  /** Sayaç satırının ortası [px] */
  header: number;
  panel: { x: number; y: number; cell: number; columns: number; rows: number };
  /** Çubuğun başı, sonu, üstü ve kalınlığı; bayrağın, imlecin ve bölmelerin yazı satırlarının ortası [px] */
  ruler: { x0: number; x1: number; top: number; thick: number; flagRow: number; nowRow: number; tickRow: number };
}

/** Panonun ve yazılarla cetvelin yan payları: bayrağın flaması cetvelin sonunda da tuvalin içinde kalır. */
const SIDE = 6;
const EDGE = 10;
const BAR = 8;
/** Bayrak direğinin çubuğun üstünde kalan boyu ve imleç üçgeninin boyu [px] */
export const POLE = 17;
export const CURSOR = 8;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const row = font + 5;
  const [columns, rows] = compact ? [10, BEARINGS / 10] : [20, BEARINGS / 20];
  const header = 5 + row / 2;
  const tickRow = height - 4 - row / 2;
  const nowRow = tickRow - row;
  const top = nowRow - row / 2 - CURSOR - BAR;
  const flagRow = top - POLE - row / 2 + 2;
  const [from, to] = [header + row / 2 + 4, flagRow - row / 2 - 4];
  const cell = Math.min((width - 2 * SIDE) / columns, (to - from) / rows);
  return {
    width,
    height,
    font,
    header,
    panel: { x: (width - cell * columns) / 2, y: from + (to - from - cell * rows) / 2, cell, columns, rows },
    ruler: { x0: EDGE, x1: width - EDGE, top, thick: BAR, flagRow, nowRow, tickRow },
  };
}

/** Cetvelde bir saatin yeri [px] */
export const rulerX = ({ ruler: { x0, x1 } }: Layout, hours: number): number => x0 + ((x1 - x0) * hours) / BEARINGLIFE_RANGES.elapsed.max;
export const onRuler = (hours: number): boolean => hours <= BEARINGLIFE_RANGES.elapsed.max;

/** Panodaki `place` numaralı rulmanın merkezi (satır satır, soldan sağa) */
export const centerOf = ({ panel: { x, y, cell, columns } }: Layout, place: number): [number, number] => [
  x + cell * ((place % columns) + 0.5),
  y + cell * (Math.floor(place / columns) + 0.5),
];

/**
 * Yorulma sırası: tohumu sabit, karışık bir dizi. k rulman yorulmuşsa dizinin ilk k yeri söner; bu yüzden aynı durum
 * her zaman aynı kareyi verir, kaydırıcı geri gelince aynı rulmanlar yeniden döner.
 */
function shuffled(count: number, seed: number): number[] {
  const places = Array.from({ length: count }, (_, i) => i);
  let state = seed;
  for (let i = count - 1; i > 0; i--) {
    state = (state * 48271) % 2147483647;
    const j = state % (i + 1);
    [places[i], places[j]] = [places[j]!, places[i]!];
  }
  return places;
}
export const FAILURE_ORDER: readonly number[] = shuffled(BEARINGS, 261);
