import { areaUnder, moment, peak, reactions, shear, type Beam } from '@/lib/physics/beam';
import { formatNumber, tieUnits } from '@/lib/format';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Basit mesnetli kirişin kesme kuvveti ve eğilme momenti diyagramları (`physics/beam.ts`). Öğrenci kesimi kaydırır
 * (`x`), yükün türünü seçer (`load`) ve tekil yükü taşır (`a`; yayılı yükte etkisizdir, görünüm kaydırıcısını gizler).
 * İki yükün toplamı eşittir: 12 kN bir noktada ya da 6 m boyunca metrede 2 kN.
 */
const LENGTH = 6;
const POINT_LOAD = 12;
const SPREAD_LOAD = 2;

/** Kesim iki mesnedin arasında; tekil yük mesnetlere en çok 1 m yaklaşır: 1 ve 5 m'de tepe yükün altından ayrılır. */
const RANGES: Readonly<Record<'x' | 'a', NumberRange>> = {
  x: { min: 0, max: LENGTH, step: 0.1 },
  a: { min: 1, max: 5, step: 0.5 },
};

const LOADS = ['spread', 'point', 'both'] as const;
type LoadId = (typeof LOADS)[number];
export interface BeamParams {
  x: number;
  load: LoadId;
  a: number;
}
const DEFAULTS: BeamParams = { x: 0, load: 'spread', a: 2 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isLoad = (value: unknown): value is LoadId => LOADS.some((known) => known === value);
/** Aralığa ve adıma oturtur; kayan nokta artığı temizlenir ki kesim yükün tam altında durabilsin. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseBeamParams(params: SimParams): BeamParams {
  const bad = (id: string): never => {
    throw new TypeError(`beam: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { x = DEFAULTS.x, load = DEFAULTS.load, a = DEFAULTS.a } = params;
  const onBeam = (value: unknown): value is number => isFiniteNumber(value) && value >= 0 && value <= LENGTH;
  return { x: onBeam(x) ? x : bad('x'), load: isLoad(load) ? load : bad('load'), a: onBeam(a) ? a : bad('a') };
}

export const beamOf = ({ load, a }: Pick<BeamParams, 'load' | 'a'>): Beam => ({
  length: LENGTH,
  point: load === 'spread' ? 0 : POINT_LOAD,
  at: a,
  spread: load === 'point' ? 0 : SPREAD_LOAD,
});

const number = (label: string, symbol: string, unit: string, digits = 1) => ({ kind: 'number', label, symbol, unit, digits }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;
/** Tablonun yazdığı bir ondalıkla aynı mı? Koşul, öğrencinin okuduğu sayıyla çelişmesin. */
const printsSame = (a: number, b: number): boolean => formatNumber(a, 1) === formatNumber(b, 1);

export const beamSim: SimDefinition = {
  key: 'beam',
  params: [
    { id: 'x', kind: 'number', label: 'Kesimin yeri', symbol: 'x', unit: 'm', digits: 1 },
    {
      id: 'load',
      kind: 'choice',
      label: 'Kirişin yükü',
      symbol: '',
      options: [
        { value: 'spread', label: 'Yayılı' },
        { value: 'point', label: 'Tekil' },
        { value: 'both', label: 'İkisi' },
      ],
      hint: tieUnits('Yayılı yük metrede 2 kN, toplam 12 kN. Tekil yük de 12 kN.'),
    },
    { id: 'a', kind: 'number', label: 'Tekil yükün yeri', symbol: 'a', unit: 'm', digits: 1 },
  ],
  quantities: {
    x: number('Kesimin yeri', 'x', 'm'),
    a: number('Tekil yükün yeri', 'a', 'm'),
    /** Tekil yükün tam altında V iki değerlidir: burada kesimin hemen solundaki, `shearAfter`da hemen sağındaki */
    shear: number('Kesme kuvveti', 'V', 'kN'),
    shearAfter: number('Kesme kuvveti, kesimin hemen sağında', 'V', 'kN'),
    moment: number('Eğilme momenti', 'M', 'kN·m'),
    area: number('Boyanan alan', '', 'kN·m'),
    peak: number('Kirişteki en büyük moment', '', 'kN·m'),
    peakAt: number('En büyük momentin yeri', '', 'm'),
    ra: number('Sol tepki', 'R_A', 'kN'),
    rb: number('Sağ tepki', 'R_B', 'kN'),
    point: number('Tekil yük', 'P', 'kN', 0),
    spread: number('Yayılı yük', 'w', 'kN/m', 0),
    atPeak: flag('Kesim, momentin en büyük olduğu yerde'),
    peakAway: flag('En büyük moment tekil yükün altında değil'),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'x' || id === 'a') return RANGES[id];
    throw new Error(`beam: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: 'x' | 'a'): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { x: pick('x'), load: [patch.load, previous?.load].find(isLoad) ?? DEFAULTS.load, a: pick('a') };
  },
  solve(params): SimQuantities {
    const p = parseBeamParams(params);
    const beam = beamOf(p);
    // Kayan nokta artığı (5,6000000000000005) eşikleri ve sıfırı tablodan ayırmasın: 1e-9'a yuvarlanır.
    const clean = (value: number): number => Math.round(value * 1e9) / 1e9 + 0;
    const { before, after } = shear(beam, p.x);
    const { left, right } = reactions(beam);
    const top = peak(beam);
    const m = clean(moment(beam, p.x));
    return {
      x: p.x,
      a: p.a,
      shear: clean(before),
      shearAfter: clean(after),
      moment: m,
      area: clean(areaUnder(beam, p.x)),
      peak: clean(top.moment),
      peakAt: clean(top.x),
      ra: clean(left),
      rb: clean(right),
      point: beam.point,
      spread: beam.spread,
      atPeak: printsSame(m, top.moment),
      peakAway: beam.point > 0 && Math.abs(top.x - beam.at) > 1e-9,
    };
  },
};
