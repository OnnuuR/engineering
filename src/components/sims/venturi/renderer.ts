import { formatNumber, formatPressure, joinValue } from '@/lib/format';
import {
  MACH_LIMIT,
  PROFILE,
  areaAt,
  pressureFloor,
  staticPressureAt,
  totalPressureAt,
  velocityAt,
  type VenturiInput,
  type VenturiResult,
} from '@/lib/physics/venturi';
import type { TermKind } from '@/lib/sim/terms';
import { CASING, DIM_ALPHA, FONT, measureIn, mix, overlaps, parseHex, withAlpha, withHalo, writeLabel, type Box, type Theme } from '../shared/canvas';
import { ParticleField as SharedParticleField, mulberry32, type FlowProfile } from '../shared/particles';
import { radiusAt, xToPx, type Layout } from './geometry';
import {
  angleOf,
  flowTicks,
  fractionOf,
  lossFraction,
  meterGeometry,
  meterScale,
  meterTexts,
  pointAt,
  pressureTicks,
} from './meter';
import { PITOT_SPEED_SCALE, arrowLane, drawAirStream, drawPitotGauge, pitotGeometry, streamLayout, type PitotScene } from './pitot';
import { arrowLaneY, cutEdge, legReach, probePair, probeScale, probeY, type Span } from './probes';
import { positionOf, type ChartScale } from './scale';

/**
 * Venturi sahnesinin Canvas 2D çizimi. Svelte'ten ve DOM olaylarından
 * bağımsızdır: girdi (model sonucu + yerleşim + tema) verilir, çizer.
 *
 * Sahne iki banttan oluşur:
 *   üstte basınç sütunları (statik mavi + dinamik turuncu = toplam, kesikli çizgi)
 *   altta boru (dolgu rengi statik basıncı, akan çizgiler hızı gösterir)
 *
 * Çizimin sayısal kararları (ton, ok boyu, sürükleme, geçerlilik sınırı, yazıların yeri)
 * aşağıda saf fonksiyonlardır; tuval gerektirmeden birim testlerinde sınanırlar.
 */

// Tema ve kutu görünümlerin ortak parçasıdır (`shared/canvas.ts`); bu çizimi kullananlar onları buradan da alır.
export { readTheme, type Box, type Theme } from '../shared/canvas';
// Yerleşim de öyle (`geometry.ts`).
export { computeLayout, type Layout } from './geometry';

export type Highlight = TermKind | null;

const STATIONS = [PROFILE.station1, PROFILE.station2, PROFILE.station3] as const;
const STATION_NAMES = ['giriş', 'boğaz', 'çıkış'] as const;
/** Görsel hız ölçeği: 1 m/s, saniyede boru boyunun bu kadarını kat eder. */
const SPEED_SCALE = 1 / 9;
/** Hız okunun en kısa boyu [px]; bunun altında ok seçilemez. */
const ARROW_MIN_LENGTH = 4;
const ARROW_MAX_HEAD = 8;
/** Okun ucunun yarı genişliği, ucun boyunun bu katı; gövde de ucun bu kadar gerisinde biter. */
const ARROW_HEAD_SPREAD = 0.6;
/** Kılıfın çizgi kalınlıkları [px]: gövdede ve ucun çevresinde. Çizim ve `arrowBox` bunları kullanır. */
const ARROW_SHAFT_CASING = 6;
const ARROW_HEAD_CASING = 3;

/**
 * Kesit numaralarının borunun alt duvarından uzaklığı [px]. Tutamaç alt duvardaysa (düz boruda
 * borunun en alt noktası) numaranın dairesi tutamacın dururken görünen 13 px'lik dairesinin altında
 * kalır. Sürüklerken görünen 16 px'lik daire dar yerleşimde geniş boğazda numaraya 2 px'e kadar
 * biner; kabul edilir: aralığı büyütmek numarayı dar telefonlarda tuvalin alt kenarına dayardı.
 */
export function stationGap(layout: Layout, wall: HandleWall): number {
  if (wall === 'top') return layout.compact ? 14 : 16;
  return layout.compact ? 23 : 27;
}

/**
 * Tutamacın durduğu duvar. Sütunlu çizimde üst duvardadır; ölçme tüplü çizimde alt duvardadır,
 * çünkü üst duvardaki delik (statik tüpün bağlandığı yer) resmin anlattığı noktadır ve görünür kalmalıdır.
 */
export type HandleWall = 'top' | 'bottom';

/**
 * Tutamacın sürüklenirken görünen dairesinin yarıçapı [px] (`DragHandle.svelte`: 44 px'lik
 * düğmede 6 px içeride; dururken 9 px içeride, 13 px).
 */
export const HANDLE_RADIUS = 16;

/**
 * Boğaz tutamacının (boğaz ortası, verilen duvar) tuval koordinatı. Alt duvarda tutamaç, boğazdaki
 * durma tüpünün eksendeki kolunu ve akışa bakan ağzını örtmemelidir: dar boğazda dairesi kolun
 * altına sığmaz, o zaman duvarın dışına doğru kayar (dairesi duvarla kesişmeye devam eder).
 */
export function handlePosition(layout: Layout, input: VenturiInput, wall: HandleWall = 'top'): { x: number; y: number } {
  const radius = radiusAt(layout, PROFILE.station2, input);
  const x = xToPx(layout, PROFILE.station2);
  if (wall === 'top') return { x, y: layout.centerY - radius };
  // Dar uca yakın bir aralıkta (262 px'lik tuvalde A₂ 5-15,5, 842 px'te 7-9 cm²) tutamaç kolun altına itilmiştir
  // ama kolun kalınlığı üst sınırındadır (`probeLeg`): `clear` sabittir, duvar hareket ederken tutamaç
  // yerinde durur. Sürükleme yönü ve sürekliliği bozulmaz.
  const clear = legReach(layout, input, PROFILE.station2) + HANDLE_RADIUS + 0.5;
  return { x, y: layout.centerY + Math.max(radius, clear) };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Sürüklenen tutamacın verdiği boğaz alanı [giriş alanının kesri, 0-1].
 *
 * Sürükleme görelidir: tutamaç yakalandığı andaki alandan (`startFraction`) başlar
 * ve işaretçinin dikey yer değiştirmesi (`deltaY`, aşağı pozitif) kadar ilerler.
 * İşaretçinin mutlak konumu kullanılsaydı, 44 px'lik hedefin kenarından tutmak
 * değeri sıçratırdı. `gain` > 1 ise aynı aralık o kat uzun bir yola yayılır:
 * telefonda tutamacın bütün yolu 30 px'tir ve parmakla ayarlanamaz. `wall` tutamacın
 * durduğu duvardır (`handlePosition`).
 */
export function draggedAreaFraction(
  layout: Layout,
  startFraction: number,
  deltaY: number,
  gain = 1,
  wall: HandleWall = 'top',
): number {
  // Üst duvar aşağı inince boğaz daralır, alt duvar aşağı inince genişler.
  const inward = wall === 'top' ? deltaY : -deltaY;
  const ratio = clamp01(Math.sqrt(startFraction) - inward / (layout.maxRadius * gain));
  return ratio * ratio;
}

/**
 * Model geçerliliğini yitirdiyse (kavitasyon ya da sıfırın altında mutlak basınç) çizimin
 * inebildiği en düşük basınç [Pa, gösterge]; model geçerliyken `null`. Sınırın
 * altında modelin verdiği sayı gerçek bir basınç değildir: grafik ve boru rengi
 * orada durur, sütun eksi megapaskallara uzamaz.
 */
export function pressureLimit(input: VenturiInput, result: VenturiResult): number | null {
  return result.cavitating || result.unphysical ? pressureFloor(input.fluid) : null;
}

export type Trust = 'ok' | 'doubtful' | 'invalid';

/**
 * Üç kesitteki (giriş, boğaz, çıkış) statik basınç değerine ne kadar güvenilebileceği.
 * Tuval ve tablo aynı kararı buradan alır: `invalid` değerin üstü çizilir, `doubtful`
 * değerin altı dalgalı çizilir.
 *
 * Kayıp, giriş-boğaz basınç farkının bir kesridir. Model geçersizken o fark gerçek
 * değildir; ondan türeyen kayıp ve çıkış değerleri de (sınırın üstünde kalsalar bile)
 * gerçek değildir. Ma > 0,3 iken fark yanlıştır, türeyenler de şüphelidir.
 */
export function pressureTrust(input: VenturiInput, result: VenturiResult): [Trust, Trust, Trust] {
  const limit = pressureLimit(input, result);
  const below = (pa: number) => limit !== null && pa <= limit;
  const lossy = result.loss > 0;
  return [
    below(result.p1Gauge) ? 'invalid' : 'ok',
    below(result.p2Gauge) ? 'invalid' : result.compressibilityWarning ? 'doubtful' : 'ok',
    below(result.p3Gauge) || (limit !== null && lossy)
      ? 'invalid'
      : result.compressibilityWarning && lossy
        ? 'doubtful'
        : 'ok',
  ];
}

/** Çizimde gösterilen basınç: geçerlilik sınırı varsa onun altına inmez. */
function shownPressure(pa: number, limit: number | null): number {
  return limit === null ? pa : Math.max(pa, limit);
}

/**
 * Grafiğin, toplam basınç çizgisinden aşağı doğru sığdırması gereken en büyük
 * düşüş [Pa]. Geçerlilik sınırının altı çizilmediği için ölçek de orada durur.
 */
export function chartDrop(input: VenturiInput, result: VenturiResult): number {
  const largest = Math.max(result.dyn1, result.dyn2);
  const limit = pressureLimit(input, result);
  return limit === null ? largest : Math.min(largest, result.total1 - limit);
}

/**
 * Boru dolgusunun tonu: 0 = giriş basıncı (koyu), 1 = en açık.
 *
 * Düşüş, o anki en büyük düşüşe değil fiziksel bir referansa oranlanır: toplam
 * basıncın yarısından küçük düşüşler tam açık renge ulaşmaz. Yalnızca anlık
 * aralığa oranlansaydı 40 Pa'lık düşüş de 30 kPa'lık düşüş de aynı görünür,
 * "her daralma büyük basınç düşüşüdür" izlenimi doğardı.
 */
export function pressureShade(x: number, input: VenturiInput, result: VenturiResult): number {
  const limit = pressureLimit(input, result);
  const lowest = shownPressure(Math.min(result.p2Gauge, result.p3Gauge), limit);
  const reference = Math.max(result.p1Gauge - lowest, 0.5 * Math.abs(result.total1));
  if (!(reference > 0)) return 0;
  return clamp01((result.p1Gauge - shownPressure(staticPressureAt(x, input, result), limit)) / reference);
}

/**
 * Akış izinin tonu: 0 = giriş hızı (krem), 1 = turuncu. Tam turuncu için hızın
 * en az iki katına çıkması gerekir; %1'lik hızlanma boğazı turuncuya boyamaz.
 */
export function speedShade(speed: number, result: VenturiResult): number {
  const reference = Math.max(result.v2 - result.v1, result.v1, 1e-9);
  return clamp01((speed - result.v1) / reference);
}

/**
 * Hız oklarının ölçeği: en uzun okun karşılık geldiği hız, en yavaş kesitin (giriş)
 * hızının kaç katıdır? Ölçek en hızlı kesite bağlansaydı boğaz oku hep aynı boyda kalır,
 * boğaz daraldıkça giriş oku kısalırdı: "giriş yavaşladı" diye okunur, oysa değişen
 * boğazdır. Kat, grafik ölçeği gibi kademelidir (4, 8, 16, ...): kademe içinde giriş oku
 * yerinde durur, boğaz oku gerçek oranla uzar; oklar ancak kademe atlanınca yarıya iner.
 */
export function arrowSpan(speedRatio: number): number {
  // Küçük pay: tam kademe sınırındaki oran (ör. 4) kayan nokta artığıyla üst kademeye atlamasın.
  return 2 ** Math.max(2, Math.ceil(Math.log2(Math.max(1, speedRatio)) - 1e-9));
}

/**
 * Hız okunun boyu ve ucunun boyu [px]. Boy hızla orantılıdır (alt sınır
 * ARROW_MIN_LENGTH). Kısa okta gövde sabit bir tabana yuvarlanmaz, uç küçülür;
 * böylece 10 kat hız farkı 10 kat boy farkı olarak görünür.
 */
export function arrowSize(speed: number, fastest: number, maxLength: number): { length: number; head: number } {
  const length = Math.max(ARROW_MIN_LENGTH, (speed / fastest) * maxLength);
  return { length, head: Math.min(ARROW_MAX_HEAD, length * 0.8) };
}

/**
 * Akışla taşınan parçacıklar (`shared/particles.ts`), bu borunun biçimi ve çizimiyle. Parçacıklar
 * hacim koordinatında taşınır: dar kesitte sıkışmaz, yalnızca hızlanır. Boru dairesel kesitlidir,
 * çizilen yarıçap alanın kareköküyle değişir.
 */
export class ParticleField {
  private readonly field: SharedParticleField;

  constructor(count: number, seed?: number) {
    this.field = new SharedParticleField(count, seed);
  }

  get count(): number {
    return this.field.count;
  }

  resize(count: number): void {
    this.field.resize(count);
  }

  /** `speedScale`: m/s başına boru boyu/s; Pitot sayfasının hava hızları için daha küçüktür (`PITOT_SPEED_SCALE`). */
  advance(dtSeconds: number, input: VenturiInput, speedScale = SPEED_SCALE): void {
    this.field.advance(dtSeconds, input.v1 * speedScale, flowProfile(input));
  }

  draw(
    ctx: CanvasRenderingContext2D,
    layout: Layout,
    input: VenturiInput,
    result: VenturiResult,
    theme: Theme,
    speedScale = SPEED_SCALE,
  ): void {
    this.field.draw(ctx, input.v1 * speedScale, flowProfile(input), {
      toPx: (x) => xToPx(layout, x),
      centerY: layout.centerY,
      halfHeight: (x) => radiusAt(layout, x, input),
      shade: (x) => speedShade(velocityAt(x, input), result),
      fast: parseHex(theme.dynamic),
      lineWidth: layout.compact ? 1.6 : 2,
    });
  }
}

/** Parçacıkların hacim tablosu için borunun biçimi: kesit girişe oranla, boğaz oranı değişince yeniden kurulur. */
function flowProfile(input: VenturiInput): FlowProfile {
  const key = input.a2 / input.a1;
  return { key, area: (x) => areaAt(x, 1, key) };
}

function pipePath(layout: Layout, input: VenturiInput): Path2D {
  const path = new Path2D();
  const STEPS = 72;
  for (let i = 0; i <= STEPS; i++) {
    const x = i / STEPS;
    const px = xToPx(layout, x);
    const py = layout.centerY - radiusAt(layout, x, input);
    if (i === 0) path.moveTo(px, py);
    else path.lineTo(px, py);
  }
  for (let i = STEPS; i >= 0; i--) {
    const x = i / STEPS;
    path.lineTo(xToPx(layout, x), layout.centerY + radiusAt(layout, x, input));
  }
  path.closePath();
  return path;
}

function drawPipe(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  input: VenturiInput,
  result: VenturiResult,
  theme: Theme,
  alpha: number,
): Path2D {
  const path = pipePath(layout, input);
  const deep = parseHex(theme.staticDeep);
  const pale = parseHex(theme.staticPale);

  const gradient = ctx.createLinearGradient(layout.pipeLeft, 0, layout.pipeRight, 0);
  const STOPS = 24;
  for (let i = 0; i <= STOPS; i++) {
    const x = i / STOPS;
    gradient.addColorStop(x, mix(deep, pale, pressureShade(x, input, result)));
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = gradient;
  ctx.fill(path);
  ctx.restore();

  ctx.lineWidth = 2.5;
  ctx.strokeStyle = theme.text;
  ctx.globalAlpha = 0.85;
  // Yalnızca üst ve alt duvar çizilir; giriş ve çıkış ağızları açıktır.
  for (const sign of [-1, 1] as const) {
    ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const x = i / 72;
      const px = xToPx(layout, x);
      const py = layout.centerY + sign * radiusAt(layout, x, input);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return path;
}

function drawBubbles(ctx: CanvasRenderingContext2D, layout: Layout, input: VenturiInput, timeSeconds: number): void {
  const random = mulberry32(7);
  ctx.save();
  ctx.strokeStyle = 'rgb(255 255 255 / 0.9)';
  ctx.fillStyle = 'rgb(255 255 255 / 0.25)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 16; i++) {
    const x = PROFILE.throatStart + random() * (PROFILE.divergeEnd - PROFILE.throatStart) * 0.8;
    const lane = (random() * 2 - 1) * 0.75;
    const phase = random() * Math.PI * 2;
    const r = 1.5 + 2.5 * (0.5 + 0.5 * Math.sin(timeSeconds * 5 + phase));
    ctx.beginPath();
    ctx.arc(xToPx(layout, x), layout.centerY + lane * radiusAt(layout, x, input), r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function hatch(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let d = -h; d < w + h; d += 6) {
    ctx.moveTo(x + d, y + h);
    ctx.lineTo(x + d + h, y);
  }
  ctx.stroke();
  ctx.restore();
}

/** Sütun ile yanındaki değer etiketleri arasındaki boşluk [px]. */
const LABEL_GAP = 6;
/** Bir etiket komşu sütuna en fazla bu kadar yaklaşır [px]. */
const BAR_CLEARANCE = 3;
/** Karşılıklı duran iki etiket yığını arasında kalan en az boşluk [px]. */
const STACK_SPACING = 8;

export interface StackRequest {
  /** Sütunun sol kenarı [px] */
  barLeft: number;
  /** Kesitteki toplam basıncın y'si: yığın, sütunun tepesinin hemen altından başlar */
  yTotal: number;
  /** Satırların ölçülen genişlikleri, yukarıdan aşağı [px] */
  widths: readonly number[];
}

export interface Stack {
  x: number;
  align: 'left' | 'right';
  /** Satırların düşey merkezleri, yukarıdan aşağı */
  rows: number[];
  /** Satırlara ayrılan genişlik; daha geniş metin buna sıkıştırılır (fillText `maxWidth`) */
  maxWidth: number;
}

/**
 * Sütunların yanındaki değer etiketlerinin (dinamik basınç, statik basınç, hız, ...)
 * yeri. Etiketler sütunun sağında durur; son kesitte (çıkış) solunda, sağa hizalı.
 *
 * Yazı tipi tuvalin değil cihazındır: aynı metin bir makinede 56, ötekinde 72 px tutar.
 * Bu yüzden her yığına, komşu sütuna ya da karşıdaki yığına varmadan bittiği bir genişlik
 * verilir; sığmayan metin taşmak yerine o genişliğe sıkışır. Dar ekranda çıkışın
 * etiketleri boğazınkilerle aynı aralığa düşerdi; orada çıkış değerlerini yalnızca tablo
 * gösterir (`null`).
 */
export function placeStacks(
  layout: Layout,
  requests: readonly StackRequest[],
  lineHeight: number,
): Array<Stack | null> {
  const { topY, clipY, barWidth, compact } = layout;
  const last = requests.length - 1;
  const widest = (request: StackRequest) => Math.max(0, ...request.widths);

  const stacks = requests.map((request, i): Stack | null => {
    const isLast = i === last;
    if (compact && isLast) return null;
    const first = Math.min(
      Math.max(request.yTotal, topY) + lineHeight / 2,
      clipY - (request.widths.length - 0.5) * lineHeight,
    );
    const x = isLast ? request.barLeft - LABEL_GAP : request.barLeft + barWidth + LABEL_GAP;
    const neighbour = requests[isLast ? i - 1 : i + 1];
    // Komşu sütuna kadar olan yer; komşu yoksa (tek kesit) tuvalin kenarına kadar.
    const room = isLast
      ? x - (neighbour ? neighbour.barLeft + barWidth + BAR_CLEARANCE : layout.pipeLeft)
      : (neighbour ? neighbour.barLeft - BAR_CLEARANCE : layout.pipeRight) - x;
    return {
      x,
      align: isLast ? 'right' : 'left',
      rows: request.widths.map((_, row) => first + row * lineHeight),
      maxWidth: Math.max(1, room),
    };
  });

  // Sondan bir önceki yığın sağa, sonuncusu sola doğru yazar: aynı aralığı paylaşırlar.
  const a = stacks[last - 1];
  const b = stacks[last];
  const requestA = requests[last - 1];
  const requestB = requests[last];
  if (a && b && requestA && requestB) {
    const sameRows =
      (a.rows[0] ?? 0) - lineHeight < (b.rows.at(-1) ?? 0) && (b.rows[0] ?? 0) - lineHeight < (a.rows.at(-1) ?? 0);
    const free = b.x - a.x - STACK_SPACING;
    const [widthA, widthB] = [widest(requestA), widest(requestB)];
    if (sameRows && free > 0) {
      if (widthA + widthB <= free) {
        a.maxWidth = Math.min(a.maxWidth, free - widthB);
        b.maxWidth = Math.min(b.maxWidth, free - widthA);
      } else {
        // İkisi birlikte sığmıyor: yer, istedikleri genişlikle orantılı bölüşülür.
        a.maxWidth = Math.min(a.maxWidth, (free * widthA) / (widthA + widthB));
        b.maxWidth = Math.min(b.maxWidth, (free * widthB) / (widthA + widthB));
      }
    }
  }
  return stacks;
}

export interface CaptionSpot {
  text: string;
  x: number;
  align: 'left' | 'right';
  /** Metnin üst kenarı */
  top: number;
}

/**
 * Yatay bir çizginin (atmosfer çizgisi) adı için boş yer. Sabit bir köşe yoktur: çizgi
 * ölçeğe göre grafiğin her yüksekliğine gelebilir ve o köşede bir değer etiketi ya da
 * (vakumda, kayıp açıkken) çizginin iki yanına taşan bir sütun olabilir.
 *
 * Ad hep çizgisine bitişik yazılır; uzağa konan ad başka bir çizginin adı gibi okunur.
 * Sırayla denenir: sağda çizginin altı, sağda üstü, solda altı, solda üstü. Hiçbiri boş
 * değilse aynı sıra bir sonraki (daha kısa) yazımla denenir. Yine yer yoksa `null`: ad,
 * başka bir yazının üstüne binmektense yazılmaz.
 */
export function placeCaption(
  variants: ReadonlyArray<{ text: string; width: number }>,
  height: number,
  area: Box & { lineY: number },
  obstacles: readonly Box[],
): CaptionSpot | null {
  const GAP = 3;
  const tops = { below: area.lineY + GAP, above: area.lineY - GAP - height };
  const order = [
    ['right', tops.below],
    ['right', tops.above],
    ['left', tops.below],
    ['left', tops.above],
  ] as const;
  for (const { text, width } of variants) {
    for (const [align, top] of order) {
      if (top < area.top || top + height > area.bottom) continue;
      const left = align === 'right' ? area.right - width : area.left;
      const box: Box = { left, right: left + width, top, bottom: top + height };
      // Yanlarda 3 px pay; düşeyde pay yok: satır kutuları harflerin kendisinden zaten yüksektir.
      if (!obstacles.some((obstacle) => overlaps(box, obstacle, 3, 0))) {
        return { text, x: align === 'right' ? area.right : area.left, align, top };
      }
    }
  }
  return null;
}

export interface TextRun {
  text: string;
  /** Hangi terimin renginde yazılacağı; `plain` düz metin rengidir. */
  kind: 'plain' | 'static' | 'dynamic';
}

const TOTAL_FORMULA: readonly TextRun[] = [
  { text: 'p', kind: 'static' },
  { text: ' + ', kind: 'plain' },
  { text: '½ρv²', kind: 'dynamic' },
];

/**
 * Toplam basınç çizgisinin etiketi. Terimler sütunlarıyla (ve sayfadaki formülle) aynı
 * renktedir: çizgi neyin toplamıysa onların rengini taşır. Ad ile formül birlikte
 * sığmıyorsa formül kalır; renk bağını o taşır.
 */
export function totalPressureRuns(available: number, measure: (text: string) => number): readonly TextRun[] {
  const full: readonly TextRun[] = [{ text: 'toplam basınç  ', kind: 'plain' }, ...TOTAL_FORMULA];
  const width = full.reduce((sum, run) => sum + measure(run.text), 0);
  return width <= available ? full : TOTAL_FORMULA;
}

/**
 * Ölçme tüplü çizimde aynı çizginin adı: "durma basıncı". Tüpler grafiğin tepesine kadar
 * uzandığı için ad giriş ile boğazın tüpleri arasındaki aralığa sığmalıdır. Önce formül
 * bırakılır, ad kalır; o da sığmazsa iki satıra bölünür (en dar telefon). Satırlar yukarıdan
 * aşağı verilir; ölçeğin üstteki payı iki satırı da alır (`PROBE_HEADROOM`).
 */
export function stagnationNameLines(available: number, measure: (text: string) => number): TextRun[][] {
  const width = (runs: readonly TextRun[]) => runs.reduce((sum, run) => sum + measure(run.text), 0);
  const full: TextRun[] = [{ text: 'durma basıncı  ', kind: 'plain' }, ...TOTAL_FORMULA];
  if (width(full) <= available) return [full];
  const name: TextRun[] = [{ text: 'durma basıncı', kind: 'plain' }];
  if (width(name) <= available) return [name];
  return [[{ text: 'durma', kind: 'plain' }], [{ text: 'basıncı', kind: 'plain' }]];
}

/**
 * Ma > 0,3 iken boğaz etiketlerinin altına yazılan uyarı. Uyarı kutusu ve tablo
 * telefonda tuvalin ekranlarca altındadır; kaydırıcıyı oynatan öğrenci boğaz basıncının
 * artık güvenilmez olduğunu baktığı yerde görmelidir. Yer darsa Mach sayısı atılır,
 * sınırın aşıldığı bilgisi kalır.
 */
export function machCue(mach: number, available: number, measure: (text: string) => number): string {
  const limit = formatNumber(MACH_LIMIT, 1);
  const full = `Ma = ${formatNumber(mach, 2)} > ${limit}`;
  return measure(full) <= available ? full : `Ma > ${limit}`;
}

/** Hızın yazımı; tuvaldeki etiket, tablo ve ekran okuyucu özeti aynı metni kullanır. */
export function speedLabel(speed: number): string {
  return joinValue({ value: formatNumber(speed, 2), unit: 'm/s' });
}

/**
 * Yazıyı haleyle yazar; yazı tipini, hizayı ve rengi çağıran kurar. Yalnızca sütunlu ve tüplü çizimin alt simgesiz
 * yazıları içindir; alt simge taşıyabilen etiketi `writeLabel` yazar.
 */
export function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number): void {
  // Sonlu olmayan `maxWidth` ile tuval hiçbir şey çizmez; sınır yoksa bağımsız değişken verilmez.
  const limit = Number.isFinite(maxWidth) ? [maxWidth] : [];
  withHalo(ctx, (draw) => ctx[draw](text, x, y, ...limit));
}

/** Metnin altına dalgalı çizgi: tablodaki "şüpheli değer" işaretinin tuvaldeki karşılığı. */
function wavyLine(ctx: CanvasRenderingContext2D, from: number, to: number, y: number): void {
  const HALF_PERIOD = 2.5;
  // Eğrinin tepesi denetim noktasının yarı yüksekliğindedir: dalga ±1 px salınır.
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

/**
 * Değer etiketleri: her kesitin yanında dinamik basınç, statik basınç ve hız. `columns` kesitlerin
 * kapladığı kutulardır, `yTotalOf` yığının başladığı düzey (kesitteki toplam basıncın y'si).
 * Yazılan her satırın kutusu `taken` listesine eklenir.
 */
function drawValueStacks(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  input: VenturiInput,
  result: VenturiResult,
  theme: Theme,
  alphaOf: (kind: Exclude<Highlight, null>) => number,
  columns: readonly Box[],
  yTotalOf: (station: number) => number,
  taken: Box[],
): void {
  const fontSize = layout.compact ? 11 : 12.5;
  const lineHeight = fontSize + 3;
  const statics = [result.p1Gauge, result.p2Gauge, result.p3Gauge] as const;
  const dynamics = [result.dyn1, result.dyn2, result.dyn3] as const;
  const speeds = [result.v1, result.v2, result.v3] as const;
  const measure = (text: string) => ctx.measureText(text).width;
  interface Line {
    text: string;
    color: string;
    alpha: number;
    trust?: Trust;
  }
  const trust = pressureTrust(input, result);
  const lines = STATIONS.map((_, i): Line[] => [
    { text: joinValue(formatPressure(dynamics[i] as number)), color: theme.dynamic, alpha: alphaOf('dynamic') },
    {
      text: joinValue(formatPressure(statics[i] as number)),
      color: theme.staticColor,
      alpha: alphaOf('static'),
      trust: trust[i],
    },
    { text: speedLabel(speeds[i] as number), color: theme.dynamic, alpha: alphaOf('dynamic') },
  ]);
  const requests = () =>
    lines.map(
      (stationLines, i): StackRequest => ({
        barLeft: (columns[i] as Box).left,
        yTotal: yTotalOf(i),
        widths: stationLines.map((line) => measure(line.text)),
      }),
    );
  let stacks = placeStacks(layout, requests(), lineHeight);
  const throat = stacks[1];
  if (result.compressibilityWarning && throat) {
    // Uyarı, boğaz yığınına ayrılan genişliğe göre seçilir; yığın sonra bir satır uzar.
    (lines[1] as Line[]).push({ text: machCue(result.mach2, throat.maxWidth, measure), color: theme.warn, alpha: 1 });
    stacks = placeStacks(layout, requests(), lineHeight);
  }

  ctx.textBaseline = 'middle';
  stacks.forEach((stack, i) => {
    if (!stack) return;
    ctx.textAlign = stack.align;
    (lines[i] as Line[]).forEach((line, row) => {
      const y = stack.rows[row] as number;
      const width = Math.min(measure(line.text), stack.maxWidth);
      const from = stack.align === 'left' ? stack.x : stack.x - width;
      ctx.globalAlpha = line.alpha;
      ctx.fillStyle = line.color;
      haloText(ctx, line.text, stack.x, y, stack.maxWidth);
      ctx.lineWidth = 1.5;
      if (line.trust === 'invalid') {
        // Sınırın altındaki sayı modelin çıktısıdır, gerçek bir basınç değil: tablodaki gibi üstü çizilir.
        ctx.strokeStyle = line.color;
        ctx.beginPath();
        ctx.moveTo(from, y);
        ctx.lineTo(from + width, y);
        ctx.stroke();
      } else if (line.trust === 'doubtful') {
        ctx.strokeStyle = theme.warn;
        wavyLine(ctx, from, from + width, y + fontSize / 2);
      }
      taken.push({ left: from, right: from + width, top: y - fontSize / 2, bottom: y + fontSize / 2 });
    });
  });
  ctx.globalAlpha = 1;
}

/** Atmosfer (gösterge sıfırı) çizgisi */
function drawZeroLine(ctx: CanvasRenderingContext2D, layout: Layout, theme: Theme, y: number): void {
  ctx.save();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = theme.muted;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(layout.pipeLeft, y);
  ctx.lineTo(layout.pipeRight, y);
  ctx.stroke();
  ctx.restore();
}

/** Toplam (durma) basınç çizgisi: ideal akışta düz, kayıp varsa difüzörde düşer. `yOf` basıncın düzeyidir. */
function drawTotalLine(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  result: VenturiResult,
  theme: Theme,
  yOf: (pa: number) => number,
): void {
  ctx.save();
  ctx.setLineDash([7, 5]);
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const x = i / 40;
    const py = yOf(totalPressureAt(x, result));
    if (i === 0) ctx.moveTo(xToPx(layout, x), py);
    else ctx.lineTo(xToPx(layout, x), py);
  }
  ctx.stroke();
  ctx.restore();
}

function drawChart(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  input: VenturiInput,
  result: VenturiResult,
  theme: Theme,
  highlight: Highlight,
  scale: ChartScale,
  zoom: number,
): void {
  const { topY, clipY, barWidth, compact } = layout;
  const limit = pressureLimit(input, result);
  /**
   * Model geçersizse sınırın altı çizilmez: oradaki sayı gerçek bir basınç değildir.
   * Bu, kayıp açıkken sınırın altına inebilen toplam basınç çizgisi için de geçerlidir.
   */
  const shown = (pa: number) => shownPressure(pa, limit);
  const rawY = (pa: number) => topY + positionOf(pa, scale) * (clipY - topY);
  const yOf = (pa: number) => Math.min(clipY, Math.max(topY, rawY(pa)));
  const zeroY = yOf(0);
  const alphaOf = (kind: Exclude<Highlight, null>) => (highlight === null || highlight === kind ? 1 : DIM_ALPHA);
  const fontSize = compact ? 11 : 12.5;

  drawZeroLine(ctx, layout, theme, zeroY);

  // Statik basınç eğrisi: boru boyunca sürekli
  ctx.save();
  ctx.globalAlpha = 0.75 * alphaOf('static');
  ctx.strokeStyle = theme.staticColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i <= 80; i++) {
    const x = i / 80;
    const py = yOf(shown(staticPressureAt(x, input, result)));
    if (i === 0) ctx.moveTo(xToPx(layout, x), py);
    else ctx.lineTo(xToPx(layout, x), py);
  }
  ctx.stroke();
  ctx.restore();

  const totals = [result.total1, result.total2, result.total3] as const;
  const statics = [result.p1Gauge, result.p2Gauge, result.p3Gauge] as const;
  const yIdeal = yOf(result.total1);
  /**
   * Sütunların kapladığı yer; yazılar bunlara göre yerleştirilir. Sütun ideal toplam basınçtan
   * başlar (kayıp varsa taralı kısım oradan iner), vakumda atmosfer çizgisinin altına uzanır.
   */
  const columns: Box[] = [];

  STATIONS.forEach((station, i) => {
    const cx = xToPx(layout, station);
    const left = cx - barWidth / 2;
    const p = statics[i] as number;
    const total = totals[i] as number;
    const yP = yOf(shown(p));
    const yTotal = yOf(shown(total));
    columns.push({ left, right: left + barWidth, top: yIdeal, bottom: Math.max(zeroY, yP) });

    // Dinamik basınç: statik seviyenin üstüne biner, toplam basınca kadar çıkar.
    ctx.globalAlpha = alphaOf('dynamic');
    ctx.fillStyle = theme.dynamic;
    ctx.fillRect(left, yTotal, barWidth, Math.max(0, yP - yTotal));

    ctx.globalAlpha = alphaOf('static');
    if (p >= 0) {
      ctx.fillStyle = theme.staticColor;
      ctx.fillRect(left, yP, barWidth, zeroY - yP);
    } else {
      // Atmosfer basıncının altı (vakum). Dinamik basınç sütunu bu bölgeyi de kapsar
      // ve turuncu kalmalıdır: üstü dolguyla kapatılırsa turuncu dilim sıfır çizgisinde
      // bitiyor, boğaz daraldıkça büyümüyor gibi görünür. Bölge yalnızca seyrek, koyu
      // bir tarama ve statik basınç renginde bir çerçeveyle işaretlenir.
      ctx.save();
      ctx.globalAlpha *= 0.5;
      hatch(ctx, left, zeroY, barWidth, yP - zeroY, theme.surface);
      ctx.restore();
      ctx.strokeStyle = theme.staticColor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(left + 0.75, zeroY, barWidth - 1.5, yP - zeroY);
      if (rawY(shown(p)) > clipY + 0.5) {
        // Ölçek dışına taştı: aşağı ok
        ctx.fillStyle = theme.staticColor;
        ctx.beginPath();
        ctx.moveTo(cx - 6, clipY + 3);
        ctx.lineTo(cx + 6, clipY + 3);
        ctx.lineTo(cx, clipY + 11);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Kalıcı kayıp: çıkışta toplam basıncın eksik kalan kısmı
    const lost = result.total1 - total;
    if (lost > 0) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = withAlpha(theme.loss, 0.35);
      ctx.fillRect(left, yIdeal, barWidth, yTotal - yIdeal);
      hatch(ctx, left, yIdeal, barWidth, yTotal - yIdeal, theme.loss);
    }
    ctx.globalAlpha = 1;

    // İstasyonu sütuna bağlayan kılavuz çizgi
    ctx.save();
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = theme.muted;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, clipY + 12);
    ctx.lineTo(cx, layout.centerY - radiusAt(layout, station, input) - 3);
    ctx.stroke();
    ctx.restore();
  });

  drawTotalLine(ctx, layout, result, theme, (pa) => yOf(shown(pa)));

  // Buradan sonrası yazıdır. Bütün yazılar sütunlardan ve çizgilerden SONRA çizilir:
  // sonradan çizilen bir sütun komşusunun etiketini keser, kayıp açıkken düşen toplam
  // basınç çizgisi de boğaz değerlerinin üstünden geçip onları "üstü çizili" gösterirdi.
  ctx.font = `600 ${fontSize}px ${FONT}`;
  const measure = (text: string) => ctx.measureText(text).width;
  /**
   * Atmosfer çizgisinin adının üstüne binmemesi gereken her şey: sütunlar, toplam basınç
   * çizgisi (kayıp varsa difüzördeki inişi ve çıkıştaki alçak kolu) ve o ana dek yazılanlar.
   */
  const yExitTotal = yOf(shown(result.total3));
  const taken: Box[] = [
    ...columns,
    { left: layout.pipeLeft, right: layout.pipeRight, top: yIdeal - 1, bottom: yIdeal + 1 },
    { left: xToPx(layout, PROFILE.throatEnd), right: layout.pipeRight, top: yIdeal - 1, bottom: yExitTotal + 1 },
  ];

  // Geçerlilik sınırı: basınç gerçekte bunun altına inemez. Etiket solda durur;
  // giriş basıncı sıfırın altına inmediği için grafiğin o köşesi hep boştur.
  if (limit !== null) {
    const limitY = yOf(limit);
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = theme.bad;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(layout.pipeLeft, limitY);
    ctx.lineTo(layout.pipeRight, limitY);
    ctx.stroke();
    ctx.restore();
    // "Mutlak sıfır" denmez: o, sıcaklığın sıfırıdır (0 K). Burada sıfır olan mutlak basınçtır.
    const name = input.fluid.vaporPressure === null ? 'mutlak vakum' : 'buhar basıncı';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = theme.bad;
    haloText(ctx, name, layout.pipeLeft, limitY - 3);
    taken.push(
      { left: layout.pipeLeft, right: layout.pipeLeft + measure(name), top: limitY - 3 - fontSize, bottom: limitY - 3 },
      // Çizginin kendisi de: üstüne yazılan bir ad onun adı sanılır.
      { left: layout.pipeLeft, right: layout.pipeRight, top: limitY - 1, bottom: limitY + 1 },
    );
  }

  // Toplam basınç çizgisinin etiketi, terimlerin renginde
  const afterFirstBar = xToPx(layout, PROFILE.station1) + barWidth / 2 + 8;
  const totalLabelY = yIdeal - 4;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  let cursor = afterFirstBar;
  for (const run of totalPressureRuns(layout.pipeRight - afterFirstBar, measure)) {
    ctx.globalAlpha = run.kind === 'plain' ? 1 : alphaOf(run.kind);
    ctx.fillStyle = run.kind === 'static' ? theme.staticColor : run.kind === 'dynamic' ? theme.dynamic : theme.text;
    ctx.fillText(run.text, cursor, totalLabelY);
    cursor += measure(run.text);
  }
  ctx.globalAlpha = 1;
  taken.push({ left: afterFirstBar, right: cursor, top: totalLabelY - fontSize, bottom: totalLabelY });

  drawValueStacks(ctx, layout, input, result, theme, alphaOf, columns, (i) => yOf(shown(totals[i] as number)), taken);

  // Atmosfer çizgisinin adı: en son, kalan boş yere.
  ctx.fillStyle = theme.muted;
  ctx.textBaseline = 'top';
  const caption = placeCaption(
    // Kısa yazım yalnızca yedektir: dar tuvalde, değer etiketleri çizginin iki yanını da doldurunca.
    ['atmosfer', 'atm'].map((text) => ({ text, width: measure(text) })),
    fontSize,
    { left: layout.pipeLeft, right: layout.pipeRight, top: topY, bottom: clipY, lineY: zeroY },
    taken,
  );
  if (caption) {
    ctx.textAlign = caption.align;
    haloText(ctx, caption.text, caption.x, caption.top);
  }

  // Grafik uzaklaştıysa belirt: sütunlar küçüldü çünkü ölçek değişti, basınç değil.
  if (zoom > 1) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`ölçek 1/${zoom}`, layout.pipeRight, clipY + (compact ? 14 : 15));
  }
}

/** Yükseklik teriminin etiketi: dar sahnede kısalır. */
const AXIS_LABELS = ['yatay boru: z sabit, ρgz her kesitte aynı', 'yatay boru: z sabit', 'z sabit'] as const;

/**
 * Sütunların yerine ölçme tüpleri (`probes.ts`). Sütunlu çizimden farkları: sıfır çizgisi
 * borunun üstündedir ve ölçek sabittir; boru boyunca statik basınç eğrisi, ölçek kademesi
 * ve geçerlilik sınırı çizilmez (tüpler sıfırın altını gösteremez, vakum boş tüpte okunur).
 * Yükseklik vurgulanınca eksenin etiketi de burada, öbür yazılarla birlikte yerleşir.
 */
function drawProbesChart(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  input: VenturiInput,
  result: VenturiResult,
  theme: Theme,
  highlight: Highlight,
  showElevation: boolean,
): void {
  const { compact } = layout;
  const scale = probeScale(layout, input);
  const { zeroY, topY } = scale;
  const yOf = (pa: number) => Math.min(zeroY, Math.max(topY, probeY(scale, pa)));
  const alphaOf = (kind: Exclude<Highlight, null>) => (highlight === null || highlight === kind ? 1 : DIM_ALPHA);
  const fontSize = compact ? 11 : 12.5;
  const lineHeight = fontSize + 3;

  drawZeroLine(ctx, layout, theme, zeroY);

  const statics = [result.p1Gauge, result.p2Gauge, result.p3Gauge] as const;
  const totals = [result.total1, result.total2, result.total3] as const;
  const pairs = STATIONS.map((station, i) =>
    probePair(layout, input, scale, station, statics[i] as number, totals[i] as number),
  );

  for (const pair of pairs) {
    const { staticX, pitotX, bore, axisY, leg, mouthX } = pair;
    const fill = (span: Span | null, x: number) => {
      if (span && span.bottom > span.top) ctx.fillRect(x - bore / 2, span.top, bore, span.bottom - span.top);
    };

    // Su: statik tüpte çeperdeki delikten, durma tüpünde akışa bakan uçtan yukarı.
    ctx.globalAlpha = alphaOf('static');
    ctx.fillStyle = theme.staticColor;
    fill(pair.water, staticX);
    fill(pair.pitotStatic, pitotX);
    if (pair.pitotStatic) ctx.fillRect(mouthX, axisY - leg / 2, pitotX + bore / 2 - mouthX, leg);
    ctx.globalAlpha = alphaOf('dynamic');
    ctx.fillStyle = theme.dynamic;
    const orange = pair.pitotDynamic;
    if (pair.cut) {
      // Kesik uç: turuncunun devamı atmosferin altındadır, açık tüpte gösterilemez.
      const edge = cutEdge(pitotX - bore / 2, pitotX + bore / 2, orange.bottom);
      ctx.beginPath();
      ctx.moveTo(pitotX - bore / 2, orange.top);
      ctx.lineTo(pitotX + bore / 2, orange.top);
      for (const [x, y] of edge.toReversed()) ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = theme.text;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      edge.forEach(([x, y], k) => (k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
    } else {
      fill(orange, pitotX);
    }
    if (pair.vacuum) {
      // Boş statik tüpün dibinde vakum işareti
      ctx.globalAlpha = alphaOf('static');
      hatch(ctx, staticX - bore / 2, pair.vacuum.top, bore, pair.vacuum.bottom - pair.vacuum.top, theme.staticColor);
    }
    ctx.globalAlpha = 1;

    // Cam duvarlar; tüplerin üstü açıktır. Durma tüpü eksene iner ve akışın geldiği yöne (sola) döner.
    ctx.save();
    ctx.strokeStyle = theme.text;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.5;
    const half = bore / 2 + 1;
    const legHalf = leg / 2 + 1;
    ctx.beginPath();
    ctx.moveTo(staticX - half, topY);
    ctx.lineTo(staticX - half, pair.tapY);
    ctx.moveTo(staticX + half, topY);
    ctx.lineTo(staticX + half, pair.tapY);
    ctx.moveTo(pitotX - half, topY);
    ctx.lineTo(pitotX - half, axisY - legHalf);
    ctx.lineTo(mouthX, axisY - legHalf);
    ctx.moveTo(pitotX + half, topY);
    ctx.lineTo(pitotX + half, axisY + legHalf);
    ctx.lineTo(mouthX, axisY + legHalf);
    ctx.stroke();
    ctx.restore();

    // Menisküsler: suyun ve durma düzeyinin üstü
    ctx.strokeStyle = theme.text;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (pair.water) {
      ctx.moveTo(staticX - half, pair.water.top);
      ctx.lineTo(staticX + half, pair.water.top);
    }
    ctx.moveTo(pitotX - half, orange.top);
    ctx.lineTo(pitotX + half, orange.top);
    ctx.stroke();
  }

  drawTotalLine(ctx, layout, result, theme, yOf);

  // Yazılar: tüplerden ve çizgilerden sonra; hiçbiri bir tüpün ya da başka bir yazının üstüne binmez.
  ctx.font = `600 ${fontSize}px ${FONT}`;
  const measure = (text: string) => ctx.measureText(text).width;
  const yLine = yOf(result.total1);
  const boxes = pairs.map((pair) => pair.box);
  const taken: Box[] = [...boxes, { left: layout.pipeLeft, right: layout.pipeRight, top: yLine - 1, bottom: yLine + 1 }];

  // Çizginin adı, giriş ile boğazın tüpleri arasında, çizginin hemen üstünde
  const [inlet, throat, exit] = boxes as [Box, Box, Box];
  const nameLeft = inlet.right + BAR_CLEARANCE;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  const nameLines = stagnationNameLines(throat.left - BAR_CLEARANCE - nameLeft, measure);
  nameLines.forEach((runs, row) => {
    const y = yLine - 4 - (nameLines.length - 1 - row) * lineHeight;
    let cursor = nameLeft;
    for (const run of runs) {
      ctx.globalAlpha = run.kind === 'plain' ? 1 : alphaOf(run.kind);
      ctx.fillStyle = run.kind === 'static' ? theme.staticColor : run.kind === 'dynamic' ? theme.dynamic : theme.text;
      ctx.fillText(run.text, cursor, y);
      cursor += measure(run.text);
    }
    taken.push({ left: nameLeft, right: cursor, top: y - fontSize, bottom: y });
  });
  ctx.globalAlpha = 1;

  // Değer yığınları sıfır çizgisinin altına inmez: altı borudur.
  drawValueStacks(ctx, { ...layout, clipY: zeroY }, input, result, theme, alphaOf, boxes, (i) => yOf(totals[i] as number), taken);

  ctx.fillStyle = theme.muted;
  if (showElevation) {
    // Yükseklik vurgusu: eksenin adı borunun üstünde, giriş ile boğazın tüpleri arasında.
    ctx.fillStyle = theme.elevation;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const room = throat.left - BAR_CLEARANCE - nameLeft;
    const text = AXIS_LABELS.find((label) => measure(label) <= room);
    if (text) {
      const box: Box = { left: nameLeft, right: nameLeft + measure(text), top: zeroY - 6 - fontSize, bottom: zeroY - 6 };
      if (!taken.some((other) => overlaps(box, other, 3, 0))) {
        haloText(ctx, text, nameLeft, zeroY - 6);
        taken.push(box);
      }
    }
    ctx.fillStyle = theme.muted;
  }

  // Sıfır çizgisinin adı: tüplerin arasında, çizginin hemen üstünde (altı borudur).
  ctx.textBaseline = 'top';
  const caption = placeCaption(
    ['atmosfer (p = 0)', 'atmosfer', 'atm'].map((text) => ({ text, width: measure(text) })),
    fontSize,
    { left: inlet.right + BAR_CLEARANCE, right: exit.left - BAR_CLEARANCE, top: topY, bottom: zeroY, lineY: zeroY },
    taken,
  );
  if (caption) {
    ctx.textAlign = caption.align;
    haloText(ctx, caption.text, caption.x, caption.top);
    const width = measure(caption.text);
    const left = caption.align === 'right' ? caption.x - width : caption.x;
    taken.push({ left, right: left + width, top: caption.top, bottom: caption.top + fontSize });
  }

  // Boş statik tüpün yanında "vakum" sözcüğü, sığarsa
  ctx.fillStyle = theme.staticColor;
  ctx.globalAlpha = alphaOf('static');
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  pairs.forEach((pair, i) => {
    if (!pair.vacuum) return;
    const right = pair.box.left - BAR_CLEARANCE - 1;
    const width = measure('vakum');
    const box: Box = { left: right - width, right, top: zeroY - 2 - fontSize, bottom: zeroY - 2 };
    const neighbour = boxes[i - 1];
    const inside = box.left >= (neighbour ? neighbour.right + BAR_CLEARANCE : layout.pipeLeft);
    if (inside && !taken.some((other) => overlaps(box, other, 3, 0))) {
      haloText(ctx, 'vakum', right, zeroY - 2);
      taken.push(box);
    }
  });
  ctx.globalAlpha = 1;
}

/**
 * Sütunların yerine fark basınç göstergesi (`meter.ts`): borunun üstünde tek bir kadran, iki çeper
 * deliğine (giriş +, boğaz −) iki ince boruyla bağlı. Geometri ve yazıların yeri `meter.ts`'te
 * hesaplanır; burada yalnızca çizilir. Mavi öğeler (borular, iç bölmeler, Δp) statik basıncın farkıdır,
 * turuncu öğeler (debi, kesikli ibre) hızındır; vurgu öbürünü soluklaştırır. Kırmızı işaret kalıcı kayıptır.
 */
function drawMeterChart(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  input: VenturiInput,
  result: VenturiResult,
  theme: Theme,
  highlight: Highlight,
  showElevation: boolean,
): void {
  const g = meterGeometry(layout, input);
  const scale = meterScale(input);
  const alphaOf = (kind: Exclude<Highlight, null>) => (highlight === null || highlight === kind ? 1 : DIM_ALPHA);
  const { cx, cy, r } = g;
  const at = (fraction: number, radius: number) => pointAt(g, angleOf(fraction), radius);
  const radial = (fraction: number, from: number, to: number) => {
    const [x0, y0] = at(fraction, from);
    const [x1, y1] = at(fraction, to);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };

  // İnce borular: delikten yukarı, dirsekten göstergenin altına.
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  g.taps.forEach((tap, i) => {
    const port = g.ports[i] as number;
    ctx.beginPath();
    ctx.moveTo(tap.x, tap.y);
    ctx.lineTo(tap.x, g.elbowY);
    ctx.lineTo(port, g.elbowY);
    ctx.lineTo(port, g.bodyBottom);
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = theme.text;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.globalAlpha = alphaOf('static');
    ctx.strokeStyle = theme.staticColor;
    ctx.lineWidth = 3;
    ctx.stroke();
  });
  ctx.restore();

  // Gövde
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.muted;
  ctx.stroke();

  // İç halka: Δp bölmeleri, doğrusal
  ctx.globalAlpha = alphaOf('static');
  ctx.strokeStyle = theme.staticColor;
  for (const tick of pressureTicks(scale)) {
    ctx.lineWidth = tick.major ? 2 : 1;
    radial(tick.fraction, r - 4, r - (tick.major ? 13 : 8));
  }

  // Dış halka: debi bölmeleri, kare yasasıyla
  ctx.globalAlpha = alphaOf('dynamic');
  ctx.strokeStyle = theme.dynamic;
  ctx.lineWidth = 2;
  for (const tick of flowTicks(scale, input)) radial(tick.fraction, r + 1, r + 7);
  ctx.globalAlpha = 1;

  // Yazılar (okumalar dahil); yerleri ve çakışma denetimi `meterTexts`te.
  const ink = { staticColor: 'static', dynamic: 'dynamic' } as const;
  for (const text of meterTexts(layout, input, result, measureIn(ctx), showElevation ? AXIS_LABELS : [])) {
    ctx.globalAlpha = text.ink === 'staticColor' || text.ink === 'dynamic' ? alphaOf(ink[text.ink]) : 1;
    writeLabel(ctx, { ...text, y: (text.box.top + text.box.bottom) / 2 }, theme[text.ink]);
  }
  ctx.globalAlpha = 1;

  // Kalıcı kayıp: aynı Δp ölçeğinde, halkanın üstünde kısa kırmızı bir işaret
  const loss = lossFraction(result, scale);
  if (loss !== null) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = CASING;
    ctx.lineWidth = 6;
    radial(loss, r - 2, r - 17);
    ctx.strokeStyle = theme.bad;
    ctx.lineWidth = 3.5;
    radial(loss, r - 2, r - 17);
    ctx.restore();
  }

  // Yarım debinin ibresi (kesikli): Δp/4
  ctx.save();
  ctx.globalAlpha = alphaOf('dynamic');
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = theme.dynamic;
  ctx.lineWidth = 2;
  radial(fractionOf(result.deltaP / 4, scale), 0, g.half);
  ctx.restore();

  // İbre
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = CASING;
  ctx.lineWidth = 6;
  const needle = fractionOf(result.deltaP, scale);
  radial(needle, 0, g.needle);
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 3;
  radial(needle, 0, g.needle);
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = theme.text;
  ctx.fill();
  ctx.restore();
}

/**
 * Kesitlerin numarası ve adı, borunun altında. `gap` borunun alt duvarından uzaklıktır; ölçme
 * tüplü çizimde tutamaç alt duvarda durduğu için daha büyüktür (`stationGap`).
 */
function drawStations(ctx: CanvasRenderingContext2D, layout: Layout, theme: Theme, gap: number): void {
  const y = layout.centerY + layout.maxRadius + gap;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  STATIONS.forEach((station, i) => {
    const cx = xToPx(layout, station);
    ctx.fillStyle = theme.surface;
    ctx.strokeStyle = theme.muted;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.text;
    ctx.font = `700 11px ${FONT}`;
    ctx.fillText(String(i + 1), cx, y + 0.5);
    ctx.fillStyle = theme.muted;
    ctx.font = `500 11px ${FONT}`;
    // Ad dairenin sağına yazılır; dar ekranda çıkışın adı tuvalden taşacaksa soluna geçer.
    const name = STATION_NAMES[i] as string;
    const fits = cx + 13 + ctx.measureText(name).width <= layout.width - 4;
    ctx.textAlign = fits ? 'left' : 'right';
    ctx.fillText(name, fits ? cx + 13 : cx - 13, y + 0.5);
    ctx.textAlign = 'center';
  });
}

/** Durağan çizimdeki bir hız oku: kuyruk ve uç [px], yükseklik, ucun boyu. */
export interface VelocityArrow {
  tail: number;
  tip: number;
  y: number;
  head: number;
}

/** Her kesitin hız oku; çizim ve yazıların çakışma denetimi aynı geometriyi kullanır. */
export function velocityArrows(
  layout: Layout,
  input: VenturiInput,
  result: VenturiResult,
  laneY: (station: number) => number = () => layout.centerY,
): VelocityArrow[] {
  const maxLength = (layout.pipeRight - layout.pipeLeft) * 0.16;
  const slowest = Math.max(Math.min(result.v1, result.v2), 1e-9);
  const fastest = slowest * arrowSpan(Math.max(result.v1, result.v2) / slowest);
  return STATIONS.map((station) => {
    const { length, head } = arrowSize(velocityAt(station, input), fastest, maxLength);
    const tip = xToPx(layout, station) + length / 2;
    return { tail: tip - length, tip, y: laneY(station), head };
  });
}

/**
 * Okun kılıfıyla birlikte kapladığı kutu; çizimle aynı sabitlerden. Dikeyde ucun yarı genişliğine
 * ya da gövde kılıfının yarısına, hangisi büyükse, ucun kılıfının yarısı eklenir (çizimden biraz geniş).
 */
export function arrowBox(arrow: VelocityArrow): Box {
  const shaft = ARROW_SHAFT_CASING / 2;
  const rim = ARROW_HEAD_CASING / 2;
  const half = Math.max(shaft, arrow.head * ARROW_HEAD_SPREAD) + rim;
  return { left: arrow.tail - shaft, right: arrow.tip + rim, top: arrow.y - half, bottom: arrow.y + half };
}

/**
 * Akış durağan çizilirken parçacık yerine: boyu hızla orantılı oklar (bkz. arrowSize, arrowSpan).
 * `laneY` okun kesitteki yüksekliğidir; verilmezse boru ekseni. Ölçme tüplü çizimde eksende
 * durma tüpünün kolu durur, ok onun üstünden geçer (`arrowLaneY`).
 */
function drawVelocityArrows(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  input: VenturiInput,
  result: VenturiResult,
  theme: Theme,
  laneY: (station: number) => number = () => layout.centerY,
): void {
  const shafts = new Path2D();
  const heads = new Path2D();
  for (const { tail, tip, y, head } of velocityArrows(layout, input, result, laneY)) {
    shafts.moveTo(tail, y);
    shafts.lineTo(tip - head * ARROW_HEAD_SPREAD, y);
    heads.moveTo(tip, y);
    heads.lineTo(tip - head, y - head * ARROW_HEAD_SPREAD);
    heads.lineTo(tip - head, y + head * ARROW_HEAD_SPREAD);
    heads.closePath();
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = CASING;
  ctx.lineWidth = ARROW_SHAFT_CASING;
  ctx.stroke(shafts);
  ctx.lineWidth = ARROW_HEAD_CASING;
  ctx.stroke(heads);
  ctx.strokeStyle = theme.dynamic;
  ctx.fillStyle = theme.dynamic;
  ctx.stroke(shafts);
  ctx.fill(heads);
  ctx.restore();
}

/**
 * Yükseklik terimi (ρgz) vurgulanınca boru ekseni gösterilir. Boru yatay olduğu
 * için z her kesitte aynıdır; terimin çizimde büyüyüp küçülen bir karşılığı yoktur.
 * Eksen akış izlerinin altına, etiketi ise grafiğin kılavuz çizgilerinin üstüne
 * çizilir; bu yüzden iki ayrı adımdır.
 */
function drawAxis(ctx: CanvasRenderingContext2D, layout: Layout, theme: Theme): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(layout.pipeLeft, layout.centerY);
  ctx.lineTo(layout.pipeRight, layout.centerY);
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = CASING;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = theme.elevation;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawAxisLabel(ctx: CanvasRenderingContext2D, layout: Layout, theme: Theme): void {
  ctx.font = `600 ${layout.compact ? 11 : 12.5}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = theme.elevation;
  haloText(
    ctx,
    layout.compact ? AXIS_LABELS[1] : AXIS_LABELS[0],
    layout.pipeLeft,
    layout.centerY - layout.maxRadius - 6,
  );
}

export interface Scene {
  layout: Layout;
  input: VenturiInput;
  result: VenturiResult;
  theme: Theme;
  highlight: Highlight;
  particles: ParticleField;
  /** Akış durağan çizilir: parçacık yerine hız okları (hareket azaltılmış ya da duraklatılmış). */
  still: boolean;
  timeSeconds: number;
  /** Basınç grafiğinin (geçiş sırasında ara değer alabilen) ölçeği */
  scale: ChartScale;
  /** Geçerli ölçek kademesi (1, 2, 4, ...) */
  zoom: number;
  /**
   * Sayfa düzeyindeki seçenek: sütunların yerine her kesitte iki ölçme tüpü (`probes.ts`).
   * Verilmezse ya da `false` ise çizim sütunludur; ölçek ve kademe yalnızca o zaman kullanılır.
   */
  probes?: boolean;
  /**
   * Sayfa düzeyindeki seçenek: sütunların yerine fark basınç göstergesi (`meter.ts`). Verilirse
   * `probes`un önüne geçer (içerik doğrulayıcısı ikisini birlikte kabul etmez).
   */
  meter?: boolean;
  /**
   * Sayfa düzeyindeki seçenek: boru yerine duvarsız hava akımı, Pitot-statik sonda ve şerit gösterge
   * (`pitot.ts`). Verilirse öbür seçeneklerin önüne geçer; sütunlar ve kesit numaraları çizilmez.
   */
  pitot?: PitotScene;
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, input, result, theme, particles } = scene;
  // Yükseklik teriminin çizimde soluklaştırılacak ya da öne çıkarılacak bir katmanı
  // yok: hiçbir şey soluklaşmaz, onun yerine boru ekseni gösterilir.
  const showElevation = scene.highlight === 'elevation';
  const highlight = showElevation ? null : scene.highlight;
  ctx.clearRect(0, 0, layout.width, layout.height);

  if (scene.pitot) {
    drawPitotScene(ctx, scene, scene.pitot);
    return;
  }

  const staticAlpha = highlight === null || highlight === 'static' ? 0.9 : DIM_ALPHA;
  const pipe = drawPipe(ctx, layout, input, result, theme, staticAlpha);

  ctx.save();
  ctx.clip(pipe);
  if (showElevation) drawAxis(ctx, layout, theme);
  ctx.globalAlpha = highlight === null || highlight === 'dynamic' ? 1 : DIM_ALPHA;
  const meter = scene.meter === true;
  const probes = !meter && scene.probes === true;
  if (scene.still) {
    const lane = probes ? (station: number) => arrowLaneY(layout, input, station) : undefined;
    drawVelocityArrows(ctx, layout, input, result, theme, lane);
  } else {
    particles.draw(ctx, layout, input, result, theme);
  }
  ctx.globalAlpha = 1;
  if (result.cavitating) drawBubbles(ctx, layout, input, scene.still ? 0 : scene.timeSeconds);
  ctx.restore();

  if (meter) drawMeterChart(ctx, layout, input, result, theme, highlight, showElevation);
  else if (probes) drawProbesChart(ctx, layout, input, result, theme, highlight, showElevation);
  else drawChart(ctx, layout, input, result, theme, highlight, scene.scale, scene.zoom);
  drawStations(ctx, layout, theme, stationGap(layout, probes ? 'bottom' : 'top'));
  // Ölçme tüplü çizimde ve göstergede eksenin adı öbür yazılarla birlikte yerleşir.
  if (showElevation && !probes && !meter) drawAxisLabel(ctx, layout, theme);
}

/**
 * Pitot sahnesi: boru yerine duvarsız hava akımı (parçacıklar ya da hız okları), üstünde sonda ve
 * şerit gösterge. Vurgu bu çizimde hiçbir katmanı soluklaştırmaz: terimlerin sütunu yoktur.
 */
function drawPitotScene(ctx: CanvasRenderingContext2D, scene: Scene, pitot: PitotScene): void {
  const { layout, input, result, theme } = scene;
  const stream = streamLayout(layout);
  const band = drawAirStream(ctx, stream, theme);
  ctx.save();
  ctx.clip(band);
  if (scene.still) {
    const lane = arrowLane(stream, pitotGeometry(layout));
    drawVelocityArrows(ctx, stream, input, result, theme, () => lane);
  }
  else scene.particles.draw(ctx, stream, input, result, theme, PITOT_SPEED_SCALE);
  ctx.restore();
  drawPitotGauge(ctx, layout, result, theme, pitot);
}
