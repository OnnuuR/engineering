<script lang="ts">
  import type { Snippet } from 'svelte';
  import { sway } from '../engine';

  /**
   * Üstü açık cam kap ve içindeki su. `x0`, `x1` iç yüzler, `rim` camın üst kenarı, `level` suyun yüzeyi. İçindekiler (`children`)
   * suyun arka ve ön katmanı arasında çizilir: batan kısmın önünde su durur. `lively`: yüzeyin dalgası.
   */
  interface Props { x0: number; x1: number; rim: number; bottom: number; level: number; t: number; lively?: number; opacity?: number; children?: Snippet }
  let { x0, x1, rim, bottom, level, t, lively = 1.6, opacity = 1, children }: Props = $props();
  const uid = $props.id();
  const width = $derived(x1 - x0);
  /** Yüzeyin yumuşak çizgisi: noktalar arası orta noktalardan geçen eğriler (dar kapta kırık çizgi göze batar) */
  const wave = (rise: number, phase: number, length: number) => {
    const count = Math.max(6, Math.round(width / 9));
    const points = Array.from({ length: count + 1 }, (_, i) => {
      const x = x0 + (width * i) / count;
      return [x, level + rise + lively * (Math.sin((2 * Math.PI * x) / length + phase * 1.7) + 0.45 * Math.sin((2 * Math.PI * x) / (length * 0.47) - phase * 2.3))] as const;
    });
    const middle = (i: number) => `${((points[i]![0] + points[i + 1]![0]) / 2).toFixed(1)} ${((points[i]![1] + points[i + 1]![1]) / 2).toFixed(1)}`;
    return `M${x0} ${points[0]![1].toFixed(1)}L${middle(0)}${points.slice(1, -1).map(([x, y], i) => `Q${x.toFixed(1)} ${y.toFixed(1)} ${middle(i + 1)}`).join('')}L${x1} ${points[count]![1].toFixed(1)}`;
  };
  const surface = $derived(wave(0, t, 92));
  const front = $derived(`${surface}V${bottom}H${x0}Z`);
  const inside = $derived(`M${x0} ${rim - 40}V${bottom - 9}Q${x0} ${bottom} ${x0 + 9} ${bottom}H${x1 - 9}Q${x1} ${bottom} ${x1} ${bottom - 9}V${rim - 40}Z`);
  const shell = $derived(`M${x0 - 3} ${rim}V${bottom - 8}Q${x0 - 3} ${bottom + 4} ${x0 + 9} ${bottom + 4}H${x1 - 9}Q${x1 + 3} ${bottom + 4} ${x1 + 3} ${bottom - 8}V${rim}`);
</script>

{#if opacity > 0.01}
  <g {opacity}>
    <defs>
      <linearGradient id="{uid}-deep" x2="0" y2="1"><stop stop-color="#63c0fa" /><stop offset="0.45" stop-color="#2e97ef" /><stop offset="1" stop-color="#1767c4" /></linearGradient>
      <linearGradient id="{uid}-veil" x2="0" y2="1"><stop stop-color="#4fb4f7" stop-opacity="0.2" /><stop offset="1" stop-color="#1767c4" stop-opacity="0.42" /></linearGradient>
      <linearGradient id="{uid}-ray" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="0.34" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
      <clipPath id="{uid}-inside"><path d={inside} /></clipPath>
    </defs>
    <path d="{shell}Z" fill="#eaf6ff" opacity="0.34" />
    <g clip-path="url(#{uid}-inside)">
      <path d="{wave(-3, t + 1.7, 70)}V{bottom}H{x0}Z" fill="#b5e3fd" />
      <path d={front} fill="url(#{uid}-deep)" />
      {#each [0.14, 0.4, 0.72] as at, i (at)}
        {@const x = x0 + width * at + 5 * sway(t, 6 + i, i * 2)}
        <path d="M{x} {level + 2}h{width * (0.09 + 0.03 * i)}L{x + width * 0.02 - 14} {bottom}h-{width * 0.1}Z" fill="url(#{uid}-ray)" />
      {/each}
    </g>
    {@render children?.()}
    <g clip-path="url(#{uid}-inside)">
      <path d={front} fill="url(#{uid}-veil)" />
      <path d={surface} fill="none" stroke="#fff" stroke-width="1.8" opacity="0.8" />
    </g>
    <path d={shell} fill="none" stroke="#7fa3c7" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" opacity="0.5" />
    <path d={shell} fill="none" stroke="#eef8ff" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round" opacity="0.92" />
    <path d="M{x0 + 6} {rim + 10}V{bottom - 26}" stroke="#fff" stroke-width="4.5" stroke-linecap="round" opacity="0.42" />
    <path d="M{x1 - 6} {rim + 26}V{bottom - 58}" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity="0.34" />
  </g>
{/if}
