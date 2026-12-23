import { conduction, convection, solveChain } from '@/lib/physics/thermalwall';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Isıl direnç devresi: iç film, tuğla, yalıtım ve dış filmden oluşan duvar (`physics/thermalwall.ts`).
 * Birincil kontroller iki kalınlık ve dış sıcaklık; dış film katsayısı (rüzgâr) "Gelişmiş" altındadır.
 *
 * Sabitler tipik, yuvarlatılmış değerlerdir. Yalıtım 5 cm'de kesilir: direnç zinciri sabit ölçekle çizilir
 * ve yalıtımsız duvarın zinciri telefonda da okunur kalır. Dış sıcaklık iç sıcaklığın hep altındadır.
 */
export const INSIDE = 20;
export const H_IN = 8;
export const K_BRICK = 0.7;
export const K_INSULATION = 0.035;

export const WALL_RANGES = {
  brick: { min: 10, max: 40, step: 1 },
  ins: { min: 0, max: 5, step: 0.5 },
  tout: { min: -15, max: 10, step: 1 },
  hout: { min: 10, max: 40, step: 5 },
} as const satisfies Record<string, NumberRange>;

export interface WallParams {
  /** Tuğla ve yalıtım kalınlığı [cm] */
  brick: number;
  ins: number;
  /** Dış hava sıcaklığı [°C] */
  tout: number;
  /** Dış filmin taşınım katsayısı [W/(m²·K)] */
  hout: number;
}
type Id = keyof WallParams;
const IDS = ['brick', 'ins', 'tout', 'hout'] as const satisfies readonly Id[];
const DEFAULTS: WallParams = { brick: 20, ins: 0, tout: -5, hout: 25 };

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;
const build = (pick: (id: Id) => number): WallParams => ({ brick: pick('brick'), ins: pick('ins'), tout: pick('tout'), hout: pick('hout') });

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parseWallParams(params: SimParams): WallParams {
  return build((id) => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`thermalwall: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
    return value;
  });
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): WallParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return build((id) => {
    const value = patch[id];
    return settle(isFiniteNumber(value) ? value : base[id], WALL_RANGES[id]);
  });
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;
const RESISTANCE = 'm²·K/W';

export const thermalwallSim: SimDefinition = {
  key: 'thermalwall',
  params: [
    { id: 'brick', kind: 'number', label: 'Tuğla kalınlığı', symbol: '', unit: 'cm', digits: 0 },
    { id: 'ins', kind: 'number', label: 'Yalıtım kalınlığı', symbol: '', unit: 'cm', digits: 1 },
    {
      id: 'tout',
      kind: 'number',
      label: 'Dış sıcaklık',
      symbol: '',
      unit: '°C',
      digits: 0,
      valueText: (value) => (value < 0 ? `sıfırın altında ${-value}\u202f°C` : `${value}\u202f°C`),
    },
    {
      id: 'hout',
      kind: 'number',
      label: 'Dış filmin taşınım katsayısı',
      symbol: 'h',
      unit: 'W/(m²·K)',
      digits: 0,
      hint: 'Rüzgâr arttıkça büyür.',
    },
  ],
  quantities: {
    brick: number('Tuğla kalınlığı', '', 'cm', 0),
    ins: number('Yalıtım kalınlığı', '', 'cm', 1),
    tout: number('Dış sıcaklık', '', '°C', 0),
    hout: number('Dış filmin taşınım katsayısı', 'h', 'W/(m²·K)', 0),
    flux: number('Isı akısı', 'q', 'W/m²', 1),
    surface: number('İç yüzey sıcaklığı', '', '°C', 1),
    joint: number('Tuğlanın dış yüzündeki sıcaklık', '', '°C', 1),
    outer: number('Dış yüzey sıcaklığı', '', '°C', 1),
    rIn: number('İç filmin direnci', 'R', RESISTANCE, 3),
    rBrick: number('Tuğlanın direnci', 'R', RESISTANCE, 3),
    rIns: number('Yalıtımın direnci', 'R', RESISTANCE, 3),
    rOut: number('Dış filmin direnci', 'R', RESISTANCE, 3),
    total: number('Toplam direnç', 'ΣR', RESISTANCE, 3),
    dIn: number('İç filmdeki sıcaklık düşüşü', 'ΔT', '°C', 1),
    dBrick: number('Tuğladaki sıcaklık düşüşü', 'ΔT', '°C', 1),
    dIns: number('Yalıtımdaki sıcaklık düşüşü', 'ΔT', '°C', 1),
    dOut: number('Dış filmdeki sıcaklık düşüşü', 'ΔT', '°C', 1),
    dTotal: number('İç ve dış havanın sıcaklık farkı', 'ΔT', '°C', 1),
    u: number('Toplam ısı geçiş katsayısı', 'U', 'W/(m²·K)', 2),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!(IDS as readonly string[]).includes(id)) throw new Error(`thermalwall: "${id}" sayısal bir parametre değil`);
    return WALL_RANGES[id as Id];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseWallParams(params);
    const [rIn, rBrick, rIns, rOut] = [convection(H_IN), conduction(p.brick / 100, K_BRICK), conduction(p.ins / 100, K_INSULATION), convection(p.hout)];
    const chain = solveChain(INSIDE, p.tout, [
      { id: 'in', r: rIn },
      { id: 'brick', r: rBrick },
      { id: 'ins', r: rIns },
      { id: 'out', r: rOut },
    ]);
    const [, surface, joint, outer] = chain.temperatures as [number, number, number, number, number];
    return {
      ...p,
      flux: chain.flux,
      surface,
      joint,
      outer,
      rIn,
      rBrick,
      rIns,
      rOut,
      total: chain.total,
      dIn: INSIDE - surface,
      dBrick: surface - joint,
      dIns: joint - outer,
      dOut: outer - p.tout,
      dTotal: INSIDE - p.tout,
      u: 1 / chain.total,
    };
  },
};
