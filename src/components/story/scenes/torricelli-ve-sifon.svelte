<script lang="ts">
  import rock from '../sprites/rock.webp?inline';
  import sunflower from '../sprites/sunflower.webp?inline';
  import tree from '../sprites/deciduous-tree.webp?inline';
  import { clamp, during, ease, lerp, loop, mix, ramp, sway, type SceneProps } from '../engine';
  import { cue } from '../kit/cue';
  import GlassTank from '../kit/GlassTank.svelte';
  import Measure from '../kit/Measure.svelte';
  import ProductEquation from '../kit/ProductEquation.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Stream from '../kit/Stream.svelte';
  import { along, course, trace, type Course } from '../kit/stream';
  import Tag from '../kit/Tag.svelte';

  /**
   * Bahçede, yüksek sehpada su dolu cam kap: 1 üç delikten su fışkırır, 2 en alttaki en hızlı (itiş derinlikle büyür), 3 kap
   * genişler daralır, su aynı fışkırır, 4 delikler tıkanır, su hortumla duvarı aşar, 5 hortumun ucu inip çıkar, 6 formül: delik,
   * hortumun ucu ve düşen taş aynı hızda. Her hız √(2·G·h)'dir; suyun yolu o hızla atılmış cismin yolu, oklar hızla orantılıdır.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();

  /** Çizimin yerçekimi [birim/s²]: ağır çekim */
  const G = 260;
  const speed = (h: number) => Math.sqrt(2 * G * Math.max(0, h));
  const [LEVEL, LEFT, WALL, BOTTOM, GROUND] = [56, 52, 148, 152, 276];
  const HOLES = [22, 52, 84] as const;
  const arrow = (h: number) => 0.24 * speed(h);

  /** Yana (`side` 1 sağa, -1 sola) ya da aşağı (0) çıkan suyun yolu, `fall` birim aşağıya dek. Su hızlandıkça incelir. */
  const jet = (x: number, y: number, h: number, side: -1 | 0 | 1, fall: number, wide: number) => {
    const out = Math.max(1, speed(h));
    const [over, down] = side === 0 ? [0, out] : [side * out, 0];
    const last = (Math.sqrt(down * down + 2 * G * Math.max(1, fall)) - down) / G;
    return course(
      Array.from({ length: 15 }, (_, i) => {
        const time = (last * i) / 14;
        const now = Math.hypot(over, down + G * time);
        return { x: x + over * time, y: y + down * time + (G / 2) * time * time, w: wide * Math.sqrt(out / now), v: now };
      }),
    );
  };
  /** Yatay fışkıran suyun yere değdiği yer */
  const landing = (h: number) => WALL + 4 + 2 * Math.sqrt(h * (GROUND - LEVEL - h));

  // ---- 3. adım: kabın sol duvarı gezer, delikler ve yüzey yerinde
  const left = $derived(step === 2 ? LEFT - 40 * ramp(s, 1, 2.1) + 86 * ramp(s, 3, 4.5) - 46 * ramp(s, 5.3, 6.5) : LEFT);

  // ---- hortum: ucunun yüzeyden derinliği ve içindeki suyun aldığı yol (hız değiştikçe toplanır)
  const END = 60;
  const dip = (at: number) => 52 + 94 * ramp(at, 1.2, 2.8) - 146 * ramp(at, 3.8, 5.5) + 96 * ramp(at, 6.3, 7.5);
  const depth = $derived(step < 4 ? 52 : step === 4 ? dip(s) : lerp(dip(99), END, ease(clamp(k))));
  const travelled = $derived.by(() => {
    if (step !== 4) return speed(step < 4 ? 52 : END) * t;
    let sum = 0;
    for (let i = 0; i < 80; i++) sum += speed(dip((s * (i + 0.5)) / 80));
    return speed(52) * (t - s) + (sum * s) / 80;
  });
  /** Akan suyun parıltıları: yolun başından `gap` aralıkla girer, `lasts` boyunca uzar. Yol uzayıp kısalınca yerleri oynamaz. */
  const glints = (line: readonly Course[], clock: number, gap: number, count: number, lasts: number, lane: number) => {
    const end = line.at(-1)!.time;
    return Array.from({ length: count }, (_, i) => {
      const from = (((clock + i * gap) % (count * gap)) + count * gap) % (count * gap);
      if (from > end - lasts * 0.3) return '';
      const side = lane * (((i * 0.61803398875) % 1) * 2 - 1);
      return `M${[0, 0.5, 1].map((share) => along(line, Math.min(end, from + share * lasts))).map(({ x, y, nx, ny }) => `${(x + nx * side).toFixed(1)} ${(y + ny * side).toFixed(1)}`).join('L')}`;
    }).join('');
  };
  const [IN, OUT] = [116, 184];
  const hose = $derived(
    course(
      [
        [IN, 140],
        [IN, 95],
        ...Array.from({ length: 27 }, (_, i) => {
          const u = i / 26;
          return [IN + (OUT - IN) * (3 * u * u - 2 * u * u * u), 50 - 34.5 * 3 * u * (1 - u)] as const;
        }),
        [OUT, Math.max(51, (50 + LEVEL + depth) / 2)],
        [OUT, Math.max(52, LEVEL + depth)],
      ].map(([x, y]) => ({ x: x!, y: y!, w: 9.5, v: 1 })),
    ),
  );
  const siphon = $derived(during([3, 4, 5], step, k));
  const tip = $derived(LEVEL + depth);

  const panX = $derived(mix([0, 0, 0, 0, 0, 100], step, k));
  const panY = $derived(mix([0, 0, 0, 0, 0, 78], step, k));
  /** 6. adım: yüzeyin hizasından bırakılan taş, `END` birim düşünce suyunkiyle aynı hıza varır; orada durur, oku görünür */
  const FALL = Math.sqrt((2 * END) / G);
  const stone = $derived(loop(s, 2.55) * 2.55 - 0.3);
  const jets = $derived(during([0, 1, 2], step, k));
</script>

{#snippet drops(x: number, y: number, count: number, opacity: number)}
  {#each Array(count) as _, i (i)}
    {@const hop = loop(t, 0.55, i * 0.37 + x * 0.013)}
    <circle cx={x + (i - (count - 1) / 2) * 17 * hop} cy={y - 60 * hop * (1 - hop)} r="2.3" fill="#d3eeff" stroke="#5db1f0" stroke-width="0.7" opacity={(1 - hop) * opacity} />
  {/each}
{/snippet}

<defs>
  <linearGradient id="{uid}-wood" x2="0" y2="1"><stop stop-color="#f3cf98" /><stop offset="1" stop-color="#c58a4a" /></linearGradient>
  <linearGradient id="{uid}-leg"><stop stop-color="#dba768" /><stop offset="1" stop-color="#9c6834" /></linearGradient>
  <linearGradient id="{uid}-soil" x2="0" y2="1"><stop stop-color="#a06a3c" /><stop offset="1" stop-color="#74451f" /></linearGradient>
  <linearGradient id="{uid}-pail"><stop stop-color="#ff9a7d" /><stop offset="0.45" stop-color="#ee5640" /><stop offset="1" stop-color="#b5301f" /></linearGradient>
  <linearGradient id="{uid}-steel" x2="0" y2="1"><stop stop-color="#fff" /><stop offset="0.5" stop-color="#b9c6dc" /><stop offset="1" stop-color="#64759a" /></linearGradient>
  <linearGradient id="{uid}-spout"><stop stop-color="#fff" /><stop offset="0.5" stop-color="#b9c6dc" /><stop offset="1" stop-color="#64759a" /></linearGradient>
</defs>

<Sky {t} ground={196 + 0.9 * panY} clouds={mix([1, 1, 1, 0.55], step, k)} />
<Sprite src={tree} x={372} y={156 + 0.9 * panY} size={86} opacity={during([0, 1, 2, 3, 4], step, k)} />

<g transform="translate({panX} {panY})">
  <ellipse cx="86" cy={GROUND + 2} rx="92" ry="7" fill="#143d12" opacity="0.2" />
  <path d="M24 166L16 {GROUND}H28L36 166ZM136 166L144 {GROUND}H156L148 166Z" fill="url(#{uid}-leg)" /><rect x="22" y="222" width="128" height="8" rx="2" fill="#a8723a" />
  <rect x="0" y="156" width="172" height="13" rx="4" fill="url(#{uid}-wood)" /><rect x="4" y="157.5" width="164" height="3" rx="1.5" fill="#fff" opacity="0.4" />

  <!-- Suyun suladığı çiçekler -->
  <g opacity={jets}>
    <ellipse cx="330" cy={GROUND + 3} rx="70" ry="10" fill="url(#{uid}-soil)" />
    {#each [[284, 50], [330, 60], [378, 52]] as [x, size], i (i)}<Sprite src={sunflower} x={x! + 8} y={GROUND - size! / 2 + 4} size={size!} turn={3 * sway(t, 3, i * 2)} />{/each}
    {#each HOLES as h (h)}
      <Stream line={jet(WALL + 3, LEVEL + h, h, 1, GROUND - LEVEL - h, 8.5)} {t} count={8} lasts={0.07} />
      {@render drops(landing(h), GROUND, 3, 1)}
    {/each}
  </g>

  <!-- Musluk eksileni tamamlar: yüzey yerinde kalır -->
  <g opacity={jets}>
    <Stream line={jet(124, 26, 4, 0, LEVEL - 26, 8)} {t} count={4} lasts={0.08} />
    <path d="M-20 6H112Q130 6 130 22V27H118V22Q118 18 112 18H-20Z" fill="url(#{uid}-steel)" stroke="#5d6d90" stroke-width="0.8" /><rect x="115" y="24" width="18" height="6" rx="2.5" fill="url(#{uid}-spout)" stroke="#5d6d90" stroke-width="0.8" />
  </g>

  <GlassTank x0={left} x1={WALL} rim={38} bottom={BOTTOM} level={LEVEL} {t} lively={1.2}>
    {#if jets > 0.01}{@render drops(124, LEVEL, 3, jets * 0.8)}{/if}
    {#if siphon > 0.01}
      <g opacity={siphon} fill="none">
        <path d={trace(hose)} stroke="#6f93b8" stroke-width="16" /><path d={trace(hose)} stroke="#edf7ff" stroke-width="13.4" />
        <path d={trace(hose)} stroke="#2e97ef" stroke-width="9.6" /><path d={trace(hose, 0.62)} stroke="#06245c" stroke-width="3" opacity="0.2" /><path d={trace(hose, -0.62)} stroke="#fff" stroke-width="2.6" opacity="0.4" />
        <path d={glints(hose, travelled, 23, 20, 13, 2.6)} stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.9" />
      </g>
    {/if}
  </GlassTank>

  {#each HOLES as h (h)}
    <path d="M{WALL - 3} {LEVEL + h - 4}L{WALL + 12} {LEVEL + h - 6.5}Q{WALL + 14.5} {LEVEL + h} {WALL + 12} {LEVEL + h + 6.5}L{WALL - 3} {LEVEL + h + 4}Z" fill="#d8a56c" stroke="#8d5a2b" stroke-width="1.2" stroke-linejoin="round" opacity={during([3, 4], step, k)} />
    <Push x={WALL - 3} y={LEVEL + h} length={0.5 * h * (1 + 0.06 * sway(t, 1.4))} thick={9} opacity={during([1], step, k)} />
    <Push x={WALL + 10 + arrow(h)} y={LEVEL + h} length={arrow(h)} tone="speed" thick={9} opacity={during([1], step, k)} />
  {/each}

  <!-- Kova ve hortumun ucundan dökülen su -->
  <g opacity={during([3, 4], step, k)}>
    <ellipse cx={OUT} cy={GROUND + 3} rx="34" ry="5" fill="#143d12" opacity="0.25" />
    <path d="M{OUT - 29} 232C{OUT - 33} 208 {OUT + 33} 208 {OUT + 29} 232" fill="none" stroke="#8b99b8" stroke-width="3" />
    <ellipse cx={OUT} cy="232" rx="30" ry="6.5" fill="#8f2417" /><ellipse cx={OUT} cy="234" rx="26" ry="4.6" fill="#49a9f5" />
  </g>
  {#if siphon > 0.01 && depth > 0.3}
    {@const line = jet(OUT, tip, depth, 0, mix([234, 234, 234, 234, 234, 320], step, k) - tip, 9.6)}
    <g opacity={siphon * ramp(depth, 0, 5)}><Stream {line} {t} shine={0} /><path d={glints(line, t, 0.13, 12, 0.07, 2)} fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.9" /></g>
  {/if}
  <g opacity={during([3, 4], step, k)}>
    {@render drops(OUT, 231, 4, ramp(depth, 1, 8))}
    <path d="M{OUT - 30} 232L{OUT - 22} {GROUND - 2}Q{OUT} {GROUND + 7} {OUT + 22} {GROUND - 2}L{OUT + 30} 232Q{OUT} 245 {OUT - 30} 232Z" fill="url(#{uid}-pail)" />
    <path d="M{OUT - 30} 232Q{OUT} 245 {OUT + 30} 232" fill="none" stroke="#ffb7a3" stroke-width="2.4" /><path d="M{OUT - 20} 244L{OUT - 14.5} {GROUND - 5}" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity="0.35" />
  </g>

  <!-- 3: derinlik; 4 ve 5: yüzeyle ucun yükseklik farkı -->
  <Measure x={134} y0={LEVEL} y1={LEVEL + HOLES[2]} opacity={during([2], step, k)} />
  {#if siphon > 0.01}
    {@const seen = during([3, 4], step, k)}
    <path d="M{WALL + 6} {LEVEL}H262M{OUT + 14} {tip}H262" stroke="#1b2742" stroke-width="2" stroke-dasharray="5 4" opacity={seen * 0.75} />
    <Measure x={246} y0={LEVEL} y1={tip} opacity={seen} />
    <Push x={OUT + 41} y={tip + 2 + arrow(depth)} length={arrow(depth)} turn={90} tone="speed" thick={10} opacity={during([4], step, k)} />
    <Tag x={300} y={44} text="su yüzeyi" opacity={cue([3, 4], step, k)} /><Tag x={331} y={clamp(LEVEL + depth / 2, 72, 200)} text="yükseklik farkı" tone="#1f7a3d" opacity={cue([3, 4], step, k)} />
    <Tag x={OUT + 55} y={tip + arrow(depth) + 17} text={depth < 1 ? 'durdu' : 'hız'} tone="#b9560a" opacity={cue([4], step, k)} />
  {/if}

  <!-- 6: aynı derinlikte bir delik, hortumun ucu ve aynı yükseklikten düşen taş -->
  {#if step === 5}
    {@const seen = during([5], step, k)}
    {@const y = LEVEL + END}
    <g opacity={seen}>
      <Stream line={jet(LEFT - 3, y, END, -1, 300 - 78 - y + 14, 8.5)} {t} count={7} lasts={0.07} />
      <path d="M-92 {LEVEL}H292M-92 {y}H292" stroke="#1b2742" stroke-width="2" stroke-dasharray="5 4" opacity="0.7" />
      <Measure x={82} y0={LEVEL} y1={y} /><Tag x={64} y={(LEVEL + y) / 2} text="h" tone="#1f7a3d" size={15} />
      <Push x={LEFT - 10 - arrow(END)} {y} length={arrow(END)} turn={180} tone="speed" thick={10} />
      <Push x={OUT + 24} y={y + 2 + arrow(END)} length={arrow(END)} turn={90} tone="speed" thick={10} />
      <Push x={262} y={y + 15 + arrow(END)} length={arrow(END)} turn={90} tone="speed" thick={10} opacity={ramp(stone, FALL, FALL + 0.15) * (1 - ramp(stone, 2, 2.25))} />
      <Sprite src={rock} x={262} y={LEVEL + (G / 2) * clamp(stone, 0, FALL) ** 2} size={27} opacity={ramp(stone, -0.3, -0.1) * (1 - ramp(stone, 2, 2.25))} />
    </g>
  {/if}
</g>
<Tag x={82} y={114} text="itiş" tone="#1d5fd6" opacity={cue([1], step, k)} /><Tag x={184} y={57} text="hız" tone="#b9560a" opacity={cue([1], step, k)} />
<Tag x={226} y={34} text="derinlik" lead={[136, 88]} tone="#1f7a3d" opacity={cue([2], step, k)} />

<ProductEquation x={200} y={24} height={56} root opacity={cue([5], step, k)} left={{ tex: 'V', name: 'çıkış hızı', color: '#ef7d14', width: 78 }} right={[
  { tex: '2', color: '#5b6b8c', width: 34 },
  { tex: 'g', name: 'yerçekimi', color: '#5b6b8c', width: 74 },
  { tex: 'h', name: 'yükseklik', color: '#2f9e52', width: 74 },
]} />
