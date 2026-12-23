/**
 * Vuruşlu makinenin (pres) volanı. Vuruş saniyede bir gelir, `STROKE` sürer ve bu sürede gücü sabittir; motorun gücü hep
 * aynıdır, kayıp yoktur. Her dönem bir öncekinin aynısı olduğundan motorun bir dönemde koyduğu enerji vuruşun işine
 * eşittir. Hız vuruş başlarken en büyük, vuruş biterken en küçüktür. Açısal hızlar rad/s'dir.
 */
export interface Flywheel {
  /** Atalet momenti [kg·m²] */
  inertia: number;
  /** Vuruştan önceki açısal hız ω_max [rad/s] */
  speed: number;
  /** Bir vuruşun işi [J] */
  work: number;
}

/** İki vuruşun başlangıcı arasındaki süre [s] */
export const PERIOD = 1;
/** Vuruşun süresi [s] */
export const STROKE = 0.1;

/** Volanın kinetik enerjisi [J]: ½Iω² */
export const spinEnergy = (inertia: number, speed: number): number => (inertia * speed * speed) / 2;

/** Enerjisi verilen volanın hızı [rad/s] */
const speedOf = (inertia: number, energy: number): number => Math.sqrt((2 * energy) / inertia);

/** Dengede kalmak için gereken motor gücü [W]: dönemde konan enerji, vuruşun aldığıdır. */
export const motorPower = (work: number): number => work / PERIOD;

/** Vuruş sürerken çekilen güç [W] */
export const strokePower = (work: number): number => work / STROKE;

/** Vuruşun volandan aldığı enerji ΔE [J]: işin, motorun o sırada kendisinin verdiği parçası dışında kalanı */
export const energyTaken = (work: number): number => work - motorPower(work) * STROKE;

/** Vuruşun sonundaki hız ω_min [rad/s]. Volanın enerjisi vuruşa yetmiyorsa makine durur; bu modelin dışındadır. */
export function speedAfter({ inertia, speed, work }: Flywheel): number {
  const left = spinEnergy(inertia, speed) - energyTaken(work);
  if (!(left > 0)) throw new RangeError('flywheel: volanın enerjisi vuruşa yetmiyor');
  return speedOf(inertia, left);
}

/** Hız dalgalanması δ = (ω_max − ω_min)/ω_ort; ω_ort iki hızın ortalamasıdır, bu yüzden ΔE = I·ω_ort²·δ tam eşitliktir. */
export const fluctuation = (highest: number, lowest: number): number => (2 * (highest - lowest)) / (highest + lowest);

/** Vuruşun başından `time` saniye sonra (0 ≤ time ≤ PERIOD) volandaki enerji [J] */
export function energyAt({ inertia, speed, work }: Flywheel, time: number): number {
  const full = spinEnergy(inertia, speed);
  // Vuruşta net güç P_motor − P_vuruş'tur; sonra motor yalnız kalır ve dönemin sonunda depoyu yeniden doldurur.
  return time <= STROKE ? full + (motorPower(work) - strokePower(work)) * time : full - motorPower(work) * (PERIOD - time);
}

/** Aynı andaki açısal hız [rad/s] */
export const speedAt = (wheel: Flywheel, time: number): number => speedOf(wheel.inertia, energyAt(wheel, time));
