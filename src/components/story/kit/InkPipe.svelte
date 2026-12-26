<script module lang="ts">
  /** Bir buçuk turluk kıvrım, birim yarıçapta */
  const CURL = `M${Array.from({ length: 24 }, (_, i) => {
    const angle = (i / 23) * Math.PI * 3;
    const far = 0.08 + (0.92 * i) / 23;
    return `${(far * Math.cos(angle)).toFixed(3)} ${(far * Math.sin(angle)).toFixed(3)}`;
  }).join('L')}`;
  /** Düzgün dağılan ama düzenli görünmeyen sayılar (0-1) */
  const scatter = (i: number, ratio = 0.61803398875) => (i * ratio) % 1;
</script>

<script lang="ts">
  import { clamp, lerp, loop, ramp } from '../engine';

  /**
   * Camdan düz boru, içinden akan sıvı ve iğneden bırakılan mürekkep. `chaos` 0 iken katmanlar karışmadan akar (hız kesitte
   * parabol, duvarda sıfır) ve mürekkep dümdüz bir çizgidir; 1 iken akış çevrintilidir, çizgi dağılıp bütün kesiti boyar.
   * `honey`: borunun soldan bu kadarı balla dolmuştur (0-1); bal hızlı akışta da düzgün akar. `slow` ve `fast`: düzgün ve
   * çalkantılı akışın ortalama hızı [birim/s]. `ink`: mürekkebin, `reach`: ucunun borudaki payı.
   */
  interface Props {
    x0?: number; x1?: number; y: number; r: number; t: number; chaos: number;
    ink?: number; inkX?: number; reach?: number; honey?: number; wall?: number; slow?: number; fast?: number; opacity?: number;
  }
  let { x0 = -10, x1 = 300, y, r, t, chaos, ink = 1, inkX = 76, reach = 1, honey = 0, wall = 6, slow = 26, fast = 78, opacity = 1 }: Props = $props();
  const uid = $props.id();
  const INK = '#7420d0';
  /** Parçacıkların döndüğü yol: borunun boyundan bağımsız ki boru uzarken hiçbiri sıçramasın. Borunun dışında kalan çizilmez. */
  const SPAN = 460;
  const length = $derived(x1 - x0);
  const front = $derived(lerp(x0 - 30, x1 + 30, honey));
  const end = $derived(lerp(inkX, x1, reach));

  /** Balın önündeki su çalkantılı kalır, balın içi düzgündür. */
  const ahead = $derived((x: number) => (honey > 0 ? ramp(x, front, front + 40) : 1));
  /** Çizginin dağılması: iğneden sonra başlar, akış yönünde büyür; hız azaldıkça başladığı yer geriye çekilir. */
  const grow = $derived((x: number) => {
    const from = lerp(x1, inkX + 4, chaos);
    return clamp(chaos * 1.4) * ramp(x, from, from + 120) * ahead(x);
  });
  const turn = (x: number, size: number, i: number, rate = 1) => Math.sin((2 * Math.PI * (x - rate * fast * t)) / size + i);
  const offset = $derived((x: number, lane: number, i: number) => {
    const g = grow(x);
    return y + r * 0.92 * Math.tanh(g * (lane + 0.52 * turn(x, 92 - 5 * i, 2.4 * i) + 0.28 * turn(x, 47 + 3 * i, 4.1 * i, 1.12) + 0.08 * turn(x, 27 + 2 * i, 1.7 * i, 0.9)));
  });
  const strand = $derived((lane: number, i: number) => {
    let path = `M${inkX} ${y}`;
    for (let x = inkX + 4; x <= end; x += 4) path += `L${x.toFixed(1)} ${offset(x, lane, i).toFixed(1)}`;
    return path;
  });
  const puffs = $derived(
    Array.from({ length: 70 }, (_, i) => {
      const x = inkX + SPAN * loop(t, SPAN / fast, (i + 0.6 * scatter(i * 3)) / 70);
      const g = x < x1 + 14 ? grow(x) : 0;
      return { x, g, y: y + r * 0.86 * Math.tanh(g * (scatter(i, 0.7548776662) * 2.6 - 1.3 + 0.4 * Math.sin(t * 2.2 + i * 1.9))), r: 2 + g * r * (0.26 + 0.3 * scatter(i, 0.569840291)) };
    }),
  );
  const curls = $derived(
    Array.from({ length: 15 }, (_, i) => {
      const x = x0 + SPAN * loop(t, SPAN / fast, (i + 0.5 * scatter(i * 3)) / 15);
      const side = i % 2 ? 1 : -1;
      const g = x > x1 + 10 ? 0 : ink > 0.5 ? grow(x) : chaos * ahead(x);
      return { x, g, y: y + side * r * (0.3 + 0.24 * scatter(i, 0.7548776662)), size: Math.max(4.6, r * (0.2 + 0.24 * scatter(i, 0.569840291)) * (0.5 + 0.5 * g)), angle: side * (t * 230 + i * 77), side };
    }),
  );

  interface Dash { x: number; y: number; long: number; angle: number }
  /** Düzgün akış: her katman kendi yolunda, ortadaki en hızlı. */
  const layers = $derived((mean: number): Dash[] =>
    Array.from({ length: 33 }, (_, i) => {
      const lane = (((i * 5) % 11) / 10) * 1.72 - 0.86;
      const speed = 2 * mean * (1 - lane * lane);
      return { x: x0 + SPAN * loop(t, SPAN / speed, scatter(i % 11) + Math.floor(i / 11) / 3), y: y + lane * r, long: 3 + 0.2 * speed, angle: 0 };
    }),
  );
  const mixed = $derived(
    Array.from({ length: 40 }, (_, i): Dash => {
      const lane = scatter(i, 0.7548776662) * 1.7 - 0.85;
      const x = x0 + SPAN * loop(t, SPAN / (1.22 * fast * (1 - Math.abs(lane)) ** (1 / 7)), scatter(i));
      const phase = (2 * Math.PI * x) / 58 + i * 2.1 + t * 2;
      return { x, y: y + r * clamp(lane + 0.17 * Math.sin(phase), -0.88, 0.88), long: 8 + 5 * scatter(i), angle: (1 - Math.abs(lane)) * 36 * Math.cos(phase) };
    }),
  );
  const nose = $derived(`M${x0 - 40} ${y - r}H${front - r * 0.9}Q${front + r * 1.1} ${y} ${front - r * 0.9} ${y + r}H${x0 - 40}Z`);
</script>

{#snippet dashes(list: Dash[], shown: number, color: string)}
  {#if shown > 0.01}
    <g opacity={shown} stroke={color} stroke-width={clamp(r * 0.09, 1.6, 2.6)} stroke-linecap="round">
      {#each list as dash, i (i)}{#if dash.x < x1 + 12}<path d="M{-dash.long / 2} 0h{dash.long}" transform="translate({dash.x.toFixed(1)} {dash.y.toFixed(1)}) rotate({dash.angle.toFixed(0)})" />{/if}{/each}
    </g>
  {/if}
{/snippet}

{#if opacity > 0.01}
  <g {opacity}>
    <defs>
      <linearGradient id="{uid}-glass" x2="0" y2="1"><stop stop-color="#ffffff" /><stop offset="0.5" stop-color="#cfe0f3" /><stop offset="1" stop-color="#8fa9cb" /></linearGradient>
      <linearGradient id="{uid}-water" x2="0" y2="1"><stop stop-color="#a5dafd" /><stop offset="0.55" stop-color="#74c1f7" /><stop offset="1" stop-color="#3f9fee" /></linearGradient>
      <linearGradient id="{uid}-honey" x2="0" y2="1"><stop stop-color="#ffd873" /><stop offset="0.5" stop-color="#fbb52e" /><stop offset="1" stop-color="#e08a0c" /></linearGradient>
      <radialGradient id="{uid}-puff"><stop stop-color={INK} stop-opacity="0.6" /><stop offset="0.45" stop-color={INK} stop-opacity="0.34" /><stop offset="1" stop-color={INK} stop-opacity="0" /></radialGradient>
      <linearGradient id="{uid}-tint" gradientUnits="userSpaceOnUse" x1={inkX} x2={x1}><stop offset="0.2" stop-color={INK} stop-opacity="0" /><stop offset="0.75" stop-color={INK} stop-opacity="0.3" /><stop offset="1" stop-color={INK} stop-opacity="0.36" /></linearGradient>
      <linearGradient id="{uid}-fade" gradientUnits="userSpaceOnUse" x1={inkX} x2={x1}><stop stop-color={INK} /><stop offset="0.4" stop-color={INK} /><stop offset="1" stop-color={INK} stop-opacity={1 - 0.7 * chaos * (1 - honey)} /></linearGradient>
      <clipPath id="{uid}-in"><rect x={x0} y={y - r} width={length} height={2 * r} /></clipPath>
      <clipPath id="{uid}-nose"><path d={nose} /></clipPath>
    </defs>
    <rect x={x0} y={y - r - wall + 7} width={length} height={2 * (r + wall)} rx="5" fill="#5b3a12" opacity="0.14" />
    <rect x={x0} y={y - r - wall} width={length} height={2 * (r + wall)} rx="5" fill="url(#{uid}-glass)" stroke="#7f9bc2" stroke-width="1" />
    <g clip-path="url(#{uid}-in)">
      <rect x={x0} y={y - r} width={length} height={2 * r} fill="url(#{uid}-water)" />
      {@render dashes(layers(slow), (1 - chaos) * (1 - honey) * 0.85, '#fff')}
      {@render dashes(mixed, chaos * 0.8, '#fff')}
      {#if honey > 0.001}
        <path d={nose} fill="url(#{uid}-honey)" />
        <g clip-path="url(#{uid}-nose)">{@render dashes(layers(fast), 0.75, '#fff4cf')}</g>
      {/if}
      {#if ink > 0.01}
        <g opacity={ink} stroke-linecap="round" stroke-linejoin="round" fill="none">
          <rect x={inkX} y={y - r} width={Math.max(0, x1 - inkX)} height={2 * r} fill="url(#{uid}-tint)" opacity={chaos * (1 - honey)} />
          {#each puffs as puff, i (i)}{#if puff.g > 0.02 && puff.x < end}<circle cx={puff.x.toFixed(1)} cy={puff.y.toFixed(1)} r={puff.r.toFixed(1)} fill="url(#{uid}-puff)" opacity={puff.g.toFixed(2)} />{/if}{/each}
          {#each [-0.95, -0.55, -0.25, 0.3, 0.6, 1] as lane, i (lane)}<path d={strand(lane, i + 1)} stroke="url(#{uid}-fade)" stroke-width="1.7" opacity="0.7" />{/each}
          <path d={strand(0, 0)} stroke="url(#{uid}-fade)" stroke-width="3.4" />
        </g>
      {/if}
      {#each curls as curl, i (i)}
        {#if curl.g > 0.02}<path d={CURL} transform="translate({curl.x.toFixed(1)} {curl.y.toFixed(1)}) rotate({curl.angle.toFixed(0)}) scale({(curl.size * curl.side).toFixed(2)} {curl.size.toFixed(2)})" fill="none" stroke={ink > 0.5 && i % 3 ? INK : '#fff'} stroke-width={(clamp(curl.size * 0.24, 1.3, 2) / curl.size).toFixed(3)} stroke-linecap="round" opacity={(0.8 * curl.g).toFixed(2)} />{/if}
      {/each}
      <rect x={x0} y={y - r * 0.82} width={length} height={r * 0.16} fill="#fff" opacity="0.5" />
      <rect x={x0} y={y + r * 0.72} width={length} height={r * 0.28} fill="#0b3f86" opacity="0.13" />
    </g>
    <rect x={x0} y={y - r - wall + 1.5} width={length} height={wall * 0.4} rx="1.2" fill="#fff" opacity="0.9" />
  </g>
{/if}
