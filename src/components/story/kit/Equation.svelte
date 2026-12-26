<script lang="ts">
  /** Denklem, parça parça: her terim renkli bir blok, altında günlük adı. Aralarına işaretler girer. `x` ortası, `y` üst kenarı. */
  interface Part { tex: string; name: string; color: string; width?: number }
  interface Props { x: number; y: number; parts: Part[]; signs: string[]; end?: string; opacity?: number; height?: number }
  let { x, y, parts, signs, end, opacity = 1, height = 62 }: Props = $props();
  const GAP = 20;
  const widthOf = (part: Part) => part.width ?? 78;
  const endWidth = $derived(end ? [...end].length * 8 + 26 : 0);
  const total = $derived(parts.reduce((sum, part) => sum + widthOf(part), 0) + GAP * (parts.length - 1) + (end ? GAP + endWidth : 0));
  const left = $derived(parts.map((_, i) => x - total / 2 + parts.slice(0, i).reduce((sum, part) => sum + widthOf(part) + GAP, 0)));
</script>

{#if opacity > 0.01}
  <g {opacity}>
    <rect x={x - total / 2 - 10} y={y - 10} width={total + 20} height={height + 20} rx="18" fill="#fff" opacity="0.96" />
    {#each parts as part, i (part.name)}
      <rect x={left[i]} {y} width={widthOf(part)} {height} rx="12" fill={part.color} />
      <rect x={left[i]! + 4} y={y + 3} width={widthOf(part) - 8} height="9" rx="4.5" fill="#fff" opacity="0.25" />
      <text x={left[i]! + widthOf(part) / 2} y={y + height * 0.5 + 2} text-anchor="middle" font-size="23" class="tex" fill="#fff">{part.tex}</text>
      <text x={left[i]! + widthOf(part) / 2} y={y + height - 9} text-anchor="middle" font-size="11.5" font-weight="700" fill="#fff">{part.name}</text>
      {#if signs[i]}<text x={left[i]! + widthOf(part) + GAP / 2} y={y + height / 2 + 8} text-anchor="middle" font-size="22" font-weight="700" fill="#1b2742">{signs[i]}</text>{/if}
    {/each}
    {#if end}<text x={x + total / 2 - endWidth / 2} y={y + height / 2 + 5} text-anchor="middle" font-size="14" font-weight="700" fill="#1b2742">{end}</text>{/if}
  </g>
{/if}
