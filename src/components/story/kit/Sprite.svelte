<script lang="ts">
  /** Hazır çizim (`sprites/*.webp`, `?inline` ile içe aktarılır). `x`, `y` ortasıdır; `size` kenarı. */
  interface Props { src: string; x: number; y: number; size: number; turn?: number; flip?: boolean; opacity?: number }
  let { src, x, y, size, turn = 0, flip = false, opacity = 1 }: Props = $props();
</script>

{#if opacity > 0.01}
  <image href={src} width={size} height={size} x={-size / 2} y={-size / 2} {opacity} transform="translate({x} {y}) rotate({turn}) scale({flip ? -1 : 1} 1)" />
{/if}
