import type { EndsId, MaterialId, SectionId } from '@/lib/physics/buckling';
import { bucklingText, type BucklingParams } from '@/lib/sim/buckling.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, uyarı, tablo ve tuval yazıları. */
export const HIDDEN = '—';

const ENDS_TEXT: Readonly<Record<EndsId, string>> = {
  pinned: 'iki ucu mafsallı',
  cantilever: 'altı ankastre, üstü serbest',
  fixedPinned: 'altı ankastre, üstü mafsallı',
  fixed: 'iki ucu ankastre',
};
const SECTION_TEXT: Readonly<Record<SectionId, string>> = { round: 'yuvarlak çubuk', flat: 'yassı lama' };
const MATERIAL_TEXT: Readonly<Record<MaterialId, string>> = { strong: 'yüksek dayanımlı çelik', steel: 'çelik', aluminium: 'alüminyum' };

const describe = (p: BucklingParams, q: SimQuantities): string =>
  `${bucklingText(q, 'length')} boyunda, ${ENDS_TEXT[p.ends]} ${MATERIAL_TEXT[p.material]} ${SECTION_TEXT[p.section]}`;

const shape = (q: SimQuantities): string => {
  if (q.buckled) return 'Kolon burkulmuş, yana açılmış';
  if (q.crushed) return 'Kolon ezilmiş';
  if (q.stocky) return 'Kolon bodur, düz duruyor';
  return (q.growth as number) > 2 ? 'Kolon yana doğru yay gibi eğilmiş' : 'Kolon neredeyse düz';
};

export function stageLabel(p: BucklingParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Üstünden basılan, düz duran bir kolon; yanında yük göstergesi. Kritik yük tahminden sonra çizilir.';
  return `${describe(p, q)}, üstünde ${bucklingText(q, 'load')} yük. ${shape(q)}. Etkin boy ${bucklingText(q, 'effective')}. Değerler tabloda.`;
}

export function summaryText(p: BucklingParams, q: SimQuantities): string {
  const limits = q.stocky
    ? `Euler geçersiz: önce akma gelir, ezilme yükü ${bucklingText(q, 'crush')}`
    : `Kritik yük ${bucklingText(q, 'critical')}, ezilme yükü ${bucklingText(q, 'crush')}`;
  return `${describe(p, q)}, yük ${bucklingText(q, 'load')}. ${limits}. ${shape(q)}.`;
}

export interface Notice {
  tone: 'warn' | 'bad';
  text: string;
}

export function noticeOf(q: SimQuantities): Notice | null {
  if (q.buckled) {
    return { tone: 'bad', text: 'Burkuldu. Yük kritik yüke ulaştı. Model bundan sonraki sapmayı hesaplamaz; çizilen yay yalnızca bir işarettir.' };
  }
  if (!q.stocky) return null;
  const why = `Bodur kolon: λ = ${bucklingText(q, 'slenderness')}, sınır ${bucklingText(q, 'limit')}. Euler burada geçersiz, önce akma gelir.`;
  return q.crushed
    ? { tone: 'bad', text: `${why} Yük ezilme yükünü aştı: kolon ezildi.` }
    : { tone: 'warn', text: `${why} Bu yüzden kritik yük yazılmaz.` };
}

export interface ReadoutRow {
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (label: string, symbol: string, id: string): ReadoutRow => ({ label, symbol, value: locked ? HIDDEN : bucklingText(q, id) });
  return [
    row('Kritik yük', 'P_kr', 'critical'),
    row('Yükün kritik yüke oranı', 'P/P_kr', 'ratio'),
    row('Eğriliğin büyümesi', '', 'growth'),
    row('Narinlik oranı', 'λ', 'slenderness'),
    row('Euler için en küçük narinlik', 'λ_s', 'limit'),
    row('Kritik gerilme', 'σ_kr', 'criticalStress'),
    row('Ezilme yükü', 'A·σ_akma', 'crush'),
  ];
}

const statusText = (q: SimQuantities): string =>
  q.buckled ? 'burkuldu' : q.crushed ? 'ezildi' : q.stocky ? 'bodur: Euler geçersiz' : '';

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: BucklingParams, q: SimQuantities, locked: boolean): SceneState {
  return {
    length: p.length,
    ends: p.ends,
    section: p.section,
    load: p.load,
    ratio: q.ratio as number,
    critical: q.critical as number,
    crush: q.crush as number,
    stocky: q.stocky as boolean,
    buckled: q.buckled as boolean,
    crushed: q.crushed as boolean,
    locked,
    texts: {
      load: `P = ${bucklingText(q, 'load')}`,
      effective: bucklingText(q, 'effective'),
      critical: bucklingText(q, 'critical'),
      crush: bucklingText(q, 'crush'),
      status: statusText(q),
    },
  };
}
