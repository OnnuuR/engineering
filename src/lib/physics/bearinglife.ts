/**
 * Rulmanın yuvarlanma yorulması ömrü (saf). Yük kN, ömür milyon devir ya da saat, devir sayısı d/dk'dır.
 *
 * L₁₀ = (C/P)³: aynı yükte ve hızda dönen eş bilyalı rulmanların onda birinin yorulmuş olmasının beklendiği ömür.
 * C, bu ömrü tam 1 milyon devir yapan yüktür. L₁₀ dışındaki oranlar bir dağılım kabulü ister: burada Weibull, eğimi
 * 1,5. L₁₀ anındaki onda bir bu kabulden bağımsızdır, öbür bütün oranlar ona bağlıdır.
 */
export const BALL_EXPONENT = 3;
export const WEIBULL_SLOPE = 1.5;
/** L₁₀ ömrüne sağlam varması beklenen pay */
const SURVIVORS_AT_L10 = 0.9;

const positive = (value: number, name: string): number => {
  if (!(value > 0)) throw new RangeError(`rulman ömrü: ${name} pozitif olmalı (gelen: ${value})`);
  return value;
};

/** L₁₀ [milyon devir] */
export const ratingLife = (rating: number, load: number): number => (positive(rating, 'C') / positive(load, 'P')) ** BALL_EXPONENT;

/** `speed` d/dk ile dönen rulmanın bir saatte attığı devir, milyon olarak */
const millionPerHour = (speed: number): number => (60 * positive(speed, 'n')) / 1e6;
export const hoursFor = (millions: number, speed: number): number => millions / millionPerHour(speed);
export const revolutionsIn = (hours: number, speed: number): number => hours * millionPerHour(speed);

/** Sağlam kalması beklenen pay (0-1); `lives`, geçen sürenin L₁₀ ömrüne oranıdır. */
export const survivorsAt = (lives: number, slope = WEIBULL_SLOPE): number => SURVIVORS_AT_L10 ** (lives ** slope);
