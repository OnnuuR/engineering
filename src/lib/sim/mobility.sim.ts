import { actualMobility, countOf, traceOf, type Chain } from '@/lib/physics/mobility';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Serbestlik derecesi (`physics/mobility.ts`): öğrenci halkadaki çubuk sayısını seçer, ara çubuk takar ve kolları eşit
 * ve paralel yapar. Sayım (F) yalnızca uzuv ve mafsal sayısından, iz ise zincirin gerçek hareketinden gelir; ikisi
 * yalnızca eşit ve paralel kollara ara çubuk takılınca ayrılır (`special`).
 */
const RING: NumberRange = { min: 3, max: 5, step: 1 };
const DEFAULTS: Chain = { ring: 4, brace: false, parallel: false };

const isRing = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= RING.min;

/**
 * HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz. Halka kaydırıcıdan büyük olabilir:
 * sayım her halkada geçerlidir, iz ise yalnızca çizilen halkalarda hesaplanır.
 */
export function parseChain(params: SimParams): Chain {
  const { ring = DEFAULTS.ring, brace = DEFAULTS.brace, parallel = DEFAULTS.parallel } = params;
  const bad = (id: string, value: unknown): never => {
    throw new TypeError(`mobility: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
  };
  if (!isRing(ring)) return bad('ring', ring);
  if (typeof brace !== 'boolean') return bad('brace', brace);
  if (typeof parallel !== 'boolean' || (parallel && ring !== 4)) return bad('parallel', parallel);
  return { ring, brace, parallel };
}

/**
 * ETKİLEŞİM yolu. Eşit ve paralel kollar yalnızca dört çubuklu halkada vardır: açılınca halka dörde döner, halka
 * değişince kapanır. Gösterinin ara değerleri tam sayıya yuvarlanır.
 */
function applyPatch(patch: SimParams, previous?: SimParams): Chain {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const { ring: wanted } = patch;
  const ring = typeof wanted === 'number' && Number.isFinite(wanted) ? Math.round(Math.min(RING.max, Math.max(RING.min, wanted))) : base.ring;
  const brace = typeof patch.brace === 'boolean' ? patch.brace : base.brace;
  const parallel = typeof patch.parallel === 'boolean' ? patch.parallel : base.parallel && ring === 4;
  return { ring: parallel ? 4 : ring, brace, parallel };
}

export const mobilitySim: SimDefinition = {
  key: 'mobility',
  params: [
    { id: 'ring', kind: 'number', label: 'Halkadaki çubuk (gövde dahil)', symbol: '', unit: '', digits: 0, valueText: (value) => `gövde dahil ${value} çubuk` },
    { id: 'brace', kind: 'toggle', label: 'Ara çubuk tak', symbol: '', hint: 'Gövdeye mafsallı iki çubuğu birbirine bağlar.' },
    { id: 'parallel', kind: 'toggle', label: 'Kolları eşit ve paralel yap', symbol: '', hint: 'Halka dört çubuğa döner, karşılıklı çubuklar eşitlenir.' },
  ],
  quantities: {
    links: { kind: 'number', label: 'Uzuv sayısı (gövde dahil)', symbol: 'n', digits: 0 },
    joints: { kind: 'number', label: 'Mafsal sayısı', symbol: 'j', digits: 0 },
    brought: { kind: 'number', label: 'Çubukların getirdiği hareket', symbol: '3(n − 1)', digits: 0 },
    taken: { kind: 'number', label: 'Mafsalların aldığı hareket', symbol: '2j', digits: 0 },
    mobility: { kind: 'number', label: 'Sayımın verdiği serbestlik', symbol: 'F', digits: 0 },
    /** Zincirin gerçekten kaç bağımsız hareketi var: kalemin izinin boyutu */
    actual: { kind: 'number', label: 'Gereken motor', symbol: '', digits: 0 },
    /** İz çizgiyken uzunluğu, lekeyken alanı; öbür hâllerde tanımsız */
    traceLength: { kind: 'number', label: 'Çizginin uzunluğu', symbol: '', unit: 'cm', digits: 1 },
    traceArea: { kind: 'number', label: 'Lekenin alanı', symbol: '', unit: 'cm²', digits: 1 },
    special: { kind: 'flag', label: 'Sayım kilitli diyor, mekanizma yürüyor', symbol: '' },
  },
  highlights: [],
  validity: {
    invalidWhen: [],
    doubtfulWhen: ['special'],
    affected: [],
    note: 'Simülasyondaki kollar eşit ve paralel: sayım 0 verdiği hâlde mekanizma yürüyor.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'ring') return RING;
    throw new Error(`mobility: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const chain = parseChain(params);
    const count = countOf(chain);
    const actual = actualMobility(chain);
    const trace = chain.ring <= RING.max ? traceOf(chain) : null;
    return {
      ...count,
      actual,
      traceLength: trace?.kind === 'line' ? trace.length : Number.NaN,
      traceArea: trace?.kind === 'area' ? trace.area : Number.NaN,
      special: actual > Math.max(0, count.mobility),
    };
  },
};
