<script module lang="ts">
  /** Çarkın gözü ve kenarı; pompanın gövdesi 100 birimdir. */
  const EYE = 24;
  const RIM = 73;
  /** Kabarcığın söndüğü yer: basınç yeniden yükselince */
  const COLLAPSE = 57;
  const BLADES = [0, 1, 2, 3, 4, 5];
  const PITCH = Math.PI / 3;

  const point = (angle: number, r: number) => `${(r * Math.cos(angle)).toFixed(2)} ${(r * Math.sin(angle)).toFixed(2)}`;
  /** Kanat dönüşün tersine yatar: kenara gittikçe geride kalır [rad]. */
  const lean = (r: number) => -1.15 * Math.max(0, (r - EYE) / (RIM - EYE)) ** 0.85;
  const blade = (thick: number) => {
    const spots = Array.from({ length: 13 }, (_, i) => {
      const r = EYE - 3 + ((RIM - EYE + 3) * i) / 12;
      return { r, half: (thick * (1 - 0.045 * i)) / 2 / r };
    });
    return `M${spots.map(({ r, half }) => point(lean(r) - half, r)).join('L')}L${[...spots].reverse().map(({ r, half }) => point(lean(r) + half, r)).join('L')}Z`;
  };
  const THIN = blade(6.5);
  const BOLD = blade(11);
  /** Salyangoz gövde: dilden başlar, suyun döndüğü yönde genişler ve üstten sağa açılır. */
  const shell = (extra: number) => {
    const turns = Array.from({ length: 41 }, (_, i) => {
      const angle = (-52 + (322 * i) / 40) * (Math.PI / 180);
      return point(angle, 80 + (16 * i) / 40 + extra);
    });
    return `M118 ${-62 + extra}L${turns.join('L')}L118 ${-96 - extra}Z`;
  };
</script>

<script lang="ts">
  import { clamp, loop } from '../engine';
  import { scatter } from './timing';

  /**
   * Santrifüj pompanın önden, kapağı açık görünüşü: su ortadaki gözden girer, dönen kanatlarla kenara savrulur, üstten sağa
   * çıkar. `turn` çarkın açısı [derece], `t` suyun saati. `bubbles` (0-1): gözde doğan, kenara varmadan sönen buhar kabarcıkları;
   * `pits` (0-1): kabarcıkların söndüğü yerde kanatların oyulması. `plain`: küçük çizimde ince ayrıntılar yoktur.
   */
  interface Props { x: number; y: number; r: number; turn: number; t: number; bubbles?: number; pits?: number; plain?: boolean; opacity?: number }
  let { x, y, r, turn, t, bubbles = 0, pits = 0, plain = false, opacity = 1 }: Props = $props();
  const uid = $props.id();
  /** Gözden kenara: kesit yarıçapla büyüdüğü için su giderek yavaşlar */
  const reach = (p: number, to = RIM) => Math.sqrt(EYE ** 2 + (to ** 2 - EYE ** 2) * p);
  const spin = $derived((turn * Math.PI) / 180);
  const streaks = $derived(
    Array.from({ length: plain ? 0 : 36 }, (_, i) => {
      const p = loop(t, 2.6, scatter(i));
      const lane = (i % 6) * PITCH + PITCH * (0.2 + 0.6 * scatter(i, 1)) + spin;
      const [a, b] = [reach(p), Math.min(RIM + 2, reach(p) + 6)];
      return { d: `M${point(lane + lean(a), a)}L${point(lane + lean(b), b)}`, shown: Math.min(1, p * 6, (1 - p) * 6) };
    }),
  );
  const swirl = $derived(
    Array.from({ length: plain ? 0 : 14 }, (_, i) => {
      const angle = (-40 + 300 * loop(t, 5, scatter(i))) * (Math.PI / 180);
      const far = 79 + 12 * scatter(i, 1) * clamp((angle + 0.9) / 4);
      return `M${point(angle, far)}L${point(angle + 0.09, far + 0.3)}`;
    }),
  );
  /** Kabarcıklar kanadın arka yüzünde (basıncın en düşük olduğu yerde) doğar, akıntıyla ilerler, basınç artınca söner. */
  const vapor = $derived(
    Array.from({ length: bubbles > 0.01 ? 24 : 0 }, (_, i) => {
      const p = loop(t, 2.4, scatter(i, 2));
      const far = reach(p, COLLAPSE + 5 * scatter(i, 3));
      const size = (3.2 + 4.6 * scatter(i, 1)) * Math.sin(Math.PI * Math.min(1, p * 1.02) ** 1.25) ** 0.7;
      const angle = (i % 6) * PITCH + lean(far) + spin - (5 + size + 7 * scatter(i, 3)) / far;
      return { x: far * Math.cos(angle), y: far * Math.sin(angle), size: Number.isFinite(size) ? size : 0, burst: clamp(1 - Math.abs(p - 0.965) / 0.035) };
    }),
  );
  const STAR = 'M0 -10L2.4 -3.4L9 -5.4L4.6 0L9 5.4L2.4 3.4L0 10L-2.4 3.4L-9 5.4L-4.6 0L-9 -5.4L-2.4 -3.4Z';
</script>

{#if opacity > 0.01}
  <g transform="translate({x} {y}) scale({r / 100})" {opacity}>
    <defs>
      <linearGradient id="{uid}-case" x2="0" y2="1"><stop stop-color="#ffe07a" /><stop offset="0.45" stop-color="#ffbf2e" /><stop offset="1" stop-color="#d98a0b" /></linearGradient>
      <radialGradient id="{uid}-water" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="98"><stop offset="0.14" stop-color="#9ed7ff" /><stop offset="0.42" stop-color="#4fabf6" /><stop offset="0.72" stop-color="#2174df" /><stop offset="1" stop-color="#1552b4" /></radialGradient>
      <linearGradient id="{uid}-metal" x2="1" y2="1"><stop stop-color="#ffffff" /><stop offset="0.5" stop-color="#c3cee2" /><stop offset="1" stop-color="#7c8cae" /></linearGradient>
      <radialGradient id="{uid}-bubble" cx="0.35" cy="0.3"><stop stop-color="#fff" /><stop offset="0.6" stop-color="#eaf6ff" stop-opacity="0.75" /><stop offset="1" stop-color="#cfe9ff" stop-opacity="0.55" /></radialGradient>
    </defs>
    <path d={shell(9)} fill="#0b1b3a" opacity="0.2" transform="translate(2 7)" />
    <path d={shell(plain ? 12 : 8)} fill="url(#{uid}-case)" stroke="#a86a06" stroke-width={plain ? 3 : 1.2} />
    <path d={shell(0)} fill="url(#{uid}-water)" stroke="#8f5a06" stroke-opacity="0.45" stroke-width="1.5" />
    {#if !plain}
      <path d={shell(6)} fill="none" stroke="#fff3c4" stroke-width="2" opacity="0.8" stroke-dasharray="150 900" stroke-dashoffset="-290" stroke-linecap="round" />
      <g stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none">
        {#each streaks as streak, i (i)}<path d={streak.d} opacity={0.75 * streak.shown} />{/each}
        {#each swirl as d, i (i)}<path {d} opacity="0.6" />{/each}
      </g>
    {/if}
    <g transform="rotate({turn})">
      {#each BLADES as i (i)}
        <g transform="rotate({i * 60})">
          {#if !plain}<path d={THIN} fill="#0b2c66" opacity="0.28" transform="translate(1.5 2.5)" />{/if}
          <path d={plain ? BOLD : THIN} fill={plain ? '#f4f8ff' : `url(#${uid}-metal)`} stroke="#5a6b8f" stroke-width={plain ? 0 : 0.9} />
          {#if pits > 0.01}
            {#each [[47, 2.4], [53, 3.6], [59.5, 3.2]] as [far, size] (far)}
              {@const angle = lean(far!) - 3.2 / far!}
              <circle cx={far! * Math.cos(angle)} cy={far! * Math.sin(angle)} r={size! * pits} fill="#2f7fe0" stroke="#3c4c70" stroke-width="0.9" />
            {/each}
          {/if}
        </g>
      {/each}
      <circle r="12.5" fill="url(#{uid}-metal)" stroke="#5a6b8f" stroke-width="1" /><path d="M-5.5 0L-2.75 -4.8H2.75L5.5 0L2.75 4.8H-2.75Z" fill="#6e7fa3" />
    </g>
    <g opacity={bubbles}>
      {#each vapor as bubble, i (i)}
        {#if bubble.size > 0.4}
          <circle cx={bubble.x} cy={bubble.y} r={bubble.size} fill="url(#{uid}-bubble)" stroke="#fff" stroke-width="1.1" />
        {/if}
        {#if pits > 0.01 && bubble.burst > 0.02}<path d={STAR} fill="#fff6c9" stroke="#ffb02e" stroke-width="1.2" transform="translate({bubble.x} {bubble.y}) scale({1.05 * bubble.burst})" />{/if}
      {/each}
    </g>
  </g>
{/if}
