<script lang="ts">
  import { glints, ribbon, type Course } from './stream';

  /**
   * Eğri yolda akan su (dolu, parlak) ya da hava (yalnızca çizgiler). Yol, kalınlık ve hız `course` ile kurulur. `lit`: ışığın
   * vurduğu kenar (1 akışın sağı, -1 solu); `shine`: parıltıların opaklığı; `tint`: havanın çizgi rengi (uca doğru solan bir gradyan olabilir).
   */
  interface Props { line: readonly Course[]; t: number; kind?: 'water' | 'air'; count?: number; lasts?: number; lit?: 1 | -1; shine?: number; tint?: string; opacity?: number }
  let { line, t, kind = 'water', count = 16, lasts = 0.15, lit = 1, shine = 1, tint = '#58aef0', opacity = 1 }: Props = $props();
</script>

{#if opacity > 0.01}
  <g {opacity}>
    {#if kind === 'water'}
      <path d={ribbon(line, -1, 1)} fill="#2e97ef" />
      <path d={ribbon(line, lit * 0.35, lit)} fill="#fff" opacity="0.3" />
      <path d={ribbon(line, lit * -0.5, -lit)} fill="#06245c" opacity="0.2" />
      <path d={ribbon(line, lit * 0.6, lit * 0.78)} fill="#fff" opacity="0.55" />
    {/if}
    {#if shine > 0.01}
      <g fill="none" stroke={kind === 'water' ? '#fff' : tint} stroke-width={kind === 'water' ? 2 : 3} stroke-linecap="round" opacity={shine}>
        {#each glints(line, count, t, lasts) as { d, share }, i (i)}<path {d} opacity={0.55 + 0.35 * Math.abs(share)} />{/each}
      </g>
    {/if}
  </g>
{/if}
