import { METAL, cellEdge, closePlanes, density, neighbours, openShare, packing, type Structure } from '@/lib/physics/crystal';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Işık masasında kat kat kurulan bilye yığını (`physics/crystal.ts`). Öğrenci yapıyı ve kat sayısını seçer, birim hücreyi
 * açar. Komşu sayısı, doluluk oranı ve sıkı kat yönü yapınındır (büyük kristal); ışık kat sayısına da bağlıdır. Model her
 * durumda geçerlidir: uyarı bölgesi yoktur.
 */
export const LAYERS: NumberRange = { min: 1, max: 6, step: 1 };
const STRUCTURES = ['hmk', 'ymk', 'sph'] as const satisfies readonly Structure[];
export interface CrystalParams {
  structure: Structure;
  layers: number;
  /** Birim hücre de çizilsin mi */
  cell: boolean;
}
const DEFAULTS: CrystalParams = { structure: 'sph', layers: 2, cell: false };
export const NAME: Readonly<Record<Structure, string>> = { hmk: 'HMK', ymk: 'YMK', sph: 'SPH' };

const isStructure = (value: unknown): value is Structure => STRUCTURES.some((known) => known === value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseCrystalParams(params: SimParams): CrystalParams {
  const bad = (id: string): never => {
    throw new TypeError(`crystal: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { structure = DEFAULTS.structure, layers = DEFAULTS.layers, cell = DEFAULTS.cell } = params;
  return {
    structure: isStructure(structure) ? structure : bad('structure'),
    layers: isFiniteNumber(layers) && Number.isInteger(layers) && layers >= 1 ? layers : bad('layers'),
    cell: typeof cell === 'boolean' ? cell : bad('cell'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): CrystalParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const layers = isFiniteNumber(patch.layers) ? patch.layers : base.layers;
  return {
    structure: isStructure(patch.structure) ? patch.structure : base.structure,
    layers: Math.round(Math.min(LAYERS.max, Math.max(LAYERS.min, layers))),
    cell: typeof patch.cell === 'boolean' ? patch.cell : base.cell,
  };
}

const solved = (structure: Structure) => ({
  neighbors: neighbours(structure).length,
  packing: packing(structure),
  planes: closePlanes(structure).length,
  edge: cellEdge(structure) * METAL[structure].radius,
  density: density(structure),
});
/** Yapının kat sayısına bağlı olmayan büyüklükleri: bir kez hesaplanır. */
const BULK: Readonly<Record<Structure, ReturnType<typeof solved>>> = { hmk: solved('hmk'), ymk: solved('ymk'), sph: solved('sph') };

export const crystalSim: SimDefinition = {
  key: 'crystal',
  params: [
    { id: 'layers', kind: 'number', label: 'Kat sayısı', symbol: '', unit: '', digits: 0, valueText: (value) => `${value} kat` },
    {
      id: 'structure',
      kind: 'choice',
      label: 'Yapı',
      symbol: '',
      options: STRUCTURES.map((value) => ({ value, label: NAME[value] })),
      hint: 'HMK: hacim merkezli kübik. YMK: yüzey merkezli kübik. SPH: sıkı paket hegzagonal.',
    },
    {
      id: 'cell',
      kind: 'toggle',
      label: 'Birim hücreyi göster',
      symbol: '',
      hint: 'YMK küpündeki renkli üçgenler, eğik duran B ve C katlarıdır; ikisi aynı yöndedir.',
    },
  ],
  quantities: {
    layers: { kind: 'number', label: 'Kat sayısı', symbol: '', digits: 0 },
    neighbors: { kind: 'number', label: 'Komşu sayısı', symbol: '', digits: 0 },
    packing: { kind: 'number', label: 'Doluluk oranı', symbol: '', digits: 2 },
    open: { kind: 'number', label: 'Işık geçen alan', symbol: '', unit: '%', digits: 1 },
    planes: { kind: 'number', label: 'Sıkı kat yönü', symbol: '', digits: 0 },
    /** Örnek metalin değerleri (demir, alüminyum, magnezyum); "Sıra sende" bunları sorar, çizim göstermez. */
    edge: { kind: 'number', label: 'Kafes kenarı', symbol: 'a', unit: 'nm', digits: 3 },
    density: { kind: 'number', label: 'Yoğunluk', symbol: 'ρ', unit: 'g/cm³', digits: 2 },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'layers') return LAYERS;
    throw new Error(`crystal: "${id}" sayısal bir parametre değil`);
  },
  normalize: (patch, previous) => ({ ...applyPatch(patch, previous) }),
  solve(params): SimQuantities {
    const { structure, layers } = parseCrystalParams(params);
    return { layers, ...BULK[structure], open: 100 * openShare(structure, layers) };
  },
};
