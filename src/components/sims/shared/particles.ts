import { CASING, mix, type Rgb } from './canvas';

/**
 * Kesiti değişen bir borudan akışla taşınan parçacıklar; borunun biçimini ve çizimini görünüm
 * verir. Konum "hacim koordinatı" ξ ile tutulur: borunun girişten o noktaya kadarki hacminin
 * toplam hacme oranı. Sıkıştırılamaz akışta ξ sabit hızla ilerler; böylece süreklilik denklemi
 * yapı gereği tam sağlanır: parçacık yoğunluğu her yerde aynıdır, dar kesitte parçacıklar
 * SIKIŞMAZ, yalnızca hızlanır. (Kavramın çürüttüğü yanılgıyı çizimin kendisi üretmemeli.)
 *
 * Birimler boyutsuzdur: boru boyu 1, giriş kesiti 1. `flow` girişten saniyede geçen hacimdir, yani
 * girişteki akışın saniyede kat ettiği boru boyu.
 */

/** Parçacık izinin "pozlama süresi" [s]: iz, parçacığın bu sürede aldığı yoldur. */
const TRAIL_SECONDS = 1 / 30;
/**
 * En kısa iz [px]: daha yavaş parçacık görünür bir nokta olarak kalır. Küçük tutulur
 * ki telefonda varsayılan giriş hızının izi (2 px) tabana yuvarlanıp oranı bozmasın.
 */
const TRAIL_MIN_LENGTH = 2;
/** İzin rengi en yavaş hızda (krem); en hızlıda görünümün verdiği renktir. */
const SLOW: Rgb = [255, 240, 214];

/** Belirlenimci sözde rastgele sayı üreteci (görsel testlerin kararlı olması için). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Borunun biçimi: kesit, girişe oranla (girişte 1). `key` aynı kaldıkça biçim değişmemiş sayılır. */
export interface FlowProfile {
  key: number;
  area: (x: number) => number;
}

/** Hacim koordinatı ile boru konumu arasındaki dönüşüm: birikimli hacim tablosu ve tersi. */
export class VolumeCoordinate {
  static readonly SAMPLES = 128;
  private readonly cumulative = new Float32Array(VolumeCoordinate.SAMPLES + 1);
  private tableKey = Number.NaN;

  update({ key, area }: FlowProfile): void {
    if (key === this.tableKey) return;
    this.tableKey = key;
    const n = VolumeCoordinate.SAMPLES;
    this.cumulative[0] = 0;
    let previousArea = area(0);
    for (let i = 1; i <= n; i++) {
      const next = area(i / n);
      this.cumulative[i] = (this.cumulative[i - 1] as number) + (0.5 * (previousArea + next)) / n;
      previousArea = next;
    }
  }

  /** Toplam hacim, giriş kesitinde düz boruya göre. */
  get volume(): number {
    return this.cumulative[VolumeCoordinate.SAMPLES] as number;
  }

  /** Hacim koordinatından boru konumuna (0-1). */
  xOf(xi: number): number {
    const n = VolumeCoordinate.SAMPLES;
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
}

/** Parçacıkların tuvale nasıl çizileceği: görünümün yerleşimi ve renkleri. */
export interface ParticleDrawing {
  /** Boru konumundan (0-1) tuval x'ine [px] */
  toPx: (x: number) => number;
  /** Borunun ekseni [px] */
  centerY: number;
  /** Eksenden duvara uzaklık [px] */
  halfHeight: (x: number) => number;
  /** İzin tonu: 0 = en yavaş (krem), 1 = `fast` */
  shade: (x: number) => number;
  fast: Rgb;
  lineWidth: number;
}

export class ParticleField {
  private xi: Float32Array;
  private lane: Float32Array;
  private readonly random: () => number;
  private readonly coordinate = new VolumeCoordinate();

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

  /**
   * Parçacıkların girişten uzaklığı, o noktaya kadarki boru hacmiyle (`at`), ve borunun toplam hacmi
   * (`total`); birimi `flow`un hacmidir (giriş kesiti × boru boyu). Görünümün dilimleri de bu birimle
   * ilerler: testler ikisinin aynı akışla aynı yolu aldığını bununla sınar.
   */
  volumes(profile: FlowProfile): { at: number[]; total: number } {
    this.coordinate.update(profile);
    const total = this.coordinate.volume;
    return { at: Array.from(this.xi, (xi) => xi * total), total };
  }

  advance(dtSeconds: number, flow: number, profile: FlowProfile): void {
    this.coordinate.update(profile);
    const step = (flow * dtSeconds) / this.coordinate.volume;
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
  draw(ctx: CanvasRenderingContext2D, flow: number, profile: FlowProfile, drawing: ParticleDrawing): void {
    const coordinate = this.coordinate;
    coordinate.update(profile);
    const { toPx, centerY, halfHeight, shade } = drawing;
    const BINS = 4;
    const trail = (flow * TRAIL_SECONDS) / coordinate.volume;
    const paths = Array.from({ length: BINS }, () => new Path2D());

    for (let i = 0; i < this.xi.length; i++) {
      const xiNow = this.xi[i] as number;
      // Girişten yeni giren parçacığın izi giriş ağzında başlar.
      const xiPrev = Math.max(0, xiNow - trail);
      const lane = (this.lane[i] as number) * 0.88;
      const xNow = coordinate.xOf(xiNow);
      const headX = toPx(xNow);
      const tailX = toPx(coordinate.xOf(xiPrev));

      const t = shade(xNow);
      const path = paths[Math.min(BINS - 1, Math.floor(t * BINS))] as Path2D;

      const length = headX - tailX;
      const segments = Math.min(8, Math.max(1, Math.ceil(length / 14)));
      if (length < TRAIL_MIN_LENGTH) {
        const y = centerY + lane * halfHeight(xNow);
        path.moveTo(headX - TRAIL_MIN_LENGTH, y);
        path.lineTo(headX, y);
        continue;
      }
      for (let s = 0; s <= segments; s++) {
        const x = coordinate.xOf(xiPrev + ((xiNow - xiPrev) * s) / segments);
        const px = toPx(x);
        const py = centerY + lane * halfHeight(x);
        if (s === 0) path.moveTo(px, py);
        else path.lineTo(px, py);
      }
    }

    ctx.lineCap = 'round';
    ctx.lineWidth = drawing.lineWidth + 2;
    ctx.strokeStyle = CASING;
    for (const path of paths) ctx.stroke(path);
    ctx.lineWidth = drawing.lineWidth;
    paths.forEach((path, bin) => {
      ctx.strokeStyle = mix(SLOW, drawing.fast, bin / (BINS - 1));
      ctx.stroke(path);
    });
  }
}
