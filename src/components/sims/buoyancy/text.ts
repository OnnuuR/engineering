import { tieUnits } from '@/lib/format';
import { buoyancyText, placeText, type BuoyancyParams } from '@/lib/sim/buoyancy.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './geometry';

/** Görünümün metinleri (saf). Kapı kilitliyken okumalar "—" olur: suyun düzeyi ve batan hacim kapının cevabını verirdi. */
const HIDDEN = '—';

const is = (q: SimQuantities, id: string): boolean => q[id] === true;
/** Kaldırmanın taşımadığı ağırlığı kim taşıyor? Yüzen cisimde ve sandalda duran cisimde geriye bir şey kalmaz. */
const carrier = (q: SimQuantities): 'ip' | 'taban' | null => ((q.rest as number) === 0 ? null : is(q, 'released') ? 'taban' : 'ip');
/** Suyun, cismin sandalda durduğu ana göre düzeyi; su hiçbir durumda o düzeyin üstüne çıkmaz. */
function levelText(q: SimQuantities): string {
  const drop = q.drop as number;
  if (drop === 0) return 'başladığı yerde';
  return drop < 0.5 ? tieUnits("1 mm'den az alçaldı") : `${buoyancyText(q, 'drop')} alçaldı`;
}

/** Durumun tek satırlık adı */
function stateText({ path }: BuoyancyParams, q: SimQuantities): string {
  if (is(q, 'sunk')) return 'cisim dipte';
  if (is(q, 'released')) return q.ratio === 1 ? 'cisim suyun içinde asılı kalıyor' : 'cisim yüzüyor';
  if (is(q, 'hanging')) return 'cisim ipte, tamamen suda';
  return (q.submerged as number) > 0 && Number.isFinite(q.ratio) ? 'cisim ipte, bir kısmı suda' : placeText(path);
}
const capital = (text: string): string => text[0]!.toLocaleUpperCase('tr') + text.slice(1);

/** Modelin sabit tuttukları ve V_b'nin iki yerdeki anlamı; tablonun altında durur. */
export const CONSTANTS = tieUnits(
  'V_b cismin batırdığı hacimdir: cisim sandaldayken sandalın onun yüzünden fazladan batan kısmı, sudayken cismin kendi batan kısmı. ' +
    'Kap hep 40 cm × 40 cm tabanlı, boş sandal 1,5 kg; kaba su eklenmez.',
);

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(params: BuoyancyParams, q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value = buoyancyText(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  const by = carrier(q);
  return [
    row('weight', 'Ağırlık', 'W', `${buoyancyText(q, 'weight')} (${buoyancyText(q, 'mass')})`),
    row('submerged', 'Batan hacim', 'V_b'),
    row('buoyancy', 'Kaldırma kuvveti', 'F_k'),
    row('rest', 'Kalanı taşıyan', 'W − F_k', by ? `${by}: ${buoyancyText(q, 'rest')}` : 'yok'),
    row('ratio', 'Cismin batan oranı', 'V_b/V'),
    row('level', 'Su düzeyi', '', levelText(q)),
    row('state', 'Durum', '', capital(stateText(params, q))),
  ];
}

/** Tuvale yazılanlar; sayılar tablonunkilerdir. */
export function sceneTexts(params: BuoyancyParams, q: SimQuantities): SceneState['texts'] {
  const by = carrier(q);
  return {
    header: `su ${levelText(q)}`,
    weight: `W ${buoyancyText(q, 'weight')}`,
    buoyancy: `F_k ${buoyancyText(q, 'buoyancy')}`,
    rest: by ? `${by} ${buoyancyText(q, 'rest')}` : '',
    cups: [buoyancyText(q, 'inBoat'), buoyancyText(q, 'inWater')],
  };
}

/** Tuvalin adı: düzenek, iki kuvvet, suyun düzeyi ve iki ölçü kabı */
export function stageLabel(params: BuoyancyParams, q: SimQuantities, locked: boolean): string {
  const say = (id: string) => buoyancyText(q, id);
  const setup = `Su dolu bir kapta oyuncak bir sandal, üstünde bir vinç. ${capital(stateText(params, q))}; hacmi ${say('v')}, yoğunluğu ${say('rho')}.`;
  if (locked) return `${setup} Kuvvetler, suyun düzeyi ve ölçü kapları tahminden sonra çizilir.`;
  const by = carrier(q);
  const lift = q.buoyancy === 0 ? 'kaldırma sıfır, yukarı ok yok' : `${Number.isNaN(q.ratio) ? 'sandalın altındaki yukarı ok' : 'yukarı ok'} kaldırma, ${say('buoyancy')}`;
  const forces = `Aşağı ok ağırlık, ${say('weight')}; ${lift}.`;
  const rest = by ? ` Kalan ${say('rest')} yükü ${by} taşıyor.` : '';
  const cups = q.inBoat === q.inWater ? `cisim iki yerde de ${say('inBoat')} suyun yerini alır` : `cisim sandaldayken ${say('inBoat')}, suya bırakılınca ${say('inWater')} suyun yerini alır`;
  return `${setup} ${forces}${rest} Su ${levelText(q)}. Yandaki iki ölçü kabı: ${cups}.`;
}

export function summaryText(params: BuoyancyParams, q: SimQuantities, locked: boolean): string {
  const say = (id: string) => buoyancyText(q, id);
  const head = `${capital(stateText(params, q))}. Hacmi ${say('v')}, yoğunluğu ${say('rho')}, suyunki ${say('fluid')}.`;
  if (locked) return head;
  const by = carrier(q);
  return `${head} Ağırlık ${say('weight')}, batan hacim ${say('submerged')}, kaldırma ${say('buoyancy')}${by ? `, kalan ${say('rest')} yükü ${by} taşıyor` : ''}. Su ${levelText(q)}.`;
}
