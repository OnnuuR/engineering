import { JET_THICKNESS, solveWallJet } from '@/lib/physics/walljet';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Eğri levhayı izleyen hava jeti (duvar jeti). İki kontrol: jet hızı V ve levhanın eğri bölümünün
 * yarıçapı R (milimetre). Levhanın yay uzunluğu, jetin kalınlığı ve genişliği sabittir.
 *
 * Aralık ince jet bağıntısının geçerlilik sınırında kesilir (R ≥ 35 mm, t/R ≤ 0,143): uyarı bölgesi
 * yoktur, ulaşılabilen her durumda yüzeydeki fark kesin bir sayıdır. 21 hız × 34 yarıçap = 714 durum.
 */
const SPEED_RANGE: NumberRange = { min: 10, max: 30, step: 1 };
const RADIUS_RANGE: NumberRange = { min: 35, max: 200, step: 5 };

export const WALLJET_SPEED_RANGE: Readonly<NumberRange> = SPEED_RANGE;
export const WALLJET_RADIUS_RANGE: Readonly<NumberRange> = RADIUS_RANGE;

export interface WallJetParams {
  /** Jet hızı [m/s] */
  v: number;
  /** Eğrilik yarıçapı [mm] */
  r: number;
}

const DEFAULTS: WallJetParams = { v: 25, r: 100 };

const clamp = (value: number, { min, max }: NumberRange): number => Math.min(max, Math.max(min, value));
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * HESAP yolu için katı çözümleme: eksik parametre varsayılanla tamamlanır, verilen değer olduğu
 * gibi kullanılır (aralığa sıkıştırma yok), yanlış tip hata verir.
 */
export function parseWallJetParams(params: SimParams): WallJetParams {
  const number = (id: keyof WallJetParams): number => {
    const value = params[id];
    if (value === undefined) return DEFAULTS[id];
    if (isFiniteNumber(value)) return value;
    throw new TypeError(`walljet: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
  };
  return { v: number('v'), r: number('r') };
}

/** ETKİLEŞİM yolu: `patch`i önceki duruma uygular, bozuk değeri önceki değerle onarır, aralığa sıkıştırır. */
function applyPatch(patch: SimParams, previous?: SimParams): WallJetParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return {
    v: clamp(isFiniteNumber(patch.v) ? patch.v : base.v, SPEED_RANGE),
    r: clamp(isFiniteNumber(patch.r) ? patch.r : base.r, RADIUS_RANGE),
  };
}

export const walljetSim: SimDefinition = {
  key: 'walljet',
  params: [
    { id: 'v', kind: 'number', label: 'Jet hızı', symbol: 'V', unit: 'm/s', digits: 0 },
    {
      id: 'r',
      kind: 'number',
      label: 'Eğrilik yarıçapı',
      symbol: 'R',
      unit: 'mm',
      digits: 0,
      hint: 'Levhanın eğri bölümü hep 40\u202fmm uzunluğunda; R büyüdükçe düzleşir.',
    },
  ],
  quantities: {
    v: { kind: 'number', label: 'Jet hızı', symbol: 'V', unit: 'm/s', digits: 0 },
    r: { kind: 'number', label: 'Eğrilik yarıçapı', symbol: 'R', unit: 'mm', digits: 0 },
    t: { kind: 'number', label: 'Jet kalınlığı', symbol: 't', unit: 'mm', digits: 0 },
    thinRatio: { kind: 'number', label: 'Kalınlık / yarıçap', symbol: 't/R', unit: '', digits: 2 },
    turn: { kind: 'number', label: 'Jetin dönme açısı', symbol: 'θ', unit: '°', digits: 0 },
    deltaP: { kind: 'number', label: 'Yüzeyde çevreye göre basınç düşüşü', symbol: 'Δp', unit: 'Pa', digits: 0 },
    /** Aynı düşüş, bir ondalıkla ("Sıra sende" cevabı) */
    deltaPFine: { kind: 'number', label: 'Yüzeyde basınç düşüşü (bir ondalık)', symbol: 'Δp', unit: 'Pa', digits: 1 },
    waterMm: { kind: 'number', label: 'U manometrede su sütunu', symbol: 'h', unit: 'mm', digits: 1 },
    force: { kind: 'number', label: 'Levhaya etkiyen net kuvvet', symbol: 'F', unit: 'mN', digits: 0 },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'v') return SPEED_RANGE;
    if (id === 'r') return RADIUS_RANGE;
    throw new Error(`walljet: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseWallJetParams(params);
    const r = solveWallJet({ speed: p.v, radius: p.r / 1000 });
    return {
      v: p.v,
      r: p.r,
      t: JET_THICKNESS * 1000,
      thinRatio: r.thinRatio,
      turn: (r.turn * 180) / Math.PI,
      deltaP: r.deltaP,
      deltaPFine: r.deltaP,
      waterMm: r.waterColumn * 1000,
      force: r.force * 1000,
    };
  },
};
