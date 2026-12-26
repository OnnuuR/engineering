<script lang="ts">
  /** Göstergeyi ölçtüğü yere bağlayan ince hortum: `d` yolu, `x`, `y` ölçtüğü nokta. */
  interface Props { d: string; x: number; y: number; opacity?: number }
  let { d, x, y, opacity = 1 }: Props = $props();
</script>

{#if opacity > 0.01}
  <g {opacity} fill="none" stroke-linecap="round">
    <path {d} stroke="#7d8ca9" stroke-width="5" /><path {d} stroke="#e7edf8" stroke-width="2" />
    <circle cx={x} cy={y} r="4.2" fill="#26324f" stroke="#fff" stroke-width="1.2" />
  </g>
{/if}
