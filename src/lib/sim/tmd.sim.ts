import { tieUnits } from '@/lib/format';
import { responseAt, type Link, type Tower } from '@/lib/physics/tmd';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Ayarlı kütle sönümleyici: rüzgârın harmonik kuvvetiyle itilen kule ve tepesindeki blok (`physics/tmd.ts`). Öğrenci
 * bloğun bağlantısını, ayar oranını ve rüzgârın frekans oranını seçer; kütle oranı ve iki sönüm oranı sabittir.
 *
 * Aralıklar kulenin doğal frekansının iki yanıdır: rezonans tepesi ve onun yerini alan iki tepe her ayarda pencerenin
 * içindedir. Kulenin genlik oranı en çok 25,3 (kilitli blok, r = 0,99), bloğunki en çok 54,6'dır; çizim ölçeği bu
 * sınırlardan gelir. 41 frekans × (21 ayar + kilitli + yok) = 943 ayrı durum, hepsinde model geçerlidir.
 */
export const MASS_RATIO = 0.02;
export const TOWER_DAMPING = 0.02;
/** `bestDamping(0,02)` = 0,0857'nin yuvarlanmışı */
export const LINK_DAMPING = 0.086;

const RANGES = {
  f: { min: 0.8, max: 1.2, step: 0.02 },
  r: { min: 0.8, max: 1.2, step: 0.01 },
} as const satisfies Record<string, NumberRange>;
export const TMD_RANGES: Readonly<Record<'f' | 'r', Readonly<NumberRange>>> = RANGES;

export interface TmdParams {
  link: Link;
  /** Ayar oranı ω₂/ω₁ */
  f: number;
  /** Frekans oranı ω/ω₁ */
  r: number;
}

const DEFAULTS: Readonly<TmdParams> = { link: 'free', f: 0.8, r: 1 };
const LINKS: ReadonlyArray<{ value: Link; label: string }> = [
  { value: 'none', label: 'Yok' },
  { value: 'locked', label: 'Kilitli' },
  { value: 'free', label: 'Serbest' },
];

const isLink = (value: unknown): value is Link => LINKS.some((link) => link.value === value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa sıkıştırır, adıma oturtur ve kayan nokta artığını temizler (r = 1 tam 1'dir). */
const settle = (value: number, { min, max, step }: NumberRange): number => {
  const n = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return Math.round((min + n * step) * 1e6) / 1e6;
};

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseTmdParams(params: SimParams): TmdParams {
  const { link, f, r } = { ...DEFAULTS, ...params };
  const bad = (id: string): never => {
    throw new TypeError(`tmd: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return { link: isLink(link) ? link : bad('link'), f: isFiniteNumber(f) ? f : bad('f'), r: isFiniteNumber(r) ? r : bad('r') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): TmdParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return {
    link: isLink(patch.link) ? patch.link : base.link,
    f: settle(isFiniteNumber(patch.f) ? patch.f : base.f, RANGES.f),
    r: settle(isFiniteNumber(patch.r) ? patch.r : base.r, RANGES.r),
  };
}

export const towerOf = ({ link, f }: Pick<TmdParams, 'link' | 'f'>): Tower => ({
  link,
  f,
  mu: MASS_RATIO,
  zeta1: TOWER_DAMPING,
  zeta2: LINK_DAMPING,
});

const R_STEPS = Array.from({ length: Math.round((RANGES.r.max - RANGES.r.min) / RANGES.r.step) + 1 }, (_, i) =>
  settle(RANGES.r.min + i * RANGES.r.step, RANGES.r),
);
const worstKnown = new Map<string, { r: number; ratio: number }>();
/** Kaydırıcının frekansları içinde kuleyi en çok sallayanı: öğrenci aynı sayıyı kaydırıcıyla bulur. */
function worstOf(params: TmdParams): { r: number; ratio: number } {
  const key = params.link === 'free' ? `free/${params.f}` : params.link;
  const known = worstKnown.get(key);
  if (known) return known;
  const tower = towerOf(params);
  const worst = R_STEPS.map((r) => ({ r, ratio: responseAt(tower, r).tower.ratio })).reduce((a, b) => (b.ratio > a.ratio ? b : a));
  worstKnown.set(key, worst);
  return worst;
}

const ratio = (label: string, symbol = '') => ({ kind: 'number', label, symbol, digits: 1 }) as const;

export const tmdSim: SimDefinition = {
  key: 'tmd',
  params: [
    {
      id: 'link',
      kind: 'choice',
      label: 'Tepedeki blok',
      symbol: '',
      options: LINKS,
      hint: tieUnits('Serbest blok rayda kayar; onu kuleye yay ve sönümleyici bağlar. Kilitli blok kuleyle birlikte gider.'),
    },
    {
      id: 'f',
      kind: 'number',
      label: 'Ayar oranı',
      symbol: 'f',
      unit: '',
      digits: 2,
      hint: tieUnits('Bloğun kendi frekansı, kuleninkinin katı olarak. Yalnızca serbest blokta etkilidir.'),
    },
    {
      id: 'r',
      kind: 'number',
      label: 'Frekans oranı',
      symbol: 'r',
      unit: '',
      digits: 2,
      hint: tieUnits('Rüzgârın frekansı, kulenin doğal frekansının katı olarak.'),
    },
  ],
  quantities: {
    f: { kind: 'number', label: 'Ayar oranı', symbol: 'f', digits: 2 },
    r: { kind: 'number', label: 'Frekans oranı', symbol: 'r', digits: 2 },
    tower: ratio('Kulenin genlik oranı', 'M₁'),
    /** Aynı rüzgârda, bloğu olmayan ve bloğu kilitli kule */
    bare: ratio('Bloksuz kulenin genlik oranı'),
    locked: ratio('Kilitli blokla kulenin genlik oranı'),
    /** Blok yoksa aşağıdaki üçü sayı değildir ("—") */
    block: ratio('Bloğun genlik oranı', 'M₂'),
    /** Bağlantının kuleyi çekişinin rüzgâr kuvvetine oranı (genlikler) */
    pull: { kind: 'number', label: 'Bloğun çekişi, rüzgârın katı', symbol: 'F₂/F₀', digits: 2 },
    /** Çekişin rüzgârdan geri kalışı [°]: 180° tam zıttır */
    lag: { kind: 'number', label: 'Çekişin faz açısı', symbol: 'φ', unit: '°', digits: 0 },
    worst: ratio('En kötü frekansta kulenin genlik oranı'),
    worstR: { kind: 'number', label: 'En kötü frekans', symbol: 'r', digits: 2 },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'f' || id === 'r') return RANGES[id];
    throw new Error(`tmd: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const state = parseTmdParams(params);
    const { link, f, r } = state;
    const { tower, block, pull } = responseAt(towerOf(state), r);
    const worst = worstOf(state);
    const others = (other: Link): number => responseAt(towerOf({ link: other, f }), r).tower.ratio;
    return {
      f,
      r,
      tower: tower.ratio,
      bare: others('none'),
      locked: others('locked'),
      block: block?.ratio ?? Number.NaN,
      pull: link === 'none' ? Number.NaN : pull,
      lag: block ? (block.lag * 180) / Math.PI : Number.NaN,
      worst: worst.ratio,
      worstR: worst.r,
    };
  },
};
