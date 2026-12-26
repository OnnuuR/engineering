<script lang="ts">
  import duck from '../sprites/duck.webp?inline';
  import sun from '../sprites/sun-with-face.webp?inline';
  import sunflower from '../sprites/sunflower.webp?inline';
  import tree from '../sprites/deciduous-tree.webp?inline';
  import { during, ease, flow, lerp, loop, mix, pipePath, ramp, seaPath, sway, type SceneProps, type Shape } from '../engine';
  import Equation from '../kit/Equation.svelte';
  import Gauge from '../kit/Gauge.svelte';
  import Pipe from '../kit/Pipe.svelte';
  import Probe from '../kit/Probe.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Stream from '../kit/Stream.svelte';
  import Tag from '../kit/Tag.svelte';
  import { course, type Course, type Stop } from '../kit/stream';

  /**
   * Bahçe: tabeladaki tek cümle ("hızlıysa basıncı düşük") üç yerde sınanır. 1 daralan boru (tutar), 2 borudaki su ile
   * leğendeki su (ayrı sular), 3 havuzun yüzeyi ile fıskiye (arada pompa), 4 üç soru, 5 boruda üçü de evet, 6 formül.
   * Göstergeler tek ölçektedir: borudaki basınç hızın karesiyle azalır; leğende, havuzun yüzünde ve fışkıran suda dışarıdaki
   * havanınkidir.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();

  // ---- boru: geniş yerin yarıçapı darın iki katı, demek ki dar yerde hız dört, hızın karesi on altı kat.
  const [WIDE, NARROW, AXIS] = [27, 13.5, 200];
  const shape: Shape = (x) => ({ y: AXIS, r: lerp(WIDE, NARROW, ramp(x, 124, 176) * (1 - ramp(x, 224, 280))) });
  const speed = (x: number) => (WIDE / shape(x).r) ** 2;
  const pressure = (x: number) => 0.83 - 0.0267 * speed(x) ** 2;
  const OPEN = 0.05;

  // ---- kamera
  const cam = $derived({ x: mix([200, 408, 920, 200, 200, 200], step, k), y: mix([150, 213, 195, 150, 150, 138], step, k) });
  const at = (x: number, y: number) => ({ x: 200 + x - cam.x, y: 150 + y - cam.y });

  // ---- fıskiye: ağızdan V0 hızıyla çıkan suyu yalnızca ağırlığı yavaşlatır; 104 birim yükselir.
  const [G, V0, POND] = [150, 176.6, 20];
  function jet(degrees: number): Course[] {
    const angle = (degrees * Math.PI) / 180;
    const [vx, vy] = [V0 * Math.sin(angle), V0 * Math.cos(angle)];
    const land = (vy + Math.sqrt(vy * vy + 2 * G * (POND - 1))) / G;
    const stops: Stop[] = [];
    for (let i = 0; i <= 26; i++) {
      const time = (land * i) / 26;
      const v = Math.hypot(vx, vy - G * time);
      stops.push({ x: vx * time, y: -vy * time + (G * time * time) / 2, v, w: 6.4 * Math.sqrt(V0 / Math.max(v, 0.3 * V0)) });
    }
    return course(stops);
  }
  const JETS = [-15, 15, -9, 9, -3, 3].map(jet);

  // ---- tabela: her adımda önce soru işareti, ölçümden sonra damga
  const VERDICTS = ['yes', 'no', 'no', 'ask', 'yes', 'yes'] as const;
  const STAMP = [2.2, 2.4, 2, 0, 3.2] as const;
  const verdict = $derived(step > 4 ? 1 : VERDICTS[step] === 'ask' ? 0 : ramp(s, STAMP[step]!, STAMP[step]! + 0.35));
  const board = $derived(during([0, 1, 2, 3, 4], step, k));
  const read = $derived(step === 0 ? ramp(s, 0.5, 1.6) : 1);

  // ---- 4. adım: kartlar ve küçük çizimleri
  /** `failed`: bu soruda takılan örnek; `proof`: daralan borunun cevabı */
  const QUESTIONS = [
    { lines: ['Aynı', 'akış mı?'], failed: 'leğen', proof: 'aynı su' },
    { lines: ['Enerjisi', 'aynı mı?'], failed: 'fıskiye', proof: 'pompa yok' },
    { lines: ['Hızın nedeni', 'belli mi?'], failed: '', proof: 'daralma var' },
  ];
  const wave = course(Array.from({ length: 25 }, (_, i) => ({ x: -36 + 3 * i, y: 10 * Math.sin((i / 24) * Math.PI * 2), w: 15, v: 40 })));
  const line = course(Array.from({ length: 13 }, (_, i) => ({ x: -36 + 6 * i, y: 0, w: 15, v: 40 })));
  const squeeze: Shape = (x) => ({ y: 0, r: lerp(20, 9, ramp(x, -18, 12)) });
  const cards = $derived(during([3], step, k));
  const proofs = $derived(during([4], step, k));
  const pops = (at: number) => ease(Math.min(1, Math.max(0, (s - at) / 0.35)));
</script>

{#snippet badge(x: number, y: number, no: number, opacity = 1)}
  <g {opacity}><circle cx={x} cy={y} r="9.5" fill="#1b2742" stroke="#fff" stroke-width="1.8" /><text {x} y={y + 4.5} text-anchor="middle" font-size="12.5" font-weight="700" fill="#fff">{no}</text></g>
{/snippet}

{#snippet stamp(kind: 'yes' | 'no' | 'ask', x: number, y: number, size: number, opacity: number)}
  {#if opacity > 0.01}
    <g transform="translate({x} {y}) scale({size})" {opacity}>
      <circle r="17" cy="2" fill="#0b1b3a" opacity="0.2" /><circle r="17" fill={kind === 'yes' ? '#2f9e52' : kind === 'no' ? '#d93a2b' : '#7d8ca9'} stroke="#fff" stroke-width="3" />
      {#if kind === 'yes'}<path d="M-7.5 0.5L-2.2 6L8-6" fill="none" stroke="#fff" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" />
      {:else if kind === 'no'}<path d="M-6-6L6 6M6-6L-6 6" stroke="#fff" stroke-width="4.4" stroke-linecap="round" />
      {:else}<text y="7.5" text-anchor="middle" font-size="21" font-weight="800" fill="#fff">?</text>{/if}
    </g>
  {/if}
{/snippet}

{#snippet chip(kind: 'yes' | 'no', x: number, y: number, words: string, pop: number, opacity: number)}
  <g transform="translate({x} {y + 14 * (1 - pop)})" opacity={opacity * pop}>
    <rect x="-61" y="-15" width="122" height="34" rx="17" fill="#0b1b3a" opacity="0.16" /><rect x="-61" y="-17" width="122" height="34" rx="17" fill="#fff" />
    {@render stamp(kind, -43, 0, 0.72, 1)}<text x="13" y="4.8" text-anchor="middle" font-size="13.5" font-weight="700" fill="#1b2742">{words}</text>
  </g>
{/snippet}

{#snippet pump(r: number)}
  <circle r={r + 1} cy="2.5" fill="#0b1b3a" opacity="0.22" /><circle {r} fill="url(#{uid}-pump)" stroke="#b27309" /><circle r={r * 0.72} fill="#1f6fdb" />
  <g transform="rotate({t * 240})" fill="none" stroke="#fff" stroke-width={r * 0.17} stroke-linecap="round">{#each [0, 60, 120, 180, 240, 300] as a (a)}<path d="M0 {-r * 0.2}Q{r * 0.3} {-r * 0.32} {r * 0.24} {-r * 0.58}" transform="rotate({a})" />{/each}</g>
  <circle r={r * 0.2} fill="#e7edf8" stroke="#6d7c98" stroke-width="0.8" />
{/snippet}

<defs>
  <linearGradient id="{uid}-grass" x2="0" y2="1"><stop stop-color="#b4e67f" /><stop offset="0.7" stop-color="#5fb352" /><stop offset="1" stop-color="#4b9f47" /></linearGradient>
  <linearGradient id="{uid}-bush" x2="0" y2="1"><stop stop-color="#7fce62" /><stop offset="1" stop-color="#3f9145" /></linearGradient>
  <linearGradient id="{uid}-steel" x2="0" y2="1"><stop stop-color="#f4f7fd" /><stop offset="0.4" stop-color="#b9c6dc" /><stop offset="1" stop-color="#6d7c98" /></linearGradient>
  <linearGradient id="{uid}-pump" x2="0" y2="1"><stop stop-color="#ffe07a" /><stop offset="1" stop-color="#eba21a" /></linearGradient>
  <linearGradient id="{uid}-tub"><stop stop-color="#a9693a" /><stop offset="0.3" stop-color="#e6b07a" /><stop offset="0.65" stop-color="#cb8d55" /><stop offset="1" stop-color="#8f5429" /></linearGradient>
  <linearGradient id="{uid}-stone" x2="0" y2="1"><stop stop-color="#fbf8f2" /><stop offset="1" stop-color="#c8bfae" /></linearGradient>
  <linearGradient id="{uid}-pond" x2="0" y2="1"><stop stop-color="#6cc0fb" /><stop offset="1" stop-color="#1f7fd6" /></linearGradient>
  <linearGradient id="{uid}-plank" x2="0" y2="1"><stop stop-color="#f7d3a1" /><stop offset="1" stop-color="#d79a5e" /></linearGradient>
</defs>

<Sky {t} />
<Sprite src={sun} x={366} y={40} size={56} opacity={during([0, 1, 2], step, k)} />

<g transform="translate({200 - cam.x} {150 - cam.y})">
  {#each [[20, 142, 60], [372, 147, 52], [540, 150, 42]] as [x, y, size] (x)}<Sprite src={tree} x={x!} y={y!} size={size!} />{/each}
  <path d="M-80 168Q60 154 200 166T480 164T760 166T1220 160V420H-80Z" fill="url(#{uid}-grass)" />

  <Pipe {shape} {t} x1={660} drops={54} flanges={[24, 118, 286, 480, 590]} legs={[118, 286]} ground={278} />
  <circle cx="652" cy="212" r="42" fill="url(#{uid}-bush)" /><circle cx="698" cy="196" r="52" fill="url(#{uid}-bush)" /><circle cx="668" cy="240" r="36" fill="url(#{uid}-bush)" />
  <Sprite src={sunflower} x={250} y={335} size={64} /><Sprite src={sunflower} x={298} y={341} size={46} /><Sprite src={sunflower} x={356} y={268} size={54} opacity={during([0, 1, 2, 3], step, k)} />

  <!-- leğen -->
  <g transform="translate(466 288)">
    <ellipse cx="4" cy="66" rx="66" ry="11" fill="#0b1b3a" opacity="0.2" />
    <path d="M-64 0C-62 26-58 44-54 58A54 11 0 0 0 54 58C58 44 62 26 64 0Z" fill="url(#{uid}-tub)" />
    {#each [-46, -29, -10, 10, 29, 46] as x (x)}<path d="M{x} {13 - Math.abs(x) * 0.1}L{x * 0.86} {68 - Math.abs(x) * 0.09}" stroke="#7a4420" stroke-width="1.4" opacity="0.45" />{/each}
    <path d="M-62.5 17A62.5 13 0 0 0 62.5 17M-57.5 43A57.5 12 0 0 0 57.5 43" fill="none" stroke="#8a97ad" stroke-width="5" /><path d="M-62.5 15.6A62.5 13 0 0 0 62.5 15.6M-57.5 41.6A57.5 12 0 0 0 57.5 41.6" fill="none" stroke="#fff" stroke-width="1.4" opacity="0.6" />
    <ellipse rx="65" ry="14.5" fill="#d79a62" stroke="#a5693a" /><ellipse cy="1.5" rx="57" ry="10.5" fill="#3aa0ee" />
    <Sprite src={duck} x={-8} y={-20 + 1.6 * sway(t, 2.6)} size={54} turn={2 * sway(t, 3.1)} />
    <path d="M-57 1.5A57 10.5 0 0 0 57 1.5Q28 5.5 0 5T-57 1.5Z" fill="#4db0f5" /><path d="M-36 6Q-22 9.5-8 8.5M22 8.5Q34 8 42 5" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.8" />
  </g>

  <!-- fıskiye: havuzun önü kesik, dibindeki pompa görünür -->
  <g transform="translate(920 240)">
    <path d="M-154 {POND - 12}H-138V82Q-138 92-128 92H128Q138 92 138 82V{POND - 12}H154V86Q154 108 132 108H-132Q-154 108-154 86Z" fill="url(#{uid}-stone)" stroke="#a89f8d" />
    <path d={seaPath(-138, 138, POND, 92, t, 1.4, 70)} fill="url(#{uid}-pond)" />
    <path d="M-7 52L-7 16L-3.6 0H3.6L7 16V52Z" fill="url(#{uid}-steel)" stroke="#5f6f8d" /><g transform="translate(0 64)">{@render pump(22)}</g>
    {#each JETS as path, i (i)}
      {@const p = loop(t, 1.3, i * 0.37)}
      <Stream line={path} {t} count={6} lasts={0.09} lit={i % 2 ? -1 : 1} opacity={0.94} />
      <ellipse cx={path[path.length - 1]!.x} cy={POND + 1} rx={4 + 15 * p} ry={1.4 + 3 * p} fill="none" stroke="#fff" stroke-width="1.6" opacity={0.9 * (1 - p)} />
    {/each}
  </g>
</g>

<!-- 1., 5. ve 6. adım: borunun geniş ve dar yeri -->
{#if during([0, 4, 5], step, k) > 0.01}
  {@const shown = during([0, 4, 5], step, k)}
  {@const wide = at(66, 112)}
  {@const narrow = at(200, 112)}
  <Gauge x={wide.x} y={wide.y} r={26} value={pressure(66) * read} stem={30} opacity={shown} /><Gauge x={narrow.x} y={narrow.y} r={26} value={pressure(200) * read} stem={44} opacity={shown} />
  {@render badge(wide.x - 27, wide.y + 14, 1, shown)}{@render badge(narrow.x - 27, narrow.y + 14, 2, shown)}
{/if}
{#if during([0], step, k) > 0.01}
  {@const shown = during([0], step, k)}
  {#each [[66, 'yavaş'], [200, 'hızlı']] as const as [x, name] (x)}
    {@const foot = at(x, 247)}
    {@const length = 24 * speed(x)}
    <Push x={foot.x + length / 2} y={foot.y} {length} tone="speed" thick={11} opacity={shown} /><Tag x={foot.x} y={foot.y + 28} text={name} opacity={shown} />
  {/each}
{/if}

<!-- 2. adım: borudaki su ile leğendeki su -->
{#if during([1], step, k) > 0.01}
  {@const shown = during([1], step, k)}
  {@const on = at(312, 138)}
  {@const still = at(570, 270)}
  {@const dip = at(512, 289)}
  <Gauge x={on.x} y={on.y} r={23} value={lerp(OPEN, pressure(312), step === 1 ? ramp(s, 0.9, 1.9) : 1)} stem={8} opacity={shown} />{@render badge(on.x - 25, on.y + 13, 2, shown)}
  <Tag x={on.x + 74} y={at(0, AXIS).y} text="akan su" opacity={shown} />
  <Probe d="M{still.x - 20} {still.y - 8}C{still.x - 44} {still.y - 26} {dip.x + 2} {dip.y - 34} {dip.x} {dip.y}" x={dip.x} y={dip.y} opacity={shown} />
  <Gauge x={still.x} y={still.y} r={24} value={OPEN} stem={0} opacity={shown} />{@render badge(still.x + 24, still.y - 15, 1, shown)}
  <Tag x={still.x - 2} y={still.y + 42} text="duran su" opacity={shown} />
{/if}

<!-- 3. adım: havuzun yüzeyi ile fışkıran su -->
{#if during([2], step, k) > 0.01}
  {@const shown = during([2], step, k)}
  {@const still = at(770, 172)}
  {@const quick = at(1070, 172)}
  {@const level = at(802, 260)}
  {@const mouth = at(923, 234)}
  <Probe d="M{still.x} {still.y + 24}C{still.x} {still.y + 62} {level.x} {level.y - 40} {level.x} {level.y}" x={level.x} y={level.y} opacity={shown} />
  <Probe d="M{quick.x} {quick.y + 24}C{quick.x} {mouth.y + 6} {mouth.x + 70} {mouth.y + 2} {mouth.x} {mouth.y}" x={mouth.x} y={mouth.y} opacity={shown} />
  <Gauge x={still.x} y={still.y} r={26} value={OPEN} stem={0} opacity={shown} /><Gauge x={quick.x} y={quick.y} r={26} value={OPEN} stem={0} opacity={shown} />
  {@render badge(still.x - 26, still.y + 15, 1, shown)}{@render badge(quick.x + 26, quick.y + 15, 2, shown)}
  <Tag x={still.x + 2} y={still.y - 40} text="durgun" opacity={shown} /><Tag x={quick.x - 2} y={quick.y - 40} text="hızlı" opacity={shown} />
  <Tag x={at(1008, 0).x} y={at(0, 306).y} text="pompa" lead={[at(944, 0).x, at(0, 304).y]} opacity={shown} />
{/if}

<!-- 4. adım: üç soru -->
{#if cards > 0.01}
  <rect width="400" height="300" fill="#eaf6ff" opacity={0.62 * cards} />
  {#each QUESTIONS as { lines, failed }, i (i)}
    {@const pop = step === 3 ? pops(0.5 + 0.7 * i) : 1}
    {#if failed}{@render chip('no', 70 + 130 * i, 268, failed, step === 3 ? pops(3 + 0.7 * i) : 1, cards)}{/if}
    <g transform="translate({70 + 130 * i} {64 + 26 * (1 - pop)})" opacity={cards * pop}>
      <rect x="-60" y="4" width="120" height="172" rx="16" fill="#0b1b3a" opacity="0.16" /><rect x="-60" width="120" height="172" rx="16" fill="#fff" />
      <rect x="-52" y="8" width="104" height="96" rx="11" fill="#d9eeff" />
      <g transform="translate(0 58)">
        {#if i === 0}<Stream line={wave} {t} count={9} lasts={0.2} lit={-1} />
        {:else if i === 1}<Stream line={line} {t} count={8} lasts={0.2} lit={-1} />{@render pump(20)}
        {:else}
          <path d={pipePath(-44, 44, (x) => ({ y: 0, r: squeeze(x).r + 4 }))} fill="#93a3c0" /><path d={pipePath(-44, 44, squeeze)} fill="#2e97ef" />
          {#each flow(12, -44, 44, squeeze, t, 22) as { x, y, speed }, j (j)}<path d="M{x - 1.4 * speed} {y}h{2.8 * speed}" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.85" />{/each}
        {/if}
        {@render badge(-38, i === 2 ? -30 : i === 0 ? 0 : 0, 1)}{@render badge(38, i === 2 ? -22 : 0, 2)}
      </g>
      {#each lines as words, j (j)}<text y={130 + 20 * j} text-anchor="middle" font-size="15.5" font-weight="700" fill="#1b2742">{words}</text>{/each}
    </g>
  {/each}
{/if}

<!-- 5. adım: boru üç sorudan da geçer -->
{#if proofs > 0.01}
  {#each QUESTIONS as { proof }, i (i)}{@render chip('yes', 70 + 130 * i, 262, proof, step === 4 ? pops(0.9 + 0.75 * i) : 1, proofs)}{/each}
{/if}

<!-- tabela -->
{#if board > 0.01}
  {@const before = step > 0 ? VERDICTS[step - 1]! : 'ask'}
  <g transform="translate(0 {-58 * (1 - board)}) rotate({0.5 * sway(t, 3.4)} 186 -30)">
    <path d="M96-6V14M276-6V14" stroke="#9a6a3a" stroke-width="3" />
    <rect x="68" y="12" width="236" height="36" rx="9" fill="#0b1b3a" opacity="0.18" /><rect x="68" y="9" width="236" height="36" rx="9" fill="url(#{uid}-plank)" stroke="#a86f3c" stroke-width="1.6" />
    <path d="M80 19Q150 15 292 20M80 36Q190 40 270 35" fill="none" stroke="#a86f3c" stroke-width="1" opacity="0.45" /><circle cx="96" cy="15" r="2" fill="#7a4420" /><circle cx="276" cy="15" r="2" fill="#7a4420" />
    <text x="178" y="33" text-anchor="middle" font-size="17" font-weight="800" fill="#4a2a10">“Hızlıysa basıncı düşük”</text>
    {@render stamp('ask', 304, 27, 1, 1 - verdict)}
    {#if before !== 'ask'}{@render stamp(before, 304, 27, 1, 1 - Math.min(1, 2 * k))}{/if}
    {@render stamp(VERDICTS[step]!, 304, 27, lerp(2.1, 1, verdict), verdict)}
  </g>
{/if}

<!-- 6. adım -->
{#if during([5], step, k) > 0.01}
  {@const shown = during([5], step, k)}
  {@const gap = at(133, 112)}
  {@const throat = at(200, 262)}
  <path d="M{gap.x - 32} {gap.y}H{gap.x + 30}m-7-5.5l7 5.5l-7 5.5M{gap.x - 25} {gap.y - 5.5}l-7 5.5l7 5.5" fill="none" stroke="#2f7ff0" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity={shown} />
  <text x={gap.x - 1} y={gap.y - 10} text-anchor="middle" font-size="18" font-style="italic" font-weight="700" fill="#2f7ff0" stroke="#fff" stroke-width="3.5" paint-order="stroke" opacity={shown}>Δp</text>
  <Push x={throat.x + 48} y={throat.y} length={24 * speed(200)} tone="speed" thick={12} opacity={shown} />
  <text x={throat.x + 62} y={throat.y + 6} text-anchor="middle" font-size="19" font-style="italic" font-weight="700" fill="#ef7d14" stroke="#fff" stroke-width="3.5" paint-order="stroke" opacity={shown}>v</text>
  <Equation x={200} y={18} opacity={shown} signs={['=', '×']} parts={[
    { tex: 'Δp', name: 'basınç farkı', color: '#2f7ff0', width: 94 },
    { tex: '½ρ', name: 'yarım yoğunluk', color: '#5f6f8d', width: 112 },
    { tex: 'v²', name: 'hızın karesi', color: '#ef7d14', width: 94 },
  ]} />
{/if}
