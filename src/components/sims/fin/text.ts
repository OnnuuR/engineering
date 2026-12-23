import { tieUnits } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { finSim, type FinParams, type Material } from '@/lib/sim/fin.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { tipShare } from './geometry';

/** Görünümün metinleri (saf). Kapı kilitliyken modelin hiçbir sonucu yazılmaz; duvar, hava ve parçaların boyu açıktır. */
const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(finSim, q, id);

const NAMES: Readonly<Record<Material, string>> = { bakir: 'bakır', aluminyum: 'alüminyum', celik: 'paslanmaz çelik' };
const capital = (text: string): string => text.replace(/^./u, (c) => c.toLocaleUpperCase('tr'));

/** Tuvalin yazıları; değerler tablodakiyle aynı metindir. Boş metin çizilmez. */
export interface SceneTexts {
  wall: string;
  air: string;
  count: string;
  tip: string;
  heat: string;
  efficiency: string;
  ideal: string;
  marks: readonly [string, string];
}
export function sceneTexts(q: SimQuantities, locked: boolean): SceneTexts {
  const open = (text: string): string => (locked ? '' : text);
  return {
    wall: `duvar ${say(q, 'root')}`,
    air: `hava ${say(q, 'air')}`,
    count: `${say(q, 'pieces')} × ${say(q, 'piece')}`,
    tip: open(`uç ${say(q, 'tip')}`),
    heat: open(`Q = ${say(q, 'heat')}`),
    efficiency: open(`η = ${say(q, 'efficiency')}`),
    ideal: open(`her yeri ${say(q, 'root')} olsa ${say(q, 'ideal')}`),
    marks: locked ? ['', ''] : ['ℓ', '2ℓ'],
  };
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}
export const readoutRows = (q: SimQuantities, locked: boolean): ReadoutRow[] =>
  ['heat', 'tip', 'efficiency', 'piece', 'decay'].map((id) => {
    const { label, symbol } = finSim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : say(q, id) };
  });

/** Tablonun altındaki satır: modelin sabit tuttukları */
export const FIXED = tieUnits('Her kanatçık 1 mm kalın ve 10 cm geniş. Kök 80 °C, hava 20 °C.');

export const LEGEND = [
  { swatch: 'temperature', text: tieUnits("Sıcaklık: kökte 80 °C, koyulaştıkça havanınkine (20 °C) iner") },
  { swatch: 'heat', text: 'Havaya atılan ısı: oklar (h büyüyünce kalınlaşır) ve alttaki çubuk' },
  { swatch: 'frame', text: tieUnits('Çubuğun çerçevesi: kanatçığın her yeri 80 °C olsa atılacak ısı') },
  { swatch: 'ruler', text: 'Cetvel: sönme boyu ℓ ve 2ℓ' },
  { swatch: 'ghost', text: 'Şeridin tek parçayken uzandığı yer; kalınlığı ölçekli değil' },
] as const;

/** Uca doğru ne olduğu: uç kök kadar sıcakken de, hava kadar soğukken de doğru kalır. */
function fading(q: SimQuantities): string {
  const share = tipShare(q);
  if (share >= 0.9) return `Uç ${say(q, 'tip')}, neredeyse kök kadar sıcak: ısı okları kökten uca neredeyse aynı boyda.`;
  if (share <= 0.1) return `Uca doğru soğur; uç ${say(q, 'tip')}, neredeyse hava kadar soğuk: ısı okları kökte uzun, uçta yok denecek kadar kısa.`;
  return `Uca doğru soğur; uç ${say(q, 'tip')}: ısı okları kökten uca kısalır.`;
}

export function stageLabel(p: FinParams, q: SimQuantities, locked: boolean): string {
  const one = p.pieces === 1;
  const head = `Solda ${say(q, 'root')} sıcaklığında duvar; ondan sağa uzanan ${one ? 'tek' : p.pieces} ${NAMES[p.material]} kanatçık, ${one ? 'boyu' : 'her biri'} ${say(q, 'piece')}.`;
  if (locked) return `${head} Sıcaklıklar ve atılan ısı tahminden sonra çizilir.`;
  return (
    `${head} ${fading(q)} ` +
    (one ? '' : 'Kesik çizgi, şeridin tek parçayken uzandığı yeri gösterir. ') +
    `Altta sönme boyunun cetveli ve atılan ısının çubuğu: ${say(q, 'heat')}, her yeri ${say(q, 'root')} olsa ${say(q, 'ideal')}. Değerler tabloda.`
  );
}

export function summaryText(p: FinParams, q: SimQuantities, locked: boolean): string {
  const count = p.pieces === 1 ? 'tek parça' : `${p.pieces} parça`;
  const head = `${capital(NAMES[p.material])}, toplam ${say(q, 'length')}, ${count}, h = ${say(q, 'h')}`;
  if (locked) return `${head}.`;
  return `${head}: atılan ısı ${say(q, 'heat')}, uç ${say(q, 'tip')}, verim ${say(q, 'efficiency')}, sönme boyu ${say(q, 'decay')}.`;
}
