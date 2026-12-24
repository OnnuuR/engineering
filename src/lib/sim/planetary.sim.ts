import { MEMBERS, heldTrain, speedRatio, trainTeeth, type Member, type Teeth } from '@/lib/physics/planetary';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Planet dişli takımı (`physics/planetary.ts`). Öğrenci hangi üyenin tutulduğunu, girişin turunu ve güneşin diş
 * sayısını seçer. Çember hep 90 dişlidir; modül ortak olduğundan planetin dişi (90 − z_g)/2'dir. Zaman yoktur:
 * hareketi girişin turu ilerletir, her durumun tek bir karesi vardır.
 *
 * Güneşin dişi çifttir ki planetinki tam sayı çıksın. Turun adımı 0,01'dir: gösteri kareleri de adıma oturur,
 * daha iri adımda planet sıçrayarak dönerdi.
 */
export const RING_TEETH = 90;
export const PLANETARY_RANGES: Readonly<Record<'turns' | 'zs', NumberRange>> = {
  turns: { min: 0, max: 4, step: 0.01 },
  zs: { min: 18, max: 54, step: 2 },
};

export interface PlanetaryParams {
  /** Gövdeye tutturulan üye */
  held: Member;
  /** Girişin turu (güneş; güneş tutuluyken kol) */
  turns: number;
  /** Güneşin diş sayısı */
  zs: number;
}
const DEFAULTS: PlanetaryParams = { held: 'sun', turns: 0, zs: 30 };

export const MEMBER_NAMES: Readonly<Record<Member | 'planet', string>> = { ring: 'çember', arm: 'kol', sun: 'güneş', planet: 'planet' };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isMember = (value: unknown): value is Member => MEMBERS.some((known) => known === value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, kurulamayan takım hata verir. */
export function parsePlanetaryParams(params: SimParams): PlanetaryParams {
  const bad = (id: string): never => {
    throw new TypeError(`planetary: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { held = DEFAULTS.held, turns = DEFAULTS.turns, zs = DEFAULTS.zs } = params;
  return {
    held: isMember(held) ? held : bad('held'),
    turns: isFiniteNumber(turns) ? turns : bad('turns'),
    zs: isFiniteNumber(zs) && Number.isInteger(zs) && zs >= 5 && zs < RING_TEETH && zs % 2 === 0 ? zs : bad('zs'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): PlanetaryParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof typeof PLANETARY_RANGES): number =>
    settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], PLANETARY_RANGES[id]);
  return { held: isMember(patch.held) ? patch.held : base.held, turns: next('turns'), zs: next('zs') };
}

export const teethOf = ({ zs }: Pick<PlanetaryParams, 'zs'>): Teeth => trainTeeth(zs, RING_TEETH);

const turnQuantity = (label: string) => ({ kind: 'number', label, symbol: '', unit: 'tur', digits: 2 }) as const;

export const planetarySim: SimDefinition = {
  key: 'planetary',
  params: [
    {
      id: 'held',
      kind: 'choice',
      label: 'Tutulan üye',
      symbol: '',
      options: [
        { value: 'ring', label: 'Çember' },
        { value: 'arm', label: 'Kol' },
        { value: 'sun', label: 'Güneş' },
      ],
    },
    { id: 'turns', kind: 'number', label: 'Girişin turu', symbol: '', unit: 'tur', digits: 2, hint: 'Giriş güneştir; güneş tutuluyken koldur.' },
    { id: 'zs', kind: 'number', label: 'Güneşin diş sayısı', symbol: 'z_g', unit: '', digits: 0, hint: 'Çember hep 90 dişlidir; planetinki, aradaki farkın yarısıdır.' },
  ],
  quantities: {
    turns: turnQuantity('Girişin turu'),
    zs: { kind: 'number', label: 'Güneşin diş sayısı', symbol: 'z_g', digits: 0 },
    zp: { kind: 'number', label: 'Planetin diş sayısı', symbol: 'z_p', digits: 0 },
    zr: { kind: 'number', label: 'Çemberin diş sayısı', symbol: 'z_ç', digits: 0 },
    /** Girişin hızı bölü çıkışınki; eksiyse çıkış ters döner */
    ratio: { kind: 'number', label: 'Çevrim oranı', symbol: 'i', digits: 2 },
    /** Dışarıdan görülen turlar; saat yönünün tersi artıdır */
    sun: turnQuantity('Güneşin turu'),
    planet: turnQuantity('Planetin turu'),
    ring: turnQuantity('Çemberin turu'),
    arm: turnQuantity('Kolun turu'),
    reversed: { kind: 'flag', label: 'Çıkış girişe ters dönüyor', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'turns' || id === 'zs') return PLANETARY_RANGES[id];
    throw new Error(`planetary: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const known = parsePlanetaryParams(params);
    const teeth = teethOf(known);
    const { sun, planet, ring, arm } = heldTrain(teeth, known.held, known.turns);
    const ratio = speedRatio(teeth, known.held);
    return {
      turns: known.turns,
      zs: teeth.sun,
      zp: teeth.planet,
      zr: teeth.ring,
      ratio,
      sun,
      planet,
      ring,
      arm,
      reversed: ratio < 0,
    };
  },
};
