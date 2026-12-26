<script lang="ts">
  /**
   * İçinde sıvı duran U biçimli cam boru. `x0` ile `x1` kolların ortası, `top` açık uçlar, `bend` dirseğin başladığı yer;
   * `left` ve `right` iki kolun sıvı yüzeyi, `r` iç yarıçap. Dirsek yarım çemberdir: derinliği kolların arası kadardır.
   */
  interface Props { x0: number; x1: number; top: number; bend: number; left: number; right: number; r?: number; liquid?: 'water' | 'mercury'; opacity?: number }
  let { x0, x1, top, bend, left, right, r = 11, liquid = 'water', opacity = 1 }: Props = $props();
  const uid = $props.id();
  const LIQUIDS = { water: ['#1259b8', '#59b9ff', '#2e97ef', '#a9dcff'], mercury: ['#667289', '#f1f4fa', '#aab5c9', '#d5dce8'] } as const;
  const [edge, shine, body, face] = $derived(LIQUIDS[liquid]);
  const turn = $derived((x1 - x0) / 2);
  const u = (a: number, b: number) => `M${x0} ${a}V${bend}A${turn} ${turn} 0 0 0 ${x1} ${bend}V${b}`;
  /** Dirsekte dış kenardan içeri `share` kadar girilen yerin çembere göre yeri: ışık kollarda ve dirsekte kesintisiz sürer. */
  const across = (share: number) => 1 - (share * 2 * r) / (turn + r);
  /** Cıvanın yüzeyi bombelidir, suyunki düz görünür. */
  const dome = $derived(liquid === 'mercury' ? 2.6 : 0);
</script>

{#if opacity > 0.01}
  <g {opacity} fill="none">
    <defs>
      {#each ['left', 'right'] as side, i (side)}
        <linearGradient id="{uid}-{side}" x1={i} x2={1 - i}><stop stop-color={edge} /><stop offset="0.3" stop-color={shine} /><stop offset="0.6" stop-color={body} /><stop offset="1" stop-color={edge} /></linearGradient>
      {/each}
      <radialGradient id="{uid}-turn" gradientUnits="userSpaceOnUse" cx={(x0 + x1) / 2} cy={bend} r={turn + r}>
        <stop offset={across(1)} stop-color={edge} /><stop offset={across(0.6)} stop-color={body} /><stop offset={across(0.3)} stop-color={shine} /><stop offset="1" stop-color={edge} />
      </radialGradient>
    </defs>
    <path d={u(top, top)} stroke="#0b1b3a" stroke-width={2 * r + 6} opacity="0.14" transform="translate(2 3)" />
    <path d={u(top, top)} stroke="#93a9cd" stroke-width={2 * r + 6} />
    <path d={u(top, top)} stroke="#eef5fd" stroke-width={2 * r + 2.6} />
    {#each [[x0, left], [x1, right]] as const as [x, level], i (i)}
      <rect x={x - r} y={level} width={2 * r} height={Math.max(0, bend - level) + 0.6} fill="url(#{uid}-{i ? 'right' : 'left'})" />
    {/each}
    <path d="M{x0} {bend}A{turn} {turn} 0 0 0 {x1} {bend}" stroke="url(#{uid}-turn)" stroke-width={2 * r} />
    {#each [[x0, left], [x1, right]] as const as [x, level], i (i)}
      <path d="M{x - r} {level}Q{x} {level - 2 * dome - 3.4} {x + r} {level}Q{x} {level + 6.4} {x - r} {level}Z" fill={face} stroke={edge} stroke-opacity="0.45" stroke-width="0.7" />
      <path d="M{x - r * 0.5} {top + 6}V{bend - 4}" stroke="#fff" stroke-width={r * 0.24} stroke-linecap="round" opacity="0.6" />
      <ellipse cx={x} cy={top} rx={r + 2.6} ry="4.2" fill="#dfe9f6" stroke="#93a9cd" stroke-width="2" />
    {/each}
  </g>
{/if}
