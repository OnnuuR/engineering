import { HORIZON } from '@/lib/physics/pid';

/**
 * Oynatma döngüsü (saf). Önce son anda bekler, sonra baştan sona oynar. Sonuç eğrisi oynatmayı beklemez: kazanç
 * değişince iki grafik hemen yeniden çizilir, oynatma çizgisi yalnızca o andaki katkıları gösterir.
 */
export const HOLD_SECONDS = 2.5;
export const PLAY_SECONDS = 8;

/** Döngünün başından beri geçen süreden [s] gösterilen an [dk]. */
export function timeAt(elapsed: number): number {
  const phase = elapsed % (HOLD_SECONDS + PLAY_SECONDS);
  return phase < HOLD_SECONDS ? HORIZON : ((phase - HOLD_SECONDS) / PLAY_SECONDS) * HORIZON;
}

/** Kazanç değişti: bekleme baştan başlar (sonuç en az `HOLD_SECONDS` görünür), oynayan çizgi yerinde sürer. */
export function afterChange(elapsed: number): number {
  const phase = elapsed % (HOLD_SECONDS + PLAY_SECONDS);
  return phase < HOLD_SECONDS ? 0 : phase;
}
