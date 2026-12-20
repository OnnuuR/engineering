import { formatNumber, joinValue } from '@/lib/format';
import {
  CHORD,
  DYNAMIC_PRESSURE,
  PROFILE_IDS,
  SPEED,
  arrivalGapMs,
  equalTransitLiftCoefficient,
  liftCoefficient,
  peakMach,
  type ProfileId,
} from '@/lib/physics/airfoil';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Kanat ve duman çizgisi: rüzgâr tünelinde 1 m veterli bir kanat kesiti, hava 30 m/s. Öğrenci hücum
 * açısını ve kanadı (kamburlu, simetrik, sırtüstü) seçer. Model: Joukowski kanadı çevresinde
 * potansiyel akış, dolaşım Kutta koşuluyla (`physics/airfoil.ts`).
 *
 * Aralık modelin savunulabildiği yerde kesilir (−10..10°): tutunma kaybı modelin dışındadır, uyarı
 * bölgesi yoktur, ulaşılabilen her durumda bütün büyüklükler kesin bir sayıdır. Yüzeydeki en büyük
 * Mach 0,23 (birim testi). 21 açı × 3 kanat = 63 durum.
 */
const ALPHA_RANGE: NumberRange = { min: -10, max: 10, step: 1 };
export const AIRFOIL_ALPHA_RANGE: Readonly<NumberRange> = ALPHA_RANGE;
export const AIRFOIL_PROFILES = PROFILE_IDS;

export interface AirfoilParams {
  /** Hücum açısı [°]; artı: burun yukarı */
  alpha: number;
  profile: ProfileId;
}

const DEFAULTS: AirfoilParams = { alpha: 4, profile: 'cambered' };

const isProfile = (v: unknown): v is ProfileId => typeof v === 'string' && (PROFILE_IDS as readonly string[]).includes(v);
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (value: number, { min, max }: NumberRange): number => Math.min(max, Math.max(min, value));
/** Kaydırıcının adımına oturtur: dışarıdan gelen tam sayı olmayan açı önbelleklere yeni durum eklemez. */
const toStep = (value: number, { min, step }: NumberRange): number => min + Math.round((value - min) / step) * step;

/**
 * HESAP yolu için katı çözümleme: eksik parametre varsayılanla tamamlanır, verilen değer olduğu gibi
 * kullanılır (aralığa sıkıştırma yok), yanlış tip hata verir.
 */
export function parseAirfoilParams(params: SimParams): AirfoilParams {
  const alpha = params.alpha ?? DEFAULTS.alpha;
  const profile = params.profile ?? DEFAULTS.profile;
  if (!isFiniteNumber(alpha)) throw new TypeError(`airfoil: "alpha" sonlu bir sayı olmalı (gelen: ${JSON.stringify(alpha)})`);
  if (!isProfile(profile)) throw new TypeError(`airfoil: bilinmeyen kanat ${JSON.stringify(profile)}`);
  return { alpha, profile };
}

/** ETKİLEŞİM yolu: `patch`i önceki duruma uygular, bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): AirfoilParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return {
    alpha: clamp(toStep(isFiniteNumber(patch.alpha) ? patch.alpha : base.alpha, ALPHA_RANGE), ALPHA_RANGE),
    profile: isProfile(patch.profile) ? patch.profile : base.profile,
  };
}

/**
 * Hücum açısının sözle okunuşu (ekran okuyucu, `aria-valuetext`): eksi işaret okunmaz, anlamı
 * söylenir ("burun 4° aşağı").
 */
export function alphaText(alpha: number): string {
  if (Math.abs(alpha) < 1e-9) return 'veter akışa paralel';
  return `burun ${joinValue({ value: formatNumber(Math.abs(alpha), 0), unit: '°' })} ${alpha > 0 ? 'yukarı' : 'aşağı'}`;
}

/** Sıfır taşıma açısında sin(α + β) kayan nokta artığı bırakır (≈ 1e−17): tam sıfıra oturtulur. */
const snap = (v: number): number => (Math.abs(v) < 1e-9 ? 0 : v);

export const airfoilSim: SimDefinition = {
  key: 'airfoil',
  params: [
    { id: 'alpha', kind: 'number', label: 'Hücum açısı', symbol: 'α', unit: '°', digits: 0, valueText: alphaText },
    {
      id: 'profile',
      kind: 'choice',
      label: 'Kanat',
      symbol: '',
      options: [
        { value: 'cambered', label: 'Kamburlu' },
        { value: 'symmetric', label: 'Simetrik' },
        { value: 'inverted', label: 'Sırtüstü' },
      ],
    },
  ],
  quantities: {
    alpha: { kind: 'number', label: 'Hücum açısı', symbol: 'α', unit: '°', digits: 0 },
    speed: { kind: 'number', label: 'Hava hızı', symbol: 'V', unit: 'm/s', digits: 0 },
    cl: { kind: 'number', label: 'Taşıma katsayısı', symbol: 'c_l', unit: '', digits: 2 },
    /** Açıklığın metresi başına taşıma [N/m]; artı: yukarı */
    lift: { kind: 'number', label: 'Taşıma', symbol: 'L′', unit: 'N/m', digits: 0 },
    /** Taşımanın büyüklüğü |L′| [N/m]: metinde işaretsiz yazılır, yönü çizimdeki ok ve tablo söyler */
    liftAbs: { kind: 'number', label: 'Taşımanın büyüklüğü', symbol: '|L′|', unit: 'N/m', digits: 0 },
    /** Eşit geçiş kuramının bu kanat için verdiği taşıma [N/m] (açıya bağlı değil) */
    liftEqualTransit: { kind: 'number', label: 'Eşit geçiş kuramının taşıması', symbol: 'L′', unit: 'N/m', digits: 0 },
    /** Yüzeye yakın zerre çiftinin firar kenarına varış farkı (alt − üst) [ms]; artı: üstteki önce varır */
    gapMs: { kind: 'number', label: 'Firar kenarına varış farkı', symbol: 'Δt', unit: 'ms', digits: 1 },
    gapAbsMs: { kind: 'number', label: 'Firar kenarına varış farkı (büyüklük)', symbol: '|Δt|', unit: 'ms', digits: 1 },
    peakMach: { kind: 'number', label: 'Yüzeydeki en büyük Mach sayısı', symbol: 'Ma', unit: '', digits: 2 },
    symmetric: { kind: 'flag', label: 'Kanat simetrik', symbol: '' },
    inverted: { kind: 'flag', label: 'Kanat sırtüstü', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'alpha') return ALPHA_RANGE;
    throw new Error(`airfoil: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const { alpha, profile } = parseAirfoilParams(params);
    const cl = snap(liftCoefficient(profile, alpha));
    const gapMs = snap(arrivalGapMs(profile, alpha));
    const lift = cl * DYNAMIC_PRESSURE * CHORD;
    return {
      alpha,
      speed: SPEED,
      cl,
      lift,
      liftAbs: Math.abs(lift),
      liftEqualTransit: snap(equalTransitLiftCoefficient(profile)) * DYNAMIC_PRESSURE * CHORD,
      gapMs,
      gapAbsMs: Math.abs(gapMs),
      peakMach: peakMach(profile, alpha),
      symmetric: profile === 'symmetric',
      inverted: profile === 'inverted',
    };
  },
};
