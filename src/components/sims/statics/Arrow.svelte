<svelte:options css="injected" />
<script lang="ts">
  import { arrow, type Pt } from './geometry';
  /** Kuvvet oku. Tür renkten önce çizgiyle ayrılır: bilinen dolu, bilinmeyen kesik, yanlış çarpılı. */
  interface Props {
    at: Pt;
    ux: number;
    uy: number;
    length: number;
    anchor?: 'tail' | 'tip';
    tone: 'load' | 'reaction' | 'wrong';
    dashed?: boolean;
  }
  let { at, ux, uy, length, anchor = 'tail', tone, dashed = false }: Props = $props();
  const a = $derived(arrow(at, ux, uy, length, anchor));
  const mid = $derived({ x: (a.tail.x + a.tip.x) / 2, y: (a.tail.y + a.tip.y) / 2 });
</script>

<g class={tone}>
  <line x1={a.tail.x} y1={a.tail.y} x2={a.neck.x} y2={a.neck.y} stroke-dasharray={dashed ? '6 4' : undefined} />
  <path d={a.head} />
  {#if tone === 'wrong'}<path class="cross" d="M{mid.x - 6} {mid.y - 6}l12 12m0 -12l-12 12" />{/if}
</g>

<style>
  line { stroke: var(--tone); stroke-width: 3.5; }
  path { fill: var(--tone); }
  .cross { fill: none; stroke: var(--text); stroke-width: 2.5; }
  .load { --tone: var(--c-dynamic); }
  .reaction { --tone: var(--accent); }
  .wrong { --tone: var(--bad); }
</style>
