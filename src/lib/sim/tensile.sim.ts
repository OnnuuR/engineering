import { CURVES, MATERIALS, hasYielded, permanentStrain, pullTo, yieldAfter, type MaterialId } from '@/lib/physics/tensile';
import { formatById } from './display';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Çekme deneyi: çubuk `pull` uzamasına çekilir, sonra yükün `release` kadarı bırakılır. İki sayı bir durumu bütünüyle
 * belirler; çekmeyi azaltmak yeni bir çubuk demektir. Bakış değişince de deney baştan başlar: %1,5 iki ölçeğin de
 * adımındadır, aynı nokta öbür ölçekte görünür.
 */
export type View = 'near' | 'whole';
export interface TensileParams {
  view: View;
  /** Yük altında varılan en büyük birim uzama [%] */
  pull: number;
  /** Bırakılan yükün payı [%] */
  release: number;
  material: MaterialId;
}

/** Yakın bakışta adım 0,02: üç malzemenin akma uzaması da (0,40, 0,14 ve 0,28) kaydırıcının bir adımıdır. */
export const PULL_RANGES: Readonly<Record<View, NumberRange>> = {
  near: { min: 0, max: 2, step: 0.02 },
  whole: { min: 0, max: 26, step: 0.5 },
};
const RELEASE_RANGE: NumberRange = { min: 0, max: 100, step: 1 };
const DEFAULTS: TensileParams = { view: 'near', pull: 1.5, release: 0, material: 'aluminium' };

const isView = (value: unknown): value is View => value === 'near' || value === 'whole';
const isMaterial = (value: unknown): value is MaterialId => typeof value === 'string' && Object.hasOwn(MATERIALS, value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseTensileParams(params: SimParams): TensileParams {
  const p = { ...DEFAULTS, ...params };
  const bad = (id: string): never => {
    throw new TypeError(`tensile: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return {
    view: isView(p.view) ? p.view : bad('view'),
    pull: isFiniteNumber(p.pull) && p.pull >= 0 ? p.pull : bad('pull'),
    release: isFiniteNumber(p.release) && p.release >= 0 && p.release <= 100 ? p.release : bad('release'),
    material: isMaterial(p.material) ? p.material : bad('material'),
  };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

export const tensileSim: SimDefinition = {
  key: 'tensile',
  params: [
    { id: 'pull', kind: 'number', label: 'Çubuğu çek: varılan uzama', symbol: '', unit: '%', digits: 2 },
    { id: 'release', kind: 'number', label: 'Yükün bırakılan payı', symbol: '', unit: '%', digits: 0 },
    {
      id: 'view',
      kind: 'choice',
      label: 'Bakış',
      symbol: '',
      options: [
        { value: 'near', label: 'Akma yakını' },
        { value: 'whole', label: 'Bütün eğri' },
      ],
      // Kaydırıcının altında ipucu gösterilmez (`ParamControls`): yeniden çekmenin yolu da burada, ikisinin altında yazar.
      hint: 'Aynı çubuğu yeniden çekmek için yükün bırakılan payını azalt. Bakışı değiştirmek ya da çekmeyi azaltmak, yeni bir çubukla başlamaktır.',
    },
    {
      id: 'material',
      kind: 'choice',
      label: 'Malzeme ve akma dayanımı',
      symbol: '',
      options: [
        { value: 'aluminium', label: 'Alüminyum, 280\u202fMPa' },
        { value: 'steel', label: 'Çelik, 280\u202fMPa' },
        { value: 'strong', label: 'Yüksek dayanımlı çelik, 560\u202fMPa' },
      ],
      hint: 'Elastisite modülü E alüminyumda 70\u202fGPa, iki çelikte de 200\u202fGPa. Değerler temsilîdir.',
    },
  ],
  quantities: {
    pull: { ...number('Çekerek varılan uzama', '', '%', 2), trimZeros: true },
    stress: number('Gerilme', 'σ', 'MPa', 0),
    strain: number('Birim uzama', 'ε', '%', 2),
    elastic: number('Elastik pay', 'σ/E', '%', 2),
    permanent: number('Kalıcı uzama', '', '%', 2),
    recovered: number('Geri dönen uzama', '', '%', 2),
    yield: number('Akma dayanımı', 'σ_akma', 'MPa', 0),
    reyield: number('Yeniden çekilirse akma', '', 'MPa', 0),
    ultimate: number('Çekme dayanımı', 'σ_ç', 'MPa', 0),
    trueStress: number('En ince kesitte gerçek gerilme', '', 'MPa', 0),
    modulus: number('Elastisite modülü', 'E', 'GPa', 0),
    yielded: flag('Çubuk aktı'),
    necked: flag('Boyun oluştu, çubuk kopmadı'),
    broken: flag('Çubuk koptu'),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id, params) {
    if (id === 'pull') return PULL_RANGES[isView(params.view) ? params.view : DEFAULTS.view];
    if (id === 'release') return RELEASE_RANGE;
    throw new Error(`tensile: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur; bakış değişince deney baştan başlar. */
  normalize(patch, previous) {
    const view = [patch.view, previous?.view].find(isView) ?? DEFAULTS.view;
    const restart = previous !== undefined && previous.view !== view;
    const before = restart ? { ...previous, pull: DEFAULTS.pull, release: DEFAULTS.release } : previous;
    const pick = (id: 'pull' | 'release'): number => [patch[id], before?.[id]].find(isFiniteNumber) ?? DEFAULTS[id];
    return {
      view,
      pull: toRange(pick('pull'), PULL_RANGES[view]),
      release: toRange(pick('release'), RELEASE_RANGE),
      material: [patch.material, before?.material].find(isMaterial) ?? DEFAULTS.material,
    };
  },
  solve(params): SimQuantities {
    const { pull, release, material } = parseTensileParams(params);
    const curve = CURVES[material];
    const limit = pull / 100;
    const top = pullTo(curve, limit);
    const [strain, held] = top ? [limit, top.stress] : [curve.fracture.strain, curve.fracture.stress];
    const permanent = permanentStrain(curve, strain, held);
    // Kopan çubukta kuvvet kalmaz: elastik pay geri döner, uzama kalıcı uzamadır.
    const stress = top ? held * (1 - release / 100) : 0;
    const elastic = stress / curve.modulus;
    return {
      pull,
      stress,
      strain: 100 * (permanent + elastic),
      elastic: 100 * elastic,
      permanent: 100 * permanent,
      recovered: 100 * (held / curve.modulus - elastic),
      yield: curve.yield.stress,
      reyield: top ? yieldAfter(curve, strain, held) : Number.NaN,
      ultimate: curve.peak.stress,
      trueStress: top ? stress * Math.exp(top.neck) : 0,
      modulus: MATERIALS[material].e,
      yielded: hasYielded(curve, limit),
      necked: top !== null && limit > curve.peak.strain,
      broken: top === null,
    };
  },
};

/** Tablonun, tuvalin ve özetin ortak yazımı: değeri olmayan okuma (kopan çubuğun yeniden akması) birimsiz tek çizgidir. */
export function tensileText(q: SimQuantities, id: string): string {
  const value = q[id];
  return typeof value === 'number' && !Number.isFinite(value) ? '—' : formatById(tensileSim, q, id);
}
