<script lang="ts">
  import { laneOf, type Around } from './around';

  /**
   * Cisimlerin çevresinden akan taneler, arkalarında kısa izleriyle. `axis` akışın ekseni, `half` yarı yüksekliği; `travel`
   * serbest akışın o ana dek aldığı yol, `trail` izin boyu (hızla orantılı verilir; yavaşlayan tanenin izi kendiliğinden
   * kısalır). `gap` tanelerin arası; `guide` yolların silik çizgileri.
   */
  interface Props extends Around { axis: number; half: number; travel: number; trail?: number; lanes?: number; gap?: number; width?: number; guide?: number; color?: string; opacity?: number }
  let { x0, x1, bodies, wall, axis, half, travel, trail = 14, lanes = 12, gap = 90, width = 2.6, guide = 0, color = '#fff', opacity = 1 }: Props = $props();

  const paths = $derived(Array.from({ length: lanes }, (_, i) => laneOf(half * (((i + 0.5) / lanes) * 2 - 1) * 0.96, { x0, x1, bodies, wall })));
  const trails = $derived(
    paths.flatMap(({ length, at }, i) => {
      const count = Math.max(1, Math.round(length / gap));
      return Array.from({ length: count }, (_, j) => {
        // Altın oran: çizgiden çizgiye kayan, düzenli görünmeyen aralık
        const start = ((j + ((i * 0.61803398875) % 1) + 0.28 * ((j * 0.7548776662 + i * 0.31) % 1)) * length) / count;
        const now = (((travel + start) % length) + length) % length;
        const points = [0, 0.5, 1].map((share) => at(Math.max(0, now - trail * share)));
        return { d: `M${points.map(({ x, y }) => `${x.toFixed(1)} ${(axis + y).toFixed(1)}`).join('L')}`, dim: (i * 0.37) % 1 };
      });
    }),
  );
</script>

{#if opacity > 0.01}
  <g fill="none" stroke={color} stroke-width={width} stroke-linecap="round" stroke-linejoin="round" {opacity}>
    {#if guide > 0.01}
      <path d={paths.map(({ length, at }) => `M${Array.from({ length: 41 }, (_, i) => at((length * i) / 40)).map(({ x, y }) => `${x.toFixed(1)} ${(axis + y).toFixed(1)}`).join('L')}`).join('')} stroke-width="1.2" opacity={guide} />
    {/if}
    {#each trails as { d, dim }, i (i)}<path {d} opacity={0.62 + 0.34 * dim} />{/each}
  </g>
{/if}
