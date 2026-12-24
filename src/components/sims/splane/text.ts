import type { PoleZero } from '@/lib/physics/splane';
import { formatNumber } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { sideText, splaneSim } from '@/lib/sim/splane.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken yalnızca öğrencinin ayarladığı yerler söylenir. "İlk hareket" adı bilerek
 * yönsüzdür: tablo ve lejant kilitliyken de görünür, kapının cevabını sezdirmez.
 */
const NONE = '—';
/** Kararsızken olmayan büyüklük NaN'dır: birimsiz, tek tire */
const say = (q: SimQuantities, id: string): string => (Number.isNaN(q[id]) ? NONE : formatById(splaneSim, q, id));
/** Sıfır sağdaysa cevap aşağı başlar; uzaktaki sıfırda dip 0,00'a yuvarlansa da yön yazılır. */
const startsDown = (q: SimQuantities): boolean => Number(q.inverse) > 0;
const startText = (q: SimQuantities): string => (startsDown(q) ? `${say(q, 'dip')} aşağı` : 'yukarı');
const zeroText = (q: SimQuantities): string => (q.inverse === 0 ? 'sıfır yok' : say(q, 'zero'));

interface ReadoutRow {
  id: 'zero' | 'tau' | 'period' | 'settling' | 'start' | 'final';
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: ReadoutRow['id'], quantity: string, value = say(q, quantity)): ReadoutRow => {
    const { label, symbol } = splaneSim.quantities[quantity]!;
    return { id, label, symbol, value: locked ? NONE : value };
  };
  return [row('zero', 'zero', zeroText(q)), row('tau', 'tau'), row('period', 'period'), row('settling', 'settling'), row('start', 'dip', startText(q)), row('final', 'final')];
}

/** Kutuplar düşey eksenin solunda değilken çıkan uyarı */
export function alertText(q: SimQuantities): string | null {
  if (!q.unstable) return null;
  if (q.sigma === 0) return 'Kararsız: kutuplar tam düşey eksende. Salınım ne söner ne büyür; son değer yoktur.';
  return `Kararsız: kutuplar düşey eksenin sağında. Zarf ${say(q, 'doubling')}'de iki katına çıkar; eğri grafikten taşar, son değer yoktur.`;
}

const places = (q: SimQuantities): string =>
  `Kutuplar ${sideText(Number(q.sigma))}, gerçek eksenin ${say(q, 'omega')} üstünde ve altında; ${q.inverse === 0 ? 'sıfır yok' : `sıfır ${sideText(Number(q.zero))}`}.`;

function story(q: SimQuantities): string {
  const start = startsDown(q) ? `önce ${say(q, 'dip')} aşağı iner, sonra` : 'hemen yukarı çıkar,';
  if (!q.unstable) return `${start} sönen bir salınımla 1'e oturur; oturma süresi ${say(q, 'settling')}`;
  return q.sigma === 0 ? `${start} boyu değişmeyen bir salınım yapar; sistem kararsızdır` : `${start} büyüyen bir salınımla grafikten taşar; sistem kararsızdır`;
}

export const summaryText = (q: SimQuantities, locked: boolean): string => (locked ? places(q) : `${places(q)} Basamak cevabı ${story(q)}.`);

export const stageLabel = (q: SimQuantities, locked: boolean): string =>
  `s düzleminin haritası ve basamak cevabının grafiği. ${summaryText(q, locked)}${locked ? ' Grafik boştur; eğri ve okumalar tahminden sonra görünür.' : ''}`;

/** Tuvalin durumu; yazılan sonuçlar tablonun metniyle aynıdır. */
export function sceneState(p: PoleZero, q: SimQuantities, locked: boolean): SceneState {
  return {
    ...p,
    locked,
    texts: {
      sigma: `σ = ${formatNumber(p.sigma, 2)}`,
      omega: `ω_d = ${formatNumber(p.omega, 2)}`,
      zero: p.inverse === 0 ? 'sıfır yok' : `z = ${formatNumber(Number(q.zero), 2)}`,
      start: `ilk hareket ${startText(q)}`,
      settling: q.unstable ? 'oturmaz' : `oturma ${say(q, 'settling')}`,
    },
  };
}
