import { formatPressure, joinValue } from '@/lib/format';
import {
  PROFILE,
  areaAt,
  pressureFloor,
  staticPressureAt,
  totalPressureAt,
  velocityAt,
  type VenturiInput,
  type VenturiResult,
} from '@/lib/physics/venturi';
import { positionOf, type ChartScale } from './scale';

/**
 * Venturi sahnesinin Canvas 2D çizimi. Svelte'ten ve DOM olaylarından
 * bağımsızdır: girdi (model sonucu + yerleşim + tema) verilir, çizer.
 *
 * Sahne iki banttan oluşur:
 *   üstte basınç sütunları (statik mavi + dinamik turuncu = toplam, kesikli çizgi)
 *   altta boru (dolgu rengi statik basıncı, akan çizgiler hızı gösterir)
 *
 * Çizimin sayısal kararları (ton, ok boyu, sürükleme, geçerlilik sınırı) aşağıda
 * saf fonksiyonlardır; tuval gerektirmeden birim testlerinde sınanırlar.
 */
export interface Theme {
  text: string;
  muted: string;
  border: string;
  surface: string;
  staticColor: string;
  staticDeep: string;
  staticPale: string;
  dynamic: string;
  elevation: string;
  loss: string;
  bad: string;
}

export type Highlight = 'static' | 'dynamic' | 'elevation' | null;

export interface Layout {
  width: number;
  height: number;
  pipeLeft: number;
  pipeRight: number;
  centerY: number;
  maxRadius: number;
  /** Basınç grafiğinin üst ve alt kenarı */
  topY: number;
  clipY: number;
  barWidth: number;
  compact: boolean;
}

type Rgb = readonly [number, number, number];

const STATIONS = [PROFILE.station1, PROFILE.station2, PROFILE.station3] as const;
const STATION_NAMES = ['giriş', 'boğaz', 'çıkış'] as const;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
/** Görsel hız ölçeği: 1 m/s, saniyede boru boyunun bu kadarını kat eder. */
const SPEED_SCALE = 1 / 9;
/** Parçacık izinin "pozlama süresi" [s]: iz, parçacığın bu sürede aldığı yoldur. */
const TRAIL_SECONDS = 1 / 30;
/**
 * En kısa iz [px]: daha yavaş parçacık görünür bir nokta olarak kalır. Küçük tutulur
 * ki telefonda varsayılan giriş hızının izi (2 px) tabana yuvarlanıp oranı bozmasın.
 */
const TRAIL_MIN_LENGTH = 2;
/** Hız okunun en kısa boyu [px]; bunun altında ok seçilemez. */
const ARROW_MIN_LENGTH = 4;
const ARROW_MAX_HEAD = 8;
const DIM_ALPHA = 0.2;
/** Sahnenin zemin rengi (VenturiView `.stage`); etiketlerin arkasındaki hale bu renktedir. */
const BACKDROP = '#0c1324';
/**
 * Akış izlerinin ve hız oklarının koyu kılıfı. En hızlı (turuncu) izler hep en düşük
 * basınçlı (en açık mavi) kesitte çizilir; kılıf olmadan kontrast 1,5:1'de kalır.
 */
const CASING = 'rgb(6 18 31 / 0.55)';

export function readTheme(element: Element): Theme {
  const style = getComputedStyle(element);
  const v = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    text: v('--text', '#e8edf7'),
    muted: v('--muted', '#a3b0cb'),
    border: v('--border', '#2a3757'),
    surface: v('--surface', '#121a2e'),
    staticColor: v('--c-static', '#6aa8ff'),
    staticDeep: v('--c-static-deep', '#1d4ed8'),
    staticPale: v('--c-static-pale', '#cfe1ff'),
    dynamic: v('--c-dynamic', '#ff9d4d'),
    elevation: v('--c-elevation', '#5fd38d'),
    loss: v('--c-loss', '#8e9bb5'),
    bad: v('--bad', '#ff7b7b'),
  };
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < 520;
  const padX = compact ? 8 : 18;
  return {
    width,
    height,
    pipeLeft: padX,
    pipeRight: width - padX,
    centerY: height * 0.76,
    maxRadius: height * 0.125,
    topY: height * 0.05,
    clipY: height * 0.53,
    barWidth: Math.max(24, Math.min(54, width * 0.085)),
    compact,
  };
}

function xToPx(layout: Layout, x: number): number {
  return layout.pipeLeft + x * (layout.pipeRight - layout.pipeLeft);
}

function radiusAt(layout: Layout, x: number, input: VenturiInput): number {
  return layout.maxRadius * Math.sqrt(areaAt(x, input.a1, input.a2) / input.a1);
}

/** Boğaz tutamacının (üst duvar, boğaz ortası) tuval koordinatı. */
export function handlePosition(layout: Layout, input: VenturiInput): { x: number; y: number } {
  return {
    x: xToPx(layout, PROFILE.station2),
    y: layout.centerY - radiusAt(layout, PROFILE.station2, input),
  };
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
 * telefonda tutamacın bütün yolu 30 px'tir ve parmakla ayarlanamaz.
 */
export function draggedAreaFraction(layout: Layout, startFraction: number, deltaY: number, gain = 1): number {
  const ratio = clamp01(Math.sqrt(startFraction) - deltaY / (layout.maxRadius * gain));
  return ratio * ratio;
}

/**
 * Model geçerliliğini yitirdiyse (kavitasyon ya da mutlak sıfırın altı) çizimin
 * inebildiği en düşük basınç [Pa, gösterge]; model geçerliyken `null`. Sınırın
 * altında modelin verdiği sayı gerçek bir basınç değildir: grafik ve boru rengi
 * orada durur, sütun eksi megapaskallara uzamaz.
 */
export function pressureLimit(input: VenturiInput, result: VenturiResult): number | null {
  return result.cavitating || result.unphysical ? pressureFloor(input.fluid) : null;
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
 * Hız okunun boyu ve ucunun boyu [px]. Boy hızla orantılıdır (alt sınır
 * ARROW_MIN_LENGTH). Kısa okta gövde sabit bir tabana yuvarlanmaz, uç küçülür;
 * böylece 10 kat hız farkı 10 kat boy farkı olarak görünür.
 */
export function arrowSize(speed: number, fastest: number, maxLength: number): { length: number; head: number } {
  const length = Math.max(ARROW_MIN_LENGTH, (speed / fastest) * maxLength);
  return { length, head: Math.min(ARROW_MAX_HEAD, length * 0.8) };
}

function parseHex(color: string): Rgb {
  const hex = color.replace('#', '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  const n = Number.parseInt(full, 16);
  if (full.length !== 6 || Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: Rgb, b: Rgb, t: number): string {
  const c = clamp01(t);
  const ch = (i: 0 | 1 | 2) => Math.round(a[i] + (b[i] - a[i]) * c);
  return `rgb(${ch(0)} ${ch(1)} ${ch(2)})`;
}

function withAlpha(color: string, alpha: number): string {
  const [r, g, b] = parseHex(color);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

/** Belirlenimci sözde rastgele sayı üreteci (görsel testlerin kararlı olması için). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Akışla taşınan parçacıklar. Konum "hacim koordinatı" ξ ile tutulur: borunun
 * girişten o noktaya kadarki hacminin toplam hacme oranı. Sıkıştırılamaz akışta
 * ξ sabit hızla ilerler; böylece süreklilik denklemi yapı gereği tam sağlanır:
 * parçacık yoğunluğu her yerde aynıdır, dar kesitte parçacıklar SIKIŞMAZ,
 * yalnızca hızlanır. (Kavramın çürüttüğü yanılgıyı çizimin kendisi üretmemeli.)
 */
export class ParticleField {
  private static readonly SAMPLES = 128;
  private xi: Float32Array;
  private lane: Float32Array;
  private readonly random: () => number;
  private readonly cumulative = new Float32Array(ParticleField.SAMPLES + 1);
  private tableKey = Number.NaN;

  constructor(count: number, seed = 20261128) {
    this.random = mulberry32(seed);
    this.xi = new Float32Array(0);
    this.lane = new Float32Array(0);
    this.resize(count);
  }

  get count(): number {
    return this.xi.length;
  }

  resize(count: number): void {
    if (count === this.xi.length) return;
    this.xi = Float32Array.from({ length: count }, () => this.random());
    this.lane = Float32Array.from({ length: count }, () => this.random() * 2 - 1);
  }

  private rebuild(input: VenturiInput): void {
    const key = input.a2 / input.a1;
    if (key === this.tableKey) return;
    this.tableKey = key;
    const n = ParticleField.SAMPLES;
    this.cumulative[0] = 0;
    let previousArea = areaAt(0, 1, key);
    for (let i = 1; i <= n; i++) {
      const area = areaAt(i / n, 1, key);
      this.cumulative[i] = (this.cumulative[i - 1] as number) + (0.5 * (previousArea + area)) / n;
      previousArea = area;
    }
  }

  /** Toplam hacim, düz boruya göre (0-1]. */
  private get volume(): number {
    return this.cumulative[ParticleField.SAMPLES] as number;
  }

  /** Hacim koordinatından boru konumuna (0-1). */
  private xOf(xi: number): number {
    const n = ParticleField.SAMPLES;
    const target = xi * this.volume;
    let lo = 0;
    let hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((this.cumulative[mid] as number) <= target) lo = mid;
      else hi = mid;
    }
    const a = this.cumulative[lo] as number;
    const b = this.cumulative[hi] as number;
    const frac = b > a ? (target - a) / (b - a) : 0;
    return (lo + frac) / n;
  }

  advance(dtSeconds: number, input: VenturiInput): void {
    this.rebuild(input);
    const step = (input.v1 * SPEED_SCALE * dtSeconds) / this.volume;
    for (let i = 0; i < this.xi.length; i++) {
      const to = (this.xi[i] as number) + step;
      if (to >= 1) {
        // Çıkıştan çıkan parçacık girişten, yeni bir akım çizgisinde geri gelir.
        this.xi[i] = to - Math.floor(to);
        this.lane[i] = this.random() * 2 - 1;
      } else {
        this.xi[i] = to;
      }
    }
  }

  /**
   * Parçacıkları kısa izler olarak çizer. İz, parçacığın sabit bir sürede
   * (TRAIL_SECONDS) aldığı yoldur: uzunluğu yerel hızla orantılıdır ve ekranın
   * yenileme hızına bağlı değildir (bir karelik yol olsaydı 120 Hz'de yarıya inerdi).
   */
  draw(ctx: CanvasRenderingContext2D, layout: Layout, input: VenturiInput, result: VenturiResult, theme: Theme): void {
    this.rebuild(input);
    const BINS = 4;
    const slow: Rgb = [255, 240, 214];
    const fast = parseHex(theme.dynamic);
    const trail = (input.v1 * SPEED_SCALE * TRAIL_SECONDS) / this.volume;
    const paths = Array.from({ length: BINS }, () => new Path2D());

    for (let i = 0; i < this.xi.length; i++) {
      const xiNow = this.xi[i] as number;
      // Girişten yeni giren parçacığın izi giriş ağzında başlar.
      const xiPrev = Math.max(0, xiNow - trail);
      const lane = (this.lane[i] as number) * 0.88;
      const xNow = this.xOf(xiNow);
      const headX = xToPx(layout, xNow);
      const tailX = xToPx(layout, this.xOf(xiPrev));

      const t = speedShade(velocityAt(xNow, input), result);
      const path = paths[Math.min(BINS - 1, Math.floor(t * BINS))] as Path2D;

      const length = headX - tailX;
      const segments = Math.min(8, Math.max(1, Math.ceil(length / 14)));
      if (length < TRAIL_MIN_LENGTH) {
        const y = layout.centerY + lane * radiusAt(layout, xNow, input);
        path.moveTo(headX - TRAIL_MIN_LENGTH, y);
        path.lineTo(headX, y);
        continue;
      }
      for (let s = 0; s <= segments; s++) {
        const x = this.xOf(xiPrev + ((xiNow - xiPrev) * s) / segments);
        const px = xToPx(layout, x);
        const py = layout.centerY + lane * radiusAt(layout, x, input);
        if (s === 0) path.moveTo(px, py);
        else path.lineTo(px, py);
      }
    }

    const width = layout.compact ? 1.6 : 2;
    ctx.lineCap = 'round';
    ctx.lineWidth = width + 2;
    ctx.strokeStyle = CASING;
    for (const path of paths) ctx.stroke(path);
    ctx.lineWidth = width;
    paths.forEach((path, bin) => {
      ctx.strokeStyle = mix(slow, fast, bin / (BINS - 1));
      ctx.stroke(path);
    });
  }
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

/**
 * Metni, arkasında zemin renginde bir haleyle yazar. Değer etiketleri eğrilerin
 * ve çizgilerin geçtiği yerde durur; halesiz metnin ortasından geçen eğri, üstü
 * çizili (yani "geçersiz") bir değer gibi okunur.
 */
function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = BACKDROP;
  ctx.strokeText(text, x, y);
  ctx.restore();
  ctx.fillText(text, x, y);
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

  // Atmosfer (gösterge sıfırı) çizgisi
  ctx.save();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = theme.muted;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(layout.pipeLeft, zeroY);
  ctx.lineTo(layout.pipeRight, zeroY);
  ctx.stroke();
  ctx.restore();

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
  const dynamics = [result.dyn1, result.dyn2, result.dyn3] as const;

  STATIONS.forEach((station, i) => {
    const cx = xToPx(layout, station);
    const left = cx - barWidth / 2;
    const p = statics[i] as number;
    const q = dynamics[i] as number;
    const total = totals[i] as number;
    const yP = yOf(shown(p));
    const yTotal = yOf(shown(total));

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
      const yIdeal = yOf(result.total1);
      ctx.globalAlpha = 1;
      ctx.fillStyle = withAlpha(theme.loss, 0.35);
      ctx.fillRect(left, yIdeal, barWidth, yTotal - yIdeal);
      hatch(ctx, left, yIdeal, barWidth, yTotal - yIdeal, theme.loss);
    }
    ctx.globalAlpha = 1;

    // Değer etiketleri: sütunun yanında, çıkışta sola hizalı. Dar ekranda çıkış
    // etiketleri boğazınkilerle çakışır; orada yalnızca tablo gösterir.
    const isLast = i === STATIONS.length - 1;
    if (!(compact && isLast)) {
      const labelX = isLast ? left - 6 : left + barWidth + 6;
      ctx.textAlign = isLast ? 'right' : 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${fontSize}px ${FONT}`;
      const lineHeight = fontSize + 3;
      const dynamicLabelY = Math.min(
        Math.max(yTotal + lineHeight / 2, topY + lineHeight / 2),
        clipY - lineHeight * 1.5,
      );
      ctx.globalAlpha = alphaOf('dynamic');
      ctx.fillStyle = theme.dynamic;
      haloText(ctx, joinValue(formatPressure(q)), labelX, dynamicLabelY);
      ctx.globalAlpha = alphaOf('static');
      ctx.fillStyle = theme.staticColor;
      const staticLabel = joinValue(formatPressure(p));
      const staticLabelY = dynamicLabelY + lineHeight;
      haloText(ctx, staticLabel, labelX, staticLabelY);
      if (limit !== null && p <= limit) {
        // Sınırın altındaki sayı modelin çıktısıdır, gerçek bir basınç değil: tablodaki gibi üstü çizilir.
        const width = ctx.measureText(staticLabel).width;
        ctx.strokeStyle = theme.staticColor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(labelX, staticLabelY);
        ctx.lineTo(labelX + (isLast ? -width : width), staticLabelY);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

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

  // Toplam basınç çizgisi: ideal akışta düz, kayıp varsa difüzörde düşer
  ctx.save();
  ctx.setLineDash([7, 5]);
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const x = i / 40;
    const py = yOf(shown(totalPressureAt(x, result)));
    if (i === 0) ctx.moveTo(xToPx(layout, x), py);
    else ctx.lineTo(xToPx(layout, x), py);
  }
  ctx.stroke();
  ctx.restore();

  ctx.font = `600 ${fontSize}px ${FONT}`;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';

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
    ctx.fillStyle = theme.bad;
    haloText(ctx, input.fluid.vaporPressure === null ? 'mutlak sıfır' : 'buhar basıncı', layout.pipeLeft, limitY - 3);
  }

  ctx.fillStyle = theme.text;
  const afterFirstBar = xToPx(layout, PROFILE.station1) + barWidth / 2 + 8;
  ctx.fillText(compact ? 'toplam basınç' : 'toplam basınç  p + ½ρv²', afterFirstBar, yOf(result.total1) - 4);
  ctx.fillStyle = theme.muted;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'right';
  ctx.fillText('atmosfer', layout.pipeRight, zeroY + 3);

  // Grafik uzaklaştıysa belirt: sütunlar küçüldü çünkü ölçek değişti, basınç değil.
  if (zoom > 1) {
    ctx.textBaseline = 'bottom';
    ctx.fillText(`ölçek 1/${zoom}`, layout.pipeRight, clipY + (compact ? 14 : 15));
  }
}

function drawStations(ctx: CanvasRenderingContext2D, layout: Layout, theme: Theme): void {
  const y = layout.centerY + layout.maxRadius + (layout.compact ? 14 : 16);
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

/** Akış durağan çizilirken parçacık yerine: boyu hızla orantılı oklar (bkz. arrowSize). */
function drawVelocityArrows(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  input: VenturiInput,
  result: VenturiResult,
  theme: Theme,
): void {
  const maxLength = (layout.pipeRight - layout.pipeLeft) * 0.16;
  const fastest = Math.max(result.v2, result.v1, 1e-9);
  const y = layout.centerY;
  const shafts = new Path2D();
  const heads = new Path2D();
  for (const station of STATIONS) {
    const { length, head } = arrowSize(velocityAt(station, input), fastest, maxLength);
    const tip = xToPx(layout, station) + length / 2;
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
    layout.compact ? 'yatay boru: z sabit' : 'yatay boru: z sabit, ρgz her kesitte aynı',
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
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, input, result, theme, particles } = scene;
  // Yükseklik teriminin çizimde soluklaştırılacak ya da öne çıkarılacak bir katmanı
  // yok: hiçbir şey soluklaşmaz, onun yerine boru ekseni gösterilir.
  const showElevation = scene.highlight === 'elevation';
  const highlight = showElevation ? null : scene.highlight;
  ctx.clearRect(0, 0, layout.width, layout.height);

  const staticAlpha = highlight === null || highlight === 'static' ? 0.9 : DIM_ALPHA;
  const pipe = drawPipe(ctx, layout, input, result, theme, staticAlpha);

  ctx.save();
  ctx.clip(pipe);
  if (showElevation) drawAxis(ctx, layout, theme);
  ctx.globalAlpha = highlight === null || highlight === 'dynamic' ? 1 : DIM_ALPHA;
  if (scene.still) drawVelocityArrows(ctx, layout, input, result, theme);
  else particles.draw(ctx, layout, input, result, theme);
  ctx.globalAlpha = 1;
  if (result.cavitating) drawBubbles(ctx, layout, input, scene.still ? 0 : scene.timeSeconds);
  ctx.restore();

  drawChart(ctx, layout, input, result, theme, highlight, scene.scale, scene.zoom);
  drawStations(ctx, layout, theme);
  if (showElevation) drawAxisLabel(ctx, layout, theme);
}
