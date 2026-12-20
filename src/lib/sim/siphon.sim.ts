import { formatNumber, joinValue } from '@/lib/format';
import { P_ATM } from '@/lib/physics/constants';
import { limitHeight, solveSiphon, type SiphonRegion } from '@/lib/physics/siphon';
import { formatById } from './display';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Torricelli ve sifon: büyük bir su deposu, sol çeperinde bir delik, sağında tepesi ve çıkış ucu
 * sürüklenebilen bir sifon hortumu. Delik ile sifonun ucu hep aynı derinliktedir (`drop`):
 * karşılaştırmayı bu bağ garanti eder. Akışkan sudur; sabittir. Yükseklikler serbest yüzeyden ölçülür.
 */
const DROP_RANGE: NumberRange = { min: -0.5, max: 2.5, step: 0.1 };
const CREST_RANGE: NumberRange = { min: 1, max: 10, step: 0.1 };

export interface SiphonParams {
  /** Çıkışın serbest yüzeyin altındaki derinliği h [m]; negatif: yüzeyin üstünde */
  drop: number;
  /** Tepenin serbest yüzeyin üstündeki yüksekliği H [m] */
  crest: number;
}

const DEFAULTS: SiphonParams = { drop: 1, crest: 2 };

/** Var olmayan değerin yazımı: birimsiz tek tire (ör. geçersiz bölgede sifonun hızı). */
export const NONE = '—';

/**
 * Görünümün ve sayfanın bölge uyarıları. Geçersiz bölgede kesin olgu yazılmaz ("0 m/s", "koptu"):
 * model o bölgeyi hesaplamaz.
 */
export const SIPHON_NOTICES: Readonly<Record<Exclude<SiphonRegion, 'flowing'>, string>> = {
  invalid:
    'Tepede basınç suyun buhar basıncına indi: √(2gh) hesabı burada geçerli değil. Gerçek sifon yavaşlar ya da kopar; ' +
    'model bu bölgeyi hesaplamaz. Delik akmayı sürdürür.',
  nearLimit:
    "Tepe, buhar basıncı sınırına 1\u202fm'den yakın. Sudaki çözünmüş hava burada açığa çıkıp tepede birikebilir; " +
    'gerçek bir sifon bu bölgede yavaşlayabilir ya da kopabilir.',
  noFlow: 'Çıkış yüzeyden aşağıda değil: düşü yok, ne delikten ne sifondan su akar.',
};

const clamp = (value: number, { min, max }: NumberRange) => Math.min(max, Math.max(min, value));
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * HESAP yolu için katı çözümleme: eksik parametre varsayılanla tamamlanır, verilen değer olduğu
 * gibi kullanılır (aralığa sıkıştırma yok), yanlış tip hata verir.
 */
export function parseSiphonParams(params: SimParams): SiphonParams {
  const number = (id: keyof SiphonParams): number => {
    const value = params[id];
    if (value === undefined) return DEFAULTS[id];
    if (isFiniteNumber(value)) return value;
    throw new TypeError(`siphon: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
  };
  return { drop: number('drop'), crest: number('crest') };
}

/** ETKİLEŞİM yolu: `patch`i önceki duruma uygular, bozuk değeri önceki değerle onarır, aralığa sıkıştırır. */
function applyPatch(patch: SimParams, previous?: SimParams): SiphonParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return {
    drop: clamp(isFiniteNumber(patch.drop) ? patch.drop : base.drop, DROP_RANGE),
    crest: clamp(isFiniteNumber(patch.crest) ? patch.crest : base.crest, CREST_RANGE),
  };
}

/**
 * Çıkışın (ve deliğin) yüzeye göre yeri, sözle: "yüzeyin 1,0 m altında", "yüzey düzeyinde",
 * "yüzeyin 0,5 m üstünde". Ekran okuyucu eksi işaretli derinlik okumaz (T26): tuvalin adı ve h
 * kaydırıcısının değer metni bunu kullanır.
 */
export function holePlace(drop: number): string {
  // Kaydırıcının adımında (0,1 m) sıfır, kayan noktanın kalıntısıyla da sıfırdır.
  if (Math.abs(drop) < 1e-9) return 'yüzey düzeyinde';
  const depth = joinValue({ value: formatNumber(Math.abs(drop), 1), unit: 'm' });
  return `yüzeyin ${depth} ${drop > 0 ? 'altında' : 'üstünde'}`;
}

/** Su için tepe ile çıkış arasındaki en büyük uzaklık [m] (≈ 10,09 m). */
export const SIPHON_LIMIT_HEIGHT = limitHeight();

export const siphonSim: SimDefinition = {
  key: 'siphon',
  params: [
    {
      id: 'crest',
      kind: 'number',
      label: 'Tepenin yüzeyin üstündeki yüksekliği',
      symbol: 'H',
      unit: 'm',
      digits: 1,
    },
    {
      id: 'drop',
      kind: 'number',
      label: 'Çıkışın yüzeyin altındaki derinliği',
      symbol: 'h',
      unit: 'm',
      digits: 1,
      hint: 'Delik ve sifonun ucu aynı derinlikte. Eksi değer: yüzeyin üstünde.',
      valueText: holePlace,
    },
  ],
  quantities: {
    drop: { kind: 'number', label: 'Çıkışın derinliği', symbol: 'h', unit: 'm', digits: 1 },
    crest: { kind: 'number', label: 'Tepenin yüksekliği', symbol: 'H', unit: 'm', digits: 1 },
    vHole: { kind: 'number', label: 'Delikten çıkış hızı', symbol: 'V', unit: 'm/s', digits: 2 },
    vSiphon: { kind: 'number', label: 'Sifondan çıkış hızı', symbol: 'V', unit: 'm/s', digits: 2 },
    pCrest: { kind: 'pressure', label: 'Tepede mutlak basınç', symbol: 'p_tepe' },
    pCrestGauge: { kind: 'pressure', label: 'Tepede gösterge basıncı', symbol: 'p_tepe' },
    // Aynı mutlak basınç, kPa cinsinden sayı: sayısal cevap alanı sabit birim ister.
    pCrestKpa: { kind: 'number', label: 'Tepede mutlak basınç', symbol: 'p_tepe', unit: 'kPa', digits: 1 },
    crestAboveOutlet: { kind: 'number', label: 'Tepe ile çıkış arası', symbol: 'H + h', unit: 'm', digits: 1 },
    ceiling: { kind: 'number', label: 'Buhar basıncı sınırının yüzeyden yüksekliği', symbol: 'H_sınır', unit: 'm', digits: 2 },
    limitHeight: {
      kind: 'number',
      label: 'Tepe ile çıkış arasındaki en büyük uzaklık',
      symbol: '(p_atm − p_v)/ρg',
      unit: 'm',
      digits: 2,
    },
    flowing: { kind: 'flag', label: 'Çıkış yüzeyin altında', symbol: '' },
    running: { kind: 'flag', label: 'Sifon dolu akıyor, model geçerli', symbol: '' },
    vaporAtCrest: { kind: 'flag', label: 'Tepe buhar basıncında', symbol: '' },
    nearLimit: { kind: 'flag', label: 'Buhar basıncı sınırına yakın', symbol: '' },
  },
  highlights: [],
  validity: {
    invalidWhen: ['vaporAtCrest'],
    doubtfulWhen: ['nearLimit'],
    affected: ['vSiphon', 'pCrest', 'pCrestGauge', 'pCrestKpa'],
    note:
      'Bu ayarlarda tepedeki basınç buhar basıncına iniyor ya da ona çok yaklaşıyor: sifon için √(2gh) hesabı ' +
      'burada güvenilir değil. Nedeni simülasyondaki uyarıda yazıyor.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'drop') return DROP_RANGE;
    if (id === 'crest') return CREST_RANGE;
    throw new Error(`siphon: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const { drop, crest } = parseSiphonParams(params);
    const r = solveSiphon({ drop, crest });
    return {
      drop,
      crest,
      vHole: r.vHole,
      vSiphon: r.vSiphon,
      pCrest: r.pCrestAbs,
      pCrestGauge: r.pCrestAbs - P_ATM,
      pCrestKpa: r.pCrestAbs / 1000,
      crestAboveOutlet: r.crestAboveOutlet,
      ceiling: r.ceiling,
      limitHeight: SIPHON_LIMIT_HEIGHT,
      flowing: r.flowing,
      running: r.running,
      vaporAtCrest: r.vaporAtCrest,
      nearLimit: r.nearLimit,
    };
  },
};

/** Büyüklüklerden bölge (bayraklar tek kaynaktır: fizik modülünün kararı). */
export function siphonRegion(q: SimQuantities): SiphonRegion {
  if (q.flowing !== true) return 'noFlow';
  if (q.vaporAtCrest === true) return 'invalid';
  return q.nearLimit === true ? 'nearLimit' : 'flowing';
}

/**
 * Tablonun, tuvalin ve özetin ortak yazımı: sayı yoksa (geçersiz bölge, akış yokken tepe) birimsiz
 * tek tire. Biçimleyicinin kendisi "— Pa" yazardı; tire bir ölçüm gibi birim taşımamalı.
 */
export function siphonText(q: SimQuantities, id: string): string {
  const value = q[id];
  if (typeof value === 'number' && !Number.isFinite(value)) return NONE;
  return formatById(siphonSim, q, id);
}
