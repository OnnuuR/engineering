<script lang="ts">
  import type { Airflow } from './airflow';

  /** Kanadın kesiti, ucundan bakınca: `airflow.ts`nin çevre çizgisi, parlak yüzey. `x`, `y` kanadın dönme noktası, `chord` veterin boyu. */
  interface Props { flow: Airflow; x: number; y: number; chord: number; opacity?: number }
  let { flow, x, y, chord, opacity = 1 }: Props = $props();
  const uid = $props.id();
  const face = $derived(`M${flow.outline.map(([px, py]) => `${(x + px * chord).toFixed(1)} ${(y + py * chord).toFixed(1)}`).join('L')}Z`);
</script>

{#if opacity > 0.01}
  <g {opacity} stroke-linejoin="round">
    <defs><linearGradient id="{uid}-face" x2="0" y2="1"><stop stop-color="#fff" /><stop offset="1" stop-color="#bccae6" /></linearGradient></defs>
    <path d={face} transform="translate(1 3.5)" fill="#0b1b3a" opacity="0.2" />
    <path d={face} fill="url(#{uid}-face)" stroke="#2c3a5c" stroke-width="2" />
  </g>
{/if}
