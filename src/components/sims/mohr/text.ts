import { formatById } from '@/lib/sim/display';
import { mohrSim, sigmaText, tauText } from '@/lib/sim/mohr.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneTexts } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
const text = (q: SimQuantities, id: string): string => formatById(mohrSim, q, id);

/** Kilitliyken tabloda gizlenen değerin yerine */
export const HIDDEN = '—';
export const UNDEFINED_ANGLE = 'tanımsız (daire bir nokta)';

const load = (q: SimQuantities): string =>
  `x yüzünde ${sigmaText(q.sx as number)}, y yüzünde ${sigmaText(q.sy as number)}, ${tauText(q.txy as number)}`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return 'Döndürülmemiş kare bir gerilme elemanı ve yanında boş bir gerilme düzlemi. Daire tahminden sonra çizilir.';
  return (
    `Gerilme elemanı ve Mohr dairesi. Yük: ${load(q)}. Eleman saat yönünün tersine ${text(q, 'theta')} dönük; ` +
    `x′ yüzünü gösteren nokta dairede aynı yöne ${text(q, 'twoTheta')} dönmüş. Değerler tabloda.`
  );
}

export function summaryText(q: SimQuantities): string {
  const faces = `x′ yüzünde normal gerilme ${text(q, 'sigmaN')}, kayma ${text(q, 'tau')}`;
  if (q.isPoint) return `${faces}. Daire bir noktadır: her düzlemde aynı normal gerilme var, kayma yok.`;
  return `${faces}. Dairenin merkezi ${text(q, 'center')}, yarıçapı ${text(q, 'radius')}; asal gerilmeler ${text(q, 's1')} ve ${text(q, 's2')}.`;
}

export interface ReadoutRow {
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const rows: ReadoutRow[] = [
    { label: 'x′ yüzünde normal gerilme', symbol: 'σ_{x′}', value: text(q, 'sigmaN') },
    { label: 'x′ yüzünde kayma', symbol: 'τ_{x′y′}', value: text(q, 'tau') },
    { label: 'Ortalama gerilme (merkez)', symbol: 'C', value: text(q, 'center') },
    { label: 'En büyük kayma (yarıçap)', symbol: 'R', value: text(q, 'radius') },
    { label: 'Büyük asal gerilme', symbol: 'σ₁', value: text(q, 's1') },
    { label: 'Küçük asal gerilme', symbol: 'σ₂', value: text(q, 's2') },
    { label: 'σ₁ düzleminin açısı', symbol: 'θ_p', value: q.isPoint ? UNDEFINED_ANGLE : text(q, 'thetaP') },
  ];
  return locked ? rows.map((row) => ({ ...row, value: HIDDEN })) : rows;
}

/** Tuvale yazılan değerler: tablonun metniyle aynı. */
export function sceneTexts(q: SimQuantities): SceneTexts {
  return {
    theta: `θ = ${text(q, 'theta')}`,
    sigma: `σ_{x′} = ${text(q, 'sigmaN')}`,
    tau: `τ_{x′y′} = ${text(q, 'tau')}`,
    twoTheta: `2θ = ${text(q, 'twoTheta')}`,
    applied: `σ_x = ${text(q, 'sx')}`,
  };
}
