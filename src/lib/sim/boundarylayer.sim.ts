import { PLATE_LENGTH, pressureRise, reynolds, separationPoint, thickness, type LayerKind, type PlateFlow } from '@/lib/physics/boundarylayer';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Aynı havada, aynı basınç yokuşunda iki levha: birinde sınır tabaka laminer, öbüründe ön kenardaki zımpara şeridi onu
 * baştan türbülanslı yapar (`physics/boundarylayer.ts`). Öğrenci yokuşun dikliğini (`k`) ve hızı (`v`) değiştirir.
 * Levhanın sonunda Re en çok 467 000'dir: pürüzsüz levhada tabaka laminer kalabilir.
 */
const RANGES: Readonly<Record<'k' | 'v', NumberRange>> = {
  k: { min: 0, max: 60, step: 1 },
  v: { min: 4, max: 7, step: 0.5 },
};

export interface BoundarylayerParams {
  /** Dış hızın levhanın sonuna dek azalan payı [%] */
  k: number;
  /** Serbest akım hızı [m/s] */
  v: number;
}
const DEFAULTS: BoundarylayerParams = { k: 0, v: 7 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa ve adıma oturtur. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseBoundarylayerParams(params: SimParams): BoundarylayerParams {
  const { k = DEFAULTS.k, v = DEFAULTS.v } = params;
  if (!isFiniteNumber(k) || k < 0 || k >= 100) throw new TypeError(`boundarylayer: "k" geçersiz (gelen: ${JSON.stringify(k)})`);
  if (!isFiniteNumber(v) || v <= 0) throw new TypeError(`boundarylayer: "v" geçersiz (gelen: ${JSON.stringify(v)})`);
  return { k, v };
}

export const flowOf = ({ k, v }: BoundarylayerParams): PlateFlow => ({ speed: v, slope: k / 100 });

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

/** Bir tabakanın okumaları. Levhada ayrılmayan tabaka levhanın sonuna dek tırmanır; ayrılma noktası yoktur (sonsuz). */
function readings(kind: LayerKind, flow: PlateFlow) {
  const at = separationPoint(kind, flow);
  const separates = at <= PLATE_LENGTH;
  const reached = Math.min(at, PLATE_LENGTH);
  return {
    at: separates ? at : Infinity,
    climb: pressureRise(flow, reached),
    loss: (100 * flow.slope * reached) / PLATE_LENGTH,
    thick: thickness(kind, flow.speed, PLATE_LENGTH) * 1000,
    separates,
  };
}

export const boundarylayerSim: SimDefinition = {
  key: 'boundarylayer',
  params: [
    // Yokuşun kendisi (Pa/m) V² ile de büyür; kaydırıcı onun hıza göre dikliğidir. İpucu ikisini ayırır.
    { id: 'k', kind: 'number', label: 'Basınç yokuşu', symbol: 'k', unit: '%', digits: 0, hint: 'Yokuşun, akışın hızına göre dikliği: dış hız levhanın sonuna dek bu kadar azalır.' },
    { id: 'v', kind: 'number', label: 'Serbest akım hızı', symbol: 'V', unit: 'm/s', digits: 1 },
  ],
  quantities: {
    k: number('Basınç yokuşu', 'k', '%', 0),
    v: number('Serbest akım hızı', 'V', 'm/s', 1),
    xLam: number('Laminer tabakanın ayrılma noktası', 'x_a', 'm', 2),
    xTurb: number('Türbülanslı tabakanın ayrılma noktası', 'x_a', 'm', 2),
    /** Ayrılana, ayrılmıyorsa levhanın sonuna dek */
    climbLam: number('Laminer tabakanın tırmandığı basınç', '', 'Pa', 1),
    climbTurb: number('Türbülanslı tabakanın tırmandığı basınç', '', 'Pa', 0),
    lossLam: number('Dış hızın laminer ayrılmaya dek azalan payı', '', '%', 0),
    lossTurb: number('Dış hızın türbülanslı ayrılmaya dek azalan payı', '', '%', 0),
    rise: number('Levhanın sonunda basınç artışı', '', 'Pa', 1),
    /** Levhanın sonunda, bine yuvarlanmış */
    re: { kind: 'number', label: 'Levhanın sonunda Reynolds sayısı', symbol: 'Re', digits: 0 },
    /** Levhanın sonunda, basınç sabitken */
    thickLam: number('Laminer tabakanın kalınlığı, basınç sabitken', '', 'mm', 0),
    thickTurb: number('Türbülanslı tabakanın kalınlığı, basınç sabitken', '', 'mm', 0),
    lamSeparates: flag('Laminer tabaka levhada ayrılıyor'),
    turbSeparates: flag('Türbülanslı tabaka levhada ayrılıyor'),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'k' || id === 'v') return RANGES[id];
    throw new Error(`boundarylayer: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: 'k' | 'v'): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { k: pick('k'), v: pick('v') };
  },
  solve(params): SimQuantities {
    const p = parseBoundarylayerParams(params);
    const flow = flowOf(p);
    const [lam, turb] = [readings('laminar', flow), readings('turbulent', flow)];
    return {
      k: p.k,
      v: p.v,
      xLam: lam.at,
      xTurb: turb.at,
      climbLam: lam.climb,
      climbTurb: turb.climb,
      lossLam: lam.loss,
      lossTurb: turb.loss,
      rise: pressureRise(flow, PLATE_LENGTH),
      re: Math.round(reynolds(p.v, PLATE_LENGTH) / 1000) * 1000,
      thickLam: lam.thick,
      thickTurb: turb.thick,
      lamSeparates: lam.separates,
      turbSeparates: turb.separates,
    };
  },
};
