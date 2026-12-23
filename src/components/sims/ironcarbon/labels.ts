import { AUSTENITE_MAX, EUTECTOID_C, EUTECTOID_T, FERRITE_MAX, IRON_T, ROOM_T, a3, acm, type Phase, type Structure } from '@/lib/physics/ironcarbon';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { BOX_FULL, BOX_W, T_BOTTOM, T_TOP, carbonX, fulcrumX, place, tempY, type Layout, type Pixel } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneEnd {
  phase: Phase;
  c: number;
  /** 0 ile 1 arasında */
  share: number;
  shareText: string;
  carbonText: string;
}
export interface Scene {
  c: number;
  t: number;
  carbonText: string;
  /** Bölgenin adı: kararlı fazlar */
  region: string;
  regionId: RegionId;
  ends: readonly [SceneEnd] | readonly [SceneEnd, SceneEnd];
  structure: Structure;
  /** Mikroyapının altındaki paylar */
  parts: ReadonlyArray<{ tone: Tone; text: string }>;
}
/** `null`: kapı kilitli; nokta, tahterevalli ve mikroyapının payları (kapının cevabı) çizilmez. */
export type SceneState = Scene | null;

export type RegionId = 'α' | 'α+γ' | 'γ' | 'γ+Fe₃C' | 'α+Fe₃C';
export type Tone = 'text' | 'muted' | Phase;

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

/** Diyagramın sınırları: doğru parçaları [%C, °C] */
export const BOUNDARIES: ReadonlyArray<readonly [readonly [number, number], readonly [number, number]]> = [
  [[0, IRON_T], [EUTECTOID_C, EUTECTOID_T]],
  [[EUTECTOID_C, EUTECTOID_T], [acm(T_TOP), T_TOP]],
  [[FERRITE_MAX, EUTECTOID_T], [AUSTENITE_MAX, EUTECTOID_T]],
  [[0, IRON_T], [FERRITE_MAX, EUTECTOID_T]],
  [[FERRITE_MAX, EUTECTOID_T], [(FERRITE_MAX * (T_BOTTOM - ROOM_T)) / (EUTECTOID_T - ROOM_T), T_BOTTOM]],
];

export const POINT_R = 6;
/** Telefonda mikroyapının altındaki iki pay arasında en az bu kadar boşluk kalır [px] */
export const PART_GAP = 8;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const make = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400, size = l.font): Placed => {
    const width = measure(text, size, weight);
    return { id, text, x, y, align, size, weight, tone, box: textBox(x, y, width, size, align, 'middle') };
  };
  const put = (...args: Parameters<typeof make>) => void placed.push(make(...args));
  const { plot, beam, micro } = l;
  const bottom = plot.y + plot.h;
  put('°C', '°C', plot.x - 6, plot.y - 16, 'right', 'muted');
  for (const t of [T_TOP, EUTECTOID_T, T_BOTTOM]) put(`T ${t}`, String(t), plot.x - 6, tempY(l, t), 'right', 'muted');
  put('0', '0', plot.x, bottom + 14, 'center', 'muted');
  put('0,76', '0,76', carbonX(l, EUTECTOID_C), bottom + 14, 'center', 'muted');
  put('2,14', '2,14', plot.x + plot.w + 2, bottom + 14, 'right', 'muted');
  put('% C', '% C', (carbonX(l, EUTECTOID_C) + plot.x + plot.w) / 2, bottom + 14, 'center', 'muted');

  // Bölge adları. İçinde bulunulan bölgenin adı diyagramın üstünde uzun yazılır; noktanın bindiği ad çizilmez.
  const low = tempY(l, EUTECTOID_T) - 11;
  const regions: ReadonlyArray<readonly [RegionId, number, number]> = [
    ['γ', carbonX(l, 0.8), tempY(l, 900)],
    ['α+γ', carbonX(l, 0.27), low],
    ['γ+Fe₃C', carbonX(l, 1.62), tempY(l, 790)],
    ['α+Fe₃C', carbonX(l, 1.1), tempY(l, 560)],
  ];
  const [px, py] = s ? place(l, s.c, s.t) : [-99, -99];
  const point: Box = { left: px - POINT_R, right: px + POINT_R, top: py - POINT_R, bottom: py + POINT_R };
  for (const [id, x, y] of regions) {
    if (s?.regionId === id) continue;
    const label = make(`bölge ${id}`, id, x, y, 'center', 'text');
    if (!overlaps(label.box, point, 2)) placed.push(label);
  }
  put('mikroyapı', 'mikroyapı (şema)', micro.x, micro.y - 11, 'left', 'muted');
  if (!s) return placed;

  put('bölge', s.region, plot.x, plot.y - 16, 'left', 'text', 700);
  const middle = (beam.left + beam.right) / 2;
  const [first, second] = s.ends;
  if (!second) {
    put('tek faz', `tek faz: ${first.phase} ${first.shareText}`, middle, beam.y - 14, 'center', first.phase);
    put('çizgi yok', 'bağ çizgisi yok', middle, beam.y + 4, 'center', 'muted');
  } else {
    for (const [end, align, x] of [[first, 'left', beam.left], [second, 'right', beam.right]] as const) {
      put(`pay ${align}`, `${end.phase} ${end.shareText}`, x, beam.y - end.share * BOX_FULL - 12, align, end.phase);
      put(`uç ${align}`, `${end.carbonText}\u202fC`, x, beam.y + 21, align, end.phase);
    }
    const text = `alaşım ${s.carbonText}\u202fC`;
    const half = measure(text, l.font, 400) / 2;
    const at = fulcrumX(l, first.c, s.c, second.c);
    put('alaşım', text, Math.min(beam.right - half, Math.max(beam.left + half, at)), beam.y + 36, 'center', 'text');
  }
  const under = micro.y + micro.h + 13;
  // Telefonda iki pay aynı satırdadır; 320 px'te geniş harf aralığıyla "ilk sementit" sığmazsa ikisi de bir piksel küçülür.
  const tight = s.parts.reduce((sum, { text }) => sum + measure(text, l.font, 400), PART_GAP) > micro.w;
  s.parts.forEach(({ tone, text }, i) => {
    if (l.compact) put(`yapı ${i}`, text, i === 0 ? micro.x : micro.x + micro.w, under, i === 0 ? 'left' : 'right', tone, 400, tight ? l.font - 1 : l.font);
    else put(`yapı ${i}`, text, micro.x, under + i * 17, 'left', tone);
  });
  return placed;
}

/** Doğru parçası, bir piksellik payla kutunun içinden geçiyor mu? */
function crosses(box: Box, [x1, y1]: Pixel, [x2, y2]: Pixel): boolean {
  let [from, to] = [0, 1];
  for (const [start, delta, low, high] of [[x1, x2 - x1, box.left - 1, box.right + 1], [y1, y2 - y1, box.top - 1, box.bottom + 1]] as const) {
    if (delta === 0) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const [a, b] = [(low - start) / delta, (high - start) / delta];
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from < to;
}

/** Yerleşmiş yazıların birbirine, sınırlara, noktaya, bağ çizgisine, tahterevalliye, mikroyapıya ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const { plot, beam, micro } = l;
  const obstacles: Array<[string, Box]> = [
    ['T ekseni', { left: plot.x - 1, right: plot.x + 1, top: plot.y, bottom: plot.y + plot.h }],
    ['C ekseni', { left: plot.x, right: plot.x + plot.w, top: plot.y + plot.h - 1, bottom: plot.y + plot.h + 1 }],
    ['mikroyapı kutusu', { left: micro.x, right: micro.x + micro.w, top: micro.y, bottom: micro.y + micro.h }],
  ];
  const lines: Array<[string, Pixel, Pixel]> = [];
  for (const [[c1, t1], [c2, t2]] of BOUNDARIES) lines.push(['sınır', place(l, c1, t1), place(l, c2, t2)]);
  if (s) {
    const [x, y] = place(l, s.c, s.t);
    obstacles.push(['nokta', { left: x - POINT_R, right: x + POINT_R, top: y - POINT_R, bottom: y + POINT_R }]);
    const [first, second] = s.ends;
    if (second) {
      lines.push(['bağ çizgisi', place(l, first.c, s.t), place(l, Math.min(second.c, AUSTENITE_MAX), s.t)]);
      const f = fulcrumX(l, first.c, s.c, second.c);
      obstacles.push(
        ['kol', { left: beam.x1, right: beam.x2, top: beam.y - 2, bottom: beam.y + 2 }],
        ['dayanak', { left: f - 9, right: f + 9, top: beam.y, bottom: beam.y + 13 }],
        ['sol kutu', { left: beam.x1 - BOX_W / 2, right: beam.x1 + BOX_W / 2, top: beam.y - 2 - first.share * BOX_FULL, bottom: beam.y }],
        ['sağ kutu', { left: beam.x2 - BOX_W / 2, right: beam.x2 + BOX_W / 2, top: beam.y - 2 - second.share * BOX_FULL, bottom: beam.y }],
      );
    }
  }
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of obstacles) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
    for (const [name, from, to] of lines) if (crosses(a.box, from, to)) found.push(`${a.id} × ${name}`);
  }
  return [...new Set(found)];
}

/** Östenit bölgesinin köşeleri [%C, °C]; renkli dolgu için */
export const AUSTENITE_FIELD: ReadonlyArray<readonly [number, number]> = [[0, T_TOP], [a3(IRON_T), IRON_T], [EUTECTOID_C, EUTECTOID_T], [acm(T_TOP), T_TOP]];
