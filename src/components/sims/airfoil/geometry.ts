import {
  RELEASE_X,
  field,
  streamlines,
  smokeJob,
  surfaceArrivalGap,
  peakMach,
  type C,
  type Field,
  type ProfileId,
  type Smoke,
  type SmokeJob,
} from '@/lib/physics/airfoil';
import type { Box } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Kanat sahnesinin saf geometrisi: pencere, ölçek, kanadın, dumanın, taşıma okunun ve ayracın piksel
 * konumları. Tuval kullanmaz; çizim (`renderer.ts`), yazı yerleşimi (`labels.ts`) ve birim testleri
 * aynı sayıları buradan okur.
 *
 * Dünya koordinatları veter birimindedir (`physics/airfoil.ts`): hücum kenarı orijinde, akış +x
 * yönünde, kanat burnu yukarı α kadar dönük. Ölçek yalnızca tuvalin boyutuna bağlıdır; kaydırıcı ya da
 * kanat değişince değişmez.
 */
export interface Window {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Geniş sahne: yukarı akımda henüz bölünmemiş bir "önce" darbesine yer var; veter genişliğin %37'si. */
export const WIN_WIDE: Window = { x0: -0.7, x1: 2.0, y0: -0.72, y1: 0.72 };
/** Telefon: tek kahraman darbe; veter genişliğin %55'inden büyük (1 / 1,81). */
export const WIN_COMPACT: Window = { x0: -0.02, x1: 1.79, y0: -0.62, y1: 0.72 };

export interface Layout {
  width: number;
  height: number;
  /** px / veter */
  scale: number;
  /** Hücum kenarının (dünya orijini) piksel konumu */
  ox: number;
  oy: number;
  compact: boolean;
  win: Window;
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const win = compact ? WIN_COMPACT : WIN_WIDE;
  const scale = Math.min(width / (win.x1 - win.x0), height / (win.y1 - win.y0));
  const ox = (width - scale * (win.x1 - win.x0)) / 2 - win.x0 * scale;
  const oy = (height - scale * (win.y1 - win.y0)) / 2 + win.y1 * scale;
  return { width, height, scale, ox, oy, compact, win };
}

export const px = (l: Layout, x: number, y: number): [number, number] => [l.ox + x * l.scale, l.oy - y * l.scale];

/** Taşıma okunun sabit ölçeği: 900 N/m (aralığın en büyüğü 897,6 N/m) = 0,6 veter. */
export const LIFT_FULL = 900;
export const LIFT_LEN = 0.6;
/** Geniş sahnede kahraman karesindeki yukarı akım ("önce") darbesinin yaşı (c/V): burnun önünde, bölünmemiş. */
export const UPSTREAM_AGE = 0.8;
/** Kilitli karede darbenin yaşı (c/V): burna dayanmış, henüz ikiye ayrılmamış. */
export const LOCKED_AGE = 1.3;

/** Taşıma okunun boyu [px], artı: yukarı. Taşımayla orantılı, sıfırı fiziksel, ölçek yalnızca tuvale bağlı. */
export const liftArrowLength = (l: Layout, lift: number): number => (lift / LIFT_FULL) * LIFT_LEN * l.scale;

// ------------------------------------------------------------------ akış önbelleği

export interface Flow {
  f: Field;
  s: Smoke;
  lines: C[][];
}

/** Soluk akım çizgilerinin başlangıç y'leri (RELEASE_X'te, veter). */
export const LINE_Y: readonly number[] = [-0.62, -0.42, -0.24, -0.1, 0.12, 0.28, 0.46, 0.66];

const flows = new Map<string, Flow>();
const jobs = new Map<string, { f: Field; job: SmokeJob }>();
const keyOf = (profile: ProfileId, alpha: number) => `${profile}:${alpha}`;

function jobFor(profile: ProfileId, alpha: number): { f: Field; job: SmokeJob } {
  const key = keyOf(profile, alpha);
  let entry = jobs.get(key);
  if (!entry) {
    const f = field(profile, alpha);
    entry = { f, job: smokeJob(f) };
    jobs.set(key, entry);
  }
  return entry;
}

const lineCache = new Map<string, C[][]>();

/** Durumun soluk akım çizgileri: ucuzdur (8 çizgi, iri adım); dumandan ayrı önbellekte. */
function linesFor(profile: ProfileId, alpha: number): C[][] {
  const key = keyOf(profile, alpha);
  let lines = lineCache.get(key);
  if (!lines) {
    lines = streamlines(jobFor(profile, alpha).f, LINE_Y);
    lineCache.set(key, lines);
  }
  return lines;
}

/** Durumun akışı: duman darbesi ve akım çizgileri. Hesaplanmamışsa bir kerede hesaplanır (saf, belirlenimli). */
export function flowFor(profile: ProfileId, alpha: number): Flow {
  const key = keyOf(profile, alpha);
  let hit = flows.get(key);
  if (!hit) {
    const { f, job } = jobFor(profile, alpha);
    hit = { f, s: job.result(), lines: linesFor(profile, alpha) };
    flows.set(key, hit);
    jobs.delete(key);
  }
  return hit;
}

/** Durumun dumanı hesaplanmış mı (hesaplanmışsa `flowFor` beklemez). */
export const flowReady = (profile: ProfileId, alpha: number): boolean => flows.has(keyOf(profile, alpha));

const gapsReady = new Set<string>();

/**
 * Önceden hesaplama (boşta kalınan anlarda, parça parça): sıradaki hazır olmayan durumun dumanını
 * `steps` adım ilerletir; dumanı bitmiş durumun tablo değerleri (varış farkı, yüzeydeki en büyük hız)
 * hesaplanır. Bütün durumlar hazırsa `false` döner.
 */
export function warmStep(order: ReadonlyArray<readonly [ProfileId, number]>, steps: number): boolean {
  const next = order.find(([p, a]) => !flows.has(keyOf(p, a)) || !gapsReady.has(keyOf(p, a)));
  if (!next) return false;
  const [profile, alpha] = next;
  const key = keyOf(profile, alpha);
  if (flows.has(key)) {
    // Tablonun pahalı iki büyüklüğü: yüzeye yakın varış farkı ve yüzeydeki en büyük hız.
    surfaceArrivalGap(profile, alpha);
    peakMach(profile, alpha);
    gapsReady.add(key);
  } else if (jobFor(profile, alpha).job.advance(steps)) {
    flowFor(profile, alpha);
  }
  return true;
}

// ------------------------------------------------------------------ sahne

export interface SmokeVertex {
  x: number;
  y: number;
  /** Saydamlık çarpanı: darbenin uçlarına doğru solar (0,08..1) */
  alpha: number;
}

export interface Pulse {
  upper: SmokeVertex[];
  lower: SmokeVertex[];
}

export interface Arrow {
  x: number;
  y0: number;
  y1: number;
}

export interface Bracket {
  /** Geride kalan ve öndeki yüzey zerresinin x'i [px] */
  xLate: number;
  xEarly: number;
  /** Ayracın yatay çizgisinin y'si [px] */
  y: number;
  /** Öndeki zerre üstten mi geldi */
  upperAhead: boolean;
}

export interface SceneGeometry {
  wing: [number, number][];
  /** Çeyrek veter noktası [px] ve orada kanadın üst ve alt yüzeyinin y'si (ok taşıma yanındaki yüzeyden çıkar) */
  quarter: [number, number];
  quarterTop: number;
  quarterBottom: number;
  pulses: Pulse[];
  lines: [number, number][][];
  arrow: Arrow | null;
  bracket: Bracket | null;
}

export interface SceneInput {
  profile: ProfileId;
  alpha: number;
  lift: number;
  locked: boolean;
  /** Yürüyen darbenin yaşı (c/V); `null`: kahraman karesi */
  age: number | null;
}

/** Uçlara doğru solma: bölen çizgiden başlangıç uzaklığının yarı boya oranı u; u > 0,5'ten sonra solar. */
const fade = (u: number) => (u <= 0.5 ? 1 : Math.max(0.08, 1 - ((u - 0.5) / 0.5) * 0.92));

function pulseAt(l: Layout, s: Smoke, step: number): Pulse {
  const row = s.positions[Math.max(0, Math.min(s.positions.length - 1, step))]!;
  const half = Math.max(...s.y0.map((y) => Math.abs(y - s.yDivide)));
  const vertex = (j: number): SmokeVertex => {
    const [x, y] = px(l, row[j]![0], row[j]![1]);
    return { x, y, alpha: fade(Math.abs(s.y0[j]! - s.yDivide) / half) };
  };
  const lower: SmokeVertex[] = [];
  const upper: SmokeVertex[] = [];
  for (let j = s.iUpper - 1; j >= 0; j--) lower.push(vertex(j));
  for (let j = s.iUpper; j < row.length; j++) upper.push(vertex(j));
  return { upper, lower };
}

/** Kahraman karesinin yaşı (c/V): geride kalan yüzey zerresi firar kenarını geçmiş. */
export const heroAge = (profile: ProfileId, alpha: number): number => {
  const { s } = flowFor(profile, alpha);
  return s.heroStep * s.dt;
};

/**
 * Yürüyüşün başladığı yaş (c/V): darbe pencerenin sol kenarına varmak üzere. Telefonda pencere
 * burnun hemen önünden başlar; darbe görünmeden geçen süre beklenmez.
 */
export const travelStartAge = (l: Layout): number => Math.max(0, l.win.x0 - RELEASE_X - 0.1);

/** Kanadın ana hattı, çeyrek veter ve oradaki iki yüzey (piksel): dumandan bağımsız, ucuz. */
function wingFrame(l: Layout, f: Field, alphaDeg: number) {
  const wing = f.outline(240).map(([x, y]) => px(l, x, y));
  const a = (alphaDeg * Math.PI) / 180;
  const quarter = px(l, 0.25 * Math.cos(a), -0.25 * Math.sin(a));
  // Üst ve alt yüzeyin çeyrek veterdeki y'si: ana hattın o x'ten geçen parçalarının en üstü ve en altı.
  let quarterTop = quarter[1];
  let quarterBottom = quarter[1];
  for (let i = 1; i < wing.length; i++) {
    const [x0, y0] = wing[i - 1]!;
    const [x1, y1] = wing[i]!;
    if ((x0 - quarter[0]) * (x1 - quarter[0]) <= 0 && x0 !== x1) {
      const y = y0 + ((y1 - y0) * (quarter[0] - x0)) / (x1 - x0);
      quarterTop = Math.min(quarterTop, y);
      quarterBottom = Math.max(quarterBottom, y);
    }
  }
  return { wing, quarter, quarterTop, quarterBottom };
}

/**
 * Dumansız kare: kanat ve soluk akım çizgileri. Dumanı henüz hesaplanmamış bir durumun ilk çizimi
 * bununla yapılır (ısınmadan önce ilk çizim beklemesin); duman hazır olunca tam kare çizilir.
 */
export function bareGeometry(l: Layout, profile: ProfileId, alpha: number): SceneGeometry {
  const frame = wingFrame(l, jobFor(profile, alpha).f, alpha);
  const lines = linesFor(profile, alpha).map((path) => path.map(([x, y]) => px(l, x, y)));
  return { ...frame, pulses: [], lines, arrow: null, bracket: null };
}

export function sceneGeometry(l: Layout, input: SceneInput): SceneGeometry {
  const { f, s, lines } = flowFor(input.profile, input.alpha);
  const { wing, quarter, quarterTop, quarterBottom } = wingFrame(l, f, input.alpha);
  const hero = s.heroStep * s.dt;
  const age = input.locked ? LOCKED_AGE : Math.min(hero, input.age ?? hero);
  const step = Math.round(age / s.dt);
  const pulses = [pulseAt(l, s, step)];
  if (!l.compact && !input.locked) {
    const upstream = Math.round((age - (hero - UPSTREAM_AGE)) / s.dt);
    if (upstream >= 0) pulses.push(pulseAt(l, s, upstream));
  }
  let arrow: Arrow | null = null;
  let bracket: Bracket | null = null;
  if (!input.locked) {
    // Ok çeyrek veterin hizasında, kanadın taşıma yanındaki yüzeyinden çıkar: küçük taşımada da gövdenin
    // dışında görünür. Boyu yine taşımayla orantılı (sıfırı yüzeyde).
    const len = liftArrowLength(l, input.lift);
    const base = len > 0 ? quarterTop : quarterBottom;
    if (Math.abs(len) >= 1) arrow = { x: quarter[0], y0: base, y1: base - len };
    if (step >= s.heroStep) {
      const row = s.positions[s.heroStep]!;
      const pu = row[s.iUpper]!;
      const pl = row[s.iUpper - 1]!;
      const upperAhead = pu[0] >= pl[0];
      const [late, early] = upperAhead ? [pl, pu] : [pu, pl];
      bracket = { xLate: px(l, late[0], 0)[0], xEarly: px(l, early[0], 0)[0], y: px(l, 0, (pu[1] + pl[1]) / 2)[1], upperAhead };
    }
  }
  return {
    wing,
    quarter,
    quarterTop,
    quarterBottom,
    pulses,
    lines: lines.map((path) => path.map(([x, y]) => px(l, x, y))),
    arrow,
    bracket,
  };
}

// ------------------------------------------------------------------ engeller (yazı yerleşimi için)

export type Named = [string, Box];

/** Görünür sayılan duman parçasının en küçük saydamlık çarpanı */
export const VISIBLE_SMOKE = 0.35;

const segBox = (a: readonly [number, number], b: readonly [number, number], pad: number): Box => ({
  left: Math.min(a[0], b[0]) - pad,
  right: Math.max(a[0], b[0]) + pad,
  top: Math.min(a[1], b[1]) - pad,
  bottom: Math.max(a[1], b[1]) + pad,
});

/** Yazıların değmemesi gereken parçalar: kanat, görünür duman, ok ve ayraç (kutu listesi). */
export function keyShapes(g: SceneGeometry): Named[] {
  const out: Named[] = [];
  for (let i = 1; i < g.wing.length; i++) out.push(['kanat', segBox(g.wing[i - 1]!, g.wing[i]!, 1.5)]);
  for (const p of g.pulses) {
    for (const [name, part] of [
      ['üst duman', p.upper],
      ['alt duman', p.lower],
    ] as const) {
      for (let i = 1; i < part.length; i++) {
        const a = part[i - 1]!;
        const b = part[i]!;
        if (Math.min(a.alpha, b.alpha) < VISIBLE_SMOKE) continue;
        out.push([name, segBox([a.x, a.y], [b.x, b.y], 2)]);
      }
    }
  }
  if (g.arrow) {
    const { x, y0, y1 } = g.arrow;
    out.push(['ok', { left: x - 8, right: x + 8, top: Math.min(y0, y1) - 5, bottom: Math.max(y0, y1) + 5 }]);
  }
  if (g.bracket) {
    const { xLate, xEarly, y } = g.bracket;
    out.push(['ayraç', { left: Math.min(xLate, xEarly) - 1, right: Math.max(xLate, xEarly) + 1, top: y - 7, bottom: y + 7 }]);
  }
  return out;
}

/** Nokta kanadın içinde mi (çift-tek kuralı, ana hattın çokgeniyle). */
export function insideWing(g: SceneGeometry, x: number, y: number): boolean {
  let inside = false;
  const w = g.wing;
  for (let i = 0, j = w.length - 1; i < w.length; j = i++) {
    const [xi, yi] = w[i]!;
    const [xj, yj] = w[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Kutu kanadın gövdesine biniyor mu: köşelerinden ya da ortasından biri kanadın içinde. Ana hattı kesen
 * kutuyu `keyShapes`in kanat parçaları yakalar; bu denetim tamamen içeride kalan kutuyu da yakalar.
 */
export const boxInWing = (g: SceneGeometry, b: Box): boolean =>
  [
    [b.left, b.top],
    [b.right, b.top],
    [b.left, b.bottom],
    [b.right, b.bottom],
    [(b.left + b.right) / 2, (b.top + b.bottom) / 2],
  ].some(([x, y]) => insideWing(g, x!, y!));
