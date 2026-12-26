<script lang="ts">
  import { bandPath, flow, pipePath, type Shape } from '../engine';

  /**
   * İçi görünen parlak boru ve içinde akan su. `shape(x)` eksenin yerini ve yarıçapı verir; parçacıkların hızı kesitten çıkar.
   * `flanges`: bağlantı bileziklerinin yeri; `legs`: ayakların yeri, `ground` yüksekliğine kadar iner.
   */
  interface Props {
    x0?: number; x1?: number; shape: Shape; t: number; drops?: number; speed?: number; wall?: number;
    flanges?: readonly number[]; legs?: readonly number[]; ground?: number; water?: string;
  }
  let { x0 = -10, x1 = 410, shape, t, drops = 34, speed = 38, wall = 6, flanges = [], legs = [], ground = 262, water = '#2e97ef' }: Props = $props();
  const uid = $props.id();
  const outer = $derived<Shape>((x) => ({ y: shape(x).y, r: shape(x).r + wall }));
  const parts = $derived(flow(drops, x0, x1, shape, t, speed));
</script>

<defs>
  <linearGradient id="{uid}-ring" x2="0" y2="1"><stop stop-color="#f4f7fd" /><stop offset="0.35" stop-color="#b9c6dc" /><stop offset="1" stop-color="#5f7092" /></linearGradient>
</defs>
{#each legs as x (x)}
  {@const top = outer(x).y + outer(x).r - 2}
  {#if ground > top + 4}
    <path d="M{x - 6} {top}h12l3 {ground - top}h-18z" fill="url(#{uid}-ring)" /><rect x={x - 15} y={ground - 3} width="30" height="6" rx="3" fill="#5f7092" />
  {/if}
{/each}
<path d={pipePath(x0, x1, outer)} transform="translate(0 6)" fill="#0b1b3a" opacity="0.16" />
<path d={pipePath(x0, x1, outer)} fill="#93a3c0" />
<path d={bandPath(x0, x1, outer, -1, -0.62)} fill="#eef3fb" />
<path d={pipePath(x0, x1, shape)} fill={water} />
<path d={bandPath(x0, x1, shape, -1, -0.45)} fill="#fff" opacity="0.26" />
<path d={bandPath(x0, x1, shape, 0.4, 1)} fill="#06245c" opacity="0.2" />
{#each parts as drop, i (i)}
  {@const length = Math.min(38, 4 + 4.6 * drop.speed)}
  <path d="M{drop.x - length / 2} {drop.y}h{length}" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity={0.6 + 0.3 * Math.abs(drop.lane)} />
{/each}
<path d={bandPath(x0, x1, shape, -0.8, -0.66)} fill="#fff" opacity="0.5" />
{#each flanges as x (x)}
  {@const { y, r } = outer(x)}
  <rect x={x - 5.5} y={y - r - 5} width="11" height={2 * r + 10} rx="4" fill="url(#{uid}-ring)" stroke="#4f5f80" stroke-width="0.8" />
  <rect x={x - 3.5} y={y - r - 2} width="2.6" height={2 * r + 4} rx="1.3" fill="#fff" opacity="0.55" />
{/each}
