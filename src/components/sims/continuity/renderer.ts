import { formatNumber, joinValue } from '@/lib/format';
import { CONTINUITY_PROFILE } from '@/lib/physics/continuity';
import { CONTINUITY_A1_CM2, CONTINUITY_SLICE_L, continuitySim, type ContinuityParams } from '@/lib/sim/continuity.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import { CASING, FONT, haloText, parseHex, withAlpha, type Box, type Theme } from '../shared/canvas';
import { VolumeCoordinate, type ParticleField } from '../shared/particles';
import {
  STATIONS,
  STATION_FONT,
  STATION_RADIUS,
  SLOW_MOTION,
  arrowMaxLength,
  arrowSize,
  drawnFlow,
  flowProfile,
  handlePosition,
  sliceSpans,
  wallHalf,
  xToPx,
  type Layout,
} from './geometry';

/**
 * Süreklilik sahnesinin Canvas 2D çizimi. Svelte'ten ve DOM olaylarından bağımsızdır: durum,
 * yerleşim ve tema verilir, çizer. Yazıların yeri ve dilimlerin biçimi aşağıda saf
 * fonksiyonlardır; tuval gerektirmeden birim testlerinde sınanırlar.
 *
 * Renkler: boru ve dilimler nötrdür (metin renginin saydam tonları). Mavi bu sitede statik basınç
 * demektir ve bu sayfada basınç yoktur; hiçbir dolgu mavi değildir. Akış izleri ve hız okları,
 * öteki sayfalardaki gibi hızı gösteren turuncudadır. İşaretli dilim ve etiketi `--c-mark`
 * pembesindedir: ne basıncın mavisi ne hızın turuncusu; aynı suyun biçim değiştirdiğini gösterir.
 *
 * Sabit iki dilim (`referenceSlices`): durağan karedeki iki işaretli dilim, girişte kısa ve kalın,
 * orta bölümde uzun ve ince. Akarken yerlerinde dolgusuz pembe çerçeve olarak kalırlar ve
 * "0,2 L" etiketleri onlarındır; akan işaretli dilimlerin etiketi yoktur ve çerçeveden geçerken
 * onu tam doldururlar. Böylece hareketli görünüme kısa bir bakış da aynı hacmin iki biçimini gösterir.
 */

export { readTheme, type Theme } from '../shared/canvas';

const STATION_NAMES = ['giriş', 'orta bölüm', 'çıkış'] as const;
const SUBSCRIPTS = ['₁', '₂', '₃'] as const;
/**
 * Dilimlerin iki tonu (metin renginin saydamlığı) ve borunun zemini. Tonlar arası 1,66:1; işaretli
 * dilimin pembesi açık tona karşı en az 3,1:1 kalır (sahnenin zemini üstte en açık hâlinde).
 */
const SLICE_ALPHA: readonly [number, number] = [0.24, 0.08];
const PIPE_ALPHA = 0.04;
/** İki kesitin aynı satırdaki yazıları arasında kalması gereken en az boşluk [px]. */
export const LABEL_GAP = 8;
/** Yazıların tuvalin kenarına en çok yaklaşabildiği uzaklık [px]. */
const LABEL_EDGE = 2;

// ------------------------------------------------------------------ yazılar

/** Bir kesitin üç satırı: A, v ve Q. Orta satırlar en uzundan en kısaya birkaç biçimde yazılabilir. */
export type StationLines = readonly [area: string, speed: string, flow: string];

/**
 * Yazı biçimleri, en açıktan en kısaya. Sahne genişse ilk biçim (Q₂ = A₂·v₂ = 2,00 L/s), dar
 * telefonda ve büyük yazıda üç kesitin yazıları yan yana sığana dek kısalır: en kısası değerin
 * kendisidir, anlamını sütunun yeri ve tablo verir.
 */
export function labelVariants(quantities: SimQuantities): StationLines[][] {
  const text = (id: string) => formatById(continuitySim, quantities, id);
  const stations = [0, 1, 2].map((i) => ({
    sub: SUBSCRIPTS[i] as string,
    a: text(`a${i + 1}`),
    v: text(`v${i + 1}`),
    q: text(`q${i + 1}`),
  }));
  return [
    stations.map(({ sub, a, v, q }): StationLines => [`A${sub} = ${a}`, `v${sub} = ${v}`, `Q${sub} = A${sub}·v${sub} = ${q}`]),
    stations.map(({ sub, a, v, q }): StationLines => [`A${sub} = ${a}`, `v${sub} = ${v}`, `Q${sub} = ${q}`]),
    stations.map(({ a, v, q }): StationLines => [a, `× ${v}`, `= ${q}`]),
    stations.map(({ a, v, q }): StationLines => [a, v, q]),
  ];
}

export interface PlacedText extends Box {
  text: string;
  /** Yazının ortası [px] */
  x: number;
  y: number;
  /** Kalın yazılan satır (debi) */
  bold: boolean;
  /** Yazı boyu [px] */
  size: number;
}

export interface PlacedLabels {
  /** Seçilen biçim (`labelVariants` sırası; en kısa biçim bir de küçük yazıyla denenir, o da sonuncudur) */
  variant: number;
  texts: PlacedText[];
}

export type Measure = (text: string, bold: boolean, size: number) => number;

/**
 * Üç kesitin yazılarını yerleştirir. Her kesitin satırları kendi kesit çizgisinin üstünde ortalanır;
 * tuvalin kenarına taşacaksa içeri kayar. Aynı satırdaki iki komşu yazı arasında `LABEL_GAP`
 * kalmıyorsa bir sonraki (daha kısa) biçime geçilir; en kısa biçim de sığmazsa (en dar telefonda
 * geniş bir yazı tipiyle) yazı 1 px küçülür. Satırların y'si sabittir: borunun biçimi değişince
 * yazılar oynamaz.
 */
export function placeLabels(layout: Layout, quantities: SimQuantities, measure: Measure): PlacedLabels {
  const variants = labelVariants(quantities);
  const place = (variant: StationLines[], size: number): PlacedText[] =>
    variant.flatMap((lines, station) => {
      const widths = lines.map((text, row) => measure(text, row === 2, size));
      const block = Math.max(...widths);
      const anchor = xToPx(layout, STATIONS[station] as number);
      const x = Math.min(layout.width - LABEL_EDGE - block / 2, Math.max(LABEL_EDGE + block / 2, anchor));
      return lines.map((text, row): PlacedText => {
        const width = widths[row] as number;
        const y = layout.lineY[row] as number;
        return {
          text,
          x,
          y,
          left: x - width / 2,
          right: x + width / 2,
          top: y - size / 2,
          bottom: y + size / 2,
          bold: row === 2,
          size,
        };
      });
    });
  const fits = (texts: PlacedText[]) =>
    texts.every((a, i) =>
      texts.slice(i + 1).every((b) => a.y !== b.y || a.right + LABEL_GAP <= b.left || b.right + LABEL_GAP <= a.left),
    );
  const tries = [
    ...variants.map((variant) => ({ variant, size: layout.fontSize })),
    { variant: variants.at(-1) as StationLines[], size: layout.fontSize - 1 },
  ];
  for (let i = 0; i < tries.length; i++) {
    const { variant, size } = tries[i] as (typeof tries)[number];
    const texts = place(variant, size);
    if (fits(texts) || i === tries.length - 1) return { variant: i, texts };
  }
  throw new Error('yazı biçimi yok');
}

// ------------------------------------------------------------------ boru ve dilimler

/** Duvarların örnek noktaları: hacim tablosuyla aynı ızgara, dilimlerin kenarları duvara oturur. */
const WALL_SAMPLES = VolumeCoordinate.SAMPLES;

function pipePath(layout: Layout, a2: number): Path2D {
  const path = new Path2D();
  for (let i = 0; i <= WALL_SAMPLES; i++) {
    const x = i / WALL_SAMPLES;
    const y = layout.centerY - wallHalf(layout, x, a2);
    if (i === 0) path.moveTo(xToPx(layout, x), y);
    else path.lineTo(xToPx(layout, x), y);
  }
  for (let i = WALL_SAMPLES; i >= 0; i--) {
    const x = i / WALL_SAMPLES;
    path.lineTo(xToPx(layout, x), layout.centerY + wallHalf(layout, x, a2));
  }
  path.closePath();
  return path;
}

export interface SlicePolygon {
  parity: 0 | 1;
  /** Vurgu rengiyle çizilen dilim (akan dilimlerde bkz. `MARK_EVERY`; `referenceSlices` hep işaretlidir) */
  marked: boolean;
  /** Dilimin borudaki başı ve sonu (0-1) */
  from: number;
  to: number;
  /** Üst duvar boyunca soldan sağa, alt duvar boyunca sağdan sola köşeler [px] */
  points: Array<[x: number, y: number]>;
}

const coordinate = new VolumeCoordinate();

/**
 * Sabit iki dilimin hedefi (boru boyunun kesri): biri girişte, biri orta bölümde. Giriştekinin
 * etiketi kesit çizgisinin sağında, giriş bölümünün bitişinden önce durur; ortadakinin etiketi kesit
 * çizgisinin solunda, tutamaçtan uzakta.
 */
export const STILL_MARK_TARGETS = [0.175, 0.41] as const;

/**
 * Akış başlamadan (`flowed` = 0) borudaki dilimlerden sabit iki dilimin sırası (`polygons` sırası):
 * girişin düz kısmına tam sığan dilimlerden ortası ilk hedefe en yakın olan ve orta bölümün düz
 * kısmına tam sığanlardan ikinci hedefe en yakın olan.
 */
export function stillMarks(polygons: readonly Pick<SlicePolygon, 'from' | 'to'>[]): number[] {
  const p = CONTINUITY_PROFILE;
  const regions: Array<[from: number, to: number]> = [
    [0, p.convergeStart],
    [p.middleStart, p.middleEnd],
  ];
  const EPS = 1e-9;
  return regions.flatMap(([from, to], r) => {
    const target = STILL_MARK_TARGETS[r] as number;
    let best = -1;
    polygons.forEach((s, i) => {
      if (s.from < from + (from === 0 ? EPS : -EPS) || s.to > to + EPS) return;
      const distance = Math.abs((s.from + s.to) / 2 - target);
      const current = polygons[best];
      if (!current || distance < Math.abs((current.from + current.to) / 2 - target)) best = i;
    });
    return best < 0 ? [] : [best];
  });
}

/**
 * Borudaki dilimlerin çokgenleri. Dilim sınırları hacim koordinatında eşit aralıklıdır; çokgenin
 * duvarları duvarın kendi örnek noktalarından geçer. Boru yüksekliği alanla orantılı olduğundan
 * her tam dilimin çizilen alanı aynıdır, boyu da kesitle ters orantılıdır. Akış durağan çizilirken
 * (`still`) akan dilimlerin hiçbiri işaretli değildir: kareyi `referenceSlices` işaretler.
 */
export function slicePolygons(layout: Layout, a2: number, flowed: number, still = false): SlicePolygon[] {
  coordinate.update(flowProfile(a2));
  const volume = coordinate.volume;
  return sliceSpans(flowed, volume).map(({ from, to, parity, marked }): SlicePolygon => {
    const xa = from <= 0 ? 0 : coordinate.xOf(from / volume);
    const xb = to >= volume ? 1 : coordinate.xOf(to / volume);
    const inner: number[] = [];
    for (let i = Math.floor(xa * WALL_SAMPLES) + 1; i / WALL_SAMPLES < xb; i++) inner.push(i / WALL_SAMPLES);
    const xs = [xa, ...inner, xb];
    const top = xs.map((x): [number, number] => [xToPx(layout, x), layout.centerY - wallHalf(layout, x, a2)]);
    const bottom = xs.map((x): [number, number] => [xToPx(layout, x), layout.centerY + wallHalf(layout, x, a2)]).reverse();
    return { parity, marked: marked && !still, from: xa, to: xb, points: [...top, ...bottom] };
  });
}

/**
 * Sabit iki dilim: akış başlamadan borudaki dilimlerden biri girişte, biri orta bölümde
 * (`stillMarks`). Yerleri akışla değişmez, yalnızca orta bölümün kesitiyle. Durağan karede pembe
 * dolgudur; akarken yalnızca çerçevedir ve akan işaretli dilim her geçişinde onu tam doldurur:
 * akan dilimlerin sınırları `flowed` bir dilim hacmi kadar ilerledikçe aynı yerlere döner.
 */
export function referenceSlices(layout: Layout, a2: number): SlicePolygon[] {
  const polygons = slicePolygons(layout, a2, 0);
  return stillMarks(polygons).map((i) => ({ ...(polygons[i] as SlicePolygon), marked: true }));
}

/** Duvar çizgisinin kalınlığı [px] ve sabit dilimin akarken çizilen çerçevesinin kalınlığı. */
export const WALL_WIDTH = 2.5;
export const OUTLINE_WIDTH = 2;
/** Çerçevenin üst ve alt kenarı duvarın iç yüzüne değer, altında kalmaz [px]. */
export const OUTLINE_INSET = WALL_WIDTH / 2 + OUTLINE_WIDTH / 2;

/**
 * Akarken çizilen çerçevenin köşeleri: dilimin kendisi, üst ve alt kenarı duvarın kalınlığı kadar
 * içeride (duvar dilimin kenarının üstüne çizilir; çerçeve orada olsaydı duvarın altında kalırdı).
 * İki ucu dilimin ucundadır: çerçevenin boyu dilimin boyudur.
 */
export function outlinePoints(polygon: Pick<SlicePolygon, 'points'>): Array<[x: number, y: number]> {
  const half = polygon.points.length / 2;
  return polygon.points.map(([x, y], i): [number, number] => [x, i < half ? y + OUTLINE_INSET : y - OUTLINE_INSET]);
}

// ------------------------------------------------------------------ sabit dilimlerin etiketi

/** Sabit dilimlerin etiketi: bir dilimin hacmi ("0,2 L"). */
export const MARK_TEXT = joinValue({ value: formatNumber(CONTINUITY_SLICE_L, 1), unit: 'L' });

/**
 * Çizimin altındaki açıklama: renk örneği (görünümün `swatch--<ad>` sınıfı) ve metni. Sayılar modelden
 * gelir: dilimin hacmi ve ağır çekim. Görünüm listeyi olduğu gibi yazar.
 */
export const LEGEND: ReadonlyArray<{ swatch: 'slice' | 'mark' | 'flow' | null; text: string }> = [
  { swatch: 'slice', text: `dilim: her biri ${MARK_TEXT} su` },
  { swatch: 'mark', text: `işaretli dilim: hep aynı ${MARK_TEXT}, dar yerde uzun ve ince` },
  { swatch: 'flow', text: 'izler ve oklar: hız (krem: yavaş, turuncu: hızlı)' },
  {
    swatch: null,
    text: `Çizimde borunun yüksekliği kesit alanıyla orantılıdır: eşit alanlı dilimler eşit hacimdir. Hareket ${SLOW_MOTION} kat yavaşlatılmıştır.`,
  },
];

export interface MarkTag extends Box {
  text: string;
  /** Yazının ortası [px] */
  x: number;
  y: number;
  size: number;
  /** Etiket dilimin içinde (üstünde yer kalmadı): köşeli çizgisi yoktur. */
  inside: boolean;
  /** Etiketin ait olduğu sabit dilim (`referenceSlices` sırası); biri düşerse diğerinin sırası kaymaz. */
  slice: number;
  /** Etiketi dilime bağlayan çizgi: dilimin üst duvarını biraz yukarıdan izler, iki ucunda duvara iner [px] */
  bracket: Array<[x: number, y: number]>;
}

/** Etiketin yazısı [px], dilimin üst duvarı ile köşeli çizgi ve çizgi ile yazı arasındaki boşluklar. */
const TAG_FONT = { compact: 11, wide: 12 } as const;
const BRACKET_GAP = 3;
const TAG_GAP = 1.5;
/** Etiketin alt kenarı ile altındaki duvarın orta çizgisi arasında en az kalan [px]. */
export const TAG_WALL_GAP = BRACKET_GAP + TAG_GAP;
/** Tutamacın görünen çemberi [px] ve etiketle arasında kalan boşluk (bkz. `shared/DragHandle.svelte`). */
export const GRIP_RADIUS = 13;
export const TAG_CLEARANCE = 3;
/** Dilimin içine yazılan etiketin çerçeveye uzaklığı [px]. */
const INSIDE_PAD = 2;

/** Kesitlerin kesikli çizgisinin x'i [px]: çizgi yarım piksele oturur. */
export function sectionLineX(layout: Layout, station: number): number {
  return Math.round(xToPx(layout, station)) + 0.5;
}

/** Bir kutunun x aralığında üst duvarın en yüksek noktası [px, duvarın orta çizgisi]. */
function wallTopOver(layout: Layout, a2: number, left: number, right: number): number {
  const span = layout.pipeRight - layout.pipeLeft;
  let top = Infinity;
  for (let px = left; ; px = Math.min(right, px + 1)) {
    const x = Math.min(1, Math.max(0, (px - layout.pipeLeft) / span));
    top = Math.min(top, layout.centerY - wallHalf(layout, x, a2));
    if (px >= right) break;
  }
  return top;
}

/** Bir kutunun x aralığında borunun iç yüksekliği: üst duvarın en alçak, alt duvarın en yüksek yeri [px]. */
function boreOver(layout: Layout, a2: number, left: number, right: number): { top: number; bottom: number } {
  const span = layout.pipeRight - layout.pipeLeft;
  let half = Infinity;
  for (let px = left; ; px = Math.min(right, px + 1)) {
    half = Math.min(half, wallHalf(layout, Math.min(1, Math.max(0, (px - layout.pipeLeft) / span)), a2));
    if (px >= right) break;
  }
  return { top: layout.centerY - half, bottom: layout.centerY + half };
}

/**
 * Etiketin kaçması gereken yerler: kesit yazılarının bandı (üstü), tuvalin kenarları, tutamacın
 * çemberi, kesitlerin kesikli çizgileri, durağan karedeki hız okları ve öteki etiket. Duvar ayrıca,
 * etiketin bütün genişliği boyunca sınanır (`wallTopOver`).
 */
export function tagGuards(layout: Layout, a2: number): { boxes: Box[]; lines: number[] } {
  const grip = handlePosition(layout, a2);
  const reach = GRIP_RADIUS + TAG_CLEARANCE;
  const arrows = arrowShapes(layout, CONTINUITY_A1_CM2 / a2).map(({ tip, length, head }) => ({
    left: tip - length - TAG_CLEARANCE,
    right: tip + TAG_CLEARANCE,
    top: layout.centerY - head - TAG_CLEARANCE,
    bottom: layout.centerY + head + TAG_CLEARANCE,
  }));
  return {
    boxes: [{ left: grip.x - reach, right: grip.x + reach, top: grip.y - reach, bottom: grip.y + reach }, ...arrows],
    lines: STATIONS.map((station) => sectionLineX(layout, station)),
  };
}

const hits = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Sabit iki dilimin etiketleri. Yerleri yalnızca yerleşime ve orta bölümün kesitine bağlıdır: akışla
 * kımıldamaz, durağan karede de akarken de aynıdır. Etiket önce dilimin üstünde, borunun dışında
 * aranır: ortası dilimin üstünde kalmak şartıyla dilimin ortasından iki yana birer piksel kaydırılır;
 * yüksekliği altında kalan duvarın etiketin bütün genişliğindeki en yüksek noktasından çıkar.
 * Yazı bandına, tuvalin kenarına, tutamaca, bir kesitin kesikli çizgisine ya da öteki etikete
 * değmeyen ilk yer seçilir. Üstte yer yoksa etiket dilimin içine, çerçevenin içine sığıyorsa oraya
 * yazılır (hız oklarına değmeden); o da olmazsa etiket düşer, dilim yine çizilir.
 */
export function placeMarkTags(
  layout: Layout,
  a2: number,
  references: readonly SlicePolygon[],
  text: string,
  measure: Measure,
): MarkTag[] {
  const size = layout.compact ? TAG_FONT.compact : TAG_FONT.wide;
  const width = measure(text, true, size);
  const { boxes, lines } = tagGuards(layout, a2);
  const tags: MarkTag[] = [];
  const clear = (box: Box) =>
    box.top >= layout.bandBottom &&
    box.left >= LABEL_EDGE &&
    box.right <= layout.width - LABEL_EDGE &&
    !boxes.some((guard) => hits(box, guard)) &&
    !lines.some((x) => box.left - TAG_CLEARANCE < x && x < box.right + TAG_CLEARANCE) &&
    !tags.some((tag) => hits(box, tag));
  for (const [slice, polygon] of references.entries()) {
    const tops = polygon.points.slice(0, polygon.points.length / 2);
    const [first, last] = [tops[0] as [number, number], tops.at(-1) as [number, number]];
    const [left, right] = [first[0], last[0]];
    const middle = (left + right) / 2;
    const offsets = [0];
    for (let d = 1; d <= (right - left) / 2; d++) offsets.push(-d, d);
    let tag: MarkTag | null = null;
    for (const offset of offsets) {
      const x = middle + offset;
      const [l, r] = [x - width / 2, x + width / 2];
      const bottom = wallTopOver(layout, a2, Math.min(l, left), Math.max(r, right)) - TAG_WALL_GAP;
      const box: Box = { left: l, right: r, top: bottom - size, bottom };
      if (!clear(box)) continue;
      const bracket: Array<[number, number]> = [[left, first[1] - 1], ...tops.map(([px, py]): [number, number] => [px, py - BRACKET_GAP]), [right, last[1] - 1]];
      tag = { text, x, y: bottom - size / 2, size, ...box, inside: false, slice, bracket };
      break;
    }
    if (!tag) {
      // Çerçevenin içi: iki ucun ve üst ile alt kenarın içinde, `INSIDE_PAD` kadar boşlukla.
      const [l, r] = [middle - width / 2, middle + width / 2];
      const bore = boreOver(layout, a2, l, r);
      const box: Box = { left: l, right: r, top: layout.centerY - size / 2, bottom: layout.centerY + size / 2 };
      const room =
        l >= left + OUTLINE_WIDTH / 2 + INSIDE_PAD &&
        r <= right - OUTLINE_WIDTH / 2 - INSIDE_PAD &&
        box.top >= bore.top + OUTLINE_INSET + OUTLINE_WIDTH / 2 + INSIDE_PAD &&
        box.bottom <= bore.bottom - OUTLINE_INSET - OUTLINE_WIDTH / 2 - INSIDE_PAD;
      if (room && clear({ ...box, top: Math.max(box.top, layout.bandBottom) })) {
        tag = { text, x: middle, y: layout.centerY, size, ...box, inside: true, slice, bracket: [] };
      }
    }
    if (tag) tags.push(tag);
  }
  return tags;
}

const trace = (path: Path2D, points: SlicePolygon['points']) => {
  points.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
  path.closePath();
};

/** Pembe dolgu ve çevresinde metin renginde bir çizgi (zorlanmış renklerde de yalnızca renkle ayrılmasın diye). */
function fillMarked(ctx: CanvasRenderingContext2D, points: SlicePolygon['points'], theme: Theme): void {
  const path = new Path2D();
  trace(path, points);
  ctx.fillStyle = theme.mark;
  ctx.fill(path);
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 2;
  ctx.stroke(path);
}

/**
 * Dilimler ve akan işaretli dilimler; durağan karede sabit iki dilim de dolu (akarken onların yalnızca
 * çerçevesi çizilir, bkz. `drawOutlines`).
 */
function drawSlices(
  ctx: CanvasRenderingContext2D,
  polygons: readonly SlicePolygon[],
  references: readonly SlicePolygon[],
  still: boolean,
  theme: Theme,
): void {
  for (const tone of [0, 1] as const) {
    const path = new Path2D();
    for (const { parity, marked, points } of polygons) if (parity === tone && !marked) trace(path, points);
    ctx.fillStyle = withAlpha(theme.text, SLICE_ALPHA[tone]);
    ctx.fill(path);
  }
  // Dilimlerin arasındaki ince çizgi: aynı tonun iki dilimi de ayrı okunur.
  ctx.beginPath();
  for (const { from, points } of polygons) {
    if (from <= 0) continue;
    const [x, y] = points[0] as [number, number];
    const [, yBottom] = points.at(-1) as [number, number];
    ctx.moveTo(x, y);
    ctx.lineTo(x, yBottom);
  }
  ctx.strokeStyle = withAlpha(theme.text, 0.45);
  ctx.lineWidth = 1;
  ctx.stroke();
  // Duvarın üstündeki yarısı duvarın altında kalır, kenarları görünür.
  for (const { marked, points } of polygons) if (marked) fillMarked(ctx, points, theme);
  if (still) for (const { points } of references) fillMarked(ctx, points, theme);
}

/** Akarken sabit iki dilimin yalnızca çerçevesi: akan işaretli dilimin ve parçacıkların üstünde. */
function drawOutlines(ctx: CanvasRenderingContext2D, references: readonly SlicePolygon[], theme: Theme): void {
  ctx.save();
  ctx.strokeStyle = theme.mark;
  ctx.lineWidth = OUTLINE_WIDTH;
  ctx.lineJoin = 'round';
  for (const reference of references) {
    const path = new Path2D();
    trace(path, outlinePoints(reference));
    ctx.stroke(path);
  }
  ctx.restore();
}

function drawMarkTags(ctx: CanvasRenderingContext2D, tags: readonly MarkTag[], theme: Theme): void {
  if (tags.length === 0) return;
  ctx.save();
  ctx.strokeStyle = theme.mark;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const { bracket } of tags) bracket.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.mark;
  for (const tag of tags) {
    ctx.font = labelFont(true, tag.size);
    haloText(ctx, tag.text, tag.x, tag.y);
  }
  ctx.restore();
}

function drawWalls(ctx: CanvasRenderingContext2D, layout: Layout, a2: number, theme: Theme): void {
  ctx.lineWidth = WALL_WIDTH;
  ctx.strokeStyle = theme.text;
  ctx.globalAlpha = 0.85;
  // Yalnızca üst ve alt duvar çizilir; giriş ve çıkış ağızları açıktır.
  for (const sign of [-1, 1] as const) {
    ctx.beginPath();
    for (let i = 0; i <= WALL_SAMPLES; i++) {
      const x = i / WALL_SAMPLES;
      const y = layout.centerY + sign * wallHalf(layout, x, a2);
      if (i === 0) ctx.moveTo(xToPx(layout, x), y);
      else ctx.lineTo(xToPx(layout, x), y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Akış izinin tonu: 0 = giriş hızı (krem), 1 = turuncu; tam turuncu için hız en az iki katına çıkmalı. */
export function speedShade(localRatio: number, middleRatio: number): number {
  const reference = Math.max(middleRatio - 1, 1);
  return Math.min(1, Math.max(0, (localRatio - 1) / reference));
}

/** Akış durağan çizilirken parçacık yerine: üç kesitte boyu hızla orantılı oklar (bkz. `arrowSize`). */
export function arrowShapes(layout: Layout, velRatio: number): Array<{ tip: number; length: number; head: number }> {
  const maxLength = arrowMaxLength(layout);
  return STATIONS.map((station, i) => {
    const { length, head } = arrowSize(i === 1 ? velRatio : 1, maxLength);
    return { tip: xToPx(layout, station) + length / 2, length, head };
  });
}

function drawArrows(ctx: CanvasRenderingContext2D, layout: Layout, velRatio: number, theme: Theme): void {
  const y = layout.centerY;
  const shafts = new Path2D();
  const heads = new Path2D();
  for (const { tip, length, head } of arrowShapes(layout, velRatio)) {
    shafts.moveTo(tip - length, y);
    shafts.lineTo(tip - head * 0.6, y);
    heads.moveTo(tip, y);
    heads.lineTo(tip - head, y - head * 0.6);
    heads.lineTo(tip - head, y + head * 0.6);
    heads.closePath();
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = CASING;
  ctx.lineWidth = 6;
  ctx.stroke(shafts);
  ctx.lineWidth = 3;
  ctx.stroke(heads);
  ctx.strokeStyle = theme.dynamic;
  ctx.fillStyle = theme.dynamic;
  ctx.stroke(shafts);
  ctx.fill(heads);
  ctx.restore();
}

// ------------------------------------------------------------------ kesitler

function drawSectionLines(ctx: CanvasRenderingContext2D, layout: Layout, theme: Theme): void {
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = withAlpha(theme.muted, 0.8);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const station of STATIONS) {
    const x = sectionLineX(layout, station);
    ctx.moveTo(x, layout.bandBottom + 4);
    ctx.lineTo(x, layout.stationY - STATION_RADIUS - 2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawStations(ctx: CanvasRenderingContext2D, layout: Layout, theme: Theme): void {
  const y = layout.stationY;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  STATIONS.forEach((station, i) => {
    const cx = xToPx(layout, station);
    ctx.fillStyle = theme.surface;
    ctx.strokeStyle = theme.muted;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, y, STATION_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.text;
    ctx.font = `700 11px ${FONT}`;
    ctx.fillText(String(i + 1), cx, y + 0.5);
    // Ad dairenin altında ortalanır; tuvalin kenarına taşacaksa içeri kayar.
    ctx.fillStyle = theme.muted;
    ctx.font = `500 ${STATION_FONT}px ${FONT}`;
    const name = STATION_NAMES[i] as string;
    const half = ctx.measureText(name).width / 2;
    const x = Math.min(layout.width - LABEL_EDGE - half, Math.max(LABEL_EDGE + half, cx));
    ctx.fillText(name, x, layout.nameY);
  });
}

function labelFont(bold: boolean, size: number): string {
  return `${bold ? 700 : 500} ${size}px ${FONT}`;
}

function drawLabels(ctx: CanvasRenderingContext2D, layout: Layout, quantities: SimQuantities, theme: Theme): void {
  const measure: Measure = (text, bold, size) => {
    ctx.font = labelFont(bold, size);
    return ctx.measureText(text).width;
  };
  const { texts } = placeLabels(layout, quantities, measure);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const label of texts) {
    ctx.font = labelFont(label.bold, label.size);
    ctx.fillStyle = label.bold ? theme.text : theme.muted;
    haloText(ctx, label.text, label.x, label.y);
  }
}

// ------------------------------------------------------------------ sahne

export interface Scene {
  layout: Layout;
  params: ContinuityParams;
  quantities: SimQuantities;
  theme: Theme;
  particles: ParticleField;
  /** Akış durağan çizilir: parçacık yerine hız okları (hareket azaltılmış ya da duraklatılmış). */
  still: boolean;
  /** Girişten o ana dek geçen hacim (boyutsuz): dilimlerin yeri. */
  flowed: number;
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, params, quantities, theme, particles } = scene;
  const { a2 } = params;
  ctx.clearRect(0, 0, layout.width, layout.height);

  const pipe = pipePath(layout, a2);
  ctx.fillStyle = withAlpha(theme.text, PIPE_ALPHA);
  ctx.fill(pipe);

  const polygons = slicePolygons(layout, a2, scene.flowed, scene.still);
  const references = referenceSlices(layout, a2);
  ctx.save();
  ctx.clip(pipe);
  drawSlices(ctx, polygons, references, scene.still, theme);
  const velRatio = quantities.velRatio as number;
  if (scene.still) drawArrows(ctx, layout, velRatio, theme);
  else {
    // Yerel hız girişinkinin A₁/A katıdır.
    const profile = flowProfile(a2);
    const middle = CONTINUITY_A1_CM2 / a2;
    particles.draw(ctx, drawnFlow(quantities.v1 as number), profile, {
      toPx: (x) => xToPx(layout, x),
      centerY: layout.centerY,
      halfHeight: (x) => wallHalf(layout, x, a2),
      shade: (x) => speedShade(1 / profile.area(x), middle),
      fast: parseHex(theme.dynamic),
      lineWidth: layout.compact ? 1.6 : 2,
    });
    drawOutlines(ctx, references, theme);
  }
  ctx.restore();

  drawWalls(ctx, layout, a2, theme);
  drawSectionLines(ctx, layout, theme);
  const measure: Measure = (text, bold, size) => {
    ctx.font = labelFont(bold, size);
    return ctx.measureText(text).width;
  };
  drawMarkTags(ctx, placeMarkTags(layout, a2, references, MARK_TEXT, measure), theme);
  drawStations(ctx, layout, theme);
  drawLabels(ctx, layout, quantities, theme);
}
