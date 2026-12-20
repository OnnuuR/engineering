import { overlaps, type Box, type Measure } from '../shared/canvas';
import { boxInWing, keyShapes, type Layout, type SceneGeometry } from './geometry';
import type { SceneTexts } from './text';

/**
 * Tuval yazılarının yerleşimi (saf): hangi yazı, nerede, hangi kutuda. Genişlik dışarıdan verilen
 * ölçüyle bulunur (tarayıcıda `measureText`, testte DejaVu tablosu ve iki uç ölçü). Yerleşim kahraman
 * karesinin geometrisiyle bir kez yapılır; darbe yürürken yazılar yerinde kalır.
 *
 * - Ayraç yazısı önce ayracın altında ve ortasında denenir; adaylar ayraca uzaklıklarına göre sıralanır.
 * - L′ yazısı okun ucunun yanında (ok yoksa çeyrek veterin hemen üstünde); eşit geçiş yazısı her
 *   durumda L′ yazısının kanattan uzak yanında (taşıma yukarıyken üstünde, aşağıyken altında).
 * - Hiçbir yazı kanada (ana hattına ya da gövdesinin içine), görünür dumana, oka, ayraca, öbür yazılara
 *   ve tuval kenarına değmez.
 * Kilitliyken hiçbir yazı yoktur: varış sırası ve sayılar (kapının cevabı) çizilmez.
 */
export interface LabelState extends SceneTexts {
  locked: boolean;
  /** Taşıma [N/m]: yazıların hangi yanda duracağını belirler */
  lift: number;
}

export type Tone = 'text' | 'muted' | 'mark';

export interface Placed {
  id: 'gap' | 'lift' | 'et';
  lines: string[];
  /** İlk satırın çapası (`textAlign`, `textBaseline = middle`) */
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  lineHeight: number;
  tone: Tone;
  box: Box;
}

/** Yazı kalınlığı (yarı kalın) */
export const LABEL_WEIGHT = 600;
/** Tuval kenarında bırakılan pay [px] */
const EDGE = 2;

interface Candidate {
  x: number;
  y: number;
  align: Placed['align'];
  lines: string[];
}

const inside = (b: Box, l: Layout): boolean => b.left >= EDGE && b.right <= l.width - EDGE && b.top >= EDGE && b.bottom <= l.height - EDGE;

/** Yazının kutusu: her satır yazı boyunun 0,62 katı yukarı ve aşağı (aksanlı büyük harf ve alt uzantı dahil). */
function boxOf(c: Candidate, size: number, lineHeight: number, measure: Measure): Box {
  const width = Math.max(...c.lines.map((t) => measure(t, size, LABEL_WEIGHT)));
  const left = c.align === 'left' ? c.x : c.align === 'right' ? c.x - width : c.x - width / 2;
  return { left, right: left + width, top: c.y - size * 0.62, bottom: c.y + (c.lines.length - 1) * lineHeight + size * 0.62 };
}

/**
 * Eşit geçiş yazısının satırlara bölünüşleri, geniş olandan dara: tek satır; iki noktadan sonra
 * ("eşit geçiş kuramı:" / "17 N/m"); dar telefonda geniş metin aralığında üç satır ("eşit geçiş" /
 * "kuramı:" / "17 N/m"). Metin kısalmaz, yalnızca bölünür.
 */
export function etLineSets(text: string): string[][] {
  const colon = text.indexOf(':');
  if (colon < 0) return [[text]];
  const head = text.slice(0, colon + 1);
  const tail = text.slice(colon + 1).trim();
  const space = head.lastIndexOf(' ');
  return [[text], [head, tail], ...(space > 0 ? [[head.slice(0, space), head.slice(space + 1), tail]] : [])];
}

export function placeLabels(l: Layout, g: SceneGeometry, s: LabelState, measure: Measure): Placed[] {
  if (s.locked) return [];
  const size = l.compact ? 12 : 13;
  const lineHeight = size + 3;
  const placed: Placed[] = [];
  const shapes = keyShapes(g).map(([, b]) => b);
  const fit = (c: Candidate) => boxOf(c, size, lineHeight, measure);
  const free = (b: Box, others: readonly Box[] = []) =>
    inside(b, l) &&
    !boxInWing(g, b) &&
    !shapes.some((o) => overlaps(b, o, 2)) &&
    !placed.some((p) => overlaps(b, p.box, 3)) &&
    !others.some((o) => overlaps(b, o, 1));
  const place = (id: Placed['id'], c: Candidate, tone: Tone): Placed => {
    const p: Placed = { id, lines: c.lines, x: c.x, y: c.y, align: c.align, size, lineHeight, tone, box: fit(c) };
    placed.push(p);
    return p;
  };

  const byCost = (list: Array<{ c: Candidate; cost: number }>) => list.sort((p, q) => p.cost - q.cost).map(({ c }) => c);
  const up = s.lift >= 0;
  /** Ekranda kanattan uzaklaşma yönü (y): taşıma yukarıyken −1 */
  const away = up ? -1 : 1;

  // Ayraç yazısı: adaylar ayraca uzaklıklarına göre. Önce ayracın taşımanın ters yanında (taşıma
  // yukarıyken altında; sahne aşağı taşımada aynalanır), ortasında; tek satır iki satıra yeğlenir.
  const b = g.bracket;
  if (b) {
    const mid = (b.xLate + b.xEarly) / 2;
    const scored: Array<{ c: Candidate; cost: number }> = [];
    // İki satırlık yazım: "üstteki" / "11,5 ms önce"; tek satırlık yazı ilk boşluktan bölünür ("ikisi" / "aynı anda").
    const one = s.gapLines.join(' ');
    const space = one.indexOf(' ');
    const two = s.gapLines.length > 1 || space < 0 ? s.gapLines : [one.slice(0, space), one.slice(space + 1)];
    for (const lines of [[one], two]) {
      const n = lines.length;
      for (const below of [up, !up]) {
        for (const off of [14, 20, 28, 38, 50, 64]) {
          const y = below ? b.y + off : b.y - off - (n - 1) * lineHeight;
          for (const dx of [0, 12, -12, 24, -24, 40, -40, 60, -60, 85, -85, 115, -115, 145, -145]) {
            const c: Candidate = { x: mid + dx, y, align: 'center', lines };
            const box = fit(c);
            const cost = Math.hypot((box.left + box.right) / 2 - mid, (box.top + box.bottom) / 2 - b.y) + (below === up ? 0 : 60) + (n > 1 ? 12 : 0);
            scored.push({ c, cost });
          }
        }
      }
    }
    const cands = byCost(scored);
    place('gap', cands.find((c) => free(fit(c))) ?? cands[0]!, 'text');
  }

  // L′ ve eşit geçiş yazısı birlikte: L′ okun ucunun yanında (ok yoksa çeyrek veterin hemen üstünde),
  // eşit geçiş yazısı onun kanattan uzak yanında. Adaylar uzaklığa göre; ikisinin de boş olduğu ilk çift.
  const [qx, qy] = g.quarter;
  const liftOne = [s.liftText];
  const liftScored: Array<{ c: Candidate; cost: number }> = [];
  if (g.arrow) {
    const tip = g.arrow.y1;
    for (let k = -16; k <= 16; k++) {
      const y = tip + k * 5;
      liftScored.push(
        { c: { x: qx + 12, y, align: 'left', lines: liftOne }, cost: Math.abs(k) * 5 },
        { c: { x: qx - 12, y, align: 'right', lines: liftOne }, cost: Math.abs(k) * 5 + 8 },
        { c: { x: qx, y, align: 'center', lines: liftOne }, cost: Math.abs(k) * 5 + 4 },
      );
    }
  } else {
    // Taşıma sıfır: ok yok, yazı çeyrek veterin hemen üstünde (kanada binmez).
    const base = (up ? g.quarterTop : qy) - 4 - size * 0.62;
    for (let k = 0; k <= 12; k++)
      liftScored.push(
        { c: { x: qx, y: base - k * 4, align: 'center', lines: liftOne }, cost: k * 4 },
        { c: { x: qx + 10, y: base - k * 4, align: 'left', lines: liftOne }, cost: k * 4 + 6 },
        { c: { x: qx - 10, y: base - k * 4, align: 'right', lines: liftOne }, cost: k * 4 + 6 },
      );
  }
  const liftCands = byCost(liftScored);
  const etVariants = etLineSets(s.etText);
  const etFor = (lc: Candidate, lb: Box): Candidate[] => {
    const scored: Array<{ c: Candidate; cost: number }> = [];
    for (const [v, lines] of etVariants.entries()) {
      const n = lines.length;
      for (let k = 0; k <= 6; k++) {
        const y = away < 0 ? lb.top - 2 - size * 0.62 - (n - 1) * lineHeight - k * 4 : lb.bottom + 2 + size * 0.62 + k * 4;
        // Yalnızca L′ yazısına bağlı adaylar: eşit geçiş yazısı L′ yazısından kopup tuvalin kenarına gitmez.
        const xs: Array<readonly [number, Candidate['align']]> = [
          [lc.x, lc.align],
          [lb.left, 'left'],
          [lb.right, 'right'],
          [(lb.left + lb.right) / 2, 'center'],
        ];
        for (const [i, [x, align]] of xs.entries()) scored.push({ c: { x, y, align, lines }, cost: k * 4 + v * 10 + i * 3 });
      }
    }
    return byCost(scored);
  };
  let pair: [Candidate, Candidate] | null = null;
  search: for (const lc of liftCands) {
    const lb = fit(lc);
    if (!free(lb)) continue;
    for (const ec of etFor(lc, lb)) {
      if (free(fit(ec), [lb])) {
        pair = [lc, ec];
        break search;
      }
    }
  }
  // Yedek (birim testi buraya hiç düşülmediğini çakışma sayımıyla sınar): ilk adaylar.
  const [lc, ec] = pair ?? [liftCands[0]!, etFor(liftCands[0]!, fit(liftCands[0]!))[0]!];
  place('lift', lc, 'mark');
  place('et', ec, 'muted');
  return placed;
}

/** Yerleşmiş yazıların çakışmaları (test ve denetim için): tuval kenarı, öbür yazılar, kanat (ana hat ve gövde), duman, ok, ayraç. */
export function collisions(l: Layout, g: SceneGeometry, labels: readonly Placed[]): string[] {
  const found: string[] = [];
  const shapes = keyShapes(g);
  for (const [i, a] of labels.entries()) {
    if (!inside(a.box, l)) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    const hit = new Set(shapes.filter(([, box]) => overlaps(a.box, box, 0)).map(([name]) => name));
    for (const name of hit) found.push(`${a.id} × ${name}`);
    if (boxInWing(g, a.box)) found.push(`${a.id} kanadın içinde`);
  }
  return found;
}
