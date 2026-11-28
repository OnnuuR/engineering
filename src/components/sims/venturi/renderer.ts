import { formatPressure, joinValue } from '@/lib/format';
import {
  PROFILE,
  areaAt,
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
const DIM_ALPHA = 0.2;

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

/** İşaretçinin dikey konumundan boğaz alanı [giriş alanının kesri, 0-1]. */
export function areaFractionFromY(layout: Layout, y: number): number {
  const r = Math.min(layout.maxRadius, Math.abs(layout.centerY - y));
  const ratio = r / layout.maxRadius;
  return ratio * ratio;
}

function parseHex(color: string): Rgb {
  const hex = color.replace('#', '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  const n = Number.parseInt(full, 16);
  if (full.length !== 6 || Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: Rgb, b: Rgb, t: number): string {
  const c = Math.min(1, Math.max(0, t));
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
  private previous: Float32Array;
  private lane: Float32Array;
  private readonly random: () => number;
  private readonly cumulative = new Float32Array(ParticleField.SAMPLES + 1);
  private tableKey = Number.NaN;

  constructor(count: number, seed = 20261128) {
    this.random = mulberry32(seed);
    this.xi = new Float32Array(0);
    this.previous = new Float32Array(0);
    this.lane = new Float32Array(0);
    this.resize(count);
  }

  get count(): number {
    return this.xi.length;
  }

  resize(count: number): void {
    if (count === this.xi.length) return;
    this.xi = Float32Array.from({ length: count }, () => this.random());
    this.previous = Float32Array.from(this.xi);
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
      const from = this.xi[i] as number;
      let to = from + step;
      if (to >= 1) {
        // Çıkıştan çıkan parçacık girişten, yeni bir akım çizgisinde geri gelir.
        to -= Math.floor(to);
        this.lane[i] = this.random() * 2 - 1;
        this.previous[i] = 0;
      } else {
        this.previous[i] = from;
      }
      this.xi[i] = to;
    }
  }

  /** Parçacıkları kısa izler olarak çizer; iz uzunluğu yerel hızla orantılıdır. */
  draw(ctx: CanvasRenderingContext2D, layout: Layout, input: VenturiInput, result: VenturiResult, theme: Theme): void {
    this.rebuild(input);
    const BINS = 4;
    const slow: Rgb = [255, 240, 214];
    const fast = parseHex(theme.dynamic);
    const span = Math.max(result.v2 - result.v1, 1e-9);
    const paths = Array.from({ length: BINS }, () => new Path2D());

    for (let i = 0; i < this.xi.length; i++) {
      const xiNow = this.xi[i] as number;
      const xiPrev = Math.min(this.previous[i] as number, xiNow);
      const lane = (this.lane[i] as number) * 0.88;
      const xNow = this.xOf(xiNow);
      const headX = xToPx(layout, xNow);
      const tailX = xToPx(layout, this.xOf(xiPrev));

      const t = Math.min(1, Math.max(0, (velocityAt(xNow, input) - result.v1) / span));
      const path = paths[Math.min(BINS - 1, Math.floor(t * BINS))] as Path2D;

      const length = headX - tailX;
      const segments = Math.min(8, Math.max(1, Math.ceil(length / 14)));
      if (length < 3) {
        // Yavaş parçacık: en azından görünür bir nokta kadar iz bırak.
        const y = layout.centerY + lane * radiusAt(layout, xNow, input);
        path.moveTo(headX - 3, y);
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

    ctx.lineCap = 'round';
    ctx.lineWidth = layout.compact ? 1.6 : 2;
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
  const lowest = Math.min(result.p2Gauge, result.p3Gauge);
  const span = result.p1Gauge - lowest;
  const significant = span > Math.abs(result.total1) * 1e-6;

  const gradient = ctx.createLinearGradient(layout.pipeLeft, 0, layout.pipeRight, 0);
  const STOPS = 24;
  for (let i = 0; i <= STOPS; i++) {
    const x = i / STOPS;
    const t = significant ? (result.p1Gauge - staticPressureAt(x, input, result)) / span : 0;
    gradient.addColorStop(x, mix(deep, pale, t));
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
    const py = yOf(staticPressureAt(x, input, result));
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
    const yP = yOf(p);
    const yTotal = yOf(total);

    // Dinamik basınç: statik seviyenin üstüne biner, toplam basınca kadar çıkar.
    ctx.globalAlpha = alphaOf('dynamic');
    ctx.fillStyle = theme.dynamic;
    ctx.fillRect(left, yTotal, barWidth, Math.max(0, yP - yTotal));

    ctx.globalAlpha = alphaOf('static');
    if (p >= 0) {
      ctx.fillStyle = theme.staticColor;
      ctx.fillRect(left, yP, barWidth, zeroY - yP);
    } else {
      // Atmosferin altı (vakum): taralı gösterilir. Dinamik basınç sütunu bu bölgeyi
      // de kapsadığı için turuncu, taramanın altından seçilebilir kalır.
      ctx.fillStyle = withAlpha(theme.surface, 0.45);
      ctx.fillRect(left, zeroY, barWidth, yP - zeroY);
      hatch(ctx, left, zeroY, barWidth, yP - zeroY, theme.staticColor);
      ctx.strokeStyle = theme.staticColor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(left + 0.75, zeroY, barWidth - 1.5, yP - zeroY);
      if (rawY(p) > clipY + 0.5) {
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
      ctx.fillText(joinValue(formatPressure(q)), labelX, dynamicLabelY);
      ctx.globalAlpha = alphaOf('static');
      ctx.fillStyle = theme.staticColor;
      ctx.fillText(joinValue(formatPressure(p)), labelX, dynamicLabelY + lineHeight);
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
    const py = yOf(totalPressureAt(x, result));
    if (i === 0) ctx.moveTo(xToPx(layout, x), py);
    else ctx.lineTo(xToPx(layout, x), py);
  }
  ctx.stroke();
  ctx.restore();

  ctx.font = `600 ${fontSize}px ${FONT}`;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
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
    ctx.textAlign = 'left';
    ctx.fillText(STATION_NAMES[i] as string, cx + 13, y + 0.5);
    ctx.textAlign = 'center';
  });
}

/** Hareket azaltılmışken parçacık yerine: uzunluğu hızla orantılı oklar. */
function drawVelocityArrows(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  input: VenturiInput,
  result: VenturiResult,
  theme: Theme,
): void {
  const maxLength = (layout.pipeRight - layout.pipeLeft) * 0.16;
  const fastest = Math.max(result.v2, result.v1, 1e-9);
  ctx.save();
  ctx.strokeStyle = theme.dynamic;
  ctx.fillStyle = theme.dynamic;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (const station of STATIONS) {
    const length = Math.max(10, (velocityAt(station, input) / fastest) * maxLength);
    const x0 = xToPx(layout, station) - length / 2;
    const x1 = x0 + length;
    const y = layout.centerY;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1 - 5, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x1 - 8, y - 5);
    ctx.lineTo(x1 - 8, y + 5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export interface Scene {
  layout: Layout;
  input: VenturiInput;
  result: VenturiResult;
  theme: Theme;
  highlight: Highlight;
  particles: ParticleField;
  /** Hareket azaltılmışsa parçacık yerine oklar çizilir. */
  reducedMotion: boolean;
  timeSeconds: number;
  /** Basınç grafiğinin (geçiş sırasında ara değer alabilen) ölçeği */
  scale: ChartScale;
  /** Geçerli ölçek kademesi (1, 2, 4, ...) */
  zoom: number;
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, input, result, theme, highlight, particles } = scene;
  ctx.clearRect(0, 0, layout.width, layout.height);

  const staticAlpha = highlight === null || highlight === 'static' ? 0.9 : DIM_ALPHA;
  const pipe = drawPipe(ctx, layout, input, result, theme, staticAlpha);

  ctx.save();
  ctx.clip(pipe);
  ctx.globalAlpha = highlight === null || highlight === 'dynamic' ? 1 : DIM_ALPHA;
  if (scene.reducedMotion) drawVelocityArrows(ctx, layout, input, result, theme);
  else particles.draw(ctx, layout, input, result, theme);
  ctx.globalAlpha = 1;
  if (result.cavitating) drawBubbles(ctx, layout, input, scene.reducedMotion ? 0 : scene.timeSeconds);
  ctx.restore();

  drawChart(ctx, layout, input, result, theme, highlight, scene.scale, scene.zoom);
  drawStations(ctx, layout, theme);
}
