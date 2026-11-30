import { isLiquidId, type LiquidId } from '@/lib/physics/hydrostatic';
import { hydrostaticSim, type HydrostaticParams } from '@/lib/sim/hydrostatic.sim';

type SliderId = Exclude<keyof HydrostaticParams, 'fluid'>;

/** Kaydırıcının durabildiği değerler; deponun adıma oturtma kuralıyla aynı yazılır (1,1; 1,2; …). */
export function sliderValues(id: SliderId): number[] {
  const { min, max, step } = hydrostaticSim.range(id, hydrostaticSim.defaults());
  const count = Math.round((max - min) / step);
  return Array.from({ length: count + 1 }, (_, index) => Number((min + index * step).toPrecision(12)));
}

/** Sıvı seçiminin sunduğu seçenekler. */
function liquidChoices(): LiquidId[] {
  const fluid = hydrostaticSim.params.find((param) => param.id === ('fluid' satisfies keyof HydrostaticParams));
  if (fluid?.kind !== 'choice') throw new Error('hydrostatic: "fluid" bir seçim parametresi olmalı');
  return fluid.options.map((option) => option.value).filter(isLiquidId);
}

/** Kontrol ızgarası: öğrencinin kaydırıcılar ve sıvı seçimiyle ulaşabildiği bütün durumlar. */
export function controlGrid(): HydrostaticParams[] {
  const heights = sliderValues('h');
  const areas = sliderValues('a2');
  return liquidChoices().flatMap((fluid) => heights.flatMap((h) => areas.map((a2) => ({ fluid, h, a2 }))));
}
