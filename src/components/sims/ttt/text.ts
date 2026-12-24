import { formatNumber, joinValue } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { finalTemp, structureOf, tttSim, type TttParams } from '@/lib/sim/ttt.sim';
import { FINISH_RATIO, MARTENSITE_START, productAt, startTime } from '@/lib/physics/ttt';
import { ROOM_T } from '@/lib/physics/ironcarbon';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState, Tone } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(tttSim, q, id);

/** Saniyeden saate uzanan başlama süreleri okunur birimle yazılır. */
export function durationText(seconds: number): string {
  if (seconds < 9.95) return joinValue({ value: formatNumber(seconds, 1), unit: 's' });
  if (seconds < 999.5) return joinValue({ value: formatNumber(seconds, 0), unit: 's' });
  if (seconds < 119.5 * 60) return joinValue({ value: formatNumber(seconds / 60, 0), unit: 'dk' });
  return joinValue({ value: formatNumber(seconds / 3600, 0), unit: 'saat' });
}

/** Payı tabloda sıfır yazılmayan yapılar; adları tabloda, tuvalde ve özette aynıdır. */
function partsOf(q: SimQuantities): Array<{ tone: Tone; text: string }> {
  const all = [['pearlite', 'product', 'perlit'], ['bainite', 'product', 'beynit'], ['martensite', 'martensite', 'martenzit'], ['austenite', 'austenite', 'kalan östenit']] as const;
  return all.filter(([id]) => (q[id] as number) >= 0.05).map(([id, tone, name]) => ({ tone, text: `${name} ${say(q, id)}` }));
}

/** Bekleme, eğrilere göre nerede bitti? */
function holdText(p: TttParams): string {
  if (p.temp < MARTENSITE_START) return 'martenzitin başladığı çizginin altında bekler; martenzitin payı beklerken değişmez';
  const ratio = Number(p.hold) / startTime(p.temp);
  const product = `${productAt(p.temp)}e`;
  if (ratio < 1) return 'başlama eğrisine varmaz, östenit kalır';
  return ratio < FINISH_RATIO ? `başlama eğrisini geçer, bir bölümü ${product} döner` : `bitiş eğrisini de geçer, neredeyse bütünüyle ${product} döner`;
}

export function stageLabel(p: TttParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Logaritmik süre ve sıcaklık eksenleri, altında boş bir mikroyapı çerçevesi. Eğriler, parçanın yolu ve taneler tahminden sonra çizilir.';
  // Soğuk banyoda martenzitin bir bölümü önceden oluşmuştur: 80 °C ve altında, kalan östenitin yarısından azı döner.
  const change = p.temp < MARTENSITE_START
    ? 'kalan östenitin bir bölümü daha martenzite döner'
    // Tabloda %0,0 yazılan östenit suda bir şey değiştirmez.
    : 1 - structureOf(p).transformed < 0.0005 ? 'yapı değişmez' : 'kalan östenitin çoğu martenzite döner';
  const water = !p.quench
    ? 'Parça hâlâ banyoda.'
    : p.temp <= ROOM_T
      ? 'Banyo zaten suyun sıcaklığında.'
      : `Sonra ${say(q, 'final')}'lik suya iner; ${change}.`;
  return (
    'TTT diyagramı: C biçimli başlama eğrisi, sağı dolu, burnu sola bakan bir yüz gibi; altında, martenzitin başladığı yatay çizgi. ' +
    `Parça ${say(q, 'temp')}'lik banyoya bir anda iner, ${say(q, 'time')} bekler: ${holdText(p)}. ${water} Mikroyapı şemasında paylar alanla gösterilir; değerler tabloda.`
  );
}

export function summaryText(q: SimQuantities, quench: boolean, locked: boolean): string {
  const given = `Banyo ${say(q, 'temp')}, ${say(q, 'time')}, sonra su ${quench ? 'var' : 'yok'}`;
  return locked ? `${given}.` : `${given}: ${partsOf(q).map(({ text }) => text).join(', ')}.`;
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(p: TttParams, q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol = '', value = say(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  const start = p.temp < MARTENSITE_START ? 'hemen, martenzit' : `${durationText(q.start as number)} sonra, ${productAt(p.temp)}`;
  return [
    row('start', 'Bu banyoda dönüşüm başlar', '', start),
    row('pearlite', 'Perlit'),
    row('bainite', 'Beynit'),
    row('martensite', 'Martenzit', 'W_M'),
    row('austenite', 'Kalan östenit'),
    row('final', 'Parçanın son sıcaklığı', 'T_son'),
  ];
}

/** Tuvalin durumu; yazılan paylar tablonun metniyle aynıdır. */
export function sceneState(p: TttParams, q: SimQuantities, locked: boolean): SceneState {
  if (locked) return null;
  return { treatment: { temp: p.temp, time: Number(p.hold), final: finalTemp(p) }, structure: structureOf(p), parts: partsOf(q) };
}
