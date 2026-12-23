import { WINDOW } from './geometry';

/**
 * Gösteri döngüsü (saf). İki kütle önce çekildikleri yerde tutulur (`HOLD_SECONDS`), sonra birlikte bırakılır ve
 * zaman ekseninin sonuna dek yavaşlatılmış olarak salınır; ardından yeniden tutulur. Eğriler bunu beklemez.
 */
export const HOLD_SECONDS = 2.5;
/** Gerçek hareketin kaç kat yavaşı gösterilir: en hızlı salınım (saniyede 3,18 tur) ekranda saniyede 0,8 tur olur. */
export const SLOWDOWN = 4;
export const PLAY_SECONDS = WINDOW * SLOWDOWN;

/** Döngünün başından beri geçen süreden [s] bırakılmadan sonraki an [s]; tutulurken 0. */
export function timeAt(elapsed: number): number {
  const phase = elapsed % (HOLD_SECONDS + PLAY_SECONDS);
  return phase < HOLD_SECONDS ? 0 : (phase - HOLD_SECONDS) / SLOWDOWN;
}
