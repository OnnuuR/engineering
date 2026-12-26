import { clamp, ease, TRANSITION_S } from '../engine';

/**
 * `during` gibi, ama eski öğe önce solar, yenisi ondan sonra belirir: aynı yerdeki iki etiket geçişte üst üste binmez.
 */
export function swap(steps: readonly number[], step: number, k: number): number {
  const [was, is] = [steps.includes(Math.max(0, step - 1)), steps.includes(step)];
  if (was === is) return is ? 1 : 0;
  return is ? ease(clamp((k - 0.4) / 0.55)) : 1 - ease(clamp(k / 0.42));
}

/**
 * Hızı adımdan adıma değişen hareketin saati: `rates[i]`, i. adımın hızı. Hız `t` ile çarpılıp geçilseydi, değiştiği anda o
 * ana kadarki bütün yol yeniden ölçeklenir ve akış ileri fırlardı. Burada yalnızca adımın içindeki yol yeni hızla uzar.
 * Durağan görünümde `t` işlemez, `s` büyüktür: saat yine de geriye gitmez.
 */
export function pace(rates: readonly number[], step: number, t: number, s: number): number {
  const at = (index: number) => rates[clamp(index, 0, rates.length - 1)]!;
  const x = clamp(s / TRANSITION_S);
  const since = TRANSITION_S * (x ** 3 - x ** 4 / 2) + Math.max(0, s - TRANSITION_S);
  return at(step - 1) * Math.max(t, s) + (at(step) - at(step - 1)) * since;
}

/** Her özelliğin kendi adımı: aynı olsaydı öğenin yeri ile evresi birlikte değişir, öğeler tek çizgiye dizilirdi. */
const STRIDES = [0.61803398875, 0.7548776662, 0.569840291, 0.8191725134];

/** Düzgün dağılan ama düzenli görünmeyen sayı, 0 ile 1 arası. `index` öğenin sırası, `seed` hangi özelliğinin istendiği. */
export const scatter = (index: number, seed = 0): number => (index * STRIDES[seed % STRIDES.length]! + seed * 0.29) % 1;
