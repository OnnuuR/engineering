import { formatById } from '@/lib/sim/display';
import { thermalwallSim } from '@/lib/sim/thermalwall.sim';
import type { SimQuantities } from '@/lib/sim/types';

/** Görünümün metinleri (saf). Kapı kilitliyken modelin hiçbir sonucu yazılmaz; yalnız kontrollerin değerleri açıktır. */
export const wallText = (q: SimQuantities, id: string): string => formatById(thermalwallSim, q, id);
export const HIDDEN = '—';

export interface ReadoutRow {
  id: 'flux' | 'surface';
  label: string;
  symbol: string;
  value: string;
}
export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const value = (id: string) => (locked ? HIDDEN : wallText(q, id));
  return [
    { id: 'flux', label: 'Isı akısı', symbol: 'q', value: value('flux') },
    { id: 'surface', label: 'İç yüzey sıcaklığı', symbol: '', value: value('surface') },
  ];
}

export interface LayerRow {
  id: string;
  label: string;
  resistance: string;
  drop: string;
}
/** Katman tablosu: birimler sütun başlığındadır, hücrede yalnızca sayı yazar. */
export function layerRows(q: SimQuantities, locked: boolean): LayerRow[] {
  const bare = (id: string) => (locked ? HIDDEN : wallText(q, id).split(/\s/)[0]!);
  const row = (id: string, label: string, r: string, d: string): LayerRow => ({ id, label, resistance: bare(r), drop: bare(d) });
  return [
    row('in', 'İç film', 'rIn', 'dIn'),
    row('brick', 'Tuğla', 'rBrick', 'dBrick'),
    row('ins', 'Yalıtım', 'rIns', 'dIns'),
    row('out', 'Dış film', 'rOut', 'dOut'),
    row('total', 'Toplam', 'total', 'dTotal'),
  ];
}

/** Sıcaklığın en çok düştüğü katman, yani en büyük direnç; eşitlikte (1 cm yalıtım, 20 cm tuğla) hepsi. */
export function steepest(q: SimQuantities): string {
  const layers = [
    ['iç filmde', q.dIn],
    ['tuğlada', q.dBrick],
    ['yalıtımda', q.dIns],
    ['dış filmde', q.dOut],
  ] as Array<[string, number]>;
  const most = Math.max(...layers.map(([, drop]) => drop));
  return layers.filter(([, drop]) => most - drop < 1e-9).map(([name]) => name).join(' ve ');
}

const wallOf = (q: SimQuantities) => `Tuğla ${wallText(q, 'brick')}, yalıtım ${wallText(q, 'ins')}, dışarısı ${wallText(q, 'tout')}`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const head = `Duvar kesiti: solda iç hava, sağda dış hava. ${wallOf(q)}.`;
  if (locked) return `${head} Okumalar tahminden sonra görünür.`;
  return (
    `${head} Sıcaklık çizgisi içeriden dışarıya iner; en çok ${steepest(q)} düşer. ` +
    'Akı oku bütün katmanlarda aynı kalınlıktadır. Alttaki zincirde her parçanın uzunluğu bir katmanın direncidir. Değerler tabloda.'
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const head = `${wallOf(q)}, dış filmin katsayısı ${wallText(q, 'hout')}`;
  if (locked) return `${head}.`;
  return `${head}: ısı akısı ${wallText(q, 'flux')}, iç yüzey ${wallText(q, 'surface')}; sıcaklık en çok ${steepest(q)} düşüyor.`;
}
