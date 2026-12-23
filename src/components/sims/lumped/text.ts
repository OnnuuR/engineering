import { formatById } from '@/lib/sim/display';
import { formatNumber } from '@/lib/format';
import { AMBIENT, SPHERES, START, lumpedSim, type LumpedParams, type Medium } from '@/lib/sim/lumped.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { RING_STEP, sectionsOf, type Section } from './geometry';

/** Görünümün metinleri (saf). Kapı kilitliyken modelin hiçbir sonucu yazılmaz; yalnızca verilen değerler açıktır. */
export const HIDDEN = '—';
const DEGREE = '\u202f°C';

const say = (q: SimQuantities, id: string): string => formatById(lumpedSim, q, id);
/** Birimi satır ya da sütun başlığında duran sayı */
const bare = (q: SimQuantities, id: string): string => say(q, id).split(/\s/)[0]!;

const MEDIUM_NAMES: Readonly<Record<Medium, string>> = { hava: 'durgun hava', uflenen: 'üflenen hava', su: 'akan su' };
const IN_MEDIUM: Readonly<Record<Medium, string>> = { hava: 'Durgun havada', uflenen: 'Üflenen havada', su: 'Akan suda' };

/** Saatin birimi ortamla değişir: havada dakika, suda saniye. */
export const elapsed = (p: LumpedParams, q: SimQuantities): string => say(q, p.medium === 'su' ? 'seconds' : 'minutes');
const constant = (p: LumpedParams, q: SimQuantities): string => say(q, p.medium === 'su' ? 'tauSec' : 'tauMin');

export interface Column {
  id: string;
  name: string;
  /** Kesitin üstündeki ve altındaki değerler; tablodaki sayılarla aynıdır */
  center: string;
  surface: string;
  biot: string;
}

/** Tuvalin durumu; kilitliyken küreler başlangıçtaki hâlleriyle, halkasız ve değersiz çizilir. */
export interface SceneState {
  medium: Medium;
  sections: Section[];
  names: string[];
  /** `null`: kapı kilitli */
  values: { elapsed: string; constant: string; columns: Column[] } | null;
  /** Kilitliyken saatin yerinde duran iki yazı: soruda verilenler */
  given: { start: string; ambient: string };
  setting: string;
}

export function sceneState(p: LumpedParams, q: SimQuantities, locked: boolean): SceneState {
  return {
    medium: p.medium,
    sections: sectionsOf(locked ? { ...p, time: 0 } : p),
    names: SPHERES.map(({ name }) => name.toLocaleLowerCase('tr')),
    values: locked
      ? null
      : {
          elapsed: elapsed(p, q),
          constant: constant(p, q),
          columns: SPHERES.map(({ id, name }) => ({ id, name, center: say(q, `${id}Center`), surface: say(q, `${id}Surface`), biot: say(q, `${id}Bi`) })),
        },
    given: { start: `başta ${START}${DEGREE}`, ambient: `ortam ${AMBIENT}${DEGREE}` },
    setting: `${MEDIUM_NAMES[p.medium]}, çap ${say(q, 'd')}`,
  };
}

export interface ReadoutRow {
  id: 'k' | 'biot' | 'center' | 'surface' | 'half';
  label: string;
  cells: string[];
}

/**
 * Okuma tablosu: üç küre üç sütun; birimler satır başlığındadır ve ortamla değişmez. Yarıya inme süresi bu yüzden suda da
 * dakikadır: saniyeye dönseydi, hızlanan çelik 28,0'dan 31'e yavaşlamış görünürdü.
 */
export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: ReadoutRow['id'], label: string, cell: (sphere: string) => string): ReadoutRow => ({
    id, label, cells: SPHERES.map((sphere) => (locked ? HIDDEN : cell(sphere.id))),
  });
  return [
    { id: 'k', label: 'k (W/(m·K))', cells: SPHERES.map(({ k }) => formatNumber(k, 1, true)) },
    row('biot', 'Bi', (id) => say(q, `${id}Bi`)),
    row('center', 'Merkez (°C)', (id) => bare(q, `${id}Center`)),
    row('surface', 'Yüzey (°C)', (id) => bare(q, `${id}Surface`)),
    row('half', 'Merkezin ortamla farkı yarıya iner (dk)', (id) => bare(q, `${id}HalfMin`)),
  ];
}

export function stageLabel(p: LumpedParams, q: SimQuantities, locked: boolean): string {
  const head = `Yan yana üç küre kesiti: bakır, paslanmaz çelik ve patates. Çapları ${say(q, 'd')}`;
  if (locked) return `${head}, başta hepsi ${START}${DEGREE}. Okumalar tahminden sonra görünür.`;
  const [cu, ss, po] = sectionsOf(p).map(({ rings }) => rings.length);
  return (
    `${head}. ${IN_MEDIUM[p.medium]} ${elapsed(p, q)} geçti. Halka sayısı bakırda ${cu}, çelikte ${ss}, patateste ${po}; ` +
    `her halka, merkezden dışarı ${RING_STEP}${DEGREE}'lik bir düşüştür. Değerler tabloda.`
  );
}

export function summaryText(p: LumpedParams, q: SimQuantities, locked: boolean): string {
  const head = `${IN_MEDIUM[p.medium]} çapı ${say(q, 'd')} olan küreler, ${elapsed(p, q)} sonra`;
  if (locked) return `${head}.`;
  const [cu, ss, po] = sectionsOf(p).map(({ rings }) => rings.length);
  return (
    `${head}: merkez sıcaklığı bakırda ${say(q, 'cuCenter')}, çelikte ${say(q, 'ssCenter')}, patateste ${say(q, 'poCenter')}. ` +
    `Halka sayısı bakırda ${cu}, çelikte ${ss}, patateste ${po}.`
  );
}
