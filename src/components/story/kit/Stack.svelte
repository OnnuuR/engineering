<script lang="ts">
  /** Üst üste paylar: cam bir tüpte renkli dilimler. Paylar değişir, tüpün boyu (toplam) aynı kalır. `y` tabanıdır. */
  interface Props { x: number; y: number; width?: number; parts: { value: number; color: string; label?: string }[]; opacity?: number }
  let { x, y, width = 60, parts, opacity = 1 }: Props = $props();
  const uid = $props.id();
  const total = $derived(parts.reduce((sum, part) => sum + part.value, 0));
  const placed = $derived(parts.map((part, i) => ({ ...part, top: y - parts.slice(0, i + 1).reduce((sum, p) => sum + p.value, 0) })));
</script>

{#if opacity > 0.01}
  <g {opacity}>
    <defs><clipPath id="{uid}-tube"><rect x={x - width / 2} y={y - total} {width} height={total} rx="8" /></clipPath></defs>
    <rect x={x - width / 2 - 4} y={y - total - 4} width={width + 8} height={total + 8} rx="12" fill="#fff" opacity="0.95" />
    <g clip-path="url(#{uid}-tube)">
      {#each placed as part, i (i)}
        <rect x={x - width / 2} y={part.top} {width} height={part.value + 0.5} fill={part.color} />
        {#if part.label && part.value > 13}<text {x} y={part.top + part.value / 2 + 4} text-anchor="middle" font-size="11.5" font-weight="700" fill="#fff">{part.label}</text>{/if}
      {/each}
      <rect x={x - width / 2 + 4} y={y - total + 5} width="5" height={total - 10} rx="2.5" fill="#fff" opacity="0.35" />
    </g>
  </g>
{/if}
