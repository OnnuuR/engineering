import { formatNumber, joinValue, tieUnits } from '@/lib/format';
import { G } from '@/lib/physics/constants';
import { solveSuction, type SuctionRegion } from '@/lib/physics/npsh';
import { formatById } from './display';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Açık bir depodan emen pompa (`physics/npsh.ts`). Öğrenci suyun sıcaklığını ve pompanın su yüzeyine göre yüksekliğini
 * değiştirir. Debi tektir: emme borusunun yük kaybı ve pompanın gerekli NPSH'si bu yüzden sabittir. Bütün basınçlar
 * mutlaktır.
 *
 * Sıcaklığın adımı 1 °C'dir: gösteri kareleri de adıma oturur, daha iri adımda buhar basıncı düzeyi sıçrardı.
 */
export const NPSH_RANGES: Readonly<Record<'t' | 'z', NumberRange>> = {
  t: { min: 10, max: 95, step: 1 },
  z: { min: -4, max: 8, step: 0.5 },
};
/** Emme borusunun yük kaybı ve pompanın gerekli NPSH'si [m] */
export const PUMP = { loss: 1, required: 3 } as const;
const DENSITY = 1000;

export interface NpshParams {
  /** Suyun sıcaklığı [°C] */
  t: number;
  /** Pompanın su yüzeyine göre yüksekliği [m]; eksi: altında */
  z: number;
}
const DEFAULTS: NpshParams = { t: 20, z: 4 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6 + 0;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parseNpshParams(params: SimParams): NpshParams {
  const number = (id: keyof NpshParams): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (isFiniteNumber(value)) return value;
    throw new TypeError(`npsh: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
  };
  return { t: number('t'), z: number('z') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): NpshParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof NpshParams): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], NPSH_RANGES[id]);
  return { t: next('t'), z: next('z') };
}

export const solveNpsh = ({ t, z }: NpshParams) => solveSuction({ temperature: t, height: z, ...PUMP, density: DENSITY });

/**
 * Pompanın su yüzeyine göre yeri, sözle: "su yüzeyinin 4,0 m üstünde", "su yüzeyi düzeyinde", "su yüzeyinin 2,0 m
 * altında". Ekran okuyucu eksi işaretli yükseklik okumaz.
 */
export function pumpPlace(z: number): string {
  if (Math.abs(z) < 1e-9) return 'su yüzeyi düzeyinde';
  return `su yüzeyinin ${joinValue({ value: formatNumber(Math.abs(z), 1), unit: 'm' })} ${z > 0 ? 'üstünde' : 'altında'}`;
}

const head = (label: string, symbol: string, digits = 2) => ({ kind: 'number', label, symbol, unit: 'm', digits }) as const;

export const npshSim: SimDefinition = {
  key: 'npsh',
  params: [
    { id: 't', kind: 'number', label: 'Suyun sıcaklığı', symbol: 'T', unit: '°C', digits: 0 },
    {
      id: 'z',
      kind: 'number',
      label: 'Pompanın su yüzeyine göre yüksekliği',
      symbol: 'z',
      unit: 'm',
      digits: 1,
      hint: tieUnits('Eksi değer: pompa su yüzeyinin altında. Emme borusunun yük kaybı hep 1 m, pompanın istediği NPSH hep 3 m.'),
      valueText: pumpPlace,
    },
  ],
  quantities: {
    t: { kind: 'number', label: 'Suyun sıcaklığı', symbol: 'T', unit: '°C', digits: 0 },
    z: head('Pompanın su yüzeyine göre yüksekliği', 'z', 1),
    pv: { kind: 'number', label: 'Buhar basıncı (mutlak)', symbol: 'p_v', unit: 'kPa', digits: 1 },
    vaporHead: head('Buhar basıncının su sütunu', 'p_v/(ρg)'),
    airHead: head('Hava basıncının su sütunu', 'p_atm/(ρg)'),
    limit: head('Kayıpsız emme sınırı', '(p_atm − p_v)/(ρg)'),
    loss: head('Emme borusunda yük kaybı', 'hL', 1),
    npsha: head('Eldeki NPSH', 'NPSHa'),
    npshr: head('Gerekli NPSH', 'NPSHr'),
    margin: head('Pay', 'NPSHa − NPSHr'),
    highest: head('Kavitasyonsuz en büyük yükseklik', 'z'),
    /** Su kaynamasaydı pompa girişinde kalacak toplam basınç (hız payıyla) */
    inlet: { kind: 'number', label: 'Pompa girişinde mutlak basınç', symbol: 'p₀', unit: 'kPa', digits: 1 },
    sound: { kind: 'flag', label: 'Kavitasyon yok', symbol: '' },
    cavitating: { kind: 'flag', label: 'Su çark gözünde kaynıyor', symbol: '' },
    starved: { kind: 'flag', label: 'Su pompaya varmadan kaynıyor', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 't' || id === 'z') return NPSH_RANGES[id];
    throw new Error(`npsh: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const known = parseNpshParams(params);
    const r = solveNpsh(known);
    // Su pompaya varmadan kaynıyorsa akış kesilir: eldeki NPSH'nin ve payın gerçek bir okuması yoktur.
    const real = (value: number): number => (r.region === 'starved' ? Number.NaN : value);
    return {
      t: known.t,
      z: known.z,
      pv: r.vapor / 1000,
      vaporHead: r.vaporHead,
      airHead: r.airHead,
      limit: r.limit,
      loss: PUMP.loss,
      npsha: real(r.available),
      npshr: PUMP.required,
      margin: real(r.margin),
      highest: r.highest,
      inlet: (r.inletHead * DENSITY * G) / 1000,
      sound: r.region === 'sound',
      cavitating: r.region === 'cavitating',
      starved: r.region === 'starved',
    };
  },
};

export const regionOf = (q: SimQuantities): SuctionRegion => (q.starved === true ? 'starved' : q.cavitating === true ? 'cavitating' : 'sound');

/** Tablonun, tuvalin ve özetin ortak yazımı: sayı yoksa birimsiz tek tire ("— m" değil). */
export function npshText(q: SimQuantities, id: string): string {
  const value = q[id];
  return typeof value === 'number' && !Number.isFinite(value) ? '—' : formatById(npshSim, q, id);
}
