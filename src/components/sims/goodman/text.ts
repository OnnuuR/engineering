import { PARTS, goodmanSim, type GoodmanParams } from '@/lib/sim/goodman.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo, uyarı ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(goodmanSim, q, id);

/** Hüküm, tek sözle: tabloda ve özette aynıdır. */
const verdict = (q: SimQuantities): string => (q.yields ? 'ilk çevrimde akar' : q.fatigues ? 'yorulur' : 'sonsuz ömür');

/** Kapının karşılaştırması ekranda mı? Yalnızca B'nin genliğinde ve açılıştaki dayanma sınırında: gösteri boyunca. */
const isCompared = (q: SimQuantities): boolean => q.amplitude === PARTS.B.amplitude && q.endurance === goodmanSim.defaults().endurance;

const place = (q: SimQuantities): string => `Figür ${say(q, 'mean')} ortalamada duruyor ve ${say(q, 'amplitude')} zıplıyor`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return 'Üstte gidip gelen gerilmenin dalgası, altta boş bir çatı katı ve zeminde zıplayan bir figür. Tavan tahminden sonra çizilir.';
  const head = q.fatigues ? 'başı tavanı deliyor' : 'başı tavanı delmiyor';
  const first = (q.yieldSafety as number) < (q.fatigueSafety as number) ? 'akma duvarına' : 'tavana';
  const ghost = isCompared(q) ? ` Soluk figür sorudaki A parçası: sıfır ortalamada ${PARTS.A.amplitude}\u202fMPa zıplıyor.` : '';
  return `Üstte gerilmenin dalgası, altta sağa doğru alçalan bir çatı katı. ${place(q)}; ${head}. Köşeden başına giden ışın önce ${first} çarpıyor.${ghost} Değerler tabloda.`;
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  if (locked) return `${place(q)}.`;
  return (
    `${place(q)}. Dayanma sınırı ${say(q, 'endurance')}, bu ortalamada tavan ${say(q, 'ceiling')}. ` +
    `Yorulma emniyeti ${say(q, 'fatigueSafety')}, akma emniyeti ${say(q, 'yieldSafety')}. Sonuç: ${verdict(q)}.`
  );
}

/** Tavan delinince ya da duvar aşılınca; kilitliyken yazılmaz. */
export function warning(q: SimQuantities, locked: boolean): string | null {
  if (locked || !(q.yields || q.fatigues)) return null;
  if (!q.yields) return `Figür tavanı deldi: parça yorulur. En büyük gerilme ${say(q, 'peak')} akma dayanımını aşmıyor, ama bu yetmez.`;
  const first = `İlk çevrimde akar: en büyük gerilme ${say(q, 'peak')}, akma dayanımı ${say(q, 'yield')}.`;
  return `${first} ${q.fatigues ? 'Figür tavanı da deldi.' : `Yorulma emniyeti ${say(q, 'fatigueSafety')} olsa da parça güvenli değil.`}`;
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
    row('verdict', 'Sonuç', '', verdict(q)),
    row('peak', 'En büyük gerilme', 'σ_m + σ_a'),
    row('trough', 'En küçük gerilme', 'σ_m − σ_a'),
    row('ceiling', 'Bu ortalamada tavan', ''),
    row('fatigueSafety', 'Yorulma emniyeti', 'S_yorulma'),
    row('yieldSafety', 'Akma emniyeti', 'S_akma'),
    row('safety', 'Geçerli emniyet, küçük olan', 'S'),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(params: GoodmanParams, q: SimQuantities, locked: boolean): SceneState {
  const compared = !locked && isCompared(q);
  return {
    params,
    safety: { fatigue: q.fatigueSafety as number, yield: q.yieldSafety as number },
    fatigues: q.fatigues as boolean,
    yields: q.yields as boolean,
    ghost: compared,
    isB: compared && q.mean === PARTS.B.mean,
    texts: locked
      ? null
      : {
          mean: `ortalama ${say(q, 'mean')}`,
          amplitude: `genlik ${say(q, 'amplitude')}`,
          endurance: say(q, 'endurance').split('\u202f')[0]!,
          ceiling: say(q, 'ceiling'),
          fatigue: say(q, 'fatigueSafety'),
          yield: say(q, 'yieldSafety'),
        },
  };
}
