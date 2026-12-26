<script lang="ts">
  import type { Snippet } from 'svelte';
  import mask from '../sprites/diving-mask.webp?inline';
  import { loop, sway } from '../engine';

  /**
   * Tüplü dalgıç, önden. `x`, `y` göğsünün ortasıdır. Ellerin yeri göğse göredir (`left`: bakana göre soldaki el). Elinde
   * tuttuğu şey içeriğe (`children`) göğse göre çizilir; eller onun önünde kalır. Paletler `t` ile çırpar, gözler kırpılır.
   */
  interface Props { x: number; y: number; t: number; left?: readonly [number, number]; right?: readonly [number, number]; children?: Snippet }
  let { x, y, t, left = [-33, -4], right = [31, 0], children }: Props = $props();
  const uid = $props.id();
  const kick = $derived(11 * sway(t, 1.7));
  const blink = $derived(loop(t, 4.3) > 0.965 ? 0.12 : 1);
  const arm = ([hx, hy]: readonly [number, number]) => `M${Math.sign(hx) * 11} -9Q${hx * 0.62} ${Math.min(hy, -9) + 1} ${hx} ${hy}`;
</script>

<g transform="translate({x} {y})">
  <defs>
    <linearGradient id="{uid}-tank"><stop stop-color="#ffe98a" /><stop offset="0.45" stop-color="#ffc62e" /><stop offset="1" stop-color="#e08a00" /></linearGradient>
    <radialGradient id="{uid}-suit" cx="0.35" cy="0.2" r="0.95"><stop stop-color="#5d86e0" /><stop offset="0.55" stop-color="#2c4a9a" /><stop offset="1" stop-color="#182a5e" /></radialGradient>
    <radialGradient id="{uid}-skin" cx="0.4" cy="0.3" r="0.8"><stop stop-color="#ffe0bd" /><stop offset="1" stop-color="#f2a877" /></radialGradient>
    <linearGradient id="{uid}-fin" x2="0" y2="1"><stop stop-color="#ff7aa0" /><stop offset="1" stop-color="#e8245f" /></linearGradient>
    <clipPath id="{uid}-mask"><rect x="-17" y="-44" width="31.6" height="23.9" /></clipPath>
  </defs>
  {#each [-1, 1] as side (side)}
    <rect x={side * 11.5 - 2.2} y="-26" width="4.4" height="8" rx="1.6" fill="#7f8dab" />
    <rect x={side * 11.5 - 6.5} y="-20" width="13" height="38" rx="6.5" fill="url(#{uid}-tank)" />
  {/each}
  {#each [[-1, kick], [1, -kick]] as const as [side, turn] (side)}
    <g transform="translate({side * 6.2} 15) rotate({turn - side * 5})">
      <path d="M-4 13C-4.5 21-8.5 29-9 35Q0 40 9 35C8.5 29 4.5 21 4 13Z" fill="url(#{uid}-fin)" />
      <path d="M-1.6 18L-3.4 34M1.6 18L3.4 34" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity="0.45" />
      <path d="M0 0V14" stroke="#1f3472" stroke-width="10.5" stroke-linecap="round" />
      <path d="M-2.4 0V13" stroke="#7da0ee" stroke-width="2.2" stroke-linecap="round" opacity="0.6" />
    </g>
  {/each}
  <path d="M-13 -8Q-13.5 -15.5-6 -15.5H6Q13.5 -15.5 13 -8L11.2 13Q10.5 20.5 0 20.5T-11.2 13Z" fill="url(#{uid}-suit)" />
  <path d="M-7.6 -15Q-9.5 -4-8.4 8M7.6 -15Q9.5 -4 8.4 8" fill="none" stroke="#3fd0f5" stroke-width="3.2" />
  <rect x="-11.8" y="8" width="23.6" height="4.8" rx="1.4" fill="#0f1a3c" /><rect x="-3.2" y="7.3" width="6.4" height="6.2" rx="1.6" fill="#dfe8f6" />
  {#each [left, right] as hand, i (i)}
    <path d={arm(hand)} fill="none" stroke="#223a7f" stroke-width="8.6" stroke-linecap="round" />
    <path d={arm(hand)} fill="none" stroke="#7da0ee" stroke-width="2" stroke-linecap="round" opacity="0.6" transform="translate(0 -2.2)" />
  {/each}
  <circle cy="-28.5" r="15.6" fill="url(#{uid}-suit)" />
  <path d="M-15.3 -30.5Q0 -34 15.3 -30.5" fill="none" stroke="#b3174a" stroke-width="4.6" />
  <ellipse cy="-26" rx="11.6" ry="12" fill="url(#{uid}-skin)" />
  <image href={mask} width="38" height="38" x="-16.3" y="-43.5" clip-path="url(#{uid}-mask)" />
  {#each [-5.6, 5.4] as eye (eye)}
    <g transform="translate({eye} -31) scale(1 {blink})"><ellipse rx="1.9" ry="2.7" fill="#14224a" /><circle cx="0.7" cy="-0.9" r="0.75" fill="#fff" /></g>
  {/each}
  <path d="M5 -17.5C13 -12 20 -17 12.5 -24" fill="none" stroke="#26324f" stroke-width="2.6" stroke-linecap="round" />
  <rect x="-6.4" y="-21" width="12.8" height="7.6" rx="3.6" fill="#26324f" /><circle cy="-17.2" r="2.3" fill="#8fa0c2" />
  {@render children?.()}
  {#each [left, right] as hand, i (i)}<circle cx={hand[0]} cy={hand[1]} r="4.9" fill="url(#{uid}-skin)" />{/each}
</g>
