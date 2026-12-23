import { freePosition, guidedPosition, rotate, type Launch, type Point } from '@/lib/physics/coriolis';
import { CORIOLIS_OMEGA_RANGE, CORIOLIS_R_RANGE, CORIOLIS_V_RANGE, type CoriolisParams } from '@/lib/sim/coriolis.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: üstten görünen tabla ve "iki yarı" çizimi (telefonda altta, geniş ekranda sağda).
 * Bütün ölçekler sabittir: ivme oku her durumda aynı px/(m/s²) ile, hız oku aynı px/(m/s) ile çizilir.
 * Matematik eksenlerinde y yukarıdır; ekrana `toScreen` çevirir.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Tablanın merkezi ve yarıçapı [px]; yarıçap 1 m'dir */
  table: { cx: number; cy: number; radius: number };
  /** İvme ölçeği [px/(m/s²)] */
  accel: number;
  /** İki satırlık değer yazısının sol üst köşesi */
  band: { x: number; y: number };
  /** "v döner" ve "ωr büyür" çizimlerinin kutuları; ortak hız ölçeği [px/(m/s)] */
  turning: Rect;
  growing: Rect;
  speed: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const maxV = CORIOLIS_V_RANGE.max;
const maxOmega = CORIOLIS_OMEGA_RANGE.max;
/** Aralığın en büyük çevresel hızı ve iki yarı çiziminde bir adımda (Δt) büyüyebileceği kadar */
export const DELTA_T = 0.3;
const MAX_RIM = maxOmega * CORIOLIS_R_RANGE.max;
const MAX_GROWTH = maxOmega * maxV * DELTA_T;

/** İki değer satırının yüksekliği ve iki yarı çiziminin başlık satırı */
const BAND = 42;
const TITLE = 22;
/** İvme oku, tabla yarıçapı cinsinden [1/(m/s²)]: en büyük merkezcil ok merkezi geçmez. */
const ACCEL = 0.18;
/** En dıştaki blokta en uzun Coriolis okunun ucu, merkezden tabla yarıçapı cinsinden */
const REACH = Math.hypot(CORIOLIS_R_RANGE.max, 2 * maxOmega * maxV * ACCEL);
/** Yarı genişliği ve yarı yüksekliği verilen alana, okun ucundaki yazıyla birlikte sığan tabla yarıçapı */
const radiusIn = (halfW: number, halfH: number): number => Math.min(halfW - 42, halfH - 19) / REACH;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  if (compact) {
    const strip = 104;
    const radius = radiusIn(width / 2, (height - BAND - strip) / 2);
    const a = Math.max(92, Math.round(width * 0.3));
    const y = height - strip;
    const turning = { x: 4, y, w: a - 4, h: strip - 6 };
    const growing = { x: a + 8, y, w: width - a - 14, h: strip - 6 };
    return {
      width,
      height,
      compact,
      font,
      table: { cx: width / 2, cy: BAND + (height - BAND - strip) / 2, radius },
      accel: radius * ACCEL,
      band: { x: 8, y: 6 },
      turning,
      growing,
      speed: Math.min((growing.w - 8) / (MAX_RIM + MAX_GROWTH), (turning.h - TITLE - 4) / maxV),
    };
  }
  const radius = radiusIn(width * 0.26, height / 2);
  const x = Math.round(width * 0.52);
  const w = width - x - 12;
  const speed = Math.min((w - 8) / (MAX_RIM + MAX_GROWTH), (height - BAND - 160) / maxV, 130);
  const turnH = TITLE + 4 + maxV * speed;
  const growH = TITLE + 60;
  const used = BAND + 24 + turnH + 24 + growH;
  const top = (height - used) / 2;
  return {
    width,
    height,
    compact,
    font,
    table: { cx: width * 0.26, cy: height / 2, radius },
    accel: radius * ACCEL,
    band: { x, y: top },
    turning: { x, y: top + BAND + 24, w: 2 * MAX_GROWTH * speed + 24, h: turnH },
    growing: { x, y: top + BAND + 48 + turnH, w, h: growH },
    speed,
  };
}

export const toScreen = (l: Layout, [x, y]: Point): Point => [l.table.cx + x * l.table.radius, l.table.cy - y * l.table.radius];

/**
 * Merkez doğrusunun t = 0'daki açısı: dışa giderken aşağı, içe giderken (ve dururken) yukarı. Böylece blok r = 0,8 m
 * dolayında hep tablanın üst yanındadır; ana çizim "iki yarı" çizimiyle aynı yönde okunur (dışarı yukarı, dönme
 * yönü sola) ve gösteri sonunda v ters çevrilince ekrandaki Coriolis oku da ters döner.
 */
const startAngle = (v: number): number => (v > 0 ? -Math.PI / 2 : Math.PI / 2);

/** Cisim dışa giderken merkezden, içe giderken en dış uzaklıktan başlar; v = 0 ise olduğu yerde kalır. */
export function launchOf({ r, v, omega }: CoriolisParams): { launch: Launch; elapsed: number } {
  const r0 = v > 0 ? 0 : v < 0 ? CORIOLIS_R_RANGE.max : r;
  return { launch: { r0, angle: startAngle(v), omega, v }, elapsed: v === 0 ? 0 : (r - r0) / v };
}

export interface Pose {
  /** Tablanın işaretli çizgisinin (oluğun) o anki açısı [rad] ve cismin yeri [m], sabit eksenlerde */
  line: number;
  at: Point;
  /** Merkezden dışa ve dönme yönünde birim vektörler (cismin yerinde) */
  out: Point;
  along: Point;
  /** Sabit gözlemcinin gördüğü iz ve tablanın üstünde kalan iz (o anki dönmüş hâliyle), sabit eksenlerde */
  fixedTrace: Point[];
  tableTrace: Point[];
}

const SAMPLES = 120;

export function poseOf(params: CoriolisParams): Pose {
  const { launch, elapsed } = launchOf(params);
  const { omega, r, v, guide } = params;
  const place = guide === 'groove' ? guidedPosition : freePosition;
  // v = 0'da yol yoktur; bir tam tur gösterilir.
  const times = Array.from({ length: SAMPLES + 1 }, (_, i) =>
    v === 0 ? (-(SAMPLES - i) / SAMPLES) * ((2 * Math.PI) / omega) : (elapsed * i) / SAMPLES,
  );
  const at = place(launch, elapsed);
  const out: Point = [at[0] / r, at[1] / r];
  return {
    line: launch.angle + omega * elapsed,
    at,
    out,
    along: [-out[1], out[0]],
    fixedTrace: times.map((t) => place(launch, t)),
    // Tablanın üstüne t anında düşen iz, o andan beri tablayla birlikte ω(şimdi − t) kadar dönmüştür.
    tableTrace: times.map((t) => rotate(place(launch, t), omega * (elapsed - t))),
  };
}

export interface Arrow {
  from: Point;
  to: Point;
}

/** Cismin merkezinden `accel` ölçeğiyle ivme okları [px]; Coriolis oku iki eşit yarıdan oluşur. */
export function accelArrows(l: Layout, pose: Pose, q: { half: number; centripetal: number; sign: number }): {
  turning: Arrow;
  growing: Arrow;
  centripetal: Arrow;
} {
  const from = toScreen(l, pose.at);
  const step = (dir: Point, length: number, base: Point = from): Point => [base[0] + dir[0] * length, base[1] - dir[1] * length];
  const middle = step(pose.along, q.sign * q.half * l.accel);
  return {
    turning: { from, to: middle },
    growing: { from: middle, to: step(pose.along, q.sign * q.half * l.accel, middle) },
    centripetal: { from, to: step(pose.out, -q.centripetal * l.accel) },
  };
}

/** "İki yarı" çizimi [px]: dışarı yukarı, dönme yönü sola. */
export interface Halves {
  /** Bağıl hız, Δt sonraki yönü ve uçlarının arası */
  before: Arrow;
  after: Arrow;
  turned: Arrow;
  /** Çevresel hız, Δt sonraki değeri (eskinin altında) ve ikisinin farkı */
  rimBefore: Arrow;
  rimAfter: Arrow;
  grown: Arrow;
}

export function halvesOf(l: Layout, { r, v, omega }: CoriolisParams): Halves {
  const { turning: a, growing: b, speed } = l;
  const length = v * speed;
  // Ok yukarı bakarken kutunun altından, aşağı bakarken üstünden başlar.
  const base: Point = [a.x + a.w / 2, v >= 0 ? a.y + a.h : a.y + TITLE + 2];
  const tip: Point = [base[0], base[1] - length];
  const angle = omega * DELTA_T;
  const tipAfter: Point = [base[0] - length * Math.sin(angle), base[1] - length * Math.cos(angle)];
  const right = b.x + b.w - 4;
  const y1 = b.y + TITLE + 14;
  const y2 = y1 + 28;
  const x1 = right - omega * r * speed;
  const x2 = right - omega * (r + v * DELTA_T) * speed;
  return {
    before: { from: base, to: tip },
    after: { from: base, to: tipAfter },
    turned: { from: tip, to: tipAfter },
    rimBefore: { from: [right, y1], to: [x1, y1] },
    rimAfter: { from: [right, y2], to: [v < 0 ? x2 : x1, y2] },
    grown: { from: [x1, y2], to: [x2, y2] },
  };
}

export const arrowLength = ({ from, to }: Arrow): number => Math.hypot(to[0] - from[0], to[1] - from[1]);
