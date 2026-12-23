import { formatNumber } from '@/lib/format';
import { regimeOf, type Regime } from '@/lib/physics/doorcloser';
import { formatById } from '@/lib/sim/display';
import { doorcloserSim } from '@/lib/sim/doorcloser.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { VISIBLE_CROSSING, WINDOW } from './geometry';
import type { LabelTexts } from './labels';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken yalnızca öğrencinin ayarladığı iki değer söylenir; süreler, taşma ve
 * rejim hiçbirinde yazılmaz.
 */
export const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(doorcloserSim, q, id);

export const REGIME: Readonly<Record<Regime, string>> = { under: 'az sönümlü', critical: 'kritik sönümlü', over: 'aşırı sönümlü' };
const regime = (q: SimQuantities): Regime => regimeOf(q.zeta as number);

/** Açıklama listesi; `swatch` görünümün stilindeki renk anahtarıdır. */
export const LEGEND: ReadonlyArray<{ swatch: string; text: string }> = [
  { swatch: 'open', text: `Açık yan: her çizgi kapının ${formatNumber(0.5, 1)}\u202fs sonraki yeri` },
  { swatch: 'other', text: 'Öbür yan: kapı çerçeveyi geçti' },
  { swatch: 'closed', text: "5°'den az açık: kapanmış sayılır" },
  { swatch: 'reference', text: 'Kritik sönümle (ζ = 1) aynı kapı' },
];

/** Öbür yana taşma. "0°" yazılacak kadar küçük taşma da taşmadır; "yok" yalnızca ζ ≥ 1'e yazılır. */
export function overText(q: SimQuantities): string {
  if (regime(q) !== 'under') return 'yok';
  return (q.over as number) < VISIBLE_CROSSING ? "1°'den az" : say(q, 'over');
}
function ratioText(q: SimQuantities): string {
  if (regime(q) !== 'under') return 'tepe yok';
  return (q.ratio as number) < 0.5 ? "%1'den az" : say(q, 'ratio');
}

export interface ReadoutRow {
  id: 'regime' | 'over' | 'ratio' | 'swing' | 'closing' | 'critical';
  label: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const rows: ReadoutRow[] = [
    { id: 'regime', label: 'Rejim', value: REGIME[regime(q)] },
    { id: 'over', label: doorcloserSim.quantities.over!.label, value: overText(q) },
    { id: 'ratio', label: doorcloserSim.quantities.ratio!.label, value: ratioText(q) },
    { id: 'swing', label: doorcloserSim.quantities.swing!.label, value: regime(q) === 'under' ? say(q, 'swing') : 'salınmaz' },
    { id: 'closing', label: doorcloserSim.quantities.closing!.label, value: say(q, 'closing') },
    { id: 'critical', label: doorcloserSim.quantities.critical!.label, value: say(q, 'critical') },
  ];
  return locked ? rows.map((row) => ({ ...row, value: HIDDEN })) : rows;
}

/** Tuvalin yazıları; `null`: kapı kilitli. Değerler tablonun metniyle aynıdır. */
export function sceneTexts(q: SimQuantities, locked: boolean): LabelTexts | null {
  if (locked) return null;
  // Kapanma anı eksenin dışındaysa ok, sürenin grafikten sonra dolduğunu söyler.
  const beyond = (q.closing as number) > WINDOW ? ' →' : '';
  return {
    regime: REGIME[regime(q)],
    over: `taşma ${overText(q)}`,
    crosses: regime(q) === 'under',
    closing: `kapanma ${say(q, 'closing')}${beyond}`,
    reference: regime(q) === 'critical' ? null : `kritik sönümle ${say(q, 'critical')}`,
  };
}

const SCENERY = "Üstten görünen, iki yana açılabilen yaylı kapı: 90° açılıp durgun bırakılıyor.";
const settings = (q: SimQuantities): string => `Sönüm oranı ${say(q, 'zeta')}, doğal açısal frekans ${say(q, 'wn')}`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return `${SCENERY} Hareketi ve okumalar tahminden sonra görünür.`;
  const swing =
    regime(q) === 'under'
      ? `Kapı çerçeveyi geçer, öbür yanda en çok ${overText(q)} açılır ve küçülen salınımlarla durur.`
      : 'Kapı öbür yana geçmeden, açık yandan çerçeveye yaklaşır.';
  return `${SCENERY} ${swing} Kapanma süresi ${say(q, 'closing')}, kritik sönümle ${say(q, 'critical')}. Yarım saniye arayla yerleri ve zaman grafiği çizili.`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  if (locked) return `${settings(q)}.`;
  const over = regime(q) === 'under' ? `öbür yana taşma ${overText(q)}, art arda tepelerin oranı ${ratioText(q)}` : 'kapı öbür yana geçmez';
  return `${settings(q)}: ${REGIME[regime(q)]}, ${over}. Kapanma süresi ${say(q, 'closing')}, kritik sönümle ${say(q, 'critical')}.`;
}
