<script lang="ts">
  import fire from '../sprites/fire.webp?inline';
  import teapot from '../sprites/teapot.webp?inline';
  import { loop, sway } from '../engine';
  import Sprite from './Sprite.svelte';

  /** Kamp ateşinde kaynayan çaydanlık: odunlar, sehpa, alev ve ağzından yükselen buhar. `y` yerin çizgisi, `size` çaydanlığın boyu. */
  interface Props { x: number; y: number; size: number; t: number; opacity?: number }
  let { x, y, size, t, opacity = 1 }: Props = $props();
  const one = $derived(size / 100);
</script>

{#if opacity > 0.01}
  <g transform="translate({x} {y}) scale({one})" {opacity}>
    <ellipse cy="1" rx="44" ry="6" fill="#0b1b3a" opacity="0.18" />
    <g stroke-linecap="round" fill="none"><path d="M-30 -2L26 -9M30 -2L-26 -9" stroke="#6e431f" stroke-width="9" /><path d="M-28 -4L24 -10.5M28 -4L-24 -10.5" stroke="#b57a44" stroke-width="2.4" /></g>
    <g transform="translate(0 -8) scale({1 + 0.03 * sway(t, 0.37)} {1 + 0.08 * sway(t, 0.29)})"><Sprite src={fire} x={0} y={-21} size={46} /></g>
    <path d="M-34 0L-27 -42H27L34 0" fill="none" stroke="#46536f" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" /><path d="M-36 -42H36" stroke="#5f6e8e" stroke-width="5" stroke-linecap="round" />
    <Sprite src={teapot} x={0} y={-84 + 0.7 * sway(t, 0.13)} size={100} turn={0.7 * sway(t, 0.21)} />
    {#each [0, 1, 2, 3, 4, 5, 6, 7] as i (i)}
      {@const p = loop(t, 2.6, i / 8)}
      <circle cx={-47 - 22 * p + 6 * p * sway(t, 1.9, i * 2.4)} cy={-104 - 82 * p} r={4.5 + 14 * p} fill="#fff" stroke="#b9d6ee" stroke-width="0.8" opacity={0.95 * Math.min(1, p * 8) * (1 - p) ** 0.9} />
    {/each}
  </g>
{/if}
