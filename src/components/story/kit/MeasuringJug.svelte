<script lang="ts">
  /**
   * Mutfak terazisinin üstünde cam ölçü kabı. `x` iç sol kenar, `floor` terazinin oturduğu masa. İçindeki su çizimin ölçeğiyle
   * verilir: `area` birimkare; her çizgi 1 litredir (`litre` birimkare). `shown` göstergenin opaklığı, `scale` kabın çizildiği
   * grubun küçültmesi: göstergenin yazısı küçülmesin diye geri büyütülür.
   */
  interface Props { x: number; floor: number; area: number; litre: number; width?: number; height?: number; shown?: number; scale?: number }
  let { x, floor, area, litre, width = 58, height = 104, shown = 1, scale = 1 }: Props = $props();
  const uid = $props.id();
  const base = $derived(floor - 23);
  const top = $derived(base - area / width);
  const right = $derived(x + width);
  const glass = $derived(`M${x} ${base - height}V${base - 7}Q${x} ${base} ${x + 7} ${base}H${right - 7}Q${right} ${base} ${right} ${base - 7}V${base - height}`);
  const handle = $derived(`M${right} ${base - height + 20}C${right + 20} ${base - height + 18} ${right + 20} ${base - 28} ${right} ${base - 30}`);
</script>

<defs>
  <linearGradient id="{uid}-water" x2="0" y2="1"><stop stop-color="#5dbcfa" /><stop offset="1" stop-color="#1d74d2" /></linearGradient>
  <linearGradient id="{uid}-dish" x2="0" y2="1"><stop stop-color="#fdfeff" /><stop offset="1" stop-color="#a7b5cf" /></linearGradient>
</defs>
<ellipse cx={x + width / 2} cy={floor + 2} rx={width / 2 + 16} ry="4.5" fill="#4a2a0e" opacity="0.24" />
<rect x={x - 9} y={floor - 20} width={width + 18} height="20" rx="6" fill="url(#{uid}-dish)" stroke="#8c9dbd" stroke-width="0.8" /><rect x={x - 6} y={floor - 23.5} width={width + 12} height="5.5" rx="2.75" fill="#fff" stroke="#8c9dbd" stroke-width="0.8" />
<path d={handle} fill="none" stroke="#84a8cb" stroke-width="8.4" /><path d={handle} fill="none" stroke="#f2faff" stroke-width="5.4" />
<path d="{glass}Z" fill="#eef8ff" opacity="0.55" />
{#if area > 4}
  <path d="M{x} {top}V{base - 7}Q{x} {base} {x + 7} {base}H{right - 7}Q{right} {base} {right} {base - 7}V{top}Z" fill="url(#{uid}-water)" />
  <ellipse cx={x + width / 2} cy={top} rx={width / 2} ry="3.2" fill="#a6defd" />
{/if}
{#each Array(8) as _, i (i)}<path d="M{right - 2} {base - ((i + 1) * litre) / width}h{i % 2 ? -14 : -8}" stroke="#1b2742" stroke-width="1.5" opacity="0.55" />{/each}
<path d={glass} fill="none" stroke="#84a8cb" stroke-width="5" stroke-linecap="round" /><path d={glass} fill="none" stroke="#f4fbff" stroke-width="3" stroke-linecap="round" />
<path d="M{x + 8} {base - height + 12}V{base - 18}" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity="0.55" />
{#if shown > 0.01}
  <g transform="translate({x + width / 2} {floor - 9.6}) scale({1 / scale})" opacity={shown}>
    <rect x="-23" y="-7.6" width="46" height="15.2" rx="4" fill="#17304f" /><text y="4.5" text-anchor="middle" font-size="12.5" font-weight="700" fill="#a6f0ff">{Math.round(area / litre)} kg</text>
  </g>
{/if}
