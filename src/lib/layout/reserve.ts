/** Bir kavramın adaları için ayrılan yükseklikler. */
export interface IslandReserve {
  /** rem; `RESERVE_WIDTHS` ile aynı sırada ve uzunlukta */
  lab: number[];
  quiz: number[];
}

// Kavram başına bir dosya: `src/data/island-reserve/<kavram kimliği>.json`. Dosyaları `pnpm reserve`
// yazar (scripts/measure-reserve.mjs); elle düzenlenmez. Merdiveni ortak `island-reserve.json` tutar.
const files = import.meta.glob<IslandReserve>('/src/data/island-reserve/*.json', { eager: true, import: 'default' });

/** Kavram kimliği -> ölçülmüş değerler */
export const RESERVES: ReadonlyMap<string, IslandReserve> = new Map(
  Object.entries(files).map(([path, reserve]) => [path.slice(path.lastIndexOf('/') + 1, -'.json'.length), reserve]),
);

/** Kavramın ölçülmüş değerleri; ölçülmemişse `null` (yuva tutulmaz, yüksekliği `auto`dur; testler uyarır). */
export function reserveFor(canonicalId: string): IslandReserve | null {
  return RESERVES.get(canonicalId) ?? null;
}

/** Kademe başına bir özel özellik: "--reserve-0:123rem;--reserve-1:109rem;…" */
export function reserveStyle(values: readonly number[]): string {
  return values.map((rem, rung) => `--reserve-${rung}:${rem}rem`).join(';');
}
