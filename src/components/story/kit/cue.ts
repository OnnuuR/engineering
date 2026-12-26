import { clamp, ramp } from '../engine';

/**
 * Yazı ve denklem için `during`: önce eskisi çekilir, yenisi geçişin ikinci yarısında gelir. İki adımın etiketleri geçişte
 * üst üste binmez, kamera kayarken yazı nesnenin üstünden geçmez.
 */
export const cue = (steps: readonly number[], step: number, k: number): number => {
  const [before, now] = [steps.includes(Math.max(0, step - 1)), steps.includes(step)];
  if (before === now) return now ? 1 : 0;
  return now ? ramp(clamp(k), 0.5, 1) : 1 - ramp(clamp(k), 0, 0.3);
};
