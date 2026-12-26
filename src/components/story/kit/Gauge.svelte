<script lang="ts">
  import { clamp } from '../engine';

  /** Basınç göstergesi: `value` 0 ile 1 arası; ibre ve mavi yay birlikte hareket eder. Sapı `stem` kadar aşağı iner. */
  interface Props { x: number; y: number; r?: number; value: number; stem?: number; label?: string; opacity?: number }
  let { x, y, r = 24, value, stem = 20, label, opacity = 1 }: Props = $props();
  const uid = $props.id();
  const angle = $derived(-125 + 250 * clamp(value));
  const point = (degrees: number, radius: number) => {
    const a = ((degrees - 90) * Math.PI) / 180;
    return `${(radius * Math.cos(a)).toFixed(2)} ${(radius * Math.sin(a)).toFixed(2)}`;
  };
  const arc = $derived(`M${point(-125, r * 0.7)}A${r * 0.7} ${r * 0.7} 0 ${angle > 55 ? 1 : 0} 1 ${point(angle, r * 0.7)}`);
</script>

{#if opacity > 0.01}
  <g transform="translate({x} {y})" {opacity}>
    <defs><radialGradient id="{uid}-rim" cx="0.35" cy="0.3" r="0.9"><stop stop-color="#fff" /><stop offset="1" stop-color="#8795b2" /></radialGradient></defs>
    <rect x="-5" y={r - 2} width="10" height={stem + 2} fill="#9aa8c4" /><rect x="-3" y={r - 2} width="3" height={stem + 2} fill="#e7edf8" />
    <circle cy="3" r={r + 1} fill="#0b1b3a" opacity="0.18" />
    <circle {r} fill="url(#{uid}-rim)" />
    <circle r={r * 0.84} fill="#fbfdff" />
    <path d="M{point(-125, r * 0.7)}A{r * 0.7} {r * 0.7} 0 1 1 {point(125, r * 0.7)}" fill="none" stroke="#d7e0ef" stroke-width={r * 0.17} stroke-linecap="round" />
    <path d={arc} fill="none" stroke="#2f7ff0" stroke-width={r * 0.17} stroke-linecap="round" />
    <path d="M0 {r * 0.12}L0 {-r * 0.6}" stroke="#e0453a" stroke-width={r * 0.11} stroke-linecap="round" transform="rotate({angle})" />
    <circle r={r * 0.13} fill="#26324f" />
    {#if label}<text y={r * 0.62} text-anchor="middle" font-size={r * 0.36} font-weight="700" fill="#26324f">{label}</text>{/if}
  </g>
{/if}
