<script lang="ts">
  import bucket from '../sprites/bucket.webp?inline';
  import engine from '../sprites/fire-engine.webp?inline';
  import fire from '../sprites/fire.webp?inline';
  import house from '../sprites/house.webp?inline';
  import { bandPath, clamp, during, ease, lerp, loop, mix, pipePath, ramp, sway, type SceneProps, type Shape } from '../engine';
  import { channel, lanePath, pick, released } from '../kit/channel';
  import { cue } from '../kit/cue';
  import Equation from '../kit/Equation.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import { course } from '../kit/stream';
  import Stream from '../kit/Stream.svelte';
  import Tag from '../kit/Tag.svelte';

  /**
   * İtfaiye hortumu: 1 geniş ağızdan ağır akan su ateşe yetişmez, 2 ağız yarıya daralınca su iki kat hızlı çıkar ve ulaşır,
   * 3 hortumun içi: geniş yerde yavaş, dar yerde hızlı, 4 iki kapıdan da saniyede bir kova geçer, 5 kesit yarıya ve dörtte
   * bire iner, hız iki ve dört katına çıkar, 6 A₁v₁ = A₂v₂.
   * Araç hep aynı debiyi basar. Borunun çizimdeki yüksekliği kesitiyle orantılıdır; fışkıran suyun yolu eğik atıştır.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();

  // ---- dışarıdan: hortumun ucu, fışkıran su, ateş
  const AIM = 60;
  const TIP = [203, 184] as const;
  const [ux, uy] = [Math.cos((AIM * Math.PI) / 180), -Math.sin((AIM * Math.PI) / 180)];
  const GRAVITY = 150;
  const SLOW = 84.5;
  const GROUND = 251;
  /** Evin duvarı, saçağı ve çatısı: su nereye çarparsa orada biter */
  const WALL = 281;
  const roof = (x: number) => Math.max(133, 190 - (x - WALL) * 0.97);
  /** Ağzın kesiti, hortumunkine göre; çıkış hızı bunun tersi kadar büyür */
  const mouth = $derived(mix([1, 0.5], step, k));
  const jet = $derived.by(() => {
    const v0 = SLOW / mouth;
    const stops = [];
    for (let time = 0; time < 4; time += 0.035) {
      const [vx, vy] = [v0 * ux, v0 * uy + GRAVITY * time];
      const [x, y] = [TIP[0] + vx * time, TIP[1] + v0 * uy * time + (GRAVITY * time * time) / 2];
      const v = Math.hypot(vx, vy);
      const facade = x > WALL && y > 195;
      const floor = x < WALL ? GROUND : roof(x);
      stops.push({ x: facade ? WALL : x, y: facade ? y : Math.min(y, floor), w: (9.5 * mouth * v0) / v, v });
      if (facade || y >= floor || x > 341) break;
    }
    return course(stops);
  });
  const hit = $derived(jet[jet.length - 1]!);
  /** Ateş, su ulaştıktan sonra söner; durağan karede (s büyük) yarı sönmüştür */
  const flame = $derived(step === 0 ? 1 : step === 1 ? (s > 30 ? 0.55 : 1 - ramp(s, 1.3, 7)) : 0);
  const splash = $derived(
    Array.from({ length: 9 }, (_, i) => {
      const at = loop(t, 0.62, pick(i));
      const side = pick(i, 0.35) * 2 - 1;
      return { x: hit.x + side * 17 * at, y: hit.y - 46 * at * (1 - at) * (0.6 + 0.6 * pick(i, 0.7)), r: 2.3 * (1 - 0.6 * at) };
    }),
  );

  // ---- içeriden: dolu boru. Hız x0'da 30 birim/s: saniyede giren su 30 birimlik dilimdir.
  const HALF = 48;
  const base = $derived(mix([150, 150, 150, 158, 146, 190], step, k));
  const [first, second] = $derived([mix([128, 128, 128, 128, 92, 128], step, k), mix([0, 0, 0, 0, 1, 0], step, k)]);
  const shape = $derived<Shape>((x) => ({ y: base, r: HALF * (1 - 0.5 * ramp(x, first, first + 50)) * (1 - 0.5 * second * ramp(x, 226, 262)) }));
  const water = $derived(channel(-40, 440, shape, 30));
  const slices = $derived(released(water.total, 1, t).map(({ index, age }) => ({ index, from: water.at(age), to: water.at(age + 1), middle: water.at(age + 0.5) })).filter(({ from, to }) => to > -10 && from < 410));
  const streaks = $derived(
    released(water.total, 0.24, t).map(({ index, age }) => {
      const x = water.at(age);
      const long = 9 * water.rate(x);
      return { index, d: lanePath(x - long / 2, x + long / 2, shape, (pick(index) * 2 - 1) * 0.84, 6) };
    }),
  );

  /** Kapılar: suyun geçtiği kesitler. İkisi arası su 5 saniyede gider, kovalar ikisinden aynı anda geçer. */
  const GATE_AGE = 3.7;
  const gates = $derived([water.at(GATE_AGE), water.at(GATE_AGE + 5)] as const);
  const passed = $derived(Math.floor(t - GATE_AGE + 0.5) - Math.floor(t - Math.min(s, 8) - GATE_AGE + 0.5));
  const beat = $derived(1 - ramp((((t - GATE_AGE + 0.5) % 1) + 1) % 1, 0, 0.35));

  const outside = $derived(during([0, 1], step, k));
  const dive = $derived(step < 2 ? 0 : step === 2 ? ease(k) : 1);
  const captions = $derived(cue([0, 1], step, k));
  const settled = $derived(cue([2], step, k));
  const sliced = $derived(during([3, 4], step, k));
  const cells = $derived(cue([4], step, k));
  const formula = $derived(cue([5], step, k));

  const VIOLET = '#7b5cd6';
  /** 5. adım: kesitin yeri ve kaç kareden oluştuğu */
  const SQUARES = [[40, 4], [184, 2], [330, 1]] as const;
  const skin = $derived<Shape>((x) => ({ y: shape(x).y, r: shape(x).r + 8 }));
  const joint = $derived(first - 10);
</script>

<defs>
  <image id="{uid}-bucket" href={bucket} width="1" height="1" x="-0.5" y="-0.5" />
  <linearGradient id="{uid}-coat" x2="1" y2="1"><stop stop-color="#4a62a3" /><stop offset="1" stop-color="#26365f" /></linearGradient>
  <linearGradient id="{uid}-helmet" x2="0.4" y2="1"><stop stop-color="#ff8d76" /><stop offset="1" stop-color="#d3311f" /></linearGradient>
  <linearGradient id="{uid}-steel" x2="0" y2="1"><stop stop-color="#f4f7fd" /><stop offset="0.35" stop-color="#b9c6dc" /><stop offset="1" stop-color="#5f7092" /></linearGradient>
  <linearGradient id="{uid}-cone" x2="0" y2="1"><stop stop-color="#ff9a80" /><stop offset="0.45" stop-color="#e5492f" /><stop offset="1" stop-color="#a92a18" /></linearGradient>
  <radialGradient id="{uid}-glow"><stop stop-color="#ffb03a" stop-opacity="0.75" /><stop offset="1" stop-color="#ffb03a" stop-opacity="0" /></radialGradient>
  <radialGradient id="{uid}-steam" cx="0.4" cy="0.35" r="0.7"><stop stop-color="#fff" /><stop offset="1" stop-color="#dfe8f3" /></radialGradient>
</defs>

<Sky {t} ground={mix([206, 206, 262], step, k)} />

{#if outside > 0.01}
  <g opacity={outside} transform="translate({TIP[0]} {TIP[1]}) scale({1 + 0.5 * dive}) translate({-TIP[0]} {-TIP[1]})">
    <!-- ev, ateş, duman -->
    {#each [0, 1, 2, 3, 4] as i (i)}
      {@const at = loop(t, 4.2, i / 5)}
      <circle cx={340 + 9 * sway(t, 3, i * 2) + 26 * at} cy={92 - 74 * at} r={7 + 13 * at} fill="#4b5470" opacity={0.42 * (1 - at) * Math.min(1, at * 6) * flame} />
    {/each}
    <Sprite src={house} x={340} y={190} size={128} />
    <circle cx="340" cy="122" r={58 + 4 * sway(t, 0.7)} fill="url(#{uid}-glow)" opacity={flame} />
    <g transform="translate(340 144) scale({flame * (1 + 0.05 * sway(t, 0.43))} {flame * (1 + 0.09 * sway(t, 0.31, 1))}) translate(-340 -144)"><Sprite src={fire} x={340} y={115} size={58} /></g>

    <!-- su -->
    <ellipse cx="268" cy="252" rx={14 + 13 * (step === 0 ? ramp(s, 0, 7) : 1)} ry="3.6" fill="#5db7f5" opacity={step === 0 ? 0.85 : step === 1 ? 0.85 * (1 - ramp(s, 1.5, 5)) : 0} />
    <Stream line={jet} {t} count={14} lit={-1} />
    {#each splash as drop, i (i)}<circle cx={drop.x.toFixed(1)} cy={drop.y.toFixed(1)} r={drop.r.toFixed(1)} fill={i % 2 ? '#fff' : '#7cc6fb'} />{/each}
    {#if step === 1 || step === 2}
      {#each [0, 1, 2, 3, 4, 5] as i (i)}
        {@const at = loop(t, 2.6, i / 6)}
        <circle cx={340 + 12 * sway(t, 2.4, i * 1.7) + 14 * at} cy={126 - 62 * at} r={6 + 12 * at} fill="url(#{uid}-steam)" opacity={0.9 * (1 - at) * Math.min(1, at * 5) * (step === 1 ? ramp(s, 1, 2.2) : 1)} />
      {/each}
    {/if}

    <!-- itfaiye aracı ve hortum -->
    <ellipse cx="62" cy="252" rx="60" ry="5" fill="#0b1b3a" opacity="0.18" />
    <Sprite src={engine} x={62} y={196} size={118} />
    <path d="M117 222C134 222 128 251 144 252S172 250 180 238 184 220 188 211" fill="none" stroke="#0b1b3a" stroke-width="11" stroke-linecap="round" opacity="0.16" transform="translate(0 3)" />
    <path d="M117 222C134 222 128 251 144 252S172 250 180 238 184 220 188 211" fill="none" stroke="#e8a21c" stroke-width="11" stroke-linecap="round" />
    <path d="M117 219.5C134 219.5 128 248.5 144 249.5S172 247.5 178 236" fill="none" stroke="#ffe08a" stroke-width="3" stroke-linecap="round" opacity="0.8" />
    <rect x="113" y="215" width="9" height="14" rx="2.5" fill="url(#{uid}-steel)" />

    <!-- itfaiyeci -->
    <g transform="translate(164 253)">
      <ellipse cx="2" cy="1" rx="21" ry="3.6" fill="#0b1b3a" opacity="0.2" />
      <g fill="none" stroke-linecap="round" stroke-width="11.5">
        <path d="M-4 -30L-10 -7" stroke="#223056" /><path d="M4 -30L11 -7" stroke="#33477c" />
      </g>
      <path d="M-14 -14l9.5 2.6M5.5 -11.4l9.5 -2.6" stroke="#ffe066" stroke-width="3.4" />
      <path d="M-18 0v-4q0 -4 4 -4h8v8zM5 0v-8h8q7 0 7 8z" fill="#1b2238" />
      <rect x="-19" y="-59" width="11" height="25" rx="5" fill="#f4b733" /><rect x="-17" y="-56" width="3" height="18" rx="1.5" fill="#fff" opacity="0.5" />
      <path d="M-12 -53q0 -8 8 -8h7q9 0 9 9v24q0 4 -4 4h-16q-4 0 -4 -4z" fill="url(#{uid}-coat)" />
      <path d="M-12 -40h24v5h-24z" fill="#ffe066" /><path d="M-12 -38.3h24v1.6h-24z" fill="#fff" />
      <circle cx="3" cy="-70" r="10.5" fill="#f9d2a8" />
      <circle cx="8.8" cy="-66" r="1.6" fill="#3a2a20" /><path d="M5.5 -62.4q2.6 1.8 5 0" stroke="#b86f4b" stroke-width="1.3" fill="none" stroke-linecap="round" />
      <path d="M-10.5 -72a13.5 13.5 0 0 1 27 0z" fill="url(#{uid}-helmet)" />
      <path d="M-16 -70.5q2 -4 6 -4h25q6 0 8 4q-5 1.8 -10 1.4h-22q-4 0.8 -7 -1.4z" fill="#b92a1b" />
      <path d="M8 -84q5 1 7 6l-6 3z" fill="#ffd44a" />
    </g>

    <!-- ağızlık ve kollar: ağız daraldıkça koni incelir -->
    <g transform="translate({TIP[0]} {TIP[1]}) rotate({-AIM})">
      <path d="M-32 -6.5H-18V6.5H-32Z" fill="url(#{uid}-steel)" stroke="#4f5f80" stroke-width="0.8" />
      <path d="M-19 -7.5L0 {-(1.5 + 5.5 * mouth)}V{1.5 + 5.5 * mouth}L-19 7.5Z" fill="url(#{uid}-cone)" stroke="#8e2015" stroke-width="0.8" stroke-linejoin="round" />
      <path d="M-17 -4.2L-2 {-(0.6 + 3 * mouth)}" stroke="#fff" stroke-width="2" fill="none" opacity="0.65" stroke-linecap="round" />
      <rect x="-37" y="-8.5" width="7" height="17" rx="2.5" fill="url(#{uid}-steel)" stroke="#4f5f80" stroke-width="0.8" />
    </g>
    <g transform="translate(164 253)">
      <path d="M1 -52L14 -41L26 -47" fill="none" stroke="#33477c" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="27" cy="-47" r="5.5" fill="#ffd44a" />
    </g>
  </g>
{/if}

{#snippet gate(x: number, opacity: number)}
  {#if opacity > 0.01}
    {@const { y, r } = shape(x)}
    <path d="M{x - 8} {y - r - 5}L{x + 8} {y - r - 13}V{y + r + 5}L{x - 8} {y + r + 13}Z" fill={VIOLET} fill-opacity="0.45" stroke="#fff" stroke-width="2" stroke-linejoin="round" {opacity} />
  {/if}
{/snippet}

<!-- Kesitin kendisi: her karesi eşit alan -->
{#snippet squares(x: number, count: number, opacity: number)}
  {#if opacity > 0.01}
    {@const { y, r } = shape(x)}
    <g {opacity} fill={VIOLET} fill-opacity="0.78" stroke="#fff" stroke-width="2">
      {#each Array.from({ length: count }, (_, i) => y - r + (2 * r * i) / count) as top (top)}<rect x={x - 12} y={top + 1} width="24" height={(2 * r) / count - 2} rx="3" />{/each}
    </g>
  {/if}
{/snippet}

{#snippet counter(x: number, y: number, opacity: number)}
  {#if opacity > 0.01}
    <path d="M{x} {y + 20}V{shape(x).y - shape(x).r - 8}" stroke={VIOLET} stroke-width="2.5" stroke-dasharray="1 5" stroke-linecap="round" {opacity} />
    <g transform="translate({x} {y})" {opacity}>
      <rect x="-39" y="-20" width="78" height="43" rx="13" fill="#0b1b3a" opacity="0.16" />
      <rect x="-39" y="-22" width="78" height="43" rx="13" fill="#fff" />
      <use href="#{uid}-bucket" transform="translate(-18 -1) scale(30)" />
      <rect x="2" y="-15" width="30" height="29" rx="7" fill="#1b2742" />
      <text x="17" y="7" text-anchor="middle" font-size={18 + 4 * beat} font-weight="800" fill="#fff">{passed}</text>
    </g>
  {/if}
{/snippet}

{#if dive > 0.01}
  <g
    opacity={clamp(6 * dive)}
    transform="translate({lerp(192, 156, dive)} {lerp(203, base, dive)}) rotate({-AIM * (1 - dive)}) scale({Math.exp(lerp(Math.log(0.105), 0, dive))}) translate(-156 {-base})"
  >
    <path d={pipePath(-60, 460, skin)} fill="#0b1b3a" opacity="0.12" transform="translate(0 6)" />
    <path d={pipePath(-60, joint, skin)} fill="#dc9415" /><path d={bandPath(-60, joint, skin, -1, -0.86)} fill="#ffe08a" />
    <path d={pipePath(joint, 460, skin)} fill="#93a3c0" /><path d={bandPath(joint, 460, skin, -1, -0.8)} fill="#eef3fb" />
    <path d={pipePath(-60, 460, shape)} fill="#2e97ef" />
    {#if sliced > 0.01}
      <g opacity={sliced}>
        {#each slices as { index, from, to } (index)}
          {#if ((index % 2) + 2) % 2 === 0}<path d={pipePath(from, to, shape, 0, 4)} fill="#7cc6fb" opacity="0.8" />{/if}
        {/each}
      </g>
    {/if}
    {#each [0, 1, 2, 3] as i (i)}
      <path d={bandPath(-60, 460, shape, -1, -0.46 - 0.14 * i)} fill="#fff" opacity="0.08" />
      <path d={bandPath(-60, 460, shape, 0.4 + 0.14 * i, 1)} fill="#06245c" opacity="0.07" />
    {/each}
    <g fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity={mix([0.85, 0.85, 0.85, 0.35, 0.35, 0.6], step, k)}>
      {#each streaks as { index, d } (index)}<path {d} />{/each}
    </g>
    <path d={bandPath(-60, 460, shape, -0.86, -0.76)} fill="#fff" opacity="0.45" />
    <rect x={joint - 7} y={base - HALF - 14} width="14" height={2 * HALF + 28} rx="5" fill="url(#{uid}-steel)" stroke="#4f5f80" stroke-width="0.8" />
    <rect x={joint - 4} y={base - HALF - 10} width="3" height={2 * HALF + 20} rx="1.5" fill="#fff" opacity="0.6" />

    {@render gate(gates[0], during([3, 5], step, k))}
    {@render gate(gates[1], during([3, 5], step, k))}
    {#if sliced > 0.01}
      {#each slices as { index, middle } (index)}
        <!-- Kesit karelerinin önünden geçerken solar -->
        {@const seen = sliced * (1 - cells * (1 - Math.min(...SQUARES.map(([x]) => ramp(Math.abs(middle - x), 16, 30)))))}
        <circle cx={middle} cy={base} r={mix([14, 14, 14, 14, 11], step, k)} fill="#fff" opacity={0.92 * seen} /><use href="#{uid}-bucket" transform="translate({middle} {base}) scale({mix([20, 20, 20, 20, 16], step, k)})" opacity={seen} />
      {/each}
    {/if}
    {#each SQUARES as [x, count] (x)}{@render squares(x, count, cells)}{/each}
  </g>
{/if}

<!-- etiketler, oklar, sayaçlar -->
{#if captions > 0.01}
  <g opacity={captions}>
    <rect x="8" y="98" width="142" height="32" rx="16" fill="#fff" opacity="0.95" />
    <use href="#{uid}-bucket" transform="translate(27 114) scale({24 * (1 + 0.16 * (1 - ramp(t % 1, 0, 0.4)))})" />
    <text x="90" y="118.5" text-anchor="middle" font-size="12.5" font-weight="700" fill="#1b2742">saniyede 1 kova</text>
  </g>
{/if}

<Tag x={178} y={138} text="dar uç" lead={TIP} opacity={cue([1], step, k)} />
<Tag x={62} y={72} text="geniş: yavaş" opacity={settled} />
<Tag x={290} y={96} text="dar: hızlı" opacity={settled} />
<Push x={62 + 21} y={226} length={42} thick={12} tone="speed" opacity={settled} />
<Push x={290 + 42} y={206} length={84} thick={12} tone="speed" opacity={settled} />

{@render counter(gates[0], 60, cue([3], step, k))}
{@render counter(gates[1], 80, cue([3], step, k))}
<Tag x={gates[0]} y={base + HALF + 32} text="giren kova" opacity={cue([3], step, k)} />
<Tag x={gates[1]} y={base + HALF / 2 + 32} text="çıkan kova" opacity={cue([3], step, k)} />

<Tag x={SQUARES[0][0]} y={60} text="kesit" tone={VIOLET} lead={[SQUARES[0][0], base - HALF + 2]} opacity={cells} />
<!-- Okun boyu, üstündeki dilimin boyudur: suyun orada bir saniyede aldığı yol -->
{#each SQUARES as [x, count] (x)}
  {@const length = 30 * (4 / count)}
  <Push x={x + length / 2} y={236} {length} thick={11} tone="speed" label={count === 4 ? 'hız' : `${4 / count} kat`} opacity={cells} />
{/each}

<Equation x={200} y={20} opacity={formula} signs={['×', '=', '×']} parts={[
  { tex: 'A₁', name: 'geniş kesit', color: VIOLET, width: 102 },
  { tex: 'v₁', name: 'yavaş', color: '#ef7d14', width: 48 },
  { tex: 'A₂', name: 'dar kesit', color: VIOLET, width: 64 },
  { tex: 'v₂', name: 'hızlı', color: '#ef7d14', width: 76 },
]} />
{#if formula > 0.01}
  <g opacity={formula}>
    <Push x={gates[0] + 38} y={base} length={30} thick={11} tone="speed" />
    <Push x={gates[1] + 78} y={base} length={60} thick={11} tone="speed" />
    <g font-size="17" class="tex" font-weight="700" stroke="#fff" stroke-width="4" paint-order="stroke" text-anchor="middle">
      <text x={gates[0]} y={base + HALF + 32} fill={VIOLET}>A₁</text>
      <text x={gates[1]} y={base + HALF / 2 + 32} fill={VIOLET}>A₂</text>
      <text x={gates[0] + 24} y={base - 16} fill="#d96a05">v₁</text>
      <text x={gates[1] + 46} y={base - 13} fill="#d96a05">v₂</text>
    </g>
  </g>
{/if}
