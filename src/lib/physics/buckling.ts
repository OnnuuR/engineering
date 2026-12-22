/**
 * Euler burkulması: merkezî basma altında narin, düz, elastik kolon. Saf işlevler.
 * Birimler: boy m, kesit mm, E GPa, gerilme MPa, yük kN.
 *
 * Kritik yük P_kr = π²EI/(KL)²; yalnızca σ_kr ≤ σ_akma iken, yani λ ≥ λ_s = π√(E/σ_akma) iken geçerlidir.
 */
export type EndsId = 'pinned' | 'cantilever' | 'fixedPinned' | 'fixed';
export type SectionId = 'round' | 'flat';
export type MaterialId = 'strong' | 'steel' | 'aluminium';

/** Etkin boy katsayısı K (ankastre-mafsalda kuramsal değer 0,699; ders kitaplarının 0,7'si). */
export const END_FACTORS: Readonly<Record<EndsId, number>> = { pinned: 1, cantilever: 2, fixedPinned: 0.7, fixed: 0.5 };

/** E [GPa] ve akma dayanımı [MPa]. Alüminyumun dayanımı sıradan çelikle aynıdır: aralarında yalnızca E değişir. */
export const MATERIALS: Readonly<Record<MaterialId, { e: number; yield: number }>> = {
  strong: { e: 200, yield: 500 },
  steel: { e: 200, yield: 250 },
  aluminium: { e: 70, yield: 250 },
};

export interface SectionProps {
  /** Alan [mm²] */
  area: number;
  /** En küçük atalet momenti [mm⁴] */
  inertia: number;
}

export const roundSection = (d: number): SectionProps => ({ area: (Math.PI * d ** 2) / 4, inertia: (Math.PI * d ** 4) / 64 });
/** Dikdörtgen kesit; atalet momenti kısa kenar yönündeki eğilmenindir (zayıf eksen). */
export const flatSection = (a: number, b: number): SectionProps => ({ area: a * b, inertia: (Math.max(a, b) * Math.min(a, b) ** 3) / 12 });

/** Ø20 mm çubuk ile 40 × 8 mm lama: alanları neredeyse eşit (314 ve 320 mm²). */
export const SECTIONS: Readonly<Record<SectionId, SectionProps>> = { round: roundSection(20), flat: flatSection(40, 8) };

export interface ColumnInput {
  /** Boy [m] */
  length: number;
  k: number;
  section: SectionProps;
  /** E [GPa] */
  e: number;
  /** Akma dayanımı [MPa] */
  yield: number;
}

export interface ColumnResult {
  /** Etkin boy KL [m] */
  effective: number;
  /** Atalet yarıçapı [mm] */
  gyration: number;
  slenderness: number;
  /** Euler'in geçerli olduğu en küçük narinlik */
  limit: number;
  /** Euler'in kritik yükü [kN] ve gerilmesi [MPa]; bodur kolonda bir öngörü değildir */
  critical: number;
  criticalStress: number;
  /** Ezilme yükü A·σ_akma [kN] */
  crush: number;
  /** Bodur kolon: önce akma gelir, Euler geçersizdir */
  stocky: boolean;
}

export function solveColumn({ length, k, section, e, yield: strength }: ColumnInput): ColumnResult {
  const effective = k * length;
  const gyration = Math.sqrt(section.inertia / section.area);
  const slenderness = (effective * 1000) / gyration;
  const limit = Math.PI * Math.sqrt((e * 1000) / strength);
  // GPa·mm⁴/m² = (10³ N/mm²)·mm⁴/(10⁶ mm²) = 10⁻³ N = 10⁻⁶ kN
  const critical = (Math.PI ** 2 * e * section.inertia) / effective ** 2 / 1e6;
  return {
    effective,
    gyration,
    slenderness,
    limit,
    critical,
    criticalStress: (critical * 1000) / section.area,
    crush: (section.area * strength) / 1000,
    stocky: slenderness < limit,
  };
}

/** Baştaki eğriliğin boya oranı (L/500). */
export const INITIAL_BOW = 1 / 500;

/**
 * Yükün, burkulma biçimindeki küçük bir başlangıç eğriliğini kaç katına çıkardığı: 1/(1 − P/P_kr).
 * Eğrilik birinci burkulma biçimindeyse çarpan dört uç bağlantısında da doğrusal kuramın kesin sonucudur.
 */
export const growthFactor = (ratio: number): number => 1 / (1 - ratio);

/** tan z = z denkleminin ilk kökü: ankastre-mafsallı kolonda kL */
export const FIXED_PINNED_ROOT = 4.493409457909064;

const fixedPinned = (s: number): number => Math.sin(FIXED_PINNED_ROOT * s) - s * Math.sin(FIXED_PINNED_ROOT);
let peak = 0;
for (let i = 0; i <= 2000; i++) peak = Math.max(peak, fixedPinned(i / 2000));

/**
 * Burkulma biçimi: alttan `t` (0-1) yüksekliğindeki yana sapma, en büyüğü 1. Ankastre uç alttadır;
 * ankastre-mafsalda ve konsolda üst uç sırasıyla mafsallı ve serbesttir.
 */
export function modeShape(ends: EndsId, t: number): number {
  switch (ends) {
    case 'pinned':
      return Math.sin(Math.PI * t);
    case 'cantilever':
      return 1 - Math.cos((Math.PI * t) / 2);
    case 'fixedPinned':
      return fixedPinned(1 - t) / peak;
    case 'fixed':
      return (1 - Math.cos(2 * Math.PI * t)) / 2;
  }
}

/** Etkin boyun kolondaki yeri: yarım dalganın alt ve üst ucu (alttan oran). Konsolda dalganın alt yarısı kolonun altında kalır. */
export function halfWave(ends: EndsId): readonly [from: number, to: number] {
  switch (ends) {
    case 'pinned':
      return [0, 1];
    case 'cantilever':
      return [-1, 1];
    case 'fixedPinned':
      return [1 - END_FACTORS.fixedPinned, 1];
    case 'fixed':
      return [0.25, 0.75];
  }
}
