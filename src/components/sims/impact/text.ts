import { tieUnits } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { impactSim } from '@/lib/sim/impact.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { Texts } from './labels';

/** Görünümün metinleri (saf). Kapı kilitliyken çarpışmadan sonrası hiçbir yerde yazmaz, tablo boştur. */
const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(impactSim, q, id);

export function canvasTexts(q: SimQuantities, locked: boolean): Texts {
  return {
    before: { a: `A: ${say(q, 'vA')}`, b: `B: ${say(q, 'vB')}`, gap: `yaklaşma ${say(q, 'approach')}` },
    after: locked ? null : { a: `A: ${say(q, 'vA2')}`, b: `B: ${say(q, 'vB2')}`, gap: `ayrılma ${say(q, 'separation')}` },
    waiting: 'tahminden sonra çizilir',
    total: [`toplam momentum ${say(q, 'total')}`, `momentum ${say(q, 'total')}`],
  };
}

export const LEGEND = [
  { swatch: 'a', text: 'Vuran (A)' },
  { swatch: 'b', text: 'Vurulan (B)' },
  { swatch: 'centre', text: 'Ortak kütle merkezi ve toplam momentum' },
  { swatch: 'gap', text: 'Aralarındaki açıklık' },
] as const;
/** Lejantın renksiz son satırı: fotoğraf nasıl okunur. */
export const READING = tieUnits("Her satır bir flaş, yukarıdan aşağıya 1 ms arayla: çizgi ne kadar yatıksa cisim o kadar hızlı");

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  before: string;
  after: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (label: string, symbol: string, before: string, after: string): ReadoutRow => ({
    id: before,
    label,
    symbol,
    before: locked ? HIDDEN : say(q, before),
    after: locked ? HIDDEN : say(q, after),
  });
  return [
    row('Vuranın hızı', 'v_A, v_A′', 'vA', 'vA2'),
    row('Vurulanın hızı', 'v_B, v_B′', 'vB', 'vB2'),
    row('Yaklaşma ve ayrılma hızı', '', 'approach', 'separation'),
    row('Kütle merkezinin hızı', '', 'vCm', 'vCm'),
    row('Toplam momentum', '', 'total', 'total'),
    row('Kinetik enerji', '', 'energy', 'energy2'),
  ];
}

/** Tablonun altındaki satır: giden enerji ve bu kütlelerle gidebilecek en çok enerji. */
export const lossLine = (q: SimQuantities, locked: boolean): string =>
  locked
    ? 'Kinetik enerji kaybı tahminden sonra yazılır.'
    : tieUnits(`Kinetik enerji kaybı ${say(q, 'lost')}. Bu kütlelerle en çok ${say(q, 'spendable')} olabilir: e = 0 iken.`);

/** Bir cismin çarpışmadan sonraki hareketi, yönü sözle; tabloda sıfır yazan cisim duruyordur. */
function motion(q: SimQuantities, id: 'vA2' | 'vB2'): string {
  const value = q[id] as number;
  const speed = say({ ...q, [id]: Math.abs(value) }, id);
  if (speed === say({ ...q, [id]: 0 }, id)) return 'duruyor';
  return `${value > 0 ? 'sağa' : 'geri sekip sola'} ${speed} ile gidiyor`;
}

/** Hız farkı kalmadıysa ikisi birlikte gider; A ile B'nin hareketi o zaman tek cümledir. */
const aftermath = (q: SimQuantities): string =>
  say(q, 'separation') === say({ ...q, separation: 0 }, 'separation')
    ? `A ile B birlikte ${motion(q, 'vB2')}`
    : `A ${motion(q, 'vA2')}, B ${motion(q, 'vB2')}`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  const before =
    'Flaşlı fotoğraf: 1 ms arayla dokuz flaş, her biri kendi satırında. ' +
    `Çarpmadan önce ${say(q, 'mA')} kütleli vuran A sağa ${say(q, 'vA')} ile gidiyor, ${say(q, 'mB')} kütleli vurulan B duruyor.`;
  if (locked) return tieUnits(`${before} Çarpmadan sonrası tahminden sonra çizilir.`);
  return tieUnits(
    `${before} Çarpmadan sonra ${aftermath(q)}. ` +
      `Ortak kütle merkezinin çizgisi çarpmada kırılmıyor: hızı önce de sonra da ${say(q, 'vCm')}. Değerler tabloda.`,
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  if (locked) return 'Çarpışmadan sonrası tahminden sonra görünür.';
  return (
    `Esneklik katsayısı ${say(q, 'e')}, vuran ${say(q, 'mA')}, vurulan ${say(q, 'mB')}: çarpışmadan sonra ${aftermath(q)}. ` +
    `Kütle merkezinin hızı ${say(q, 'vCm')}, kinetik enerji kaybı ${say(q, 'lost')}.`
  );
}
