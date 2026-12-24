import { formatNumber, tieUnits } from '@/lib/format';
import { solveCycle } from '@/lib/physics/ottodiesel';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * İdeal Otto ve ideal Diesel çevrimi yan yana (`physics/ottodiesel.ts`): her birinin sıkıştırma oranı ayrı, aldıkları
 * ısı ortaktır. Otto 12'de kesilir: benzinli motorda daha yükseği vuruntu yapar, model vuruntuyu bilmez.
 */
const RANGES = {
  ro: { min: 6, max: 12, step: 1 },
  rd: { min: 10, max: 22, step: 1 },
  q: { min: 400, max: 1200, step: 100 },
} as const satisfies Record<string, NumberRange>;
type ParamId = keyof typeof RANGES;

/** Otto'nun ve Diesel'in sıkıştırma oranı; iki çevrimin de aldığı ısı [kJ/kg] */
export type OttoDieselParams = Record<ParamId, number>;

const DEFAULTS: OttoDieselParams = { ro: 10, rd: 16, q: 800 };
const IDS = Object.keys(RANGES) as ParamId[];
const KELVIN = 273.15;

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz; anlamsız değer hata verir. */
export function parseOttoDieselParams(params: SimParams): OttoDieselParams {
  const read = (id: ParamId): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`ottodiesel: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { ro: read('ro'), rd: read('rd'), q: read('q') };
}

/** Birimsiz büyüklükte `unit` yazılmaz: metindeki "oranı 10" böyle bir büyüklükle karşılaştırılır. */
const ratio = (label: string, symbol: string, digits: number) => ({ kind: 'number', label, symbol, digits }) as const;
const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;
/** Tablonun yazdığı bir ondalıklı değer: "önde" bayrağı öğrencinin okuduğu sayılarla çelişmesin. */
const printed = (percent: number): number => Number(formatNumber(percent, 1).replace(',', '.'));

export const ottodieselSim: SimDefinition = {
  key: 'ottodiesel',
  params: [
    { id: 'ro', kind: 'number', label: "Otto'nun sıkıştırma oranı", symbol: '', unit: '', digits: 0 },
    { id: 'rd', kind: 'number', label: "Diesel'in sıkıştırma oranı", symbol: '', unit: '', digits: 0 },
    {
      id: 'q',
      kind: 'number',
      label: 'Alınan ısı',
      symbol: 'q_g',
      unit: 'kJ/kg',
      digits: 0,
      hint: tieUnits('İki çevrim de 1 kg hava için aynı ısıyı alır.'),
    },
  ],
  quantities: {
    ro: ratio("Otto'nun sıkıştırma oranı", 'r', 0),
    rd: ratio("Diesel'in sıkıştırma oranı", 'r', 0),
    q: number('Alınan ısı', 'q_g', 'kJ/kg', 0),
    etaO: number('Otto verimi', 'η', '%', 1),
    etaD: number('Diesel verimi', 'η', '%', 1),
    wO: number("Otto'nun net işi", 'w_net', 'kJ/kg', 0),
    wD: number("Diesel'in net işi", 'w_net', 'kJ/kg', 0),
    qoutO: number("Otto'nun attığı ısı", 'q_ç', 'kJ/kg', 0),
    qoutD: number("Diesel'in attığı ısı", 'q_ç', 'kJ/kg', 0),
    t2O: number("Otto'da sıkışmanın sonundaki sıcaklık", 'T₂', '°C', 0),
    t2D: number("Diesel'de sıkışmanın sonundaki sıcaklık", 'T₂', '°C', 0),
    p3O: number("Otto'nun en yüksek basıncı", 'P₃', 'MPa', 2),
    p3D: number("Diesel'in en yüksek basıncı", 'P₃', 'MPa', 2),
    cutoff: ratio("Diesel'in kesme oranı", 'r_k', 2),
    ahead: { kind: 'flag', label: "Diesel'in verimi Otto'nunkinden yüksek", symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`ottodiesel: "${id}" sayısal bir parametre değil`);
    return RANGES[id as ParamId];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: ParamId): number => [patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id];
    return Object.fromEntries(IDS.map((id) => [id, toRange(pick(id), RANGES[id])]));
  },
  solve(params): SimQuantities {
    const p = parseOttoDieselParams(params);
    const [otto, diesel] = [solveCycle('otto', { r: p.ro, q: p.q }), solveCycle('diesel', { r: p.rd, q: p.q })];
    const [etaO, etaD] = [100 * otto.efficiency, 100 * diesel.efficiency];
    return {
      ...p,
      etaO,
      etaD,
      wO: otto.w,
      wD: diesel.w,
      qoutO: otto.qout,
      qoutD: diesel.qout,
      t2O: otto.corners[1].t - KELVIN,
      t2D: diesel.corners[1].t - KELVIN,
      p3O: otto.corners[2].p / 1000,
      p3D: diesel.corners[2].p / 1000,
      cutoff: diesel.cutoff,
      ahead: printed(etaD) > printed(etaO),
    };
  },
};
