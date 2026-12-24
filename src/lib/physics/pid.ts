/**
 * Geri beslemeli kontrol: iki gecikmeli doğrusal süreç G(s) = 1/((τ₁s + 1)(τ₂s + 1)) ve PID kontrolcü.
 *
 * Süreç bir fırındır: τ₁ ısıl kütlenin, τ₂ algılayıcının gecikmesi. Bütün sıcaklıklar başlangıçtan (20 °C)
 * SAPMALARDIR. Kontrol sinyali u, sürekli verildiğinde fırını sonunda ısıtacağı miktarla [°C] ölçülür; bu
 * yüzden süreç kazancı 1'dir ve K_p boyutsuzdur. u eksi de olabilir: eyleyicinin doyması modelde yoktur.
 *
 *   τ₁·x′ = u − x        x: fırının sıcaklığı
 *   τ₂·y′ = x − y        y: ölçülen sıcaklık
 *   u = K_p·e + K_i·∫e dt − K_d·y′,   e = r − y
 *
 * Türev hatadan değil ölçümden alınır: hedef basamağının sonsuz türevi (türev darbesi) böylece oluşmaz;
 * hedef sabitken de/dt = −y′ olduğundan karakteristik denklem değişmez:
 *   τ₁τ₂s³ + (τ₁ + τ₂ + K_d)s² + (1 + K_p)s + K_i = 0
 */
export interface Gains {
  /** Oransal kazanç, > 0 */
  kp: number;
  /** İntegral kazancı [1/dk], ≥ 0 */
  ki: number;
  /** Türev kazancı [dk], ≥ 0 */
  kd: number;
}

/** Isıl kütlenin ve algılayıcının zaman sabiti [dk] */
export const TAU_OVEN = 8;
export const TAU_SENSOR = 2;
/** Başlangıç sıcaklığı ve hedef [°C] */
export const START_TEMP = 20;
export const TARGET_TEMP = 120;
/** Hedef basamağı [°C] */
export const STEP = TARGET_TEMP - START_TEMP;

/** Benzetimin süresi ve sabit RK4 adımı [dk]; kazançlardan bağımsızdır. */
export const HORIZON = 40;
export const DT = 0.05;
export const SAMPLES = Math.round(HORIZON / DT) + 1;
/** Oturma bandı: son değerin iki yanında, basamağın yüzde 2'si [°C] */
export const SETTLE_BAND = 0.02 * STEP;

function check({ kp, ki, kd }: Gains): void {
  if (!Number.isFinite(kp) || kp <= 0) throw new RangeError(`pid: K_p > 0 olmalı (gelen: ${kp})`);
  if (!Number.isFinite(ki) || ki < 0) throw new RangeError(`pid: K_i ≥ 0 olmalı (gelen: ${ki})`);
  if (!Number.isFinite(kd) || kd < 0) throw new RangeError(`pid: K_d ≥ 0 olmalı (gelen: ${kd})`);
}

/** Routh koşulunun sınırı: salınımın sönmediği en küçük K_i [1/dk]. */
export const integralLimit = ({ kp, kd }: Pick<Gains, 'kp' | 'kd'>): number =>
  ((TAU_OVEN + TAU_SENSOR + kd) * (1 + kp)) / (TAU_OVEN * TAU_SENSOR);

/** Kararlı mı? Sınırın kendisi (hiç sönmeyen salınım) kararlı sayılmaz. */
export function isStable(gains: Gains): boolean {
  check(gains);
  return gains.ki < integralLimit(gains) - 1e-9;
}

/** Kalıcı hata [°C]: integral yoksa r/(1 + K_p), varsa sıfır. Kararsız sistemin kalıcı hatası yoktur (`null`). */
export function steadyError(gains: Gains): number | null {
  if (!isStable(gains)) return null;
  return gains.ki > 0 ? 0 : STEP / (1 + gains.kp);
}

/** Cevabın örnekleri: `i` numaralı örnek t = i·DT anındadır. Sıcaklık [°C], katkılar başlangıçtan sapma [°C]. */
export interface Response {
  temp: Float64Array;
  p: Float64Array;
  i: Float64Array;
  d: Float64Array;
}

export function respond(gains: Gains): Response {
  check(gains);
  const { kp, ki, kd } = gains;
  const out: Response = { temp: new Float64Array(SAMPLES), p: new Float64Array(SAMPLES), i: new Float64Array(SAMPLES), d: new Float64Array(SAMPLES) };
  const rate = (x: number, y: number, sum: number): [number, number, number] => {
    const slope = (x - y) / TAU_SENSOR;
    const u = kp * (STEP - y) + ki * sum - kd * slope;
    return [(u - x) / TAU_OVEN, slope, STEP - y];
  };
  let [x, y, sum] = [0, 0, 0];
  for (let n = 0; n < SAMPLES; n++) {
    out.temp[n] = START_TEMP + y;
    out.p[n] = kp * (STEP - y);
    out.i[n] = ki * sum;
    out.d[n] = (-kd * (x - y)) / TAU_SENSOR;
    const a = rate(x, y, sum);
    const b = rate(x + (DT / 2) * a[0], y + (DT / 2) * a[1], sum + (DT / 2) * a[2]);
    const c = rate(x + (DT / 2) * b[0], y + (DT / 2) * b[1], sum + (DT / 2) * b[2]);
    const e = rate(x + DT * c[0], y + DT * c[1], sum + DT * c[2]);
    x += (DT / 6) * (a[0] + 2 * b[0] + 2 * c[0] + e[0]);
    y += (DT / 6) * (a[1] + 2 * b[1] + 2 * c[1] + e[1]);
    sum += (DT / 6) * (a[2] + 2 * b[2] + 2 * c[2] + e[2]);
  }
  return out;
}

/** Aşım [%]: ölçülen sıcaklığın HEDEFİN üstüne en çok çıkışı, basamağın yüzdesi. Hedef geçilmediyse 0. */
export function overshoot({ temp }: Response): number {
  let peak = -Infinity;
  for (const t of temp) if (t > peak) peak = t;
  return Math.max(0, ((peak - TARGET_TEMP) / STEP) * 100);
}

/** Oturma süresi [dk]: son değerin bandına girip benzetim boyunca çıkmadığı ilk an; olmadıysa `null`. */
export function settlingTime({ temp }: Response, error: number): number | null {
  const final = TARGET_TEMP - error;
  let n = temp.length;
  while (n > 0 && Math.abs(temp[n - 1]! - final) <= SETTLE_BAND) n--;
  return n === temp.length ? null : n * DT;
}
