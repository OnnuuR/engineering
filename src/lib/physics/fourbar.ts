/**
 * Düzlemsel dört çubuk mekanizması: giriş `a`, biyel `b`, çıkış `c`, sabit çubuk `d` [cm]. Giriş mafsalı (0, 0),
 * çıkış mafsalı (d, 0) noktasındadır; açılar x ekseninden saat yönünün tersinedir [rad].
 *
 * Konum iki dairenin kesişimidir (kapalı biçim). İki kesişimden hangisinin alındığını `side` söyler ve hareket
 * boyunca süreklilikle belirlenir: zincir bir konumdan öbürüne hiç atlamaz (`poseAt`).
 */
export type Point = readonly [x: number, y: number];

export interface Linkage {
  a: number;
  b: number;
  c: number;
  d: number;
}

/** 0,2'lik adımların toplamındaki yuvarlama hatası eşitliği bozmasın */
const EPS = 1e-9;
const TURN = 2 * Math.PI;

export type Kind =
  /** En kısa çubuk girişte: giriş krank, çıkış sarkaç */
  | 'crank-rocker'
  /** En kısa çubuk çıkışta: giriş sarkaç, çıkış krank */
  | 'rocker-crank'
  | 'double-crank'
  | 'double-rocker'
  | 'triple-rocker'
  | 'change-point';

export interface Balance {
  shortest: number;
  longest: number;
  /** En kısa + en uzun */
  extremes: number;
  /** Öbür ikisinin toplamı */
  middles: number;
  /** extremes − middles: artıysa Grashof koşulu sağlanmaz, sıfırsa değişim noktası */
  excess: number;
}

export function balanceOf({ a, b, c, d }: Linkage): Balance {
  const [shortest, p, q, longest] = [a, b, c, d].sort((x, y) => x - y) as [number, number, number, number];
  const extremes = shortest + longest;
  const middles = p + q;
  return { shortest, longest, extremes, middles, excess: Math.abs(extremes - middles) < EPS ? 0 : extremes - middles };
}

/** Grashof eşitsizliği ve en kısa çubuğun yeri. Eşitlik yoksa en kısa çubuk tektir. */
export function classify(link: Linkage): Kind {
  const { shortest, excess } = balanceOf(link);
  if (excess > 0) return 'triple-rocker';
  if (excess === 0) return 'change-point';
  if (link.d === shortest) return 'double-crank';
  if (link.b === shortest) return 'double-rocker';
  return link.a === shortest ? 'crank-rocker' : 'rocker-crank';
}

const acos = (x: number): number => Math.acos(Math.min(1, Math.max(-1, x)));

/** Giriş açısının dönebildiği aralık. `full` değilse giriş `middle ± reach` arasında salınır. */
export type Range = { full: true } | { full: false; middle: number; reach: number };

/**
 * Köşegen e = |A−D|, b ve c ile üçgen kurabilmelidir: |b − c| ≤ e ≤ b + c. Sınıra varan açılar girişin
 * sınırlarıdır; orada biyel ile çıkış aynı doğrudadır. İki sınır da varsa eksenin üstündeki aralık alınır.
 */
export function inputRange({ a, b, c, d }: Linkage): Range {
  const angleFor = (e: number) => acos((a * a + d * d - e * e) / (2 * a * d));
  const far = a + d > b + c + EPS;
  const near = Math.abs(a - d) < Math.abs(b - c) - EPS;
  if (!far && !near) return { full: true };
  const most = angleFor(b + c);
  const least = angleFor(b - c);
  if (far && near) return { full: false, middle: (most + least) / 2, reach: (most - least) / 2 };
  return far ? { full: false, middle: 0, reach: most } : { full: false, middle: Math.PI, reach: Math.PI - least };
}

/** Gövdeye bağlı bir çubuğun dönebildiği toplam açı [rad]; tam tur 2π. */
const sweepOf = (range: Range): number => (range.full ? TURN : 2 * range.reach);
export const inputSweep = (link: Linkage): number => sweepOf(inputRange(link));
/** Mekanizma öbür uçtan okunur: çıkış giriş olur. */
export const outputSweep = ({ a, b, c, d }: Linkage): number => sweepOf(inputRange({ a: c, b, c: a, d }));

export interface Pose {
  /** Giriş açısı */
  theta: number;
  side: 1 | -1;
  /** Giriş çubuğunun ucu */
  A: Point;
  /** Çıkış çubuğunun ucu */
  B: Point;
  /** Biyel ile çıkış arasındaki açı, 0-π */
  mu: number;
}

export function poseFor({ a, b, c, d }: Linkage, theta: number, side: 1 | -1): Pose {
  const A: Point = [a * Math.cos(theta), a * Math.sin(theta)];
  const [ex, ey] = [d - A[0], -A[1]];
  const e = Math.hypot(ex, ey);
  // a = d ve b = c iken θ = 0'da iki daire çakışır; yön sınır değerinden gelir.
  const heading = e < 1e-9 ? Math.PI / 2 : Math.atan2(ey, ex);
  const turn = e < 1e-9 ? Math.PI / 2 : acos((b * b + e * e - c * c) / (2 * b * e));
  const angle = heading + side * turn;
  return {
    theta,
    side,
    A,
    B: [A[0] + b * Math.cos(angle), A[1] + b * Math.sin(angle)],
    mu: acos((b * b + c * c - e * e) / (2 * b * c)),
  };
}

/** Hareketin durumu: `phase` hep artar; `side` zincirin nasıl kurulduğudur (dönen girişte iki ayrı kuruluş vardır). */
export interface Motion {
  phase: number;
  side: 1 | -1;
}

const flip = (times: number): 1 | -1 => (Math.abs(times) % 2 === 0 ? 1 : -1);

/** Dönen giriş, zincirin düz dizildiği iki konumdan (θ = 0 ve π) hangilerinde değişim noktasına değer? */
const flats = ({ a, b, c, d }: Linkage) => ({
  near: Math.abs(Math.abs(a - d) - Math.abs(b - c)) <= EPS,
  far: Math.abs(a + d - b - c) <= EPS,
});

/**
 * Bir andaki konum. Dönen girişte açı `phase`tir. Salınan girişte açı sınırları arasında kosinüsle gider gelir;
 * sınırda biyel ile çıkış düz dizilir ve zincir öbür yana geçer (gerçekte ataletiyle). Değişim noktasında da düz
 * geçilir. Böylece uçların yolu her yerde süreklidir.
 */
export function poseAt(link: Linkage, { phase, side }: Motion): Pose {
  const range = inputRange(link);
  const { near, far } = flats(link);
  if (range.full) {
    const passed = (near ? Math.floor(phase / TURN) : 0) + (far ? Math.floor((phase + Math.PI) / TURN) : 0);
    return poseFor(link, phase, (side * flip(passed)) as 1 | -1);
  }
  const middle = range.middle === 0 ? near : range.middle === Math.PI && far;
  const up = Math.sin(phase) >= 0 ? 1 : -1;
  const across = middle && Math.cos(phase) < 0 ? -1 : 1;
  return poseFor(link, range.middle + range.reach * Math.cos(phase), (up * across) as 1 | -1);
}

/** Çubuk boyu değişince hareket, verilen konuma en yakın yerden sürer. */
export function resume(link: Linkage, from: Pose): Motion {
  const range = inputRange(link);
  const wrapped = from.theta - TURN * Math.floor(from.theta / TURN);
  if (range.full) {
    const start = poseAt(link, { phase: wrapped, side: 1 });
    return { phase: wrapped, side: start.side === from.side ? 1 : -1 };
  }
  const theta = range.middle === Math.PI ? wrapped : wrapped > Math.PI ? wrapped - TURN : wrapped;
  const inside = range.middle === 0 || range.middle === Math.PI ? theta : Math.abs(theta);
  const phase = acos((inside - range.middle) / range.reach);
  return { phase: poseAt(link, { phase, side: 1 }).side === from.side ? phase : TURN - phase, side: 1 };
}

/** Aktarma açısı: biyel ile çıkış arasındaki dar açı, 0-π/2. */
export const transmission = (mu: number): number => Math.min(mu, Math.PI - mu);

/** Bir turdaki en küçük aktarma açısı. Salınan giriş sınırında biyel ile çıkış aynı doğrudadır: 0. */
export function worstTransmission(link: Linkage): number {
  if (!inputRange(link).full) return 0;
  return Math.min(transmission(poseFor(link, 0, 1).mu), transmission(poseFor(link, Math.PI, 1).mu));
}

/** Bir çubuk ucunun gezdiği yay: `from` ile `to` arası sürekli açıdır; tam turda fark 2π'dir. */
export interface Arc {
  from: number;
  to: number;
  full: boolean;
}

/** İki uçun yolları, hareketin kendisinden. İki çevrim örneklenir: değişim noktalı zincir iki turda kendine döner. */
export function arcsOf(link: Linkage, motion: Motion, samples = 720): { input: Arc; output: Arc } {
  const track = (angleOf: (pose: Pose) => number): Arc => {
    let last = angleOf(poseAt(link, { ...motion, phase: 0 }));
    let [from, to] = [last, last];
    for (let i = 1; i <= samples; i++) {
      const angle = angleOf(poseAt(link, { ...motion, phase: (2 * TURN * i) / samples }));
      last += angle - last - TURN * Math.round((angle - last) / TURN);
      from = Math.min(from, last);
      to = Math.max(to, last);
    }
    return to - from > TURN - 1e-6 ? { from, to: from + TURN, full: true } : { from, to, full: false };
  };
  return {
    input: track(({ A }) => Math.atan2(A[1], A[0])),
    output: track(({ B }) => Math.atan2(B[1], B[0] - link.d)),
  };
}
