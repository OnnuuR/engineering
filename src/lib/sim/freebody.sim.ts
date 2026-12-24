import { ARM, loadMoment, solveArm } from '@/lib/physics/arm';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Serbest cisim diyagramı: tabelayı taşıyan kol. Öğrenci kolu çevresinden ayırır (`pull`), kesilen her bağın
 * yerine bir kuvvet seçer (`pin`, `rope`, `hang`), kesmeden etkiyen kuvveti ekler (`other`) ve kolu bırakır
 * (`release`). Seçim simülasyonun DURUMUDUR: görevler, hazır ayarlar ve "Sıfırla" onu öbür parametreler gibi
 * okur ve yazar.
 */

/** Ayırmanın adımları: önce sınır üç bağı sırayla keser (1, 2, 3), sonra kol aşağı çekilir (4-6). */
export const PULL_RANGE: NumberRange = { min: 0, max: 6, step: 1 };
export const CUTS = 3;
export const PLACE_RANGE: NumberRange = { min: 0.4, max: 1.8, step: 0.1 };

/**
 * Her kesimin seçenekleri, düğmelerdeki sırayla. `fault` taşımayan seçenek doğru olandır; öbürleri belgelenmiş
 * yanılgılardandır. `none`: öğrenci o kesime henüz bir şey koymadı ya da koymayı unuttu.
 */
export const SITES = [
  {
    id: 'pin',
    name: 'Mafsal',
    ask: '1 numaralı kesim: mafsalın yerine ne koyarsın?',
    options: [
      { value: 'up', label: 'Tek kuvvet: düz yukarı' },
      { value: 'two', label: 'İki bileşen: yatay ve düşey' },
      { value: 'moment', label: 'İki bileşen ve bir moment' },
    ],
  },
  {
    id: 'rope',
    name: 'Halat',
    ask: '2 numaralı kesim: halatın yerine ne koyarsın?',
    options: [
      { value: 'vertical', label: 'Düz yukarı çeken kuvvet' },
      { value: 'axial', label: 'Kol boyunca çeken kuvvet' },
      { value: 'along', label: 'Halat boyunca çeken kuvvet' },
      { value: 'push', label: 'Halat boyunca iten kuvvet' },
    ],
  },
  {
    id: 'hang',
    name: 'Askı',
    ask: '3 numaralı kesim: askının yerine ne koyarsın?',
    options: [
      { value: 'up', label: 'Yukarı bir kuvvet' },
      { value: 'both', label: 'Biri yukarı, biri aşağı iki kuvvet' },
      { value: 'down', label: 'Aşağı bir kuvvet' },
    ],
  },
  {
    id: 'other',
    name: 'Başka',
    ask: 'Kesmeden etkiyen bir kuvvet var mı?',
    options: [
      { value: 'sign', label: 'Tabelanın ağırlığı' },
      { value: 'arm', label: 'Kolun ağırlığı' },
    ],
  },
] as const;
export type Site = (typeof SITES)[number];
export type SiteId = Site['id'];

export interface Picks {
  pin: 'none' | 'up' | 'two' | 'moment';
  rope: 'none' | 'vertical' | 'axial' | 'along' | 'push';
  hang: 'none' | 'up' | 'both' | 'down';
  other: 'none' | 'sign' | 'arm';
}
export interface FreebodyParams extends Picks {
  pull: number;
  d: number;
  release: boolean;
}

const DEFAULTS: FreebodyParams = { pull: 0, d: 1.2, release: false, pin: 'none', rope: 'none', hang: 'none', other: 'none' };
/** Dengeyi doğru kuran tek seçim */
export const COMPLETE: Picks = { pin: 'two', rope: 'along', hang: 'down', other: 'arm' };

const clamp = (value: number, { min, max }: NumberRange) => Math.min(max, Math.max(min, value));
const allowed = (site: Site, value: unknown): boolean => value === 'none' || site.options.some((option) => option.value === value);

export function parseFreebody(params: SimParams): FreebodyParams {
  const out: SimParams = { ...DEFAULTS };
  for (const [id, fallback] of Object.entries(DEFAULTS)) {
    const value = params[id];
    if (value === undefined) continue;
    const site = SITES.find((entry) => entry.id === id);
    const ok = site ? allowed(site, value) : typeof value === typeof fallback && (typeof value !== 'number' || Number.isFinite(value));
    if (!ok) throw new TypeError(`freebody: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    out[id] = value;
  }
  return out as unknown as FreebodyParams;
}

function applyPatch(patch: SimParams, previous?: SimParams): FreebodyParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const picks = Object.fromEntries(SITES.map((site) => [site.id, allowed(site, patch[site.id]) ? patch[site.id] : base[site.id]])) as unknown as Picks;
  const redrawn = SITES.some(({ id }) => picks[id] !== base[id]);
  const finite = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
  // Kuvvet koymak cismi ayırmaktır: mesnet yerindeyken tepkisi çizilmez. Değişen diyagram yeniden denenir.
  const pull = clamp(finite(patch.pull, redrawn || patch.release === true ? PULL_RANGE.max : base.pull), PULL_RANGE);
  const release = typeof patch.release === 'boolean' ? patch.release : redrawn ? false : base.release;
  return { pull, d: clamp(finite(patch.d, base.d), PLACE_RANGE), release, ...picks };
}

export type Fault =
  | 'pinMoment' | 'ropeVertical' | 'ropeAxial' | 'ropePush' | 'hangUp' | 'hangBoth' | 'otherSign'
  | 'noLoads' | 'bothNone' | 'ropeNone' | 'pinNone' | 'pinUp' | 'armNone' | 'hangNone';
/** `wrong`: kola böyle etkimeyen bir ok var; `missing`: gerekli tepki yok, kol durmaz; `silent`: yük yok, kol durur ama başka bir cisimdir. */
export type FaultKind = 'wrong' | 'missing' | 'silent';

/** Kusurun türü ve hangi kesimde olduğu; `also`: aynı kusurun ikinci kesimi */
export const FAULTS: Readonly<Record<Fault, { kind: FaultKind; site: SiteId; also?: SiteId }>> = {
  pinMoment: { kind: 'wrong', site: 'pin' },
  ropeVertical: { kind: 'wrong', site: 'rope' },
  ropeAxial: { kind: 'wrong', site: 'rope' },
  ropePush: { kind: 'wrong', site: 'rope' },
  hangUp: { kind: 'wrong', site: 'hang' },
  hangBoth: { kind: 'wrong', site: 'hang' },
  otherSign: { kind: 'wrong', site: 'other' },
  noLoads: { kind: 'silent', site: 'hang' },
  bothNone: { kind: 'missing', site: 'pin', also: 'rope' },
  ropeNone: { kind: 'missing', site: 'rope' },
  pinNone: { kind: 'missing', site: 'pin' },
  pinUp: { kind: 'missing', site: 'pin' },
  armNone: { kind: 'silent', site: 'other' },
  hangNone: { kind: 'silent', site: 'hang' },
};

/** Bırakılan diyagramın ilk kusuru; `null`: diyagram doğru. Önce kola böyle etkimeyen ok, sonra eksik olan. */
export function faultOf({ pin, rope, hang, other }: Picks): Fault | null {
  if (pin === 'moment') return 'pinMoment';
  if (rope === 'vertical') return 'ropeVertical';
  if (rope === 'axial') return 'ropeAxial';
  if (rope === 'push') return 'ropePush';
  if (hang === 'up') return 'hangUp';
  if (hang === 'both') return 'hangBoth';
  if (other === 'sign') return 'otherSign';
  if (hang === 'none' && other === 'none') return 'noLoads';
  if (pin === 'none' && rope === 'none') return 'bothNone';
  if (rope === 'none') return 'ropeNone';
  if (pin === 'none') return 'pinNone';
  if (pin === 'up') return 'pinUp';
  if (other === 'none') return 'armNone';
  if (hang === 'none') return 'hangNone';
  return null;
}

export const isolated = (p: FreebodyParams): boolean => p.pull === PULL_RANGE.max;
export const balancedOf = (p: FreebodyParams): boolean => isolated(p) && p.release && faultOf(p) === null;

/** Sınırın kestiği bağ sayısı: gösterinin ara değerlerinde tamamlanan kesimler sayılır. */
export const cutsOf = (pull: number): number => Math.min(CUTS, Math.floor(pull + 1e-9));

function pullText(value: number): string {
  if (value === PULL_RANGE.min) return 'kol yerinde';
  if (value === PULL_RANGE.max) return 'kol ayrıldı';
  return value <= CUTS ? `sınır ${cutsOf(value)} bağı kesti` : 'kol çekiliyor';
}

export const freebodySim: SimDefinition = {
  key: 'freebody',
  params: [
    { id: 'pull', kind: 'number', label: 'Kolu çevresinden ayır', symbol: '', unit: 'adım', digits: 0, valueText: pullText },
    { id: 'd', kind: 'number', label: 'Tabelanın mafsaldan uzaklığı', symbol: 'd', unit: 'm', digits: 1 },
    { id: 'release', kind: 'toggle', label: 'Kolu bırak', symbol: '' },
    ...SITES.map(({ id, name, options }) => ({
      id,
      kind: 'choice' as const,
      label: name,
      symbol: '',
      options: [{ value: 'none', label: 'Boş' }, ...options],
    })),
  ],
  // Tepkiler her durumda DOĞRU diyagramın çözümüdür; görünüm onları diyagram kurulmadan yazmaz.
  quantities: {
    tension: { kind: 'number', label: 'Halatın çekmesi', symbol: 'T', unit: 'N', digits: 0 },
    ax: { kind: 'number', label: 'Mafsal, yatay', symbol: 'A_x', unit: 'N', digits: 0 },
    ay: { kind: 'number', label: 'Mafsal, düşey', symbol: 'A_y', unit: 'N', digits: 0 },
    moment: { kind: 'number', label: 'Yüklerin mafsala göre momenti', symbol: 'M_A', unit: 'N·m', digits: 0 },
    cuts: { kind: 'number', label: 'Sınırın kestiği bağ sayısı', symbol: '', unit: '', digits: 0 },
    balanced: { kind: 'flag', label: 'Diyagram doğru ve kol dengede', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'pull') return PULL_RANGE;
    if (id === 'd') return PLACE_RANGE;
    throw new Error(`freebody: "${id}" sayısal bir parametre değil`);
  },
  normalize: (patch, previous) => ({ ...applyPatch(patch, previous) }),
  solve(params): SimQuantities {
    const p = parseFreebody(params);
    // Kayan nokta artığı (359,99999…) eşik koşulunu tablodan ayırmasın: 1e-9 N'a yuvarlanır.
    const clean = (v: number) => Math.round(v * 1e9) / 1e9;
    const { tension, ax, ay } = solveArm(p.d, ARM);
    return { tension: clean(tension), ax: clean(ax), ay: clean(ay), moment: clean(loadMoment(p.d)), cuts: cutsOf(p.pull), balanced: balancedOf(p) };
  },
};
