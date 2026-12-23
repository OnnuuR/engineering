import { formatNumber, joinValue, tieUnits } from '@/lib/format';
import { G, P_ATM } from '@/lib/physics/constants';
import type { SuctionRegion } from '@/lib/physics/npsh';
import { npshText, pumpPlace, regionOf, type NpshParams } from '@/lib/sim/npsh.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './geometry';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken buhar basıncı, NPSH ve durum yazılmaz. Su pompaya varmadan kaynıyorsa
 * eldeki NPSH ile pay "—" olur; nedenini durum satırı söyler. Eksi bir mutlak basınç hiçbir yerde yazılmaz.
 */
const HIDDEN = '—';

const VERDICTS: Readonly<Record<SuctionRegion, string>> = {
  sound: 'Kavitasyon yok',
  cavitating: 'Çark gözünde kavitasyon',
  starved: 'Su pompaya varmadan kaynıyor',
};

/** Modelin sabit tuttukları; tablonun altında durur. */
export const CONSTANTS = tieUnits(
  `Depo açık ve deniz seviyesinde: hava basıncı ${formatNumber(P_ATM / 1000, 1)} kPa (${formatNumber(P_ATM / (1000 * G), 2)} m su). Yük kaybı ve gerekli NPSH debiyle değişir; burada debi tektir, ikisi de sabittir.`,
);

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

/** Satırlar formülün sırasındadır: farktan yükseklik ve kayıp çıkarılınca eldeki NPSH kalır. */
export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value = npshText(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  return [
    row('pv', 'Buhar basıncı (mutlak)', 'p_v', `${npshText(q, 'pv')} (${npshText(q, 'vaporHead')} su)`),
    row('limit', 'Hava ile buhar basıncının farkı', '(p_atm − p_v)/(ρg)'),
    row('z', 'Pompanın yüksekliği', 'z'),
    row('loss', 'Emme borusunda yük kaybı', 'hL'),
    row('npsha', 'Eldeki NPSH', 'NPSHa'),
    row('npshr', 'Gerekli NPSH', 'NPSHr'),
    row('margin', 'Pay', 'NPSHa − NPSHr'),
    row('region', 'Durum', '', VERDICTS[regionOf(q)]),
  ];
}

/** "(p_atm − p_v)" yazımındaki alt simgeler: tek sıradaki parçalar alt simgedir. */
export const symbolParts = (symbol: string): string[] => symbol.split(/_([a-z]+)/);

/** Tuvalin adı: tesisat, basınç çizgisi ve çizginin buhar basıncı düzeyine göre yeri */
export function stageLabel({ z }: NpshParams, q: SimQuantities, s: SceneState): string {
  const say = (id: string) => npshText(q, id);
  const head = (meters: number) => joinValue({ value: formatNumber(meters, 2), unit: 'm' });
  const setup = `Üstte açık bir depo, emme borusu ve pompa; altında suyun yolu boyunca mutlak basınç yükü. Su ${say('t')}, pompa ${pumpPlace(z)}.`;
  if (s.locked) return `${setup} Buhar basıncı düzeyi ve NPSH tahminden sonra çizilir.`;
  const start = `Basınç yükü depoda ${say('airHead')}`;
  if (s.region === 'starved') {
    return `${setup} ${start}; emme borusunda, pompaya varmadan buhar basıncı düzeyine (${say('vaporHead')}) iniyor. Su orada kaynıyor, pompaya buhar geliyor.`;
  }
  const inlet = `${start}, pompa girişinde ${head(s.inlet)}`;
  if (s.region === 'cavitating') {
    return `${setup} ${inlet}. Çark gözündeki vadi buhar basıncı düzeyinin (${say('vaporHead')}) altında kalıyor: kabarcıklar vadide doğuyor, basıncın yeniden yükseldiği yamaçta çöküp kanadı oyuyor.`;
  }
  return `${setup} ${inlet}, çark gözünde ${head(s.inlet - (q.npshr as number))}. Buhar basıncı düzeyi ${say('vaporHead')}: çizgi hiçbir yerde bunun altına inmiyor, su kaynamıyor.`;
}

export function summaryText({ z }: NpshParams, q: SimQuantities, locked: boolean): string {
  const say = (id: string) => npshText(q, id);
  const head = `Su ${say('t')}, pompa ${pumpPlace(z)}.`;
  if (locked) return head;
  const verdict = `${VERDICTS[regionOf(q)]}.`;
  if (q.starved === true) return `${head} Buhar basıncı ${say('pv')}. ${verdict}`;
  return `${head} Buhar basıncı ${say('pv')}, eldeki NPSH ${say('npsha')}, gerekli NPSH ${say('npshr')}, pay ${say('margin')}. ${verdict}`;
}

/** Tuvale yazılanlar; sayılar tablonunkilerdir. */
export function sceneTexts(q: SimQuantities): SceneState['texts'] {
  const say = (id: string) => npshText(q, id);
  const verdict = {
    sound: ['kavitasyon yok', `pay ${say('margin')}`],
    cavitating: ['çark gözünde', 'kavitasyon', `pay ${say('margin')}`],
    starved: ['su boruda', 'kaynıyor'],
  }[regionOf(q)];
  return {
    temperature: say('t'),
    z: say('z'),
    air: say('airHead'),
    vapor: say('vaporHead'),
    npsha: say('npsha'),
    npshr: say('npshr'),
    verdict,
  };
}
