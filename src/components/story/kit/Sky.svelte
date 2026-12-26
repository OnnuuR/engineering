<script lang="ts">
  /** Gündüz göğü, yavaş kayan bulutlar ve isteğe bağlı çayır (`ground`: ufuk çizgisi). Sahnenin en altındaki katmandır. */
  interface Props { t: number; ground?: number; tone?: 'day' | 'dusk' | 'room'; clouds?: number }
  let { t, ground, tone = 'day', clouds = 1 }: Props = $props();
  const uid = $props.id();
  const TONES = { day: ['#7cc8fb', '#e2f4ff'], dusk: ['#3b4a8f', '#f3b58a'], room: ['#dbe6f6', '#f8fbff'] } as const;
  const drift = (speed: number, start: number) => ((start + t * speed + 60) % 520) - 60;
</script>

<defs>
  <linearGradient id="{uid}-sky" x2="0" y2="1"><stop stop-color={TONES[tone][0]} /><stop offset="1" stop-color={TONES[tone][1]} /></linearGradient>
  <linearGradient id="{uid}-grass" x2="0" y2="1"><stop stop-color="#b4e67f" /><stop offset="1" stop-color="#55ab4c" /></linearGradient>
</defs>
<rect width="400" height="300" fill="url(#{uid}-sky)" />
{#if clouds > 0.01 && tone !== 'room'}
  {#each [[3, 40, 40, 1], [2, 230, 28, 0.75], [4, 400, 60, 0.6]] as [speed, start, y, scale], i (i)}
    <g transform="translate({drift(speed!, start!)} {y}) scale({scale})" fill="#fff" opacity={0.92 * clouds}>
      <ellipse rx="26" ry="11" /><circle cx="-10" cy="-7" r="11" /><circle cx="7" cy="-10" r="14" />
    </g>
  {/each}
{/if}
{#if ground !== undefined}
  <path d="M0 {ground}Q100 {ground - 9} 200 {ground}T400 {ground - 2}V300H0Z" fill="url(#{uid}-grass)" />
{/if}
