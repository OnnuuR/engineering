<script lang="ts">
  import maple from '../sprites/maple-leaf.webp?inline';
  import wind from '../sprites/wind-face.webp?inline';
  import { bandPath, clamp, during, ease, lerp, mix, pipePath, ramp, sway, type SceneProps, type Shape } from '../engine';
  import { channel, lanePath, laneTurn, pick, released } from '../kit/channel';
  import { cue } from '../kit/cue';
  import Push from '../kit/Push.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Tag from '../kit/Tag.svelte';

  /**
   * Tepeden bakılan nehir ve kıyıdaki bacalı ev: 1 yapraklar suyla sürüklenir, 2 suyun yönünü gösteren oklar, 3 okları
   * birleştiren akım çizgileri, 4 nehir daralınca çizgiler sıklaşır ve su hızlanır, 5 rüzgârın akım çizgileri ve üstündeki
   * duman, 6 rüzgâr döner: çizgiler hemen döner, duman eski rüzgârı da taşır, 7 formül.
   * Nehrin derinliği değişmez: hız genişliğin tersiyle büyür, akım çizgileri genişliğin sabit kesirleridir. Dumanın her
   * topu, bacadan çıktığından beri rüzgârın onu götürdüğü yerdedir.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();

  // ---- nehir: ağzı 62, boğazı 28 birim (yarı genişlik); oradaki hız 62/28 = 2,2 kat
  const WIDE = 62;
  const NECK = 28;
  const squeeze = $derived(mix([0, 0, 0, 1], step, k));
  const shape = $derived<Shape>((x) => ({
    y: 204 + 22 * Math.sin((2 * Math.PI * (x - 60)) / 400),
    r: lerp(WIDE, NECK, squeeze * ramp(x, 168, 250) * (1 - ramp(x, 276, 358))),
  }));
  const river = $derived(channel(-30, 430, shape, 27));
  const LANES = [-0.66, -0.22, 0.22, 0.66] as const;
  const laneY = $derived((x: number, lane: number) => shape(x).y + lane * shape(x).r);

  const glints = $derived(
    released(river.total, 0.5, t).map(({ index, age }) => {
      const x = river.at(age);
      const long = 7 * river.rate(x);
      return { index, d: lanePath(x - long / 2, x + long / 2, shape, (pick(index) * 2 - 1) * 0.92, 6) };
    }),
  );
  const leaves = $derived(
    released(river.total, 1.8, t).map(({ index, age }) => {
      const x = river.at(age);
      const lane = LANES[[1, 3, 0, 2][((index % 4) + 4) % 4]!]!;
      return { index, x, y: laneY(x, lane), kind: ((index % 3) + 3) % 3, turn: laneTurn(x, shape, lane) + 360 * pick(index, 0.3) + 16 * sway(t, 5, index) };
    }),
  );

  const leafSize = $derived(mix([30, 25], step, k));

  // ---- oklar ve akım çizgileri
  const COLUMNS = [30, 79, 128, 177, 226, 275, 324, 373] as const;
  const arrows = $derived(during([1, 2], step, k));
  const lines = $derived(during([2, 3], step, k));
  /** 3. adımda çizgiler soldan sağa çizilir: önce biri, sonra öbürleri */
  const drawn = $derived((i: number) => (step === 2 ? lerp(-10, 410, ramp(s, i === 1 ? 0 : 0.9 + 0.2 * i, i === 1 ? 1.05 : 2 + 0.2 * i)) : 410));

  // ---- baca, duman ve rüzgâr: her şey rüzgârın aldığı yoldan hesaplanır
  const STACK = [85, 39] as const;
  const TURN = 72;
  const GAP = 11;
  const WIND = 17;
  const airborne = $derived(during([4, 5], step, k));
  /** Rüzgârın baştan beri aldığı yol; dönerken bir an hızlanır (GAP'in tam katı: toplar sıçramaz) */
  const blown = $derived(WIND * t + mix([0, 0, 0, 0, 0, 4 * GAP], step, k));
  /** Döndüğünden beri aldığı yol. Durağan karede (s büyük) duman kıvrımlı hâliyle durur. */
  const BENT = 7.8;
  const since = $derived(step < 5 ? -1e4 : step === 5 ? WIND * Math.min(s, BENT) + 4 * GAP * ease(k) : WIND * (BENT + s) + 4 * GAP);
  const heading = $derived(TURN * (step < 5 ? 0 : step === 5 ? ease(clamp(s / 0.7)) : 1));
  /** Rüzgârın, dönmeye başladığı andan sonra `q` yol aldığında bir topu götürdüğü yer */
  function drift(q: number): [number, number] {
    if (q <= 0) return [q, 0];
    const ARC = 24;
    let [x, y] = [0, 0];
    const pieces = 8;
    const long = Math.min(q, ARC) / pieces;
    for (let i = 0; i < pieces; i++) {
      const a = (TURN * ease(((i + 0.5) * long) / ARC) * Math.PI) / 180;
      x += long * Math.cos(a);
      y += long * Math.sin(a);
    }
    const rest = Math.max(0, q - ARC);
    const a = (TURN * Math.PI) / 180;
    return [x + rest * Math.cos(a), y + rest * Math.sin(a)];
  }
  const reach = $derived(mix([64, 64, 64, 64, 460, 460, 64], step, k));
  const puffs = $derived.by(() => {
    const now = drift(since);
    const first = Math.floor(blown / GAP);
    return Array.from({ length: Math.ceil(reach / GAP) }, (_, i) => {
      const age = blown - (first - i) * GAP;
      const then = drift(since - age);
      const index = first - i;
      return {
        index,
        x: STACK[0] + now[0] - then[0],
        y: STACK[1] + now[1] - then[1],
        dx: 9 * (pick(index) - 0.5) * ramp(age, 8, 40),
        dy: 9 * (pick(index, 0.4) - 0.5) * ramp(age, 8, 40),
        r: lerp(4.5, 9, ramp(age, 0, 46)) + 4 * pick(index, 0.7) * ramp(age, 4, 40),
        /** Rüzgâr dönmeden çıkmış: griye döner */
        old: since > -999 && age > since ? (step === 5 ? ramp(s, 0.1, 0.9) : 1) : 0,
        opacity: Math.min(1, (reach - age) / 40),
      };
    }).reverse();
  });
  const corner = $derived.by(() => {
    const [x, y] = drift(Math.max(0, since));
    return { x: STACK[0] + x, y: STACK[1] + y };
  });

  // ---- 7. adım: çizgi boyunca kayan nokta, oradaki hız ve hızın iki payı. Çizginin en dik yerinde durur.
  const formula = $derived(during([6], step, k));
  const written = $derived(cue([6], step, k));
  const probe = $derived.by(() => {
    const lane = LANES[3];
    const x = lerp(62, 222, ramp(s, 0.6, 7));
    const turn = laneTurn(x, shape, lane);
    const long = 46 * river.rate(x);
    const [dx, dy] = [long * Math.cos((turn * Math.PI) / 180), long * Math.sin((turn * Math.PI) / 180)];
    // Çizgi yatayken dikey pay sıfırdır: oku ve yazıları kaybolur.
    return { x, y: laneY(x, lane), turn, long, dx, dy, slanted: ramp(Math.abs(dy), 3, 10) };
  });

  // ---- tepeden bakılan ağaç: üst üste yapraklı toplar
  const blob = (x: number, y: number, r: number) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0`;
  const crown = (r: number, seed: number) =>
    blob(0, 0, r * 0.7) +
    Array.from({ length: 8 }, (_, i) => {
      const a = ((i + 0.5 * pick(i, seed)) / 8) * 2 * Math.PI;
      return blob(r * 0.62 * Math.cos(a), r * 0.62 * Math.sin(a), r * (0.34 + 0.12 * pick(i * 3, seed)));
    }).join('');
  const tufts = (r: number, seed: number) =>
    Array.from({ length: 7 }, (_, i) => blob(r * (0.95 * pick(i, seed) - 0.62), r * (0.95 * pick(i, seed + 0.41) - 0.66), r * (0.13 + 0.08 * pick(i, 0.2)))).join('');
  const GREEN = ['#a9e07f', '#62b853', '#3a8a45'] as const;
  const AMBER = ['#ffd079', '#f1963a', '#c4651f'] as const;
  const RUST = ['#ff9d7c', '#df5a40', '#a83a2b'] as const;
  const TREES = [
    { x: 136, y: 128, r: 15, tone: AMBER, seed: 0.1 },
    { x: 158, y: 92, r: 13, tone: GREEN, seed: 0.5 },
    { x: 200, y: 120, r: 18, tone: RUST, seed: 0.3 },
    { x: 366, y: 64, r: 20, tone: GREEN, seed: 0.8 },
    { x: 334, y: 90, r: 13, tone: AMBER, seed: 0.6 },
    { x: 18, y: 286, r: 14, tone: GREEN, seed: 0.2 },
    { x: 322, y: 286, r: 15, tone: GREEN, seed: 0.9 },
    { x: 354, y: 292, r: 12, tone: RUST, seed: 0.7 },
    { x: 386, y: 278, r: 13, tone: AMBER, seed: 0.35 },
  ].map(({ r, seed, ...rest }) => ({ ...rest, r, base: crown(r, seed), tufts: tufts(r, seed) }));
  const FLOWERS = [[30, 104, '#fff'], [36, 110, '#ffd84d'], [24, 112, '#fff'], [246, 78, '#ffd84d'], [252, 84, '#fff'], [240, 87, '#ff8fb1'], [286, 292, '#fff'], [293, 286, '#ffd84d'], [384, 102, '#ff8fb1'], [390, 96, '#fff']] as const;
</script>

{#snippet leaf(kind: number, size: number)}
  {#if kind === 0}
    <use href="#{uid}-maple" transform="scale({size.toFixed(1)})" />
  {:else}
    <path d="M0 {-size / 2}C{size * 0.42} {-size * 0.22} {size * 0.36} {size * 0.26} 0 {size / 2}C{-size * 0.36} {size * 0.26} {-size * 0.42} {-size * 0.22} 0 {-size / 2}Z" fill="url(#{uid}-leaf{kind})" />
    <path d="M0 {-size * 0.36}V{size * 0.68}" stroke={kind === 1 ? '#a8480f' : '#3f7a1f'} stroke-width="1.3" stroke-linecap="round" fill="none" opacity="0.75" />
  {/if}
{/snippet}

{#snippet rock(x: number, y: number, r: number)}
  <g transform="translate({x} {y}) scale({r / 10})">
    <path d="M-10 1C-10 -6 -5 -9 1 -9S11 -5 10 2 5 9 -1 9 -10 7 -10 1Z" fill="#1e4d2b" opacity="0.2" transform="translate(2.5 3.5)" />
    <path d="M-10 1C-10 -6 -5 -9 1 -9S11 -5 10 2 5 9 -1 9 -10 7 -10 1Z" fill="#8f9bb0" />
    <path d="M-9 -1C-8 -7 -4 -9 1 -9S8 -6 7 -3 -8 5 -9 -1Z" fill="#c9d2e0" />
  </g>
{/snippet}

{#snippet fraction(x: number, width: number, letters: readonly [string, string, string, string], name: string, color: string)}
  <rect {x} y="20" {width} height="76" rx="12" fill={color} />
  <rect x={x + 4} y="23" width={width - 8} height="9" rx="4.5" fill="#fff" opacity="0.18" />
  <g fill="#fff" text-anchor="middle" font-size="22" class="tex">
    <text x={x + width / 2} y="43">{letters[0]}<tspan dy="4" font-size="15">{letters[1]}</tspan></text>
    <text x={x + width / 2} y="70">{letters[2]}<tspan dy="4" font-size="15">{letters[3]}</tspan></text>
  </g>
  <rect x={x + width / 2 - 19} y="50.5" width="38" height="2" rx="1" fill="#fff" />
  <text x={x + width / 2} y="89" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">{name}</text>
{/snippet}

<defs>
  <image id="{uid}-maple" href={maple} width="1.25" height="1.25" x="-0.625" y="-0.625" />
  <linearGradient id="{uid}-grass" x2="0.3" y2="1"><stop stop-color="#c3ea8c" /><stop offset="1" stop-color="#7fc75c" /></linearGradient>
  <linearGradient id="{uid}-water" x2="0" y2="1"><stop stop-color="#56b9f7" /><stop offset="1" stop-color="#2787e0" /></linearGradient>
  <linearGradient id="{uid}-leaf1" x2="0.8" y2="1"><stop stop-color="#ffd977" /><stop offset="1" stop-color="#ef7f22" /></linearGradient>
  <linearGradient id="{uid}-leaf2" x2="0.8" y2="1"><stop stop-color="#d5f08a" /><stop offset="1" stop-color="#6bb33a" /></linearGradient>
  <linearGradient id="{uid}-roof" x2="0" y2="1"><stop stop-color="#ff8a70" /><stop offset="1" stop-color="#e85f48" /></linearGradient>
  <radialGradient id="{uid}-new" cx="0.38" cy="0.32" r="0.75"><stop stop-color="#fff" /><stop offset="0.55" stop-color="#fbfcff" /><stop offset="1" stop-color="#dfe6f0" /></radialGradient>
  <radialGradient id="{uid}-old" cx="0.38" cy="0.32" r="0.75"><stop stop-color="#e4e8f0" /><stop offset="0.55" stop-color="#d0d6e3" /><stop offset="1" stop-color="#acb5c9" /></radialGradient>
</defs>

<rect width="400" height="300" fill="url(#{uid}-grass)" />
<g fill="#d9f5ac" opacity="0.45"><ellipse cx="250" cy="34" rx="90" ry="26" /><ellipse cx="120" cy="104" rx="60" ry="16" /><ellipse cx="380" cy="116" rx="40" ry="14" /></g>
{#each FLOWERS as [x, y, color] (`${x} ${y}`)}<circle cx={x} cy={y} r="2" fill={color} />{/each}

<path d="M58 74C60 92 40 100 46 134" stroke="#f4e1b2" stroke-width="9" fill="none" stroke-linecap="round" />
<path d={pipePath(-10, 410, shape, -8)} fill="#f4e1b2" />
<path d={pipePath(-10, 410, shape, -2.5)} fill="#a9defc" />
<path d={pipePath(-10, 410, shape, 2)} fill="url(#{uid}-water)" />
<path d={bandPath(-10, 410, shape, -0.97, -0.84)} fill="#0b3f8f" opacity="0.16" />
<g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity="0.5">
  {#each glints as { index, d } (index)}<path {d} />{/each}
</g>

{#if lines > 0.01}
  <g fill="none" stroke-linecap="round" opacity={lines}>
    {#each LANES as lane, i (lane)}
      {#if drawn(i) > -9}
        <path d={lanePath(-10, drawn(i), shape, lane)} stroke="#fff" stroke-width="5.5" opacity="0.85" />
        <path d={lanePath(-10, drawn(i), shape, lane)} stroke="#ef7d14" stroke-width="2.6" />
      {/if}
    {/each}
  </g>
{/if}
{#if arrows > 0.01}
  {#each COLUMNS as x, column (x)}
    {#each LANES as lane (lane)}
      {@const turn = laneTurn(x, shape, lane)}
      {@const length = 25 * river.rate(x)}
      {@const a = (turn * Math.PI) / 180}
      {@const tip = length / 2 + (step === 1 ? 2.6 * sway(t, 1.8, -column * 0.8) * ramp(s, 1.1, 1.8) : 0)}
      <Push x={x + tip * Math.cos(a)} y={laneY(x, lane) + tip * Math.sin(a)} {length} {turn} thick={6} tone="speed" opacity={arrows * (step === 1 ? ramp(s, 0.09 * column, 0.3 + 0.09 * column) : 1)} />
    {/each}
  {/each}
{/if}
{#if formula > 0.01}
  <g fill="none" stroke-linecap="round" opacity={formula}>
    <path d={lanePath(-10, 410, shape, LANES[3])} stroke="#fff" stroke-width="6.5" opacity="0.9" />
    <path d={lanePath(-10, 410, shape, LANES[3])} stroke="#ef7d14" stroke-width="3.2" />
  </g>
{/if}

<g opacity={1 - 0.6 * formula}>
  {#each leaves as { index, x, y, kind, turn } (index)}
    <g transform="translate({x.toFixed(1)} {y.toFixed(1)})">
      <ellipse cx="3" cy="4.5" rx={leafSize * 0.46} ry={leafSize * 0.42} fill="#0b3f8f" opacity="0.18" />
      <g transform="rotate({turn.toFixed(1)})">{@render leaf(kind, leafSize)}</g>
    </g>
  {/each}
</g>

{#if squeeze > 0.01}
  <g opacity={squeeze}>
    {#each [[242, -1, 9], [259, -1, 12], [278, -1, 10], [246, 1, 10], [264, 1, 13], [285, 1, 9]] as [x, side, r] (`${x}`)}
      {@render rock(x!, shape(x!).y + side! * (shape(x!).r + 6), r!)}
    {/each}
  </g>
{/if}

{#each TREES as { x, y, r, tone, base, tufts } (`${x} ${y}`)}
  <g transform="translate({x} {y})" opacity={x > 140 && y < 130 ? 1 - formula : 1}>
    <path d={base} fill="#1e4d2b" opacity="0.22" transform="translate({r * 0.3} {r * 0.42})" />
    <path d={base} fill={tone[2]} />
    <path d={base} fill={tone[1]} transform="translate({-r * 0.07} {-r * 0.09}) scale(0.84)" />
    <path d={tufts} fill={tone[0]} opacity="0.8" />
  </g>
{/each}

<g transform="translate(62 52) rotate(-8)">
  <rect x="-36" y="-24" width="76" height="56" rx="3" fill="#1e4d2b" opacity="0.22" transform="translate(5 6)" />
  <rect x="-38" y="-27" width="76" height="27" rx="2" fill="url(#{uid}-roof)" />
  <rect x="-38" y="0" width="76" height="27" rx="2" fill="#c9412f" />
  {#each [-18, -9, 9, 18] as y (y)}<path d="M-38 {y}h76" stroke="#7c1f14" stroke-width="1" opacity="0.18" />{/each}
  <rect x="-39" y="-1.8" width="78" height="3.6" rx="1.8" fill="#ffc2b2" />
  <rect x="15" y="-20" width="15" height="15" rx="2" fill="#7c1f14" opacity="0.35" transform="translate(3 4)" />
  <rect x="15" y="-20" width="15" height="15" rx="2" fill="#f2ede6" /><rect x="18.5" y="-16.5" width="8" height="8" rx="1.5" fill="#4a3f3c" />
</g>

{#each puffs as { index, x, y, r, opacity } (index)}
  <circle cx={(x + 6).toFixed(1)} cy={(y + 10).toFixed(1)} r={r.toFixed(1)} fill="#1b2742" opacity={0.06 * opacity} />
{/each}
{#each puffs as { index, x, y, dx, dy, r, old, opacity } (index)}
  <circle cx={(x - dx).toFixed(1)} cy={(y - dy).toFixed(1)} r={r.toFixed(1)} fill={old > 0.5 ? '#a9b2c6' : '#dbe3ee'} opacity={0.75 * opacity} />
{/each}
{#each puffs as { index, x, y, dx, dy, r, old, opacity } (index)}
  <circle cx={(x + dx - 1).toFixed(1)} cy={(y + dy - 2).toFixed(1)} r={(0.8 * r).toFixed(1)} fill="url(#{uid}-new)" {opacity} />
  {#if old > 0.01}<circle cx={(x + dx - 1).toFixed(1)} cy={(y + dy - 2).toFixed(1)} r={(0.8 * r).toFixed(1)} fill="url(#{uid}-old)" opacity={old * opacity} />{/if}
{/each}

{#if airborne > 0.01}
  <g opacity={airborne} transform="translate({STACK[0]} {STACK[1]}) rotate({heading.toFixed(2)})" fill="none" stroke-linecap="round">
    {#each [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6] as n (n)}
      <path d="M-420 {n * 50}H460" stroke="#fff" stroke-width="5.5" opacity="0.75" />
      <path d="M-420 {n * 50}H460" stroke="#ef7d14" stroke-width="2.6" stroke-dasharray="13 9" stroke-dashoffset={-(blown % 22)} />
    {/each}
  </g>
{/if}

<Sprite src={wind} x={lerp(22, 206, heading / TURN)} y={lerp(106, 25, heading / TURN)} size={50} turn={heading} opacity={airborne} />

<Tag x={296} y={34} text="akım çizgisi" lead={[266, laneY(266, LANES[0])]} opacity={cue([2], step, k)} />
<Push x={92} y={shape(78).y} length={28} thick={11} tone="speed" turn={laneTurn(78, shape, 0)} opacity={during([3], step, k)} />
<Push x={264 + 14 * river.rate(264)} y={shape(264).y - 6} length={28 * river.rate(264)} thick={11} tone="speed" turn={laneTurn(264, shape, 0)} opacity={during([3], step, k)} />
<Tag x={66} y={119} text="geniş: yavaş" opacity={cue([3], step, k)} />
<Tag x={264} y={142} text="dar: hızlı" opacity={cue([3], step, k)} />
<Tag x={236} y={139} text="akım çizgisi" opacity={cue([4], step, k)} />
<Tag x={(STACK[0] + corner.x) / 2 + 64} y={(STACK[1] + corner.y) / 2} text="yeni duman" opacity={cue([5], step, k)} />
<Tag x={corner.x + 176} y={corner.y - 26} text="eski duman" opacity={cue([5], step, k)} />

{#if formula > 0.01}
  <g opacity={formula}>
    <g opacity={probe.slanted}>
      <Push x={probe.x + probe.dx} y={probe.y} length={probe.dx} thick={5} tone="speed" />
      <Push x={probe.x + probe.dx} y={probe.y + probe.dy} length={Math.abs(probe.dy)} turn={probe.dy > 0 ? 90 : -90} thick={5} tone="speed" />
      <g font-size="17" class="tex" font-weight="700" fill="#b4540a" stroke="#fff" stroke-width="4" paint-order="stroke" text-anchor="middle">
        <text x={probe.x + probe.dx / 2} y={probe.y + (probe.dy > 0 ? -9 : 18)}>V<tspan dy="4" font-size="12">x</tspan></text>
        <text x={probe.x + probe.dx + 17} y={probe.y + probe.dy / 2 + 4}>V<tspan dy="4" font-size="12">y</tspan></text>
      </g>
    </g>
    <Push x={probe.x + probe.dx} y={probe.y + probe.dy} length={probe.long} turn={probe.turn} thick={10} tone="speed" />
    <circle cx={probe.x} cy={probe.y} r="5" fill="#fff" stroke="#1b2742" stroke-width="2" />
  </g>
{/if}
{#if written > 0.01}
  <g opacity={written}>
    <rect x="142" y="12" width="246" height="96" rx="18" fill="#0b1b3a" opacity="0.14" />
    <rect x="142" y="10" width="246" height="96" rx="18" fill="#fff" opacity="0.97" />
    {@render fraction(152, 104, ['dy', '', 'dx', ''], 'çizginin eğimi', '#33466f')}
    <text x="269" y="67" text-anchor="middle" font-size="25" font-weight="700" fill="#1b2742">=</text>
    {@render fraction(282, 96, ['V', 'y', 'V', 'x'], 'akışın yönü', '#ef7d14')}
  </g>
{/if}
