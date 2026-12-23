import { PROOF_LOAD, solveJoint, type JointState } from '@/lib/physics/boltpreload';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Ön yüklü cıvatalı bağlantı (`physics/boltpreload.ts`): dış yük, ön yük ve rijitlik oranı. Aralıklar cıvatadaki
 * çekmeyi en çok 60 kN yapar; 48,9 kN'dan (M12, 8.8) sonrası `yields` ile bildirilir, çünkü model elastiktir.
 */
export interface BoltParams {
  /** Dış yük ve ön yük [kN] */
  load: number;
  preload: number;
  /** Parçaların rijitliği bölü cıvatanın rijitliği */
  ratio: number;
}
type Id = keyof BoltParams;

export const BOLT_RANGES = {
  load: { min: 0, max: 40, step: 1 },
  preload: { min: 0, max: 40, step: 1 },
  ratio: { min: 1, max: 9, step: 1 },
} as const satisfies Record<Id, NumberRange>;
const DEFAULTS: BoltParams = { load: 0, preload: 20, ratio: 4 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;
const build = (pick: (id: Id) => number): BoltParams => ({ load: pick('load'), preload: pick('preload'), ratio: pick('ratio') });

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseBoltParams(params: SimParams): BoltParams {
  return build((id) => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || value < 0 || (id === 'ratio' && value === 0)) {
      throw new TypeError(`boltpreload: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
    }
    return value;
  });
}

/** Cıvatanın rijitliği 1 alınır: boşluk ve ezilme, 1 kN'un cıvatayı uzattığı yol cinsindendir. */
export const jointOf = ({ load, preload, ratio }: BoltParams): JointState => solveJoint({ preload, load, boltStiffness: 1, partStiffness: ratio });

const force = (label: string, symbol: string, digits: number) => ({ kind: 'number', label, symbol, unit: 'kN', digits }) as const;
const plain = (label: string, symbol: string, digits: number) => ({ kind: 'number', label, symbol, digits }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

export const boltpreloadSim: SimDefinition = {
  key: 'boltpreload',
  params: [
    { id: 'load', kind: 'number', label: 'Dış yük', symbol: 'P', unit: 'kN', digits: 0 },
    { id: 'preload', kind: 'number', label: 'Ön yük', symbol: 'F_ön', unit: 'kN', digits: 0 },
    {
      id: 'ratio',
      kind: 'number',
      label: 'Rijitlik oranı',
      symbol: 'k_p/k_c',
      unit: '',
      digits: 0,
      hint: 'Parçaların rijitliği, cıvatanınkinin kaç katı? Yumuşak conta oranı küçültür.',
      valueText: (value) => (value === 1 ? 'parçalar ile cıvata eşit rijitlikte' : `parçalar cıvatadan ${value} kat rijit`),
    },
  ],
  quantities: {
    load: force('Dış yük', 'P', 0),
    preload: force('Ön yük', 'F_ön', 0),
    ratio: plain('Rijitlik oranı', 'k_p/k_c', 0),
    bolt: force('Cıvatadaki çekme', 'F_c', 1),
    clamp: force('Parçalardaki basma', 'F_p', 1),
    added: force('Cıvataya eklenen çekme', 'F_c − F_ön', 1),
    relief: force('Basmadaki azalma', 'F_ön − F_p', 1),
    share: plain('Cıvatanın yük payı', 'Φ', 2),
    separation: force('Parçaları ayıran dış yük', '', 1),
    open: flag('Parçalar ayrıldı'),
    yields: flag('Cıvata kalıcı uzama sınırını aştı'),
  },
  highlights: [],
  validity: {
    invalidWhen: [],
    doubtfulWhen: ['yields'],
    affected: [],
    note: 'Simülasyondaki cıvata kalıcı uzama sınırının üstünde; okunan kuvvetler elastik hesabındır.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(BOLT_RANGES, id)) throw new Error(`boltpreload: "${id}" sayısal bir parametre değil`);
    return BOLT_RANGES[id as Id];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    return { ...build((id) => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], BOLT_RANGES[id])) };
  },
  solve(params): SimQuantities {
    const p = parseBoltParams(params);
    const { share, bolt, clamp, separation, gap } = jointOf(p);
    return {
      ...p,
      bolt,
      clamp,
      added: bolt - p.preload,
      relief: p.preload - clamp,
      share,
      separation,
      open: gap > 0,
      yields: bolt > PROOF_LOAD,
    };
  },
};
