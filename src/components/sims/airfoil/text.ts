import { formatNumber, joinValue } from '@/lib/format';
import type { ProfileId } from '@/lib/physics/airfoil';
import { airfoilSim } from '@/lib/sim/airfoil.sim';
import { alphaText } from '@/lib/sim/alpha-text';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';

/**
 * Görünümün metinleri (saf): tablo satırları, tuvale yazılan değerler, tuvalin ekran okuyucu adı ve
 * durulunca okunan özet. Hepsi aynı biçimlendirmeyi kullanır (`formatById`). Eksi değer çift
 * söylenmez: işaretsiz büyüklük ve yön sözcüğü ("259 N/m aşağı"). Kapı kilitliyken varış farkı
 * (kapının cevabı) ve eşit geçiş kuramının değeri hiçbirinde yazılmaz.
 */
const text = (q: SimQuantities, id: string): string => formatById(airfoilSim, q, id);

/** Kilitliyken tabloda gizlenen değerin yerine */
export const HIDDEN = '—';

const PROFILE_NAMES: Readonly<Record<ProfileId, string>> = {
  cambered: 'Kamburlu',
  symmetric: 'Simetrik',
  inverted: 'Sırtüstü',
};

const profileOf = (q: SimQuantities): ProfileId => (q.symmetric ? 'symmetric' : q.inverted ? 'inverted' : 'cambered');

/** Kuvvetin işaretsiz büyüklüğü [N/m], tablonun yuvarlamasıyla */
const magnitude = (v: number): string => joinValue({ value: formatNumber(Math.abs(v), 0), unit: 'N/m' });
/** Yuvarlanmış değer sıfırsa yön sözcüğü yazılmaz ("0 N/m"). */
const roundsToZero = (v: number): boolean => Math.abs(v) < 0.5;

/** "516 N/m yukarı", "259 N/m aşağı", "0 N/m" */
export function directed(v: number): string {
  return roundsToZero(v) ? magnitude(v) : `${magnitude(v)} ${v > 0 ? 'yukarı' : 'aşağı'}`;
}

/** Varış: "üstteki 11,5 ms önce", "alttaki 4,5 ms önce"; tablo değeri sıfırsa "ikisi aynı anda". */
export function gapLines(q: SimQuantities): string[] {
  const gap = q.gapMs as number;
  // Tablo bir ondalıkla yazar: 0,05 ms'den küçük fark "0,0 ms" olurdu.
  if (Math.abs(gap) < 0.05) return ['ikisi aynı anda'];
  return [gap > 0 ? 'üstteki' : 'alttaki', `${text(q, 'gapAbsMs')} önce`];
}

const gapWords = (q: SimQuantities): string => gapLines(q).join(' ');

export interface ReadoutRow {
  id: 'gap' | 'lift' | 'equalTransit' | 'cl' | 'tunnel';
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  return [
    { id: 'gap', label: 'Firar kenarına varış', symbol: '', value: locked ? HIDDEN : gapWords(q) },
    { id: 'lift', label: 'Taşıma (model)', symbol: 'L′', value: directed(q.lift as number) },
    { id: 'equalTransit', label: 'Eşit geçiş kuramının taşıması', symbol: '', value: locked ? HIDDEN : directed(q.liftEqualTransit as number) },
    // Simge görünümde alt simgeyle yazılır (c<sub>l</sub>).
    { id: 'cl', label: 'Taşıma katsayısı', symbol: 'c_l', value: text(q, 'cl') },
    { id: 'tunnel', label: 'Hava hızı, veter', symbol: '', value: `${text(q, 'speed')}, ${joinValue({ value: '1', unit: 'm' })}` },
  ];
}

export interface SceneTexts {
  /** "L′ 516 N/m": yön oktan okunur */
  liftText: string;
  /** "eşit geçiş kuramı: 17 N/m", aşağıysa "… 17 N/m aşağı" (oku yok) */
  etText: string;
  /** Ayracın yazısı satır satır ("üstteki", "11,5 ms önce") */
  gapLines: string[];
}

export function sceneTexts(q: SimQuantities): SceneTexts {
  const et = q.liftEqualTransit as number;
  return {
    liftText: `L′ ${magnitude(q.lift as number)}`,
    etText: `eşit geçiş kuramı: ${et < 0 && !roundsToZero(et) ? directed(et) : magnitude(et)}`,
    gapLines: gapLines(q),
  };
}

const SCENERY = 'Rüzgâr tünelinde bir kanat kesiti ve burnun önünde akışa dik bırakılmış bir duman çizgisi.';

/** Tuvalin ekran okuyucu adı. Kilitliyken sayı ve varış sırası söylemez. */
export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return `${SCENERY} Okumalar tahminden sonra görünür.`;
  const lift = q.lift as number;
  const arrow = roundsToZero(lift) ? 'Taşıma sıfır, ok yok.' : `Ok taşımayı gösterir, ${lift > 0 ? 'yukarı' : 'aşağı'}.`;
  return (
    `Rüzgâr tünelinde ${PROFILE_NAMES[profileOf(q)].toLocaleLowerCase('tr')} bir kanat kesiti, ${alphaText(q.alpha as number)}. ` +
    `Duman çizgisi kanatta ikiye bölünür; firar kenarına ${gapWords(q)} varır. ${arrow} Değerler tabloda.`
  );
}

/** Durulunca okunan özet: kanat, açı, taşıma ve (açıksa) varış. */
export function summaryText(q: SimQuantities, locked: boolean): string {
  const head = `${PROFILE_NAMES[profileOf(q)]} kanat, ${alphaText(q.alpha as number)}: taşıma ${directed(q.lift as number)}`;
  return locked ? `${head}.` : `${head}; firar kenarına ${gapWords(q)} varır.`;
}
