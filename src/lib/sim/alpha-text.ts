import { formatNumber, joinValue } from '@/lib/format';

/**
 * Hücum açısının sözle okunuşu (ekran okuyucu, `aria-valuetext`): eksi işaret okunmaz, anlamı
 * söylenir ("burun 4° aşağı").
 */
export function alphaText(alpha: number): string {
  if (Math.abs(alpha) < 1e-9) return 'veter akışa paralel';
  return `burun ${joinValue({ value: formatNumber(Math.abs(alpha), 0), unit: '°' })} ${alpha > 0 ? 'yukarı' : 'aşağı'}`;
}
