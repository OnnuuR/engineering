<script lang="ts">
  import pilot from '../sprites/pilot.webp?inline';

  /**
   * Küçük pervaneli uçak, yandan; burnu solda. `x`, `y` kanadın dönme noktasıdır (`airflow.ts` ile aynı), uçak onun çevresinde
   * `turn` derece burun kaldırır. Kanat kesiti çizilmez, `Wing` ile üstüne konur: 1 ölçekte veteri 130 birimdir.
   */
  interface Props { x: number; y: number; t: number; size?: number; turn?: number; opacity?: number }
  let { x, y, t, size = 1, turn = 0, opacity = 1 }: Props = $props();
  const uid = $props.id();
  const blade = $derived(46 * Math.abs(Math.sin(t * 21)));
</script>

{#if opacity > 0.01}
  <g transform="translate({x} {y}) scale({size}) rotate({turn})" {opacity}>
    <defs>
      <linearGradient id="{uid}-body" x2="0" y2="1"><stop stop-color="#ff8a78" /><stop offset="0.45" stop-color="#f04a50" /><stop offset="1" stop-color="#b41f45" /></linearGradient>
      <linearGradient id="{uid}-white" x2="0" y2="1"><stop stop-color="#fff" /><stop offset="1" stop-color="#c3bfd8" /></linearGradient>
      <linearGradient id="{uid}-glass" x2="0.3" y2="1"><stop stop-color="#c8f0ff" /><stop offset="1" stop-color="#3f9fee" /></linearGradient>
      <clipPath id="{uid}-cabin"><path d="M-52 -30C-44 -52 -28 -64 -6 -65C20 -66 40 -52 54 -30Z" /></clipPath>
    </defs>
    <g stroke-linecap="round" fill="none">
      <path d="M-56 28L-62 46M22 30L28 46" stroke="#8a86a3" stroke-width="5" />
    </g>
    {#each [[-63, 50, 9], [29, 51, 10]] as [cx, cy, r] (cx)}
      <circle {cx} {cy} {r} fill="#33294a" /><circle {cx} {cy} r={r! * 0.42} fill="#dcd8ea" />
    {/each}
    <path d="M110 -20C118 -46 130 -64 146 -67L156 -67Q164 -67 163 -58L157 -12L116 -14Z" fill="url(#{uid}-body)" />
    <path d="M123 -45L161 -45L160 -34L118 -34Z" fill="#fff" opacity="0.9" />
    <path d="M-52 -30C-44 -52 -28 -64 -6 -65C20 -66 40 -52 54 -30Z" fill="url(#{uid}-glass)" />
    <g clip-path="url(#{uid}-cabin)"><image href={pilot} x="-47" y="-57" width="42" height="42" /></g>
    <path d="M-52 -30C-44 -52 -28 -64 -6 -65C20 -66 40 -52 54 -30" fill="none" stroke="#fff" stroke-width="4" />
    <path d="M12 -64L16 -30" stroke="#fff" stroke-width="3.5" />
    <path d="M22 -56Q34 -50 41 -38" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.7" />
    <path d="M-106 -10C-106 -22 -99 -28 -87 -29L-50 -32L50 -32C86 -30 120 -23 151 -17C162 -14 163 -3 152 -1C117 11 84 28 30 32C0 35 -52 34 -86 31C-99 29 -106 22 -106 12Z" fill="url(#{uid}-body)" />
    <path d="M-96 -21C-60 -26 40 -27 142 -14" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" opacity="0.42" />
    <path d="M116 -13C126 -20 152 -20 176 -12C152 -7 126 -7 116 -13Z" fill="url(#{uid}-white)" stroke="#5b5474" stroke-width="1" />
    <path d="M-88 -8h16M-88 -2h16M-88 4h16" stroke="#7d1534" stroke-width="2.6" stroke-linecap="round" opacity="0.55" />
    <ellipse cx="-113" cy="1" rx="5" ry="47" fill="#33294a" opacity="0.13" />
    <rect x="-116.5" y={1 - blade} width="7" height={2 * blade} rx="3.5" fill="#33294a" />
    <path d="M-105 -11C-118 -10 -126 -4 -126 1C-126 6 -118 12 -105 13Z" fill="url(#{uid}-white)" />
  </g>
{/if}
