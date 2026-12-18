import data from '@/data/island-reserve.json';

/** Bir kavramın adaları için ayrılan yükseklikler. */
export interface IslandReserve {
  /** rem; `RESERVE_WIDTHS` ile aynı sırada ve uzunlukta */
  lab: number[];
  quiz: number[];
}

// Dosyayı `pnpm reserve` yazar (scripts/measure-reserve.mjs); elle düzenlenmez.
const measured = new Map<string, IslandReserve>(Object.entries(data.concepts));

/** Kavramın ölçülmüş değerleri; ölçülmemişse `null` (yuva tutulmaz, yüksekliği `auto`dur; testler uyarır). */
export function reserveFor(canonicalId: string): IslandReserve | null {
  return measured.get(canonicalId) ?? null;
}

/** Kademe başına bir özel özellik: "--reserve-0:123rem;--reserve-1:109rem;…" */
export function reserveStyle(values: readonly number[]): string {
  return values.map((rem, rung) => `--reserve-${rung}:${rem}rem`).join(';');
}
