import { overlaps, type Box, type Measure } from '../shared/canvas';
import { T_MM, arcPoint, dpArrows, forceArrow, keyShapes, px, turnOf, type Layout } from './geometry';

/**
 * Tuval yazılarının yerleşimi (saf): hangi yazı, nerede, hangi kutuda. Yazı genişliği dışarıdan
 * verilen ölçüyle bulunur (tarayıcıda `measureText`, testte DejaVu tablosu). Her yazının aday yerleri
 * sırayla denenir; jetle, levhayla, ağızla, oklarla ve önce yerleşen yazılarla çakışmayan ilk yer
 * seçilir. Birim testi ızgaranın her durumunu dört genişlikte, kilitli ve açıkken sınar.
 */
export interface LabelState {
  /** Eğrilik yarıçapı [mm] */
  r: number;
  /** Yüzeydeki basınç düşüşü [Pa] ve levhaya net kuvvet [mN]: okların boyu */
  deltaP: number;
  force: number;
  /** Tahmin kapısı kapalı: oklar, düz bölüm işareti ve sayılar (kapının cevabı) yazılmaz. */
  locked: boolean;
  vText: string;
  dpText: string;
  fText: string;
}

export type Tone = 'text' | 'muted';

export interface Placed {
  id: 'v' | 'flat' | 'dp' | 'force';
  text: string;
  /** Yazının çapası ve hizası (tuvaldeki `textAlign`, `textBaseline = middle`) */
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  tone: Tone;
  box: Box;
}

/** Düz bölümün altındaki yazı: düz akım çizgilerinde dik yönde fark yok. */
export const FLAT_TEXT = 'düz: fark yok';
/** Dar tuvalde geniş metin aralığında düz bölümün altına sığan kısa yazım. */
export const FLAT_SHORT = 'fark yok';

/** "Δp = 68 Pa" → "68 Pa": sembolsüz kısa yazım. */
const valueOnly = (text: string): string => text.replace(/^\S+ = /, '');

interface Candidate {
  x: number;
  y: number;
  align: Placed['align'];
}

/** Yazının kutusu: yazı boyunun 0,62 katı yukarı ve aşağı (aksanlı büyük harf ve alt uzantı dahil). */
function boxOf(c: Candidate, width: number, size: number): Box {
  const left = c.align === 'left' ? c.x : c.align === 'right' ? c.x - width : c.x - width / 2;
  return { left, right: left + width, top: c.y - size * 0.62, bottom: c.y + size * 0.62 };
}

const inside = (b: Box, l: Layout): boolean => b.left >= 1 && b.right <= l.width - 1 && b.top >= 1 && b.bottom <= l.height - 1;

export function placeLabels(l: Layout, s: LabelState, measure: Measure): Placed[] {
  const size = l.compact ? 12 : 13;
  const placed: Placed[] = [];
  const shapes = keyShapes(l, s).map(([, b]) => b);

  /** Metinler sırayla denenir (uzun yazım önce); her metin için adaylar sırayla. Hiçbiri sığmazsa ilk metin, ilk aday. */
  const put = (id: Placed['id'], texts: readonly string[], tone: Tone, candidates: Candidate[]) => {
    const free = (b: Box) => inside(b, l) && !shapes.some((o) => overlaps(b, o, 2)) && !placed.some((p) => overlaps(b, p.box, 4));
    for (const text of texts) {
      const width = measure(text, size, 400);
      // Aday yatayda tuvalin içine kaydırılır: dar tuvalde ortalanan yazı kenardan taşmasın.
      const shift = (c: Candidate): Candidate => {
        const b = boxOf(c, width, size);
        const dx = b.left < 2 ? 2 - b.left : b.right > l.width - 2 ? l.width - 2 - b.right : 0;
        return { ...c, x: c.x + dx };
      };
      const chosen = candidates.map(shift).find((c) => free(boxOf(c, width, size)));
      if (chosen) {
        placed.push({ id, text, ...chosen, size, tone, box: boxOf(chosen, width, size) });
        return;
      }
    }
    const text = texts[0]!;
    const width = measure(text, size, 400);
    const c = candidates[0]!;
    placed.push({ id, text, ...c, size, tone, box: boxOf(c, width, size) });
  };

  // Jet hızı: ağzın üstünde (kilitliyken de: kapının senaryosunda verilir).
  const [nx, nTop] = px(l, -l.flat - l.nozzle, T_MM + 8);
  // Dar tuvalde ve geniş metin aralığında "V = …" ilk basınç okuna uzanır: o zaman yalnızca değer yazılır.
  put('v', [s.vText, valueOnly(s.vText)], 'text', [
    { x: nx, y: nTop - 12, align: 'left' },
    { x: nx, y: nTop - 26, align: 'left' },
  ]);
  if (s.locked) return placed;

  // Düz bölüm: levhanın altında, ortada; eğri bölümün başından uzak dursun diye biraz aşağıda.
  const [fx, fy] = px(l, -l.flat / 2, 0);
  put('flat', [FLAT_TEXT, FLAT_SHORT], 'muted', [
    { x: fx, y: fy + 20, align: 'center' },
    { x: fx, y: fy + 34, align: 'center' },
    { x: nx, y: fy + 20, align: 'left' },
    { x: nx, y: fy + 34, align: 'left' },
    { x: fx, y: fy + 40, align: 'center' },
    { x: nx, y: fy + 40, align: 'left' },
  ]);

  // Basınç düşüşü: ilk okun ucunun solunda (düz bölümün üstündeki boş hava), ortadaki okun üstünde ya da
  // son okun sağında. Ok kısayken yazı jetin üst kenarının üstüne kaldırılır.
  const arrows = dpArrows(l, s.r, s.deltaP);
  const theta = turnOf(s.r);
  const outerAt = (phi: number) => px(l, ...arcPoint(s.r, phi, T_MM));
  const above = (y: number, phi: number) => Math.min(y, outerAt(phi)[1] - size);
  const phiOf = (i: number) => (theta * (i + 0.5)) / arrows.length;
  const dpCandidates: Candidate[] = [];
  const first = arrows[0];
  const midIndex = Math.floor(arrows.length / 2);
  const middle = arrows[midIndex];
  const last = arrows[arrows.length - 1];
  if (first && middle && last) {
    const y1 = above(first.y1 + 4, 0);
    dpCandidates.push(
      { x: Math.min(first.x0, first.x1) - 8, y: y1, align: 'right' },
      { x: first.x1 - 10, y: first.y1 - 14, align: 'left' },
      { x: middle.x1, y: above(middle.y1, phiOf(midIndex)) - 16, align: 'center' },
      { x: last.x1 + 8, y: above(last.y1, phiOf(arrows.length - 1)), align: 'left' },
      { x: Math.min(first.x0, first.x1) - 8, y: y1 - 18, align: 'right' },
      { x: last.x1 + 8, y: above(last.y1, phiOf(arrows.length - 1)) - 18, align: 'left' },
    );
  }
  // Son çare: tuvalin üst köşeleri (okların üstündeki boş hava).
  dpCandidates.push({ x: 4, y: 4 + size * 0.62, align: 'left' }, { x: l.width - 4, y: 4 + size * 0.62, align: 'right' });
  // En keskin kıvrımda dar tuvalde ve geniş metin aralığında "Δp = …" sığmaz: o zaman yalnızca değer (turuncu oklar lejantta).
  put('dp', [s.dpText, valueOnly(s.dpText)], 'text', dpCandidates);

  // Net kuvvet: okun kuyruğunun yanında. Uzun okta kuyruğun solu boştur; kısa okta kuyruk levhaya
  // yakındır, yazı levhanın altına, yayın ortasının sağına iner (ayrılan jet yayın ucundan sonra başlar).
  const f = forceArrow(l, s.r, s.force);
  if (f) {
    const [, midY] = px(l, ...arcPoint(s.r, theta / 2, 0));
    const low = Math.max(f.y0 + 6, midY + 20);
    put('force', [s.fText, valueOnly(s.fText)], 'text', [
      { x: f.x0 - 8, y: f.y0, align: 'right' },
      { x: f.x0 + 10, y: low, align: 'left' },
      { x: f.x0, y: Math.max(f.y0, midY) + 18, align: 'center' },
      { x: f.x0 + 10, y: low + 16, align: 'left' },
      { x: f.x0 - 8, y: low + 16, align: 'right' },
      { x: f.x1 + 14, y: f.y1 + 22, align: 'left' },
      { x: f.x0, y: l.height - 4 - size * 0.62, align: 'center' },
    ]);
  }
  return placed;
}

/** İki yerleşmiş yazı ya da yazı ile jet, levha, ağız ve oklar çakışıyor mu; yazı tuvalden taşıyor mu. */
export function collisions(l: Layout, s: LabelState, labels: ReadonlyArray<Placed>): string[] {
  const found: string[] = [];
  const shapes = keyShapes(l, s);
  for (const [i, a] of labels.entries()) {
    if (!inside(a.box, l)) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    const hit = new Set(shapes.filter(([, box]) => overlaps(a.box, box, 0)).map(([name]) => name));
    for (const name of hit) found.push(`${a.id} × ${name}`);
  }
  return found;
}
