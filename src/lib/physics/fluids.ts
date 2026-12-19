export type FluidId = 'water' | 'air' | 'oil';

export interface Fluid {
  readonly id: FluidId;
  /** Yoğunluk [kg/m³] */
  readonly density: number;
  /** Buhar basıncı [Pa, mutlak]. `null`: bu modelde kavitasyon sınırı tanımlı değil. */
  readonly vaporPressure: number | null;
  /** Ses hızı [m/s] */
  readonly soundSpeed: number;
  /** Gaz mı? Mach sayısı uyarısı yalnızca gazlar için anlamlıdır. */
  readonly isGas: boolean;
}

/**
 * 20 °C civarı, öğretim amaçlı yuvarlatılmış değerler.
 * Yuvarlama bilinçlidir: "su için 1 m/s ≈ 0,5 kPa" gibi akılda kalan sayılar
 * ρ = 1000 kg/m³ ile tam çıkar; gerçek değer (998 kg/m³) farkı %0,2'dir.
 */
export const FLUIDS: Readonly<Record<FluidId, Fluid>> = {
  water: { id: 'water', density: 1000, vaporPressure: 2339, soundSpeed: 1482, isGas: false },
  air: { id: 'air', density: 1.2, vaporPressure: null, soundSpeed: 343, isGas: true },
  oil: { id: 'oil', density: 900, vaporPressure: null, soundSpeed: 1400, isGas: false },
};

/**
 * Sıkıştırılamazlık varsayımının makul sayıldığı Mach sınırı. Gaz kullanan her model (bugün
 * yalnızca Venturi) aynı sınırı kullanır.
 */
export const MACH_LIMIT = 0.3;

export function isFluidId(value: unknown): value is FluidId {
  return typeof value === 'string' && Object.hasOwn(FLUIDS, value);
}
