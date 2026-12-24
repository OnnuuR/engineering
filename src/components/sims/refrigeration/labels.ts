import { ROOM } from '@/lib/sim/refrigeration.sim';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { CAR, FLOOR, SCALE, intakeArrow, outletArrow, tempY, workArrow, type BlockArrow, type Flow, type Layout } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
interface SceneTexts {
  /** Sıcaklığı yazılan dört yer, adlarıyla */
  tb: string;
  ty: string;
  ql: string;
  w: string;
  qh: string;
  cop: string;
}

export interface SceneState extends Flow {
  /** `null`: kapı kilitli; akışkanın durakları, oklar, toplam ve COP çizilmez. */
  texts: SceneTexts | null;
}

export type Tone = 'text' | 'muted' | 'heat' | 'work' | 'ink';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  weight: number;
  tone: Tone;
  box: Box;
}

/** Okun içine simgesinin yazılabildiği en küçük boy [px]; daha kısa okta simge okun sağına geçer. */
const ROOMY = 34;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const size = l.font;
  const wide = (text: string, weight = 400, px = size): number => measure(text, px, weight);
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone = 'text', weight = 400, px = size) => {
    placed.push({ id, text, x, y, align, size: px, weight, tone, box: textBox(x, y, wide(text, weight, px), px, align, 'middle') });
  };
  const gap = size + 3;

  put('unit', '°C', l.axis.x - 4, l.axis.top - 18, 'right', 'muted');
  for (const t of SCALE.ticks) put(`t${t}`, String(t).replace('-', '−'), l.axis.x - 4, tempY(l, t), 'right', 'muted');

  /** Ad ve sıcaklık: sığan ilk bölünüş. Sıcaklık her bölünüşte son satırdadır. */
  const fold = (splits: readonly string[][], room: number): readonly string[] => splits.find((rows) => rows.every((row) => wide(row) <= room)) ?? splits.at(-1)!;
  const [inside, kitchen] = [`${ROOM.fridge}\u202f°C`, `${ROOM.kitchen}\u202f°C`];
  const above = fold([[`dolabın içi ${inside}`], ['dolabın içi', inside], ['dolabın', 'içi', inside]], l.valveX - 8 - l.fridge.left);
  above.forEach((text, i) => put(`fridge${i}`, text, l.fridge.left, tempY(l, ROOM.fridge) - FLOOR - 9 - (above.length - 1 - i) * gap, 'left'));
  const under = fold([[`mutfak ${kitchen}`], ['mutfak', kitchen]], l.kitchen.right - l.kitchen.left);
  under.forEach((text, i) => put(`kitchen${i}`, text, (l.kitchen.left + l.kitchen.right) / 2, tempY(l, ROOM.kitchen) + FLOOR + 10 + i * gap, 'center'));
  if (!s.texts) return placed;
  const { texts } = s;

  put('evaporator', `buharlaştırıcı ${texts.tb}`, l.evaporator.left, tempY(l, s.tb) + CAR + 10, 'left');
  put('condenser', `kondenser ${texts.ty}`, l.condenser.right, tempY(l, s.ty) - CAR - 10, 'right');

  // Vananın adı borunun solunda, kondenser ile dolabın katı arasındaki boşluğun ortasında.
  const lines = fold([['kısılma vanası'], ['kısılma', 'vanası']], l.valveX - 13 - l.axis.x - 4);
  lines.forEach((text, i) => put(`valve${i}`, text, l.valveX - 13, valveY(l, s) + (i - (lines.length - 1) / 2) * gap, 'right'));
  const beside = l.shaftX + 50 * l.perKilojoule + l.head.overhang + 7;
  put('compressor', 'kompresör', beside, tempY(l, ROOM.fridge) - 13, 'left');
  put('W', 'W', beside, tempY(l, ROOM.fridge) + 3, 'left', 'work', 700);

  // Isı oklarının simgesi boylu okun içinde, kısa okun sağındadır; orada da sığmazsa yazılmaz (toplam satırı söyler).
  // Alt simge satırın altına taşar: Q_L buharlaştırıcının üstünde, Q_H kondenser ile mutfağın katı arasında o payla durur.
  const [intake, outlet] = [intakeArrow(l, s), outletArrow(l, s)];
  const inArrow = ({ from, tip }: BlockArrow): boolean => Math.abs(tip[1] - from) >= ROOMY;
  if (inArrow(intake)) put('QL', 'Q_L', intake.tip[0], (intake.from + intake.neck) / 2 + 1, 'center', 'ink', 700);
  else if (l.fridge.right + 3 + wide('Q_L', 700) <= l.valveX - 6) put('QL', 'Q_L', l.fridge.right + 3, intake.tip[1] - size / 2 - 3, 'left', 'heat', 700);
  if (inArrow(outlet)) put('QH', 'Q_H', (outlet.left + outlet.split) / 2, (outlet.from + outlet.neck) / 2 + 1, 'center', 'ink', 700);
  else if (outlet.base.right + 4 + wide('Q_H', 700) <= l.width - 1) put('QH', 'Q_H', outlet.base.right + 4, (outlet.from + outlet.tip[1]) / 2 - 0.06 * size, 'left', 'text', 700);

  // Toplam: üç enerji kendi okunun rengiyle; simgeler sığmazsa düşer.
  const sum = (full: boolean) =>
    [
      ['ql', `${full ? 'Q_L ' : ''}${texts.ql}`, 'heat', 700],
      ['plus', '+', 'muted', 400],
      ['w', `${full ? 'W ' : ''}${texts.w}`, 'work', 700],
      ['equals', '=', 'muted', 400],
      ['qh', `${full ? 'Q_H ' : ''}${texts.qh}`, 'text', 700],
    ] as const;
  const length = (parts: ReturnType<typeof sum>, space: number) => parts.reduce((total, [, text, , weight]) => total + wide(text, weight, l.sumFont), space * (parts.length - 1));
  const parts = length(sum(true), 6) <= l.width - 12 ? sum(true) : sum(false);
  const space = Math.max(3, Math.min(6, (l.width - 6 - length(parts, 0)) / (parts.length - 1)));
  let x = (l.width - length(parts, space)) / 2;
  for (const [id, text, tone, weight] of parts) {
    put(`sum-${id}`, text, x, l.sumY, 'left', tone, weight, l.sumFont);
    x += wide(text, weight, l.sumFont) + space;
  }
  put('cop', `COP = Q_L / W = ${texts.cop}`, l.width / 2, l.copY, 'center', 'text', 700, l.sumFont);
  return placed;
}

/** Vana simgesinin yüksekliği: kondenser ile dolabın katının üstündeki (en çok üç satır) yazı arasındaki boşluğun ortası */
export const valveY = (l: Layout, { ty }: Pick<Flow, 'ty'>): number => (tempY(l, ty) + tempY(l, ROOM.fridge) - FLOOR - 3 * (l.font + 3)) / 2;

/** Yerleşmiş yazıların birbirine, katlara, duraklara, oklara, boruya ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const [cold, warm] = [tempY(l, ROOM.fridge), tempY(l, ROOM.kitchen)];
  const obstacles: Array<[string, Box]> = [
    ['eksen', { left: l.axis.x - 1, right: l.axis.x + 1, top: l.axis.top, bottom: l.axis.bottom }],
    ['dolabın katı', { ...l.fridge, top: cold - FLOOR, bottom: cold }],
    ['mutfağın katı', { ...l.kitchen, top: warm, bottom: warm + FLOOR }],
  ];
  if (s.texts) {
    const [low, high] = [tempY(l, s.tb), tempY(l, s.ty)];
    const load = 50 * l.perKilojoule;
    obstacles.push(
      ['buharlaştırıcı', { ...l.evaporator, top: low, bottom: low + CAR }],
      ['kondenser', { ...l.condenser, top: high - CAR, bottom: high }],
      ['vana borusu', { left: l.valveX - 1, right: l.valveX + 1, top: high, bottom: low }],
      ['vana', { left: l.valveX - 7, right: l.valveX + 7, top: valveY(l, s) - 10, bottom: valveY(l, s) + 10 }],
      ['vananın oku', { left: l.valveX - 5, right: l.valveX + 5, top: low - 9, bottom: low }],
      ['asansör boşluğu', { left: l.shaftX - load, right: l.shaftX + load, top: high, bottom: low }],
    );
    // Okun içindeki simge kendi okuna binmez; ok, üstüne yazılmayan her yazıya engeldir.
    for (const [id, arrow] of [['QL', intakeArrow(l, s)], ['W', workArrow(l, s)], ['QH', outletArrow(l, s)]] as const) {
      const box = { ...arrow.base, top: Math.min(arrow.from, arrow.tip[1]), bottom: Math.max(arrow.from, arrow.tip[1]) };
      obstacles.push([`${id} oku`, box]);
    }
  }
  const within = (inner: Box, outer: Box): boolean => inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of obstacles) {
      if (!overlaps(a.box, box, 0)) continue;
      const own = /^"?(Q_?[LH])"?$/.exec(a.id)?.[1]?.replace('_', '');
      if (own && name === `${own} oku` && within(a.box, box)) continue;
      found.push(`${a.id} × ${name}`);
    }
  }
  return found;
}
