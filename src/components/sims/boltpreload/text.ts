import { PROOF_LOAD } from '@/lib/physics/boltpreload';
import { formatNumber } from '@/lib/format';
import { boltpreloadSim, type BoltParams } from '@/lib/sim/boltpreload.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';

/** Görünümün metinleri (saf). Kapı kilitliyken modelin hiçbir sonucu yazılmaz; yalnızca kontrollerin değerleri açıktır. */
const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(boltpreloadSim, q, id);
const LIMIT_TEXT = `${formatNumber(PROOF_LOAD, 1)}\u202fkN`;

/** Kısa tutulur: 1024x768'de açıklama çizimle birlikte ekrana sığmazsa çizim yapışmaz, klavyeyle gezerken örtülür. */
export const LEGEND = [
  { swatch: 'bolt', text: 'Cıvatadaki çekme F_c' },
  { swatch: 'clamp', text: 'Parçalardaki basma F_p: yastık (kesikli: dış yükten önce)' },
  { swatch: 'load', text: 'Dış yük P: ön yükün solu basmayı azaltır, sağı cıvataya eklenir' },
  { swatch: 'limit', text: `Kalıcı uzama sınırı: ${LIMIT_TEXT} (M12, 8.8 kalite)` },
  { swatch: 'light', text: 'Işık: parçalar ayrıldı' },
] as const;
/** Lejantın renksiz son satırı */
export const EXAGGERATED = 'Esneme abartılı çizilir';

/** Parçaların durumu, tek sözle: tabloda ve özette aynıdır. */
function statusOf(q: SimQuantities): string {
  if (q.open) return 'ayrıldı';
  if ((q.clamp as number) > 0) return 'sıkılı';
  return (q.load as number) > 0 ? 'ayrılmak üzere' : 'sıkılmamış';
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value = say(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  return [
    row('status', 'Parçalar', '', statusOf(q)),
    row('bolt', 'Cıvatadaki çekme', 'F_c'),
    row('clamp', 'Parçalardaki basma', 'F_p'),
    row('added', 'Cıvataya eklenen çekme', ''),
    row('relief', 'Basmadaki azalma', ''),
    // Pay ayrılmadan öncesinindir: ayrılınca dış yükün tamamı cıvatadadır, eklenen çekme Φ·P değildir. Nedenini uyarı yazar.
    row('share', 'Cıvatanın yük payı', 'Φ', q.open ? HIDDEN : undefined),
    row('separation', 'Parçaları ayıran dış yük', ''),
  ];
}

/** Tuvaldeki yazılar; sayılar tablodakilerin aynısıdır. Kilitliyken yalnızca ön yük çizgisinin adı durur. */
export interface Texts {
  preload: string;
  bolt: string;
  clamp: string;
  load: string;
  axis: string;
}
export const sceneTexts = (q: SimQuantities, locked: boolean): Texts => ({
  preload: 'ön yük',
  bolt: locked ? '' : `cıvatada ${say(q, 'bolt')}`,
  clamp: locked ? '' : `parçalarda ${say(q, 'clamp')}`,
  load: locked || q.load === 0 ? '' : `P ${say(q, 'load')}`,
  axis: `kuvvet; iki çizik arası 10\u202fkN`,
});

const jointText = (p: BoltParams, q: SimQuantities): string =>
  `Ön yük ${say(q, 'preload')}, dış yük ${say(q, 'load')}, ${p.ratio === 1 ? 'parçalar ile cıvata eşit rijitlikte' : `parçalar cıvatadan ${p.ratio} kat rijit`}`;

/** Kuvvetlerin durumu, tam cümleyle */
function forcesText(q: SimQuantities): string {
  const pull = say(q, 'bolt');
  if (q.open) return `Parçalar ayrıldı: basma yok, dış yükün tamamı cıvatada, çekme ${pull}.`;
  if (q.clamp === 0) {
    return q.load === 0 ? 'Cıvata sıkılmamış: çekme de basma da yok.' : `Parçalar ayrılmak üzere: basma sıfırlandı, cıvatadaki çekme ${pull}.`;
  }
  const forces = `Cıvatadaki çekme ${pull}, parçalardaki basma ${say(q, 'clamp')}`;
  if (q.load === 0) return `${forces}: dış yük yokken ikisi de ön yük kadar.`;
  return `${forces}. Dış yük çekmeye ${say(q, 'added')} ekledi, basmayı ${say(q, 'relief')} azalttı.`;
}

export function warning(q: SimQuantities, locked: boolean): { tone: 'warn' | 'bad'; text: string } | null {
  if (locked) return null;
  if (q.open) return { tone: 'warn', text: 'Parçalar ayrıldı: arada boşluk var, dış yükün tamamını cıvata taşıyor.' };
  if (q.yields) return { tone: 'bad', text: `Cıvatadaki çekme kalıcı uzama sınırını (${LIMIT_TEXT}) aştı: cıvata uzamış kalır, ön yükün bir bölümü kaybolur. Buradaki sayılar elastik hesabındır.` };
  return null;
}

export function stageLabel(p: BoltParams, q: SimQuantities, locked: boolean): string {
  const head = `İki parçayı sıkan bir cıvatanın kesiti ve altında kuvvet çubukları. ${jointText(p, q)}.`;
  if (locked) return `${head} Kuvvetler tahminden sonra çizilir.`;
  const light = q.open ? ' Parçaların arasından ışık sızıyor.' : '';
  const limit = q.yields ? ' Cıvata kalıcı uzama sınırını aştı.' : '';
  return `${head} ${forcesText(q)}${light}${limit} Değerler tabloda.`;
}

export function summaryText(p: BoltParams, q: SimQuantities, locked: boolean): string {
  const head = `${jointText(p, q)}.`;
  return locked ? head : `${head} ${forcesText(q)}${q.yields ? ' Cıvata kalıcı uzama sınırını aştı.' : ''}`;
}
