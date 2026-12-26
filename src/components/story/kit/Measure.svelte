<script lang="ts">
  /** Düşey ölçü oku: `y0` ile `y1` arasında iki uçlu, yeşil (yükseklik, derinlik). Aralık küçülünce uçları da küçülür. */
  interface Props { x: number; y0: number; y1: number; thick?: number; tone?: string; opacity?: number }
  let { x, y0, y1, thick = 5, tone = '#2f9e52', opacity = 1 }: Props = $props();
  const top = $derived(Math.min(y0, y1));
  const bottom = $derived(Math.max(y0, y1));
  const head = $derived(Math.min(2.2 * thick, (bottom - top) * 0.45));
  const half = $derived(head * 0.78);
  const shape = $derived(
    `M${x} ${top}L${x + half} ${top + head}H${x + thick / 2}V${bottom - head}H${x + half}L${x} ${bottom}L${x - half} ${bottom - head}H${x - thick / 2}V${top + head}H${x - half}Z`,
  );
</script>

{#if opacity > 0.01 && bottom - top > 2}
  <path d={shape} fill={tone} stroke="#fff" stroke-width="3.2" stroke-linejoin="round" paint-order="stroke" {opacity} />
{/if}
