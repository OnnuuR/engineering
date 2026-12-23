import { CURVES, pullTo, type MaterialId } from '@/lib/physics/tensile';
import { tensileText as say, type TensileParams } from '@/lib/sim/tensile.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo, uyarı ve tuval yazıları. */
export const HIDDEN = '—';

const MATERIAL_TEXT: Readonly<Record<MaterialId, string>> = {
  aluminium: 'alüminyum',
  steel: 'çelik',
  strong: 'yüksek dayanımlı çelik',
};
const VIEW_TEXT = { near: 'Akma yakını', whole: 'Bütün eğri' } as const;

/** Çubuğun durumu, tek sözle: tabloda, tuvalde ve özette aynıdır. */
function statusOf(p: TensileParams, q: SimQuantities): string {
  if (q.broken) return 'koptu';
  if (p.release === 100 || p.pull === 0) return 'yük yok';
  if (p.release > 0 || !q.yielded) return 'elastik';
  return q.necked ? 'boyun veriyor' : 'akıyor';
}

const deed = (p: TensileParams, q: SimQuantities): string =>
  `${MATERIAL_TEXT[p.material]} çubuk ${say(q, 'pull')} uzamaya çekildi${p.release > 0 && !q.broken ? `, yükün %${p.release} kadarı bırakıldı` : ''}`;

export function stageLabel(p: TensileParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Gerilme-şekil değiştirme grafiği: çubuk akma noktasının ötesine çekilmiş, yük üstünde. Altta çubuğun ucu. Yük bırakılınca izlenen yol tahminden sonra çizilir.';
  const where = q.broken
    ? 'Eğri kopma noktasında bitiyor'
    : p.release === 0
      ? 'Nokta eğrinin üstünde'
      : q.yielded
        ? 'Nokta, ilk rampaya paralel bir yoldan iniyor'
        : 'Nokta ilk rampadan geri iniyor';
  const below =
    p.view === 'near'
      ? 'Alttaki çubuğun ucu noktanın tam altında'
      : q.broken
        ? 'Alttaki çubuk ortasından kopuk'
        : q.necked
          ? 'Alttaki çubuğun ortası incelmiş'
          : 'Alttaki çubuk boydan boya aynı kalınlıkta';
  return `${VIEW_TEXT[p.view]}: ${deed(p, q)}. ${where}. ${below}. Değerler tabloda.`;
}

export function summaryText(p: TensileParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Çubuk yük altında; değerler tahminden sonra yazılır.';
  const head = `${VIEW_TEXT[p.view]}: ${deed(p, q)}. Durum: ${statusOf(p, q)}.`;
  if (q.broken) return `${head} Üstünde yük yok, kalıcı uzama ${say(q, 'permanent')}.`;
  const thin = q.necked ? ` En ince kesitte gerçek gerilme ${say(q, 'trueStress')}.` : '';
  return `${head} Gerilme ${say(q, 'stress')}, uzama ${say(q, 'strain')}, kalıcı uzama ${say(q, 'permanent')}.${thin}`;
}

export function warning(q: SimQuantities, locked: boolean): string | null {
  if (locked || !q.broken) return null;
  return 'Çubuk boyundan koptu, üstünde yük kalmadı. Çekmeyi azaltırsan yeni bir çubukla başlarsın.';
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(p: TensileParams, q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value = say(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  return [
    row('status', 'Çubuğun durumu', '', statusOf(p, q)),
    row('stress', 'Gerilme', 'σ'),
    row('strain', 'Birim uzama', 'ε'),
    row('elastic', 'Elastik pay', 'σ/E'),
    row('permanent', 'Kalıcı uzama', ''),
    row('yield', 'Akma dayanımı', 'σ_akma'),
    row('reyield', 'Yeniden çekilirse akma', ''),
    row('ultimate', 'Çekme dayanımı', 'σ_ç'),
    row('trueStress', 'En ince kesitte gerçek gerilme', ''),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: TensileParams, q: SimQuantities, locked: boolean): SceneState {
  const curve = CURVES[p.material];
  const { fracture } = curve;
  const broken = q.broken === true;
  // Kopan çubuk, koptuğu andaki biçimiyle çizilir.
  const strain = broken ? fracture.strain : p.pull / 100;
  const { stress, body, neck } = pullTo(curve, strain)!;
  return {
    view: p.view,
    curve,
    top: [100 * strain, stress],
    now: broken ? null : [q.strain as number, q.stress as number],
    permanent: q.permanent as number,
    released: !locked && !broken && p.release > 0 && q.yielded === true,
    necked: q.necked as boolean,
    shape: { body, neck, strain: (q.strain as number) / 100 },
    texts: locked
      ? null
      : {
          status: statusOf(p, q),
          stress: say(q, 'stress'),
          yield: `akma ${say(q, 'yield')}`,
          reyield: `yeni akma ${say(q, 'reyield')}`,
          permanent: `kalıcı ${say(q, 'permanent')}`,
          elastic: `elastik ${say(q, 'elastic')}`,
          ultimate: `çekme dayanımı ${say(q, 'ultimate')}`,
          trueStress: `gerçek gerilme ${say(q, 'trueStress')}`,
        },
  };
}
