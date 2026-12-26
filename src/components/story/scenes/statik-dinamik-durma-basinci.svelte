<script lang="ts">
  import fish from '../sprites/goldfish.webp?inline';
  import tree from '../sprites/deciduous-tree.webp?inline';
  import pine from '../sprites/evergreen-tree.webp?inline';
  import { clamp, during, ease, lerp, loop, mix, ramp, sway, type SceneProps, type Shape } from '../engine';
  import Around from '../kit/Around.svelte';
  import { laneOf, type Body } from '../kit/around';
  import Equation from '../kit/Equation.svelte';
  import Pipe from '../kit/Pipe.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Tag from '../kit/Tag.svelte';

  /**
   * Akan suyun basınçları, tek boruda: 1 akıntıya karşı yüzen balık itmeyi burnunda hisseder; 2 borunun duvarındaki tüp,
   * statik basınç; 3 ağzı akışa dönük tüp, durma basıncı; 4 aradaki fark, dinamik basınç; 5 hız iki katı, fark dört katı;
   * 6 denklem.
   *
   * Tüpteki suyun boyu basınçla orantılıdır. Statik düzey sabittir (sayfanın simülasyonunda da p₁ sabit); akışa bakan tüpte
   * su onun v²/2g kadar üstündedir: fark, hızın karesiyle büyür. Su, balığın ve tüpün çevresinden gerçek akım çizgileriyle
   * dolanır (`kit/around.ts`).
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();

  const AXIS = 222;
  const RADIUS = 34;
  const TOP = AXIS - RADIUS;
  const RIM = 40;
  /** Duvardaki tüpün, akışa bakan tüpün ve onun ağzının x'i */
  const LEFT = 134;
  const RIGHT = 252;
  const MOUTH = 202;
  /** Tüplerin iç ve dış yarı genişliği */
  const BORE = 7;
  const GLASS = 10;
  /** Başlangıçtaki hızda statik ve dinamik basıncın suyu yükselttiği boy [birim] */
  const STATIC = 52;
  const DYNAMIC = 21;
  const SPEED = 46;

  /** Yazılar sırayla: eskisi sönmeden yenisi belirmez. */
  const words = (steps: readonly number[]) => ramp(during(steps, step, k), 0.5, 1);
  /** Tüpe dolan su: hızla yükselir, düzeyini biraz aşar, durulur. Geçiş bitince (1,1 s) düzeyindedir: duraklatılmış adım boş görünmez. */
  const settle = (time: number) => (time <= 0 ? 0 : 1 - Math.exp(-1.9 * time) * Math.cos(3.4 * time));
  const FILL = 0.64;

  // ---- hız: 5. adımda iki katına çıkar; alınan yol hızın toplamıdır
  const [FROM, TO] = [1.2, 4];
  const speed = $derived(step === 4 ? 1 + ramp(s, FROM, TO) : step === 5 ? lerp(2, 1, ease(k)) : 1);
  const travel = $derived.by(() => {
    if (step !== 4) return SPEED * t;
    const u = clamp((s - FROM) / (TO - FROM));
    return SPEED * (t + (TO - FROM) * (u ** 3 - u ** 4 / 2) + Math.max(0, s - TO));
  });

  // ---- tüpler gelir, sonra su dolar
  const left = $derived(step === 0 ? 0 : step === 1 ? ramp(s, 0.1, FILL) : 1);
  const right = $derived(step < 2 ? 0 : step === 2 ? ramp(s, 0.1, FILL) : 1);
  const leftLevel = $derived(step === 0 ? 0 : STATIC * (step === 1 ? settle(s - FILL) : 1));
  const rightLevel = $derived(step < 2 ? 0 : (STATIC + DYNAMIC * speed ** 2) * (step === 2 ? settle(s - FILL) : 1));
  /** Statik düzeyin üstündeki pay 4. adımda aşağıdan yukarı turuncuya boyanır. */
  const painted = $derived(step < 3 ? 0 : step === 3 ? ramp(s, 0.4, 1.1) : 1);
  const extra = $derived(Math.max(0, rightLevel - STATIC) * painted);
  const ripple = $derived(0.7 * sway(t, 1.6));

  // ---- borunun içi: balığın ve tüpün çevresinden dolanan su
  const away = $derived(step === 0 ? 0 : step === 1 ? ramp(s, 0, 1.2) : 1);
  const bodies = $derived<Body[]>([
    ...(away < 1 ? [{ nose: 182 - 270 * away, tail: 238 - 270 * away, r: 20 }] : []),
    ...(right > 0 ? [{ nose: MOUTH, tail: RIGHT + 16, r: GLASS * right }] : []),
  ]);
  const inside = $derived({ x0: -110, x1: 510, bodies, wall: RADIUS });
  const shape: Shape = () => ({ y: AXIS, r: RADIUS });

  // ---- izlenen su parçası: 2. adımda deliğin altından geçer, 3. adımda ağızda durur
  const PERIOD = 4;
  const parcel = $derived.by(() => {
    const stops = step === 2;
    const time = s - 0.7;
    const run = loop(Math.max(0, time), PERIOD) * PERIOD;
    const lane = laneOf(stops ? 0.4 : -23, { x0: stops ? 108 : 84, x1: 420, bodies: stops ? bodies : [], wall: RADIUS });
    const [at, next] = [lane.at(run * SPEED), lane.at(run * SPEED + 6)];
    const limit = MOUTH - 7;
    const moving = !stops || at.x < limit;
    const shown = ramp(run, 0, 0.35) * (1 - ramp(run, PERIOD - 0.5, PERIOD));
    // Ağza yaklaşınca hız oku küçülür, tüpün içine uzanmaz
    const room = stops ? Math.max(0, MOUTH - at.x - 12) : 99;
    return { x: moving ? at.x : limit, y: AXIS + (stops ? 0 : at.y), arrow: moving ? Math.min(room, 27 * clamp((next.x - at.x) / 6)) : 0, opacity: time < 0 ? 0 : shown };
  });
  const tracked = $derived(during([1, 2], step, k));

  // ---- kamera: balığa yakın başlar, denklemde biraz geri çekilir
  const zoom = $derived(mix([1.55, 1, 1, 1, 1, 0.76], step, k));
  const from = $derived([mix([206, 200], step, k), mix([AXIS, 300], step, k)] as const);
  const to = $derived([mix([206, 200], step, k), mix([178, 300], step, k)] as const);
  const horizon = $derived(mix([100, 172, 172, 172, 172, 196], step, k));

  /** L biçimli tüp: `w` yarı genişliği, `top` üst ucu */
  const bent = (w: number, top: number) =>
    `M${RIGHT - w} ${top}V${AXIS - w - 3}Q${RIGHT - w} ${AXIS - w} ${RIGHT - w - 3} ${AXIS - w}H${MOUTH}V${AXIS + w}H${RIGHT + w - 14}Q${RIGHT + w} ${AXIS + w} ${RIGHT + w} ${AXIS + w - 14}V${top}Z`;
</script>

<defs>
  <linearGradient id="{uid}-ring" x2="0" y2="1"><stop stop-color="#f4f7fd" /><stop offset="0.35" stop-color="#b9c6dc" /><stop offset="1" stop-color="#5f7092" /></linearGradient>
  <linearGradient id="{uid}-orange"><stop stop-color="#ffbd70" /><stop offset="0.5" stop-color="#f28a22" /><stop offset="1" stop-color="#dd6f0c" /></linearGradient>
  <linearGradient id="{uid}-fade" x2="0" y2="1"><stop stop-color="#2f7ff0" /><stop offset="1" stop-color="#2f7ff0" stop-opacity="0" /></linearGradient>
  <linearGradient id="{uid}-blue"><stop stop-color="#6db0ff" /><stop offset="0.5" stop-color="#2f7ff0" /><stop offset="1" stop-color="#1c62d0" /></linearGradient>
</defs>

<Sky {t} ground={horizon} />
<Sprite src={tree} x={30} y={horizon - 18} size={58} /><Sprite src={pine} x={374} y={horizon - 17} size={52} />

<g transform="translate({to[0]} {to[1]}) scale({zoom}) translate({-from[0]} {-from[1]})">
  <Pipe x0={-110} x1={510} {shape} {t} drops={0} legs={[60, 344]} ground={284} />
  <Around {...inside} axis={AXIS} half={RADIUS - 2} {travel} trail={14 * speed} lanes={8} gap={76} />
  {#each [60, 344] as x (x)}
    <rect x={x - 5.5} y={AXIS - RADIUS - 11} width="11" height={2 * RADIUS + 22} rx="4" fill="url(#{uid}-ring)" stroke="#4f5f80" stroke-width="0.8" /><rect x={x - 3.5} y={AXIS - RADIUS - 8} width="2.6" height={2 * RADIUS + 16} rx="1.3" fill="#fff" opacity="0.55" />
  {/each}

  <!-- akıntıya karşı yüzen balık -->
  {#if away < 1}
    <Push x={179} y={AXIS + 1} length={38 + 3 * sway(t, 1.1)} thick={14} opacity={words([0])} />
    {#each [0, 1, 2] as i (i)}
      {@const rise = loop(t, 2.8, i / 3)}
      <circle cx={186 + 118 * rise - 270 * away} cy={AXIS - 15 - 13 * rise} r={1.8 + 0.7 * i} fill="#d9efff" fill-opacity="0.35" stroke="#fff" stroke-width="1" opacity={Math.sin(Math.PI * rise)} />
    {/each}
    <Sprite src={fish} x={209 + 2.4 * sway(t, 2.3) - 270 * away} y={AXIS - 4 + 1.2 * sway(t, 1.7)} size={62} turn={2.5 * sway(t, 0.8)} />
  {/if}

  <!-- duvardaki tüp -->
  {#if left > 0}
    <g opacity={left} transform="translate(0 {-46 * (1 - left)})">
      <rect x={LEFT - GLASS} y={RIM} width={2 * GLASS} height={TOP - RIM + 1} rx="3" fill="#fff" opacity="0.5" />
      <rect x={LEFT - BORE} y={TOP - 1} width={2 * BORE} height="13" fill="url(#{uid}-fade)" />
      <path d="M{LEFT - BORE} {TOP}V{TOP - leftLevel}Q{LEFT} {TOP - leftLevel + 1.6 + ripple} {LEFT + BORE} {TOP - leftLevel}V{TOP}Z" fill="url(#{uid}-blue)" />
      <ellipse cx={LEFT} cy={TOP - leftLevel} rx={BORE} ry="1.9" fill="#b9dcff" opacity={clamp(leftLevel / 6)} />
      <path d="M{LEFT - GLASS} {RIM}V{TOP - 6}M{LEFT + GLASS} {RIM}V{TOP - 6}" stroke="#7f9cc4" stroke-width="1.8" stroke-linecap="round" /><path d="M{LEFT - BORE + 2} {RIM + 6}V{TOP - 16}" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.75" />
      <path d="M{LEFT - 17} {TOP - 7}h10v-7h-6q-4 0 -4 4zM{LEFT + 17} {TOP - 7}h-10v-7h6q4 0 4 4z" fill="url(#{uid}-ring)" stroke="#4f5f80" stroke-width="0.8" />
    </g>
  {/if}

  <!-- ağzı akışa dönük tüp -->
  {#if right > 0}
    <g opacity={right} transform="translate(0 {-46 * (1 - right)})">
      <path d={bent(GLASS, RIM)} fill="#fff" opacity="0.5" />
      <path d={bent(BORE, TOP - rightLevel)} fill="url(#{uid}-blue)" />
      {#if extra > 0.5}
        <rect x={RIGHT - BORE} y={TOP - STATIC - extra} width={2 * BORE} height={extra} fill="url(#{uid}-orange)" />
        {#each [1, 2, 3] as i (i)}<path d="M{RIGHT - BORE} {TOP - STATIC - DYNAMIC * i}h{2 * BORE}" stroke="#fff" stroke-width="2" opacity={words([4]) * ramp(extra, DYNAMIC * i, DYNAMIC * i + 6)} />{/each}
      {/if}
      <ellipse cx={RIGHT} cy={TOP - rightLevel + 0.4 * ripple} rx={BORE} ry="1.9" fill={extra > 2 ? '#ffe0b8' : '#b9dcff'} opacity={clamp(rightLevel / 6)} />
      <path d={bent(GLASS, RIM).replace('Z', '')} fill="none" stroke="#7f9cc4" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" /><path d="M{RIGHT - BORE + 2} {RIM + 6}V{TOP - 16}" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.75" />
      {#each [0, 1, 2, 3, 4] as i (i)}<circle cx={MOUTH + 7 + i * 9 + 0.8 * sway(t, 1.3 + 0.2 * i, i * 2)} cy={AXIS + 3 * ((i * 1.236) % 2) - 3 + 0.7 * sway(t, 1.1 + 0.15 * i, i)} r="1.6" fill="#fff" opacity="0.9" />{/each}
      <path d="M{RIGHT - 17} {TOP - 7}h10v-7h-6q-4 0 -4 4zM{RIGHT + 17} {TOP - 7}h-10v-7h6q4 0 4 4z" fill="url(#{uid}-ring)" stroke="#4f5f80" stroke-width="0.8" />
    </g>
  {/if}

  <!-- statik düzey: iki tüpü karşılaştıran çizgi -->
  <path d="M{LEFT - 20} {TOP - STATIC}H{RIGHT + 26}" stroke="#1b2742" stroke-width="2" stroke-dasharray="2 5.5" stroke-linecap="round" opacity={0.8 * (step === 2 ? ramp(s, 0.7, 1.1) : during([2, 3, 4, 5], step, k))} />

  <!-- 6. adım: iki tüpün boyu iki basınçtır -->
  <path d="M{LEFT - 15} {TOP}h-5V{TOP - STATIC}h5M{RIGHT + 15} {TOP}h5V{TOP - STATIC - DYNAMIC}h-5" fill="none" stroke="#1b2742" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity={words([5])} />

  <!-- izlenen su parçası -->
  {#if tracked > 0.01 && parcel.opacity > 0.01}
    <g opacity={tracked * parcel.opacity}>
      <Push x={parcel.x + 10 + parcel.arrow} y={parcel.y} length={parcel.arrow} tone="speed" thick={8} />
      <circle cx={parcel.x} cy={parcel.y} r="7" fill="#fff" stroke="#1650c2" stroke-width="1.5" /><circle cx={parcel.x - 2} cy={parcel.y - 2.2} r="1.9" fill="#cfe6ff" />
    </g>
  {/if}
  <circle cx={LEFT} cy={TOP + 1} r={13 + 1.6 * sway(t, 1.4)} fill="none" stroke="#fff" stroke-width="2.4" opacity={words([1])} />
  <circle cx={MOUTH} cy={AXIS} r={16 + 1.6 * sway(t, 1.4)} fill="none" stroke="#fff" stroke-width="2.4" opacity={words([2])} />
</g>

<!-- 1-5. adımlar -->
<Tag x={122} y={58} text="burnundaki itme" size={14} tone="#1650c2" lead={[158, 160]} opacity={words([0])} />
<Tag x={62} y={104} text="statik basınç" size={13} tone="#1f66d6" lead={[131, 146]} opacity={words([1])} />
<Tag x={328} y={82} text="durma basıncı" size={14} tone="#1650c2" lead={[256, 117]} opacity={words([2])} />
<Tag x={64} y={116} text="statik" size={14} tone="#1f66d6" lead={[131, 150]} opacity={words([3])} />
<Tag x={324} y={96} text="dinamik" size={14} tone="#d96a08" lead={[257, 125]} opacity={words([3])} />
<Push x={86 + 40 * speed} y={283} length={40 * speed} tone="speed" thick={13} opacity={words([3, 4])} />
<Tag x={86 + 40 * speed + (speed > 1.97 ? 48 : 34)} y={283} text={speed > 1.97 ? 'hız 2 kat' : 'hız'} size={14} tone="#d96a08" opacity={words([3, 4])} />
<Tag x={324} y={92} text={speed > 1.97 ? 'fark 4 kat' : 'fark'} size={14} tone="#d96a08" lead={[260, 100]} opacity={words([4])} />

<!-- 6. adım -->
<Tag x={112} y={194} text="p" size={16} tone="#2f7ff0" opacity={words([5])} />
<Tag x={180} y={144} text="½ρv²" size={15} tone="#d96a08" lead={[238, 167]} opacity={words([5])} />
<Tag x={284} y={186} text="p₀" size={16} tone="#1b2742" opacity={words([5])} />
<Equation x={200} y={22} opacity={words([5])} signs={['=', '+']} parts={[
  { tex: 'p₀', name: 'durma', color: '#33436b', width: 82 },
  { tex: 'p', name: 'statik', color: '#2f7ff0', width: 82 },
  { tex: '½ρv²', name: 'dinamik', color: '#ef7d14', width: 88 },
]} />
