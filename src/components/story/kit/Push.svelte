<script lang="ts">
  /** Kalın, tombul ok: itme (mavi), hız (turuncu), ağırlık ya da yükseklik (yeşil). `x`, `y` okun ucudur; `turn` 0 iken sağa bakar. */
  interface Props { x: number; y: number; length: number; turn?: number; tone?: 'push' | 'speed' | 'height' | 'warn'; thick?: number; label?: string; opacity?: number }
  let { x, y, length, turn = 0, tone = 'push', thick = 11, label, opacity = 1 }: Props = $props();
  const uid = $props.id();
  const TONES = { push: ['#6fb1ff', '#1d5fd6'], speed: ['#ffc27a', '#ef7d14'], height: ['#8fe39f', '#2f9e52'], warn: ['#ff9b8f', '#d93a2b'] } as const;
  const head = $derived(Math.min(thick * 1.25, length * 0.62));
  const shape = $derived(
    `M${-length} ${-thick / 2}q${-thick / 2.4} ${thick / 2} 0 ${thick}H${-head}V${thick * 1.02}L0 0L${-head} ${-thick * 1.02}V${-thick / 2}Z`,
  );
</script>

{#if opacity > 0.01 && length > 3}
  <g transform="translate({x} {y})" {opacity}>
    <defs><linearGradient id="{uid}-fill" x2="0" y2="1"><stop stop-color={TONES[tone][0]} /><stop offset="1" stop-color={TONES[tone][1]} /></linearGradient></defs>
    <g transform="rotate({turn})">
      <path d={shape} fill="#0b1b3a" opacity="0.2" transform="translate(1.5 2.5)" />
      <path d={shape} fill="url(#{uid}-fill)" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" />
    </g>
    {#if label}
      <text x={-Math.cos((turn * Math.PI) / 180) * length * 0.5} y={-Math.sin((turn * Math.PI) / 180) * length * 0.5 - thick - 4} text-anchor="middle" font-size="12.5" font-weight="700" fill={TONES[tone][1]} stroke="#fff" stroke-width="3" paint-order="stroke">{label}</text>
    {/if}
  </g>
{/if}
