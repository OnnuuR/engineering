<script lang="ts">
  /** Sahnedeki yazı: beyaz, yuvarlak etiket. Genişliği harf sayısından kestirilir; `lead` verilirse etiketten o noktaya ince çizgi çeker. */
  interface Props { x: number; y: number; text: string; size?: number; tone?: string; lead?: readonly [number, number]; opacity?: number }
  let { x, y, text, size = 13, tone = '#1b2742', lead, opacity = 1 }: Props = $props();
  const width = $derived([...text].length * size * 0.56 + size * 1.3);
</script>

{#if opacity > 0.01}
  <g {opacity}>
    {#if lead}<path d="M{x} {y}L{lead[0]} {lead[1]}" stroke={tone} stroke-width="1.5" /><circle cx={lead[0]} cy={lead[1]} r="3" fill={tone} />{/if}
    <rect x={x - width / 2} y={y - size * 0.92} {width} height={size * 1.84} rx={size * 0.92} fill="#fff" opacity="0.95" />
    <text {x} y={y + size * 0.35} text-anchor="middle" font-size={size} font-weight="700" fill={tone}>{text}</text>
  </g>
{/if}
