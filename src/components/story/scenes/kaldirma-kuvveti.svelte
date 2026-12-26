<script lang="ts">
  import rock from '../sprites/rock.webp?inline';
  import tree from '../sprites/deciduous-tree.webp?inline';
  import { clamp, during, ease, lerp, mix, ramp, sway, type SceneProps } from '../engine';
  import { cue } from '../kit/cue';
  import GlassTank from '../kit/GlassTank.svelte';
  import MeasuringJug from '../kit/MeasuringJug.svelte';
  import ProductEquation from '../kit/ProductEquation.svelte';
  import Push from '../kit/Push.svelte';
  import RubberDuck from '../kit/RubberDuck.svelte';
  import Sky from '../kit/Sky.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Tag from '../kit/Tag.svelte';

  /**
   * Bahçede su dolu cam kap: 1 taş batar, bastırılan ördek geri fırlar, 2 alttan itiş üstten itişten güçlü, 3 taş girince su
   * taşar, 4 kantardan eksilen ağırlık taşan suyunkidir, 5 aynı ağırlıkta bilye ve gemi, 6 formül. Çizimde alan hacimdir:
   * 1 litre (1 kg) su her yerde `LITRE` birimkaredir; suyun yüzeyi, taşan su ve batan kısım bu ölçekten hesaplanır.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();
  type Move = (s: number) => number;

  const LITRE = 700;
  const [LEFT, RIM, BRIM, FLOOR] = [78, 106, 120, 254];
  /** Çizimin yerçekimi [birim/s²]: düşen taş ve dökülen su aynı hızla düşer */
  const G = 420;

  /** Taş: 3 litre, 8 kg. `BELOW`: resmin, alttan yukarı her onda birine dek dolu alanının payı. */
  const ROCK = { size: 55, litres: 3, kilos: 8, x: 200 } as const;
  const BELOW = [0, 0.1, 0.21, 0.33, 0.47, 0.61, 0.72, 0.82, 0.89, 0.96, 1] as const;
  const rockArea = (depth: number) => {
    const at = clamp(depth / ROCK.size) * 10;
    const i = Math.min(9, Math.floor(at));
    return ROCK.litres * LITRE * lerp(BELOW[i]!, BELOW[i + 1]!, at - i);
  };
  /** Kabın içi 208 birim genişken, taşsız düzeyi `base` olan suyun taşlı düzeyi; `y` taşın ortası */
  const levelWith = (base: number, y: number) => {
    let level = base;
    for (let i = 0; i < 4; i++) level = base - rockArea(y + ROCK.size / 2 - level) / 208;
    return level;
  };

  /** 8 kg çelik bilye (7850 kg/m³) ve 8 kg çelik gemi. Geminin yanları eğiktir; 8 litre suyun yerini alınca (`DRAFT`) durur. */
  const BALL = { litres: 8 / 7.85, r: Math.sqrt(((8 / 7.85) * LITRE) / Math.PI) } as const;
  const HULL = { half: 50, flare: 0.25 } as const;
  const DRAFT = (Math.sqrt(HULL.half ** 2 + HULL.flare * 8 * LITRE) - HULL.half) / HULL.flare;
  const hullArea = (draft: number) => (draft > 0 ? 2 * HULL.half * draft + HULL.flare * draft * draft : 0);
  const ballArea = (depth: number) => {
    const c = 1 - 2 * clamp(depth / (2 * BALL.r));
    return (BALL.litres * LITRE * (Math.acos(c) - c * Math.sqrt(1 - c * c))) / Math.PI;
  };

  /** Bırakılan cismin yolu: `from`dan serbest düşer, `wet`te suya değer, `pace` hızına yavaşlar, `rest`te durur. */
  const sink = (time: number, from: number, wet: number, rest: number, pace: number) => {
    const hit = Math.sqrt((2 * (wet - from)) / G);
    if (time < hit) return from + (G / 2) * Math.max(0, time) ** 2;
    const under = time - hit;
    return Math.min(rest, wet + pace * under + ((G * hit - pace) / 7) * (1 - Math.exp(-7 * under)));
  };

  // ---- adımların kendi hareketleri; adım değişirken her şey önceki adımın bittiği yerden kayar
  const pose = (moves: readonly Move[]) => {
    const at = (i: number, when: number) => moves[Math.min(i, moves.length - 1)]!(when);
    return step === 0 ? at(0, s) : lerp(at(step - 1, 99), at(step, s), ease(clamp(k)));
  };
  /** `from` numaralı adımın saati: daha önce 0, daha sonra bitmiş */
  const clock = (from: number) => (step < from ? 0 : step > from ? 99 : s);

  /** 1. adımda taşın bırakıldığı, suya değdiği ve ördeğin elden kurtulduğu an [s] */
  const DROP = 0.4;
  const WET = DROP + Math.sqrt((2 * (112 - 74)) / G);
  const FREE = 4.3;
  const HANG = 180;
  const dip: Move = (s) => lerp(80, HANG, clamp((s - 1.4) / 3.2));
  const rockMoves: readonly Move[] = [
    (s) => sink(s - DROP, 74, 112, FLOOR - ROCK.size / 2, 82),
    () => HANG,
    dip,
    // Kantarla sudan çıkar, yine iner
    (s) => lerp(155, 87, ramp(s, 1.4, 2.9) * (1 - ramp(s, 4.9, 6.4))),
  ];
  /** Ördek: 0 yüzer, 1 bütünüyle suda. Bırakılınca fırlar, sudan taşar (eksi), sonra durulur. */
  const pressed: Move = (s) => (s < FREE ? ramp(s, FREE - 1.3, FREE - 0.4) : Math.cos(5.6 * (s - FREE)) * Math.exp(-1.7 * (s - FREE)));
  const ballY: Move = (s) => sink(s - 1.6, 78, BRIM - 6, FLOOR - BALL.r, 170);
  const keelY: Move = (s) => {
    const q = Math.max(0, s - 1.6) / 1.05;
    return lerp(98, BRIM + DRAFT, 1 - Math.exp(-q) * (1 + q));
  };

  // ---- taşan su: içeri giren hacim, ağız yavaş boşalttığı için 0,35 s gecikmeyle dışarı çıkar
  const rockIn: Move = (s) => rockArea(dip(s) + ROCK.size / 2 - BRIM);
  const ballIn: Move = (s) => ballArea(ballY(s) + BALL.r - BRIM);
  const hullIn: Move = (s) => hullArea(keelY(s) - BRIM);
  const spilled = (inside: Move, s: number) => {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += inside(s + 0.35 * Math.log(1 - (i + 0.5) / 10));
    return sum / 10;
  };
  /** Ağızdan ölçü kabına 0,6 s'de düşer */
  const landed = (inside: Move, s: number) => spilled(inside, s - 0.6);
  /** Dökülen suyun şeridi: `fall` saniye önce ağızdan çıkan su, hızlandıkça incelir */
  const pour = (inside: Move, s: number, x: number, bottom: number) =>
    Array.from({ length: 14 }, (_, i) => {
      const fall = (i / 13) * 0.62;
      const rate = (spilled(inside, s - fall) - spilled(inside, s - fall - 0.06)) / 0.06;
      return { x: x + 16 * fall, y: Math.min(bottom, 125 + 34 * fall + (G / 2) * fall * fall), half: Math.min(15, rate / Math.hypot(16, 34 + G * fall)) / 2 };
    });
  const ribbon = (stream: ReturnType<typeof pour>, from: number, to: number) =>
    `M${stream.map(({ x, y, half }) => `${(x + from * half).toFixed(1)} ${y.toFixed(1)}`).join('L')}L${[...stream].reverse().map(({ x, y, half }) => `${(x + to * half).toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;

  const rockY = $derived(pose(rockMoves));
  const level = $derived(
    pose([
      (s) => levelWith(140, rockMoves[0]!(s)) - 7 * Math.max(0, pressed(s)),
      () => levelWith(140, HANG),
      (s) => BRIM - (rockIn(s) - spilled(rockIn, s)) / 208,
      (s) => levelWith(BRIM + (ROCK.litres * LITRE) / 208, rockMoves[3]!(s)),
      () => BRIM,
    ]),
  );
  const kilos = $derived(ROCK.kilos - rockArea(rockY + ROCK.size / 2 - level) / LITRE);
  const jugArea = $derived(step < 4 ? landed(rockIn, clock(2)) : ROCK.litres * LITRE * (step === 4 ? 1 - ease(clamp(k)) : 0) + landed(ballIn, clock(4)));

  // Düzenek 5. adımda küçülür, yanına ikizi gelir.
  const TWIN = { width: 162, size: 0.71, left: -47, right: 152 } as const;
  const width = $derived(mix([208, 208, 208, 208, TWIN.width], step, k));
  const size = $derived(mix([1, 1, 1, 1, TWIN.size], step, k));
  const shift = $derived(mix([0, 0, 0, 0, TWIN.left], step, k));
  const twins = $derived(during([4, 5], step, k));

  // ---- 2. adım: itiş, suyun derinliğiyle orantılı. Sonra karşılıklı itişler birbirini götürür, alt ile üstün farkı kalır.
  const surface = levelWith(140, HANG);
  const [above, beside, below] = [-1, 0, 1].map((side) => HANG + (side * ROCK.size) / 2 - surface) as [number, number, number];
  const net = $derived(step === 1 ? ramp(s, 4.2, 5.3) : 1);
  const push = (depth: number, cancelled: number) => 0.55 * (depth - cancelled * net) * (1 + 0.06 * sway(t, 1.5));

  const duckY = $derived(level + 46 * (step === 0 ? pressed(s) : 0) + 1.4 * sway(t, 2.7));
  const finger = $derived(step === 0 ? lerp(-60, 97, ramp(s, FREE - 2.2, FREE - 1.3)) + 47 * ramp(s, FREE - 1.3, FREE - 0.4) - 230 * ramp(s, FREE - 0.14, FREE + 0.5) : -90);
</script>

{#snippet rope(x: number, from: number, to: number)}
  <path d="M{x} {from}V{to}" stroke="#a87436" stroke-width="3.6" /><path d="M{x} {from}V{to}" stroke="#f0d09a" stroke-width="3.6" stroke-dasharray="2.6 3.2" />
{/snippet}

<!-- Suya düşen cismin sıçrattığı damlalar ve ardındaki kabarcıklar; `time` suya değdiğinden beri -->
{#snippet splash(x: number, time: number, path: Move, wet: number)}
  {#if time > 0 && time < 3.4}
    {#each [-3, -2, -1, 1, 2, 3] as side (side)}
      {@const y = wet - (150 - 16 * Math.abs(side)) * time + 260 * time * time}
      {#if y < wet + 2}<circle cx={x + side * (9 + 26 * time)} cy={y} r={3 - 0.4 * Math.abs(side)} fill="#e6f7ff" stroke="#6bbcf3" stroke-width="0.8" />{/if}
    {/each}
    {#each Array(9) as _, i (i)}
      {@const age = time - 0.12 - 0.13 * i}
      {@const y = path(time - age) - 58 * age}
      {#if age > 0 && y > wet + 5}<circle cx={x + ((i * 17) % 31) - 15 + 2.5 * Math.sin(5 * age + i)} cy={y} r={1.6 + ((i * 7) % 4) * 0.7} fill="#fff" fill-opacity="0.35" stroke="#fff" stroke-width="1" />{/if}
    {/each}
  {/if}
{/snippet}

<!-- Kabın ağzı ve oradan ölçü kabına dökülen su -->
{#snippet spill(x: number, inside: Move, time: number, area: number)}
  {@const top = FLOOR - 23 - area / 58}
  {@const stream = pour(inside, time, x + 40, top + 1)}
  <path d="M{x + 1} {BRIM - 7}L{x + 41} {BRIM + 1}V{BRIM + 7}L{x + 1} {BRIM + 5}Z" fill="#f4fbff" stroke="#84a8cb" stroke-width="1.3" stroke-linejoin="round" />
  {#if stream[0]!.half > 0.3}
    <path d="M{x - 2} {BRIM}L{x + 40} {BRIM + 5}" stroke="#4fb0f8" stroke-width={2 + Math.min(4, stream[0]!.half)} stroke-linecap="round" />
  {/if}
  <path d={ribbon(stream, -1, 1)} fill="#3b9ff3" /><path d={ribbon(stream, -0.6, -0.1)} fill="#fff" opacity="0.6" />
  {#if stream[13]!.half > 0.4}
    {#each [-1, 0.3, 1] as side, i (i)}
      {@const hop = (t / 0.5 + i * 0.37) % 1}
      <circle cx={stream[13]!.x + side * 14 * hop} cy={top - 30 * hop * (1 - hop) - 1} r="1.9" fill="#d9f1ff" opacity={1 - hop} />
    {/each}
  {/if}
{/snippet}

<defs>
  <radialGradient id="{uid}-ball" cx="0.34" cy="0.28" r="0.85"><stop stop-color="#fff" /><stop offset="0.4" stop-color="#b3c0d6" /><stop offset="1" stop-color="#4c5b78" /></radialGradient>
  <linearGradient id="{uid}-steel"><stop stop-color="#e3eaf5" /><stop offset="0.5" stop-color="#9dabc4" /><stop offset="1" stop-color="#5d6c8c" /></linearGradient>
  <linearGradient id="{uid}-hold" x2="0" y2="1"><stop stop-color="#fff" /><stop offset="1" stop-color="#d5e6f7" /></linearGradient>
  <linearGradient id="{uid}-wood" x2="0" y2="1"><stop stop-color="#f6d5a3" /><stop offset="1" stop-color="#dba463" /></linearGradient>
  <linearGradient id="{uid}-edge" x2="0" y2="1"><stop stop-color="#c0854a" /><stop offset="1" stop-color="#93602f" /></linearGradient>
  <linearGradient id="{uid}-skin"><stop stop-color="#ffe3b3" /><stop offset="1" stop-color="#f4b469" /></linearGradient>
</defs>

<Sky {t} ground={206} clouds={mix([1, 1, 1, 1, 0.4, 0.4], step, k)} />
<Sprite src={tree} x={34} y={166} size={92} /><Sprite src={tree} x={372} y={172} size={74} />
<path d="M0 246H400V268H0Z" fill="url(#{uid}-wood)" /><path d="M0 268H400V300H0Z" fill="url(#{uid}-edge)" /><path d="M0 268H400" stroke="#ffe6bf" stroke-width="2" opacity="0.75" />
{#each [58, 196, 334] as x (x)}<path d="M{x} 247L{x - 12} 267M{x - 12} 270V300" stroke="#7d4c22" stroke-width="1.4" opacity="0.35" />{/each}

<g transform="translate({shift} {FLOOR * (1 - size)}) scale({size})">
  <ellipse cx={LEFT + width / 2} cy="259" rx={width / 2 + 14} ry="6" fill="#4a2a0e" opacity="0.25" />
  <g opacity={during([2, 3, 4, 5], step, k)}>
    <MeasuringJug x={LEFT + width + 26} floor={FLOOR} area={jugArea} litre={LITRE} shown={during([3, 4, 5], step, k)} scale={size} />
    {@render spill(LEFT + width, step < 4 ? rockIn : ballIn, clock(step < 4 ? 2 : 4), jugArea)}
  </g>
  <GlassTank x0={LEFT} x1={LEFT + width} rim={RIM} bottom={FLOOR} {level} {t} lively={1.6 + (step === 0 && s > WET ? 2.2 * Math.exp((WET - s) / 0.9) : 0)}>
    {#if step < 5}
      <g opacity={1 - twins}>
        {#if step === 0}<Push x={124} y={duckY + 17} length={7 + 34 * Math.max(0, pressed(s))} turn={-90} thick={12} opacity={ramp(s, FREE - 1.3, FREE - 0.7) * (1 - ramp(s, FREE + 1.6, FREE + 2.3)) * ramp(pressed(s), -0.2, 0)} />{/if}
        <RubberDuck x={124} y={duckY} turn={3 * sway(t, 3.4)} />
        {#if step > 0}{@render rope(ROCK.x, -10, rockY - ROCK.size / 2 + 4)}{/if}
        <Sprite src={rock} x={ROCK.x} y={rockY} size={ROCK.size} />
        {#if step > 0}
          <g transform="translate({ROCK.x} {rockY})" fill="none" stroke-width="3" opacity={step === 1 ? clamp(k) : 1}>
            {#each [['#a87436', ''], ['#f0d09a', '2.4 3']] as [stroke, dash] (dash)}<path d="M0 -25C-13 -12 -15 10 -9 26M0 -25C13 -14 17 6 14 25" {stroke} stroke-dasharray={dash} />{/each}
          </g>
        {/if}
        {#if step === 0}{@render splash(ROCK.x, s - WET, (time) => rockMoves[0]!(time + WET), level)}{/if}
      </g>
    {/if}
    {#if step >= 4}
      <circle cx={LEFT + width / 2} cy={ballY(clock(4))} r={BALL.r} fill="url(#{uid}-ball)" opacity={twins} />
      {@render splash(LEFT + width / 2, clock(4) - 1.98, (time) => ballY(time + 1.98), BRIM)}
    {/if}
  </GlassTank>

  <!-- 4: el kantarı, ipinde taşla birlikte iner kalkar -->
  {#if step === 3 || step === 4}
    {@const seen = during([3], step, k)}
    <g transform="translate({ROCK.x} {rockY - 63})" opacity={seen}>
      <circle cy="-26" r="5" fill="none" stroke="#7c8bab" stroke-width="3" /><path d="M0 22v7a5 5 0 1 0 5 5" fill="none" stroke="#7c8bab" stroke-width="3" stroke-linecap="round" />
      <circle cy="2" r="24" fill="#0b1b3a" opacity="0.18" /><circle r="23" fill="#e0453a" /><path d="M-17 -12A21 21 0 0 1 2 -20.9" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.6" /><circle r="18.5" fill="#fff" />
      {#each Array(11) as _, i (i)}<path d="M0 -16.5V{i % 2 ? -14 : -11.5}" stroke="#26324f" stroke-width="1.4" transform="rotate({-135 + 27 * i})" />{/each}
      <path d="M0 3V-13" stroke="#d93a2b" stroke-width="2.6" stroke-linecap="round" transform="rotate({-135 + 27 * kilos})" /><circle r="2.8" fill="#26324f" />
    </g>
    <Tag x={ROCK.x + 58} y={rockY - 63} text="{Math.round(kilos)} kg" size={16} opacity={seen} />
  {/if}
</g>

{#if step >= 4}
  <g transform="translate({TWIN.right} {FLOOR * (1 - TWIN.size)}) scale({TWIN.size})" opacity={twins}>
    <ellipse cx={LEFT + TWIN.width / 2} cy="259" rx={TWIN.width / 2 + 14} ry="6" fill="#4a2a0e" opacity="0.25" />
    <MeasuringJug x={LEFT + TWIN.width + 26} floor={FLOOR} area={landed(hullIn, clock(4))} litre={LITRE} scale={TWIN.size} />
    {@render spill(LEFT + TWIN.width, hullIn, clock(4), landed(hullIn, clock(4)))}
    <GlassTank x0={LEFT} x1={LEFT + TWIN.width} rim={RIM} bottom={FLOOR} level={BRIM} {t}>
      <g transform="translate({LEFT + TWIN.width / 2} {keelY(clock(4)) + 1.2 * sway(t, 3.1)}) rotate({1.1 * sway(t, 4.3)})">
        <path d="M-30 -68V-94H16V-68Z" fill="#fff" stroke="#a9b8d2" stroke-width="1.2" /><rect x="-35" y="-101" width="56" height="8" rx="3" fill="#e0453a" />
        {#each [-22, -7, 8] as x (x)}<circle cx={x} cy="-81" r="4.6" fill="#8fd8ff" stroke="#52719c" stroke-width="1.8" />{/each}
        <path d="M-22 -101V-120H-7V-101Z" fill="#e0453a" /><path d="M-22 -114H-7V-108H-22Z" fill="#fff" />
        <path d="M44 -68V-104" stroke="#7c8bab" stroke-width="2.4" stroke-linecap="round" /><path d="M44 -104Q54 {-107 + 2 * sway(t, 1.1)} 66 {-101 + 3 * sway(t, 1.1, 1)}Q55 {-97 + 2 * sway(t, 1.1)} 44 -91Z" fill="#ffc928" />
        <path d="M-67 -68L-50 -5Q-48.5 0 -43 0H43Q48.5 0 50 -5L67 -68Z" fill="url(#{uid}-steel)" stroke="#44526f" stroke-width="1.4" stroke-linejoin="round" />
        <path d="M-60.5 -64L-46 -8Q-45 -4.5 -41 -4.5H41Q45 -4.5 46 -8L60.5 -64Z" fill="url(#{uid}-hold)" />
        <path d="M-56 -46.5H56M-24 -64V-4.5M24 -64V-4.5" stroke="#b4c3da" stroke-width="2.4" />
        <!-- 6: batan hacim -->
        <path d="M{-HULL.half - HULL.flare * DRAFT} {-DRAFT}L-50 -5Q-48.5 0 -43 0H43Q48.5 0 50 -5L{HULL.half + HULL.flare * DRAFT} {-DRAFT}Z" fill="#2e97ef" stroke="#fff" stroke-width="3" stroke-dasharray="6 4" stroke-linejoin="round" opacity={during([5], step, k) * (0.72 + 0.14 * sway(t, 2.4))} />
      </g>
    </GlassTank>
  </g>
{/if}

<!-- 1: ördeği suya bastıran el -->
{#if finger > -80}
  <g transform="translate(138 {finger})">
    <path d="M-14 -210H34V-74H-14Z" fill="#3f7fe0" /><path d="M-14 -210H-4V-74H-14Z" fill="#fff" opacity="0.18" /><rect x="-17" y="-84" width="54" height="14" rx="6" fill="#fff" stroke="#c7d4ea" />
    <path d="M-10 -70H30Q36 -52 32 -42Q28 -32 18 -34L7 -36V-7A7 7 0 0 1 -7 -7V-40Q-14 -52 -10 -70Z" fill="url(#{uid}-skin)" stroke="#d99645" stroke-width="1.2" />
    <path d="M8 -36Q9 -48 16 -48M19 -35Q20 -46 26 -46" fill="none" stroke="#d99645" stroke-width="1.6" stroke-linecap="round" /><path d="M-4 -9Q0 -13 4 -9V-4Q0 0 -4 -4Z" fill="#fff" opacity="0.55" />
  </g>
{/if}

<!-- 2: suyun taşı dört yandan itişi -->
{#if step === 1 || step === 2}
  {@const seen = step === 1 ? ramp(s, 0.45, 1.05) : during([1], step, k)}
  {#each [-14, 14] as x (x)}
    <Push x={ROCK.x + x} y={rockY - ROCK.size / 2 + 5} length={push(above, above)} turn={90} thick={8} opacity={seen} />
    <Push x={ROCK.x + x} y={rockY + ROCK.size / 2 + 1} length={push(below, above)} turn={-90} thick={11} opacity={seen} />
    <Push x={ROCK.x + Math.sign(x) * (ROCK.size / 2 + 1)} y={rockY} length={push(beside, beside)} turn={x < 0 ? 0 : 180} thick={9} opacity={seen} />
  {/each}
  <Tag x={344} y={140} text="zayıf itiş" lead={[222, 150]} opacity={cue([1], step, k) * (1 - ramp(net, 0, 0.5))} /><Tag x={344} y={228} text="güçlü itiş" lead={[226, 226]} opacity={cue([1], step, k) * (1 - ramp(net, 0, 0.5))} />
  <Tag x={330} y={226} text="kaldırma kuvveti" lead={[226, 224]} tone="#1d5fd6" opacity={cue([1], step, k) * ramp(net, 0.5, 1)} />
{/if}

<Tag x={341} y={103} text="taşan su" opacity={cue([2], step, k)} />
<Tag x={66} y={42} text="8 kg bilye" opacity={cue([4], step, k)} /><Tag x={265} y={42} text="8 kg gemi" opacity={cue([4], step, k)} />

<ProductEquation x={200} y={13} height={56} opacity={cue([5], step, k)} under="yerini aldığı suyun ağırlığı" left={{ tex: 'F', sub: 'k', name: 'kaldırma', color: '#2f7ff0', width: 72 }} right={[
  { tex: 'ρ', name: 'su yoğunluğu', color: '#0f9aa8', width: 88 },
  { tex: 'g', name: 'yerçekimi', color: '#2f9e52', width: 72 },
  { tex: 'V', sub: 'b', name: 'batan hacim', color: '#2e97ef', width: 80 },
]} />
