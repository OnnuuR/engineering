<script lang="ts">
  import { symbolParts } from '@/lib/symbols';

  /**
   * Denklem, renkli bloklarla (`Equation` gibi), ama alt simge (`h_L`), kesir (`under`) ve kök (`root`) yazabilir. `signs[i]`,
   * i. bloğun ardındaki işarettir. `x` ortası, `y` blokların üst kenarı.
   */
  interface Term { tex: string; under?: string; root?: boolean; name: string; color: string; width: number }
  interface Props { x: number; y: number; terms: Term[]; signs: string[]; opacity?: number; gap?: number }
  let { x, y, terms, signs, opacity = 1, gap = 20 }: Props = $props();
  const HEIGHT = 62;
  const total = $derived(terms.reduce((sum, term) => sum + term.width, 0) + gap * (terms.length - 1));
  const left = $derived(terms.map((_, i) => x - total / 2 + terms.slice(0, i).reduce((sum, term) => sum + term.width + gap, 0)));
  /** Yazının yaklaşık yarı genişliği: kesrin çizgisi ve kökün çatısı için */
  const half = (tex: string, size: number) => symbolParts(tex).reduce((sum, part, i) => sum + [...part].length * size * (i % 2 ? 0.36 : 0.56), 0) / 2;
  /** Tek harfli semboller eğik, `NPSH` gibi adlar ve sözcükler dik yazılır. */
  const upright = (tex: string) => /^\p{L}{3,}/u.test(tex);
</script>

{#snippet letters(tex: string, cx: number, cy: number, size: number)}
  <text
    x={cx}
    y={cy}
    text-anchor="middle"
    font-size={size}
    fill="#fff"
    class={upright(tex) ? 'tex tex--upright' : 'tex'}
    >{#each symbolParts(tex) as part, i}<tspan dy={i ? (i % 2 ? '0.25em' : '-0.17em') : undefined} font-size={i % 2 ? '68%' : undefined}>{part}</tspan>{/each}</text
  >
{/snippet}

{#if opacity > 0.01}
  <g {opacity}>
    <rect x={x - total / 2 - 10} y={y - 8} width={total + 20} height={HEIGHT + 20} rx="18" fill="#0b1b3a" opacity="0.12" />
    <rect x={x - total / 2 - 10} y={y - 10} width={total + 20} height={HEIGHT + 20} rx="18" fill="#fff" opacity="0.97" />
    {#each terms as term, i (term.name)}
      {@const middle = left[i]! + term.width / 2}
      <rect x={left[i]} {y} width={term.width} height={HEIGHT} rx="12" fill={term.color} />
      <rect x={left[i]! + 4} y={y + 3} width={term.width - 8} height="9" rx="4.5" fill="#fff" opacity={term.under ? 0.14 : 0.25} />
      {#if term.under}
        {@const bar = Math.max(half(term.tex, 16), half(term.under, 16)) + 3}
        {@render letters(term.tex, middle, y + 18, 16)}
        <path d="M{middle - bar} {y + 24.5}h{2 * bar}" stroke="#fff" stroke-width="1.5" stroke-linecap="round" />
        {@render letters(term.under, middle, y + 37, 15)}
      {:else}
        {@const size = upright(term.tex) && term.tex.includes('_') ? 19 : 23}
        {@const wide = half(term.tex, size)}
        {@render letters(term.tex, middle + (term.root ? 6 : 0), y + 34, size)}
        {#if term.root}<path d="M{middle - wide - 9} {y + 27}l4 -2l5 11l6 -23H{middle + wide + 10}" fill="none" stroke="#fff" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" />{/if}
      {/if}
      <text x={middle} y={y + HEIGHT - 9} text-anchor="middle" font-size="11.5" font-weight="700" fill="#fff">{term.name}</text>
      {#if signs[i]}<text x={left[i]! + term.width + gap / 2} y={y + HEIGHT / 2 + 8} text-anchor="middle" font-size="22" font-weight="700" fill="#1b2742">{signs[i]}</text>{/if}
    {/each}
  </g>
{/if}
