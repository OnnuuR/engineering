<script lang="ts">
  /**
   * Yandan görünen, sola uçan uçak. Burnunun ucu `x`, `y`dedir; `scale` 1 iken boyu 230 birim. `pitch` burnu yukarı kaldırır
   * [derece]. Yakın çekimde de kullanılır: burun büyüyünce pürüzsüz kalır.
   */
  interface Props { x: number; y: number; scale?: number; pitch?: number; opacity?: number }
  let { x, y, scale = 1, pitch = 0, opacity = 1 }: Props = $props();
  const uid = $props.id();
  const BODY = 'M0 0C0 -11 10 -20 26 -24C38 -27 52 -28.5 70 -28.5H150C176 -28.5 197 -27.5 214 -25Q220 -24 217 -19C198 0 168 19 120 19H48C20 19 0 12 0 0Z';
</script>

{#if opacity > 0.01}
  <g transform="translate({x} {y}) scale({scale}) rotate({pitch})" {opacity}>
    <defs>
      <linearGradient id="{uid}-body" x2="0" y2="1"><stop stop-color="#fff" /><stop offset="0.5" stop-color="#f1f5fc" /><stop offset="1" stop-color="#a9b8d6" /></linearGradient>
      <linearGradient id="{uid}-red" x2="0" y2="1"><stop stop-color="#ff8a78" /><stop offset="1" stop-color="#dd3d4b" /></linearGradient>
      <linearGradient id="{uid}-wing" x2="0.4" y2="1"><stop stop-color="#f6f9fe" /><stop offset="1" stop-color="#8fa1c6" /></linearGradient>
      <linearGradient id="{uid}-glass" x2="0" y2="1"><stop stop-color="#3b5c9c" /><stop offset="1" stop-color="#7cc4f5" /></linearGradient>
      <clipPath id="{uid}-clip"><path d={BODY} /></clipPath>
    </defs>
    <path d="M158 -26C172 -36 181 -53 188 -66Q190 -70 195 -70H209Q214 -70 213.6 -65L216 -22Z" fill="url(#{uid}-red)" />
    <path d="M193 -66Q195 -68 199 -68H207" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="0.5" />
    <path d={BODY} fill="url(#{uid}-body)" />
    <g clip-path="url(#{uid}-clip)">
      <path d="M-4 3H64C126 3 176 -3 226 -22V-12C178 9 126 11 64 11H-4Z" fill="url(#{uid}-red)" />
      <path d="M-4 13.5H64C126 13.5 170 9 214 -7" stroke="#dd3d4b" stroke-width="1.4" fill="none" opacity="0.7" />
      <path d="M4 -10C16 -22.5 46 -26.6 70 -26.6H200V-23.6H70C46 -23.6 20 -19.6 4 -10Z" fill="#fff" />
    </g>
    <path d="M22.5 -11.6L27 -18.4Q28.6 -20.6 32 -20.6H41.5Q43.8 -20.6 43.8 -18.4V-13.4Q43.8 -11.2 41.5 -11.2H23.4Q22 -11 22.5 -11.6Z" fill="url(#{uid}-glass)" />
    <path d="M29 -18.6H35L31 -13H26.4Z" fill="#fff" opacity="0.45" />
    {#each [58, 71, 84, 97, 110, 123, 136, 149, 162] as at (at)}
      <rect x={at} y="-18" width="7" height="9" rx="3.4" fill="url(#{uid}-glass)" /><rect x={at + 1.3} y="-16.6" width="2" height="4" rx="1" fill="#fff" opacity="0.6" />
    {/each}
    <path d="M184 -17L225 -10.5Q231 -9 229 -6Q227.6 -4.4 222 -5L188 -9.5Q182 -12 184 -17Z" fill="url(#{uid}-wing)" />
    <rect x="93" y="19" width="38" height="17" rx="8" fill="url(#{uid}-wing)" /><path d="M99 19.4H103V35.6H99C94 34 93 30 93 27.5S94 21 99 19.4Z" fill="url(#{uid}-red)" />
    <ellipse cx="95" cy="27.5" rx="2.4" ry="6" fill="#26324f" />
    <path d="M82 4C94 1.6 112 1.6 124 4L168 37Q173 42 165 42H153Q149 42 145 39L86 11Q79 7 82 4Z" fill="#0b1b3a" opacity="0.16" transform="translate(1 3)" />
    <path d="M82 4C94 1.6 112 1.6 124 4L168 37Q173 42 165 42H153Q149 42 145 39L86 11Q79 7 82 4Z" fill="url(#{uid}-wing)" />
    <path d="M90 5.4C100 4 110 4 121 6L158 34" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.85" />
  </g>
{/if}
