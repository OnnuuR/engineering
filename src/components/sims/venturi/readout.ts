import { formatNumber, formatPressure, joinValue } from '@/lib/format';

/**
 * Kalıcı kaybın yazımı. Kayıp, tabloda bir ondalıkla yazılan iki basıncın farkıdır;
 * 1-10 kPa arasında kendisi de bir ondalıkla yazılırsa yuvarlamalar üst üste biner:
 * 1,05 kPa'lık kayıp "1,1 kPa" görünürken tablo 50,0 − 49,0 = 1,0 kPa gösterir. Bu
 * aralıkta iki ondalık yazılır; öbür aralıklarda genel basınç yazımı yeterince ince.
 */
export function formatLoss(pa: number): string {
  const abs = Math.abs(pa);
  if (abs >= 1000 && abs < 10_000) return joinValue({ value: formatNumber(pa / 1000, 2), unit: 'kPa' });
  return joinValue(formatPressure(pa));
}
