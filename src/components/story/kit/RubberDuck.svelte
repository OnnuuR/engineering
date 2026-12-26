<script lang="ts">
  /** Sarı lastik ördek, sağa bakar. `x`, `y` yüzerken suyun yüzeyine gelen orta noktasıdır. */
  interface Props { x: number; y: number; turn?: number; size?: number; opacity?: number }
  let { x, y, turn = 0, size = 1, opacity = 1 }: Props = $props();
  const uid = $props.id();
</script>

{#if opacity > 0.01}
  <g transform="translate({x} {y}) rotate({turn}) scale({size})" {opacity}>
    <defs>
      <radialGradient id="{uid}-body" cx="0.4" cy="0.15" r="1"><stop stop-color="#fff2a0" /><stop offset="0.42" stop-color="#ffd630" /><stop offset="1" stop-color="#ee9c00" /></radialGradient>
      <radialGradient id="{uid}-head" cx="0.36" cy="0.26" r="0.85"><stop stop-color="#fff6bd" /><stop offset="0.45" stop-color="#ffd92f" /><stop offset="1" stop-color="#f2a700" /></radialGradient>
    </defs>
    <path d="M-31 -9C-38 -21 -29 -24 -22 -16.5C-13 -9 -4 -10 3 -15C10 -20 26 -18 29 -7C33 8 20 14 0 14C-19 14 -29 6 -31 -9Z" fill="url(#{uid}-body)" />
    <path d="M-13 -4C-12 8 7 8 13 -4C5 0 -3 -1 -9 -8Z" fill="#ec9a00" opacity="0.55" /><path d="M-10 -6C-4 1 6 1 12 -4" fill="none" stroke="#fff3b8" stroke-width="1.6" stroke-linecap="round" opacity="0.8" />
    <path d="M26 -31C33 -33.5 41 -30 41 -25.5C41 -21 33 -19 26 -21Z" fill="#f98a2b" /><path d="M27 -26.4C32 -25.2 37 -25.2 40.5 -26" fill="none" stroke="#c95708" stroke-width="1.3" stroke-linecap="round" />
    <circle cx="14" cy="-27" r="15" fill="url(#{uid}-head)" />
    <circle cx="19.5" cy="-31" r="3" fill="#1b2742" /><circle cx="20.6" cy="-32.2" r="1.1" fill="#fff" />
    <ellipse cx="8" cy="-35" rx="5" ry="3" fill="#fff" opacity="0.7" transform="rotate(-35 8 -35)" />
  </g>
{/if}
