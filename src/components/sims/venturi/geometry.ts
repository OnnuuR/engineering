import { areaAt, type VenturiInput } from '@/lib/physics/venturi';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Venturi sahnesinin yerleşimi ve borunun tuvaldeki biçimi. Çizim (`renderer.ts`) ve ölçme
 * tüplerinin geometrisi (`probes.ts`) buradan okur.
 */
export interface Layout {
  width: number;
  height: number;
  pipeLeft: number;
  pipeRight: number;
  centerY: number;
  maxRadius: number;
  /** Basınç grafiğinin üst ve alt kenarı */
  topY: number;
  clipY: number;
  barWidth: number;
  compact: boolean;
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const padX = compact ? 8 : 18;
  return {
    width,
    height,
    pipeLeft: padX,
    pipeRight: width - padX,
    centerY: height * 0.76,
    maxRadius: height * 0.125,
    topY: height * 0.05,
    clipY: height * 0.53,
    barWidth: Math.max(24, Math.min(54, width * 0.085)),
    compact,
  };
}

/** Borunun boyuna konum (0 = giriş ağzı, 1 = çıkış ağzı) → tuvalde x [px]. */
export function xToPx(layout: Layout, x: number): number {
  return layout.pipeLeft + x * (layout.pipeRight - layout.pipeLeft);
}

/** Borunun o konumdaki çizilen yarıçapı [px]: kesit dairesel, yarıçap alanın kareköküyle değişir. */
export function radiusAt(layout: Layout, x: number, input: VenturiInput): number {
  return layout.maxRadius * Math.sqrt(areaAt(x, input.a1, input.a2) / input.a1);
}
