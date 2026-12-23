import { WINDOW } from './geometry';

/**
 * Gösteri döngüsü (saf). Kapı önce 90°'de tutulur (`HOLD_SECONDS`), sonra bırakılır ve zaman ekseninin sonuna dek
 * GERÇEK hızıyla döner; sonunda kısa bir süre durur ve yeniden açılır. Yelpaze ve eğri bunu beklemez.
 */
export const HOLD_SECONDS = 2.5;
export const REST_SECONDS = 1.5;

/** Döngünün başından beri geçen süreden [s] bırakılmadan sonraki an [s]; tutulurken 0. */
export function timeAt(elapsed: number): number {
  const phase = elapsed % (HOLD_SECONDS + WINDOW + REST_SECONDS);
  return Math.min(WINDOW, Math.max(0, phase - HOLD_SECONDS));
}
