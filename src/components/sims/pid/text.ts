import { formatNumber, joinValue } from '@/lib/format';
import { HORIZON } from '@/lib/physics/pid';
import { formatById } from '@/lib/sim/display';
import { pidSim } from '@/lib/sim/pid.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { symbolText } from '@/lib/symbols';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken kalıcı hata (kapının cevabı) ve öbür sonuçlar yazılmaz; yalnızca
 * kazançlara bağlı kararlılık sınırı açık kalır. Kararsızken sonuç yoktur: tek tire.
 */
export const NONE = '—';
const text = (q: SimQuantities, id: string): string => formatById(pidSim, q, id);
export const minutes = (value: number): string => joinValue({ value: formatNumber(value, 0), unit: 'dk' });

/** Türkçe yazım: yüzde işareti sayının önündedir. */
export const overshootText = (q: SimQuantities): string => (q.unstable ? NONE : `%${formatNumber(q.overshoot as number, 0)}`);
export const errorText = (q: SimQuantities): string => (q.unstable ? NONE : text(q, 'steadyError'));
export const settlingText = (q: SimQuantities): string =>
  q.unstable ? NONE : Number.isFinite(q.settling as number) ? text(q, 'settling') : `${minutes(HORIZON)}'dan uzun`;

/** Sıcaklık oturduktan sonra ısıtıcıyı açık tutan katkı: hata sıfırsa I, değilse P. */
export function holderText(q: SimQuantities): string {
  if (q.unstable) return NONE;
  return `${(q.ki as number) > 0 ? 'I' : 'P'}: ${text(q, 'holdingSignal')}`;
}

export interface ReadoutRow {
  id: 'error' | 'overshoot' | 'settling' | 'holder' | 'limit';
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const shown = (value: string) => (locked ? NONE : value);
  return [
    { id: 'error', label: 'Kalıcı hata', symbol: 'e_∞', value: shown(errorText(q)) },
    { id: 'overshoot', label: 'Aşım', symbol: '', value: shown(overshootText(q)) },
    { id: 'settling', label: 'Oturma süresi', symbol: '', value: shown(settlingText(q)) },
    { id: 'holder', label: 'Oturunca iten katkı', symbol: '', value: shown(holderText(q)) },
    { id: 'limit', label: 'Kararlılık sınırı', symbol: 'K_i', value: text(q, 'integralLimit') },
  ];
}

export const UNSTABLE_TEXT = 'Kararsız: K_i, kararlılık sınırına ulaştı. Salınım sönmez; sıcaklık hiçbir değerde oturmaz. Eğri, grafiğin kenarında kırpılır.';

/** Yalnızca ekran okuyucuya söylenir: alt simgenin işareti burada kalkar. */
const gainsText = (q: SimQuantities): string => symbolText(`K_p ${text(q, 'kp')}, K_i ${text(q, 'ki')}, K_d ${text(q, 'kd')}`);

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const scenery = 'Üstte sıcaklığın, altta P, I ve D katkılarının zaman grafiği; sağda ısıtıcısı ve termometresi olan fırın.';
  if (locked) return `${scenery} Eğriler ve okumalar tahminden sonra görünür.`;
  const result = q.unstable
    ? 'Sıcaklık hedefin çevresinde sönmeyen bir salınım yapar.'
    : `Sıcaklık ${(q.overshoot as number) >= 0.5 ? 'hedefi aşar ve' : ''} sonunda ${(q.steadyError as number) > 0 ? `hedefin ${errorText(q)} altında` : 'hedefte'} durur.`.replace('  ', ' ');
  return `${scenery} ${gainsText(q)}. ${result} Dikey çizgi oynatma anıdır; sağdaki üç çubuk o andaki katkılardır. Değerler tabloda.`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  if (locked) return `${gainsText(q)}.`;
  if (q.unstable) return `${gainsText(q)}: kararsız, salınım sönmüyor.`;
  return `${gainsText(q)}: kalıcı hata ${errorText(q)}, aşım ${overshootText(q)}, oturma süresi ${settlingText(q)}.`;
}
