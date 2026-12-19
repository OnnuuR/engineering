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
  /** Şüpheli değer: altı dalgalı çizilir */
  doubtful: boolean;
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
  const doubtful = quantities.compressibilityWarning === true;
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
          doubtful: doubtful && station === 1 && row > 0,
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
  /** Vurgu rengiyle çizilen dilim (bkz. `MARK_EVERY`; durağan karede `stillMarks`) */
  marked: boolean;
  /** Dilimin borudaki başı ve sonu (0-1) */
  from: number;
  to: number;
  /** Üst duvar boyunca soldan sağa, alt duvar boyunca sağdan sola köşeler [px] */
  points: Array<[x: number, y: number]>;
}

const coordinate = new VolumeCoordinate();

/**
 * Durağan karede işaretli dilimlerin hedefi (boru boyunun kesri): biri girişte, biri orta bölümde.
 * Giriştekinin etiketi kesit çizgisinin sağında, giriş bölümünün bitişinden önce durur; ortadakinin
 * etiketi kesit çizgisinin solunda, tutamaçtan uzakta.
 */
export const STILL_MARK_TARGETS = [0.175, 0.41] as const;

/**
 * Durağan karede işaretlenecek iki dilim (`polygons` sırası): girişin düz kısmına tam sığan
 * dilimlerden ortası ilk hedefe en yakın olan ve orta bölümün düz kısmına tam sığanlardan ikinci
 * hedefe en yakın olan. Kare böylece tek başına "aynı hacim, başka biçim" der; işaret dilimin
 * sırasına bağlı değildir (duraklatılan karede de iki işaretli dilim vardır).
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
 * (`still`) işaretli dilimler `stillMarks` ile seçilir.
 */
export function slicePolygons(layout: Layout, a2: number, flowed: number, still = false): SlicePolygon[] {
  coordinate.update(flowProfile(a2));
  const volume = coordinate.volume;
  const polygons = sliceSpans(flowed, volume).map(({ from, to, parity, marked }): SlicePolygon => {
    const xa = from <= 0 ? 0 : coordinate.xOf(from / volume);
    const xb = to >= volume ? 1 : coordinate.xOf(to / volume);
    const inner: number[] = [];
    for (let i = Math.floor(xa * WALL_SAMPLES) + 1; i / WALL_SAMPLES < xb; i++) inner.push(i / WALL_SAMPLES);
    const xs = [xa, ...inner, xb];
    const top = xs.map((x): [number, number] => [xToPx(layout, x), layout.centerY - wallHalf(layout, x, a2)]);
    const bottom = xs.map((x): [number, number] => [xToPx(layout, x), layout.centerY + wallHalf(layout, x, a2)]).reverse();
    return { parity, marked, from: xa, to: xb, points: [...top, ...bottom] };
  });
  if (still) {
    const chosen = new Set(stillMarks(polygons));
    polygons.forEach((polygon, i) => (polygon.marked = chosen.has(i)));
  }
  return polygons;
}

// ------------------------------------------------------------------ işaretli dilimin etiketi

/** İşaretli dilimin etiketi: suda "0,2 L", havada açıklamadaki gibi "girişte 0,2 L". */
export function markText(fluid: ContinuityParams['fluid']): string {
  const volume = joinValue({ value: formatNumber(CONTINUITY_SLICE_L, 1), unit: 'L' });
  return fluid === 'air' ? `girişte ${volume}` : volume;
}

export interface MarkTag extends Box {
  text: string;
  /** Yazının ortası [px] */
  x: number;
  y: number;
  size: number;
  /** Etiketi dilime bağlayan çizgi: dilimin üst duvarını biraz yukarıdan izler, iki ucunda duvara iner [px] */
  bracket: Array<[x: number, y: number]>;
}

/** Etiketin yazısı [px], dilimin üst duvarı ile köşeli çizgi ve çizgi ile yazı arasındaki boşluklar. */
const TAG_FONT = { compact: 11, wide: 12 } as const;
const BRACKET_GAP = 3;
const TAG_GAP = 1.5;
/** Tutamacın görünen çemberi [px] ve etiketle arasında kalan boşluk (bkz. `shared/DragHandle.svelte`). */
const GRIP_RADIUS = 13;
const TAG_CLEARANCE = 3;

/**
 * İşaretli dilimlerin etiketleri. Etiket dilimin üst duvarının hemen üstünde, borunun dışında ve
 * dilimin ortasındadır: içeride hız okları ve parçacıklar vardır. Yazı bandına, tuvalin kenarına,
 * tutamaca ya da öteki etikete değecekse veya dilim borunun ucunda kesiliyse etiket çizilmez:
 * vurgu rengi kalır, etiket düşer (akan dilimin etiketi tutamacın altından geçerken bir an
 * kaybolur). Kesitlerin kesikli çizgisi etiketin halesinin altında kalır; durağan karede
 * dilimler çizgilerden uzak seçilir (`STILL_MARK_TARGETS`).
 */
export function placeMarkTags(
  layout: Layout,
  a2: number,
  polygons: readonly SlicePolygon[],
  text: string,
  measure: Measure,
): MarkTag[] {
  const size = layout.compact ? TAG_FONT.compact : TAG_FONT.wide;
  const width = measure(text, true, size);
  const grip = handlePosition(layout, a2);
  const reach = GRIP_RADIUS + TAG_CLEARANCE;
  const gripBox: Box = { left: grip.x - reach, right: grip.x + reach, top: grip.y - reach, bottom: grip.y + reach };
  const hits = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const tags: MarkTag[] = [];
  for (const polygon of polygons) {
    if (!polygon.marked || polygon.from <= 0 || polygon.to >= 1) continue;
    const tops = polygon.points.slice(0, polygon.points.length / 2);
    const left = (tops[0] as [number, number])[0];
    const right = (tops.at(-1) as [number, number])[0];
    const bracketY = Math.min(...tops.map(([, y]) => y)) - BRACKET_GAP;
    const bottom = bracketY - TAG_GAP;
    const top = bottom - size;
    const x = (left + right) / 2;
    const box: Box = { left: x - width / 2, right: x + width / 2, top, bottom };
    if (top < layout.bandBottom || box.left < LABEL_EDGE || box.right > layout.width - LABEL_EDGE) continue;
    if (hits(box, gripBox) || tags.some((t) => hits(box, t))) continue;
    const [first, last] = [tops[0] as [number, number], tops.at(-1) as [number, number]];
    tags.push({
      text,
      x,
      y: bottom - size / 2,
      size,
      ...box,
      bracket: [[left, first[1] - 1], ...tops.map(([px, py]): [number, number] => [px, py - BRACKET_GAP]), [right, last[1] - 1]],
    });
  }
  return tags;
}

function drawSlices(ctx: CanvasRenderingContext2D, layout: Layout, polygons: readonly SlicePolygon[], theme: Theme): void {
  const trace = (path: Path2D, points: SlicePolygon['points']) => {
    points.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
    path.closePath();
  };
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
  // İşaretli dilimler: dolgu ve çevresinde metin renginde bir çizgi (zorlanmış renklerde de yalnızca
  // renkle ayrılmasın diye; duvarın üstündeki yarısı duvarın altında kalır, kenarları görünür).
  for (const { marked, points } of polygons) {
    if (!marked) continue;
    const path = new Path2D();
    trace(path, points);
    ctx.fillStyle = theme.mark;
    ctx.fill(path);
    ctx.strokeStyle = theme.text;
    ctx.lineWidth = 2;
    ctx.stroke(path);
  }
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
  ctx.lineWidth = 2.5;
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
    const x = Math.round(xToPx(layout, station)) + 0.5;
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

/** Metnin altına dalgalı çizgi: tablodaki "şüpheli değer" işaretinin tuvaldeki karşılığı. */
function wavyLine(ctx: CanvasRenderingContext2D, from: number, to: number, y: number): void {
  const HALF_PERIOD = 2.5;
  const BEND = 2;
  ctx.beginPath();
  ctx.moveTo(from, y);
  for (let x = from, up = true; x < to; up = !up) {
    const next = Math.min(to, x + HALF_PERIOD);
    ctx.quadraticCurveTo((x + next) / 2, y + (up ? -BEND : BEND), next, y);
    x = next;
  }
  ctx.stroke();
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
    if (label.doubtful) {
      ctx.save();
      ctx.strokeStyle = theme.warn;
      ctx.lineWidth = 1.2;
      wavyLine(ctx, label.left, label.right, label.bottom + 2);
      ctx.restore();
    }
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
  ctx.save();
  ctx.clip(pipe);
  drawSlices(ctx, layout, polygons, theme);
  const velRatio = quantities.velRatio as number;
  if (scene.still) drawArrows(ctx, layout, velRatio, theme);
  else {
    // Yerel hız girişinkinin A₁/A katıdır.
    const profile = flowProfile(a2);
    const middle = CONTINUITY_A1_CM2 / a2;
    particles.draw(ctx, drawnFlow(quantities.v1 as number, params.fluid), profile, {
      toPx: (x) => xToPx(layout, x),
      centerY: layout.centerY,
      halfHeight: (x) => wallHalf(layout, x, a2),
      shade: (x) => speedShade(1 / profile.area(x), middle),
      fast: parseHex(theme.dynamic),
      lineWidth: layout.compact ? 1.6 : 2,
    });
  }
  ctx.restore();

  drawWalls(ctx, layout, a2, theme);
  drawSectionLines(ctx, layout, theme);
  const measure: Measure = (text, bold, size) => {
    ctx.font = labelFont(bold, size);
    return ctx.measureText(text).width;
  };
  drawMarkTags(ctx, placeMarkTags(layout, a2, polygons, markText(params.fluid), measure), theme);
  drawStations(ctx, layout, theme);
  drawLabels(ctx, layout, quantities, theme);
}
