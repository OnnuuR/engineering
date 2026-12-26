<script lang="ts">
  /**
   * Bir çarpıma eşit olan büyüklük: solda aranan, sağda çarpanlar, `Equation` ile aynı bloklar. Alt simge bilir (`sub`); `root`
   * sağ yanı kök içine alır, `under` çarpımın bütününün günlük adını altına yazar. `x` ortası, `y` blokların üst kenarı.
   */
  interface Term { tex: string; sub?: string; name?: string; color: string; width?: number }
  interface Props { x: number; y: number; left: Term; right: readonly Term[]; root?: boolean; under?: string; opacity?: number; height?: number }
  let { x, y, left, right, root = false, under, opacity = 1, height = 60 }: Props = $props();
  const DOT = 15;
  const equals = $derived(root ? 48 : 26);
  const widthOf = (term: Term) => term.width ?? 76;
  const product = $derived(right.reduce((sum, term) => sum + widthOf(term), 0) + DOT * (right.length - 1));
  const total = $derived(widthOf(left) + equals + product + (root ? 5 : 0));
  const start = $derived(x - total / 2);
  const from = $derived(start + widthOf(left) + equals);
  const placed = $derived([
    { term: left, at: start },
    ...right.map((term, i) => ({ term, at: from + right.slice(0, i).reduce((sum, before) => sum + widthOf(before) + DOT, 0) })),
  ]);
  const top = $derived(y - (root ? 16 : 10));
  const base = $derived(y + height + (under ? 32 : 10));
</script>

{#if opacity > 0.01}
  <g {opacity} fill="#1b2742" text-anchor="middle" font-weight="700">
    <rect x={start - 10} y={top + 3} width={total + 20} height={base - top} rx="18" fill="#0b1b3a" opacity="0.14" />
    <rect x={start - 10} y={top} width={total + 20} height={base - top} rx="18" fill="#fff" opacity="0.97" />
    {#each placed as { term, at }, i (i)}
      {@const width = widthOf(term)}
      <rect x={at} {y} {width} {height} rx="12" fill={term.color} />
      <rect x={at + 4} y={y + 3} width={width - 8} height="9" rx="4.5" fill="#fff" opacity="0.25" />
      <text x={at + width / 2} y={y + height * (term.name ? 0.5 : 0.64) + 2} font-size="24" font-weight="400" class="tex" fill="#fff">{term.tex}{#if term.sub}<tspan dy="5" font-size="15">{term.sub}</tspan>{/if}</text>
      {#if term.name}<text x={at + width / 2} y={y + height - 9} font-size="12" fill="#fff">{term.name}</text>{/if}
      {#if i > 1}<circle cx={at - DOT / 2} cy={y + height / 2} r="2.6" />{/if}
    {/each}
    <text x={start + widthOf(left) + 13} y={y + height / 2 + 8} font-size="22">=</text>
    {#if root}<path d="M{from - 20} {y + height * 0.58}l5 -3.5L{from - 8} {y + height + 1}L{from - 4} {y - 7}H{from + product + 5}" fill="none" stroke="#1b2742" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />{/if}
    {#if under}
      <path d="M{from + 2} {y + height + 5}v5H{from + product - 2}v-5M{from + product / 2} {y + height + 10}v4" fill="none" stroke="#1b2742" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      <text x={from + product / 2} y={y + height + 26} font-size="12.5">{under}</text>
    {/if}
  </g>
{/if}
