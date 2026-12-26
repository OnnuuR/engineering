<script lang="ts">
  import { clamp, ease, lerp, sway } from '../engine';

  /**
   * Metal yüzeyin yanında çöken buhar kabarcıkları, büyüteçten: kabarcık gelir, tepesinden içeri çöker, boşluğa dolan su
   * metale çarpar ve küçük parçalar koparır. İki yer sırayla dövülür, her vuruşta oyuk biraz derinleşir. `s` adımın süresidir;
   * çizimin kendi ölçeğinde büyütecin yarıçapı 100 birimdir.
   */
  interface Props { x: number; y: number; r: number; s: number; t: number; opacity?: number }
  let { x, y, r, s, t, opacity = 1 }: Props = $props();
  const uid = $props.id();

  /** Aynı yerin iki vuruşu arası [s]. Durağan görünümde (s = 60) kabarcık tam çökerken görünür. */
  const PERIOD = 60 / 18.38;
  /** Vuruşun döngüdeki yeri */
  const HIT = 0.56;
  const METAL = 34;

  const strike = (spot: number, shift: number) => {
    const cycle = s / PERIOD + shift;
    const u = cycle % 1;
    const since = cycle - HIT;
    const hits = since < 0 ? 0 : Math.floor(since) + ease(clamp((since % 1) / 0.03));
    const depth = 9 + 5 * Math.min(4, hits);
    const half = 21 + 0.4 * depth;
    const come = ease(clamp(u / 0.3));
    const dent = ease(clamp((u - 0.3) / (HIT - 0.3)));
    const size = lerp(15, 28, come) * (1 - 0.2 * dent) * (1 - clamp((u - HIT) / 0.05));
    const time = Math.max(0, (u - HIT) * PERIOD);
    return {
      spot, u, dent, depth, half, size,
      left: spot - half,
      right: spot + 0.96 * half,
      crater: [[-1, 0], [-0.74, 0.38], [-0.52, 0.32], [-0.28, 0.88], [-0.04, 0.76], [0.18, 1], [0.44, 0.7], [0.66, 0.46], [0.96, 0]]
        .map(([dx, dy]) => `L${(spot + dx! * half).toFixed(1)} ${(METAL + dy! * depth).toFixed(1)}`)
        .join(''),
      x: lerp(spot - 74, spot, come),
      y: lerp(-44, METAL - 25, come) + 2.5 * dent,
      dip: -1 + 1.85 * dent,
      shown: Math.min(1, u * 12),
      flash: clamp(1 - Math.abs(u - HIT - 0.03) / 0.07),
      after: clamp((u - HIT) / 0.3),
      /** Kopan metal parçaları: vuruştan sonra sıçrar ve düşer */
      chips: [[-46, 70], [-20, 92], [14, 100], [40, 78], [62, 58]].map(([vx, vy], i) => ({
        x: spot + vx! * time,
        y: METAL - vy! * time + 120 * time ** 2,
        turn: 300 * time * (i % 2 ? 1 : -1),
        shown: u > HIT ? 1 - clamp((u - 0.8) / 0.12) : 0,
      })),
    };
  };
  const strikes = $derived([strike(-34, 0.62), strike(32, 0.12)]);
  const jolt = $derived(Math.max(...strikes.map(({ flash }) => flash)));
  const metal = $derived(`M-110 ${METAL}${strikes.map(({ crater }) => crater).join('')}L110 ${METAL}V110H-110Z`);

  /** Yuvarlak kabarcık, `dent` büyüdükçe tepesinden içeri çöker (yarıçapı 1). */
  const outline = (dent: number, dip: number) => {
    const [ax, ay, bx] = [lerp(0.348, 0.24, dent), lerp(-0.954, -1.05, dent), lerp(0.1755, 0.17, dent)];
    return `M-1 0A1 1 0 0 0 1 0C1 -0.357 0.809 -0.687 0.5 -0.866C${ax} ${ay} ${bx} ${dip} 0 ${dip}C${-bx} ${dip} ${-ax} ${ay} -0.5 -0.866C-0.809 -0.687 -1 -0.357 -1 0Z`;
  };
  /** Yandan geçen küçük kabarcıklar: basınç arttıkça küçülüp söner. */
  const small = $derived([0, 1, 2, 3].map((i) => {
    const p = (((t * 0.3 + i * 0.618) % 1) + 1) % 1;
    return { x: lerp(-104, 60, p), y: -82 + 15 * i + 5 * sway(t, 2.6, i * 2), r: (7 - i * 0.6) * (1 - p) ** 0.6 };
  }));
</script>

{#if opacity > 0.01}
  <g transform="translate({x} {y}) scale({r / 100})" {opacity}>
    <defs>
      <clipPath id="{uid}-lens"><circle r="100" /></clipPath>
      <linearGradient id="{uid}-water" x2="1"><stop stop-color="#8fd0ff" /><stop offset="0.55" stop-color="#3b98f0" /><stop offset="1" stop-color="#1b62cb" /></linearGradient>
      <linearGradient id="{uid}-metal" x2="0" y2="1"><stop stop-color="#f3f6fc" /><stop offset="0.16" stop-color="#bac6dc" /><stop offset="1" stop-color="#66779c" /></linearGradient>
      <radialGradient id="{uid}-bubble" cx="0.34" cy="0.28" r="0.95"><stop stop-color="#fff" /><stop offset="0.55" stop-color="#e8f5ff" stop-opacity="0.82" /><stop offset="1" stop-color="#b9defc" stop-opacity="0.75" /></radialGradient>
      <linearGradient id="{uid}-jet" x2="0" y2="1"><stop stop-color="#6fb1ff" stop-opacity="0" /><stop offset="0.45" stop-color="#4b93f5" /><stop offset="1" stop-color="#1d5fd6" /></linearGradient>
    </defs>
    <circle r="105" fill="#0b1b3a" opacity="0.25" transform="translate(2 5)" />
    <g clip-path="url(#{uid}-lens)">
      <rect x="-104" y="-104" width="208" height="208" fill="url(#{uid}-water)" />
      {#each small as bit, i (i)}{#if bit.r > 0.5}<circle cx={bit.x} cy={bit.y} r={bit.r} fill="url(#{uid}-bubble)" stroke="#fff" stroke-width="1.2" />{/if}{/each}

      <g transform="translate({1.4 * jolt * Math.sin(s * 70)} {2.2 * jolt})">
        <path d={metal} fill="url(#{uid}-metal)" stroke="#5a6b8f" stroke-width="1.4" stroke-linejoin="round" />
        <path d="M-110 {METAL}H{strikes[0]!.left}M{strikes[0]!.right} {METAL}H{strikes[1]!.left}M{strikes[1]!.right} {METAL}H110" stroke="#fff" stroke-width="3" />
        {#each strikes as hit (hit.spot)}<path d="M{hit.left} {METAL}{hit.crater}Z" fill="#12306e" opacity="0.3" />{/each}
      </g>

      {#each strikes as hit (hit.spot)}
        {#if hit.size > 0.6}
          <g transform="translate({hit.x} {hit.y}) scale({hit.size})" opacity={hit.shown}>
            <path d={outline(hit.dent, hit.dip)} fill="url(#{uid}-bubble)" stroke="#fff" stroke-width="0.09" stroke-linejoin="round" />
            <path d="M-0.66 0.1A0.68 0.68 0 0 1 -0.3 -0.58" fill="none" stroke="#fff" stroke-width="0.12" stroke-linecap="round" opacity="0.95" />
          </g>
        {/if}
        <!-- Boşluğa dolan su: tepeden metale -->
        {#if hit.dent > 0.04 && hit.u < HIT + 0.1}
          {@const tip = hit.u < HIT ? hit.y + hit.size * hit.dip : METAL + hit.depth * 0.8}
          {@const jet = lerp(9, 5.5, hit.dent)}
          <path d="M{hit.spot - jet * 0.55} {tip - 58}L{hit.spot - jet * 0.55} {tip - 13}H{hit.spot - jet * 1.25}L{hit.spot} {tip}L{hit.spot + jet * 1.25} {tip - 13}H{hit.spot + jet * 0.55}V{tip - 58}Z" fill="url(#{uid}-jet)" opacity={Math.min(1, hit.dent * 4) * (1 - clamp((hit.u - HIT) / 0.1))} />
        {/if}
        {#if hit.u > HIT && hit.after < 1}
          <circle cx={hit.spot} cy={METAL} r={12 + 74 * hit.after} fill="none" stroke="#fff" stroke-width={5 * (1 - hit.after)} opacity={0.8 * (1 - hit.after)} />
          <circle cx={hit.spot} cy={METAL} r={4 + 44 * hit.after} fill="none" stroke="#fff" stroke-width={4 * (1 - hit.after)} opacity={0.7 * (1 - hit.after)} />
        {/if}
        {#if hit.flash > 0.02}
          <path d="M0 -34L7 -12L28 -24L15 -4L36 6L13 8L18 26L0 14L-18 26L-13 8L-36 6L-15 -4L-28 -24L-7 -12Z" fill="#ffd54a" stroke="#ff8f1f" stroke-width="2.4" stroke-linejoin="round" transform="translate({hit.spot} {METAL - 4}) scale({0.35 + 0.7 * hit.flash})" />
          <circle cx={hit.spot} cy={METAL - 4} r={11 * hit.flash} fill="#fff" />
        {/if}
        {#each hit.chips as chip, i (i)}
          {#if chip.shown > 0.01}<path d="M-4 -2L1 -4.5L5 0L1 4L-4 3Z" fill="#d7dfee" stroke="#4e5f84" stroke-width="1.1" opacity={chip.shown} transform="translate({chip.x} {chip.y}) rotate({chip.turn}) scale({1.15 - 0.12 * i})" />{/if}
        {/each}
      {/each}
    </g>
    <circle r="100" fill="none" stroke="#26324f" stroke-width="7" /><circle r="101" fill="none" stroke="#8c9cc0" stroke-width="1.8" />
    <path d="M-80 -42A90 90 0 0 1 -34 -83" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity="0.6" />
  </g>
{/if}
