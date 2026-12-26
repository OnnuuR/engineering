<script lang="ts">
  import tree from '../sprites/deciduous-tree.webp?inline';
  import bee from '../sprites/honeybee.webp?inline';
  import sparkles from '../sprites/sparkles.webp?inline';
  import sunflower from '../sprites/sunflower.webp?inline';
  import { bandPath, clamp, ease, lerp, mix, pipePath, ramp, sway, type SceneProps, type Shape } from '../engine';
  import Gauge from '../kit/Gauge.svelte';
  import Pipe from '../kit/Pipe.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Tag from '../kit/Tag.svelte';
  import Terms from '../kit/Terms.svelte';
  import { pace, scatter, swap } from '../kit/timing';

  /**
   * Bahçeyi sulayan boru: 1 içinden ne kadar su geçiyor, 2 ortası daralan parça ve cam borulardaki su, 3 iki yerin basınç
   * farkını okuyan gösterge, 4 vana açılınca büyüyen fark, 5 dar yerin düşük basıncıyla borunun içine karışan bitki besini,
   * 6 formül. Boğazın çapı girişin yarısıdır (sayfadaki ölçer). Sütunlar, ibre, oklar ve fıskiye tek bir `q`dan çıkar: hız
   * debiyle, fark debinin karesiyle büyür, damla hızının karesi kadar yükselir. Beşinci adımda dar yerin basıncı eksenin 77
   * birim altındaki sıvıyı kaldıracak kadar düşer; kaptaki sıvı en çok 75 birim aşağıdadır.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();

  /** Borunun yarıçapı ve etinin kalınlığı, iki deliğin ve fıskiyenin yeri */
  const WIDE = 24;
  const WALL = 6;
  const TAP = { wide: 84, throat: 177 } as const;
  const HEAD = 326;
  /** Vananın bıraktığı su: ilk adımlara göre */
  const FLOW = [1, 1, 1, 1.5, 1.95, 1.25];
  const q = $derived(mix(FLOW, step, k));
  const running = $derived(pace(FLOW, step, t, s));

  const base = $derived(mix([210, 210, 210, 210, 172, 238], step, k));
  const top = $derived(base - WIDE - WALL);
  const throat = $derived(mix([WIDE, WIDE / 2], step, k));
  const shape = $derived<Shape>((x) => ({ y: base, r: lerp(WIDE, throat, ramp(x, 112, 158) * (1 - ramp(x, 196, 268))) }));

  /** Hız payı, çizim biriminde: girişte q = 1 iken 3,4; kesitin karesinin tersiyle büyür. Sütunun boyu bundan kalan basınçtır. */
  const dynamic = (x: number) => 3.4 * q ** 2 * (WIDE / shape(x).r) ** 4;
  const column = (x: number) => base - 130 + dynamic(x);
  /** Cam borudaki suyun kıpırtısı: ortası daralınca bir süre çalkalanır */
  const ripple = (phase: number) => 1.1 * sway(t, 1.7, phase) + (step === 1 ? 5 * Math.exp(-1.5 * Math.max(0, s - 1)) * sway(s, 0.9, phase) : 0);
  const columns = $derived(swap([1], step, k));
  const arrows = $derived(swap([1, 3], step, k));

  /** Farkın kadrandaki payı: debinin karesiyle */
  const reading = (flow: number) => 0.3 * flow ** 2;
  /** İbre bağlanınca birkaç kez salınıp durur. */
  const arrive = $derived(step === 2 ? 1 - Math.exp(-4.2 * Math.max(0, s - 0.5)) * Math.cos(8 * Math.max(0, s - 0.5)) : 1);
  const meter = $derived(swap([2, 3, 5], step, k));
  const dial = $derived({ x: 130.5, y: mix([72, 72, 72, 72, 72, 131], step, k), r: mix([39, 39, 39, 39, 39, 27], step, k) });
  const hose = (x: number, side: -1 | 1) => {
    const elbow = dial.y + dial.r + 13;
    const into = dial.x + side * dial.r * 0.34;
    return `M${x} ${base - shape(x).r - WALL}V${elbow + 9}Q${x} ${elbow} ${x - side * 9} ${elbow}H${into + side * 7}Q${into} ${elbow} ${into} ${elbow - 7}V${dial.y + dial.r * 0.8}`;
  };

  // 1. adım: büyüteç borunun üstünde gezer, içindeki suyu gösterir.
  const metal = $derived(swap([0], step, k));
  const lens = $derived(150 + 62 * Math.sin((2 * Math.PI * t) / 9));

  // 5. adım: besin önce hortumda yükselir, sonra dar yerden akıntıyla yayılır; çiçekler büyür.
  const feed = $derived(swap([4], step, k));
  const lift = $derived(step === 4 ? ease(clamp((s - 0.45) / 0.4)) : 1);
  const dyed = $derived(step === 4 ? lerp(TAP.throat, 430, clamp((s - 0.75) / 0.6)) : 430);
  const fed = $derived(step === 4 ? ease(clamp((s - 0.9) / 2.6)) : step > 4 ? 1 : 0);
  const JAR = { top: 219, bottom: 292 } as const;
  const level = $derived(234 + 0.9 * (step === 4 ? clamp(s, 0, 14) : 14));

  const grown = $derived(fed * mix([1, 1, 1, 1, 1, 0.3], step, k));
  const soil = $derived(mix([187, 187, 187, 187, 182, 216], step, k));
  const flowers = $derived([
    { x: 287, size: 70 + 34 * grown, lean: -4 },
    { x: 366, size: 78 + 38 * grown, lean: 5 },
  ]);

  /** Fıskiyenin damlaları: fırlatma hızı debiyle büyür; havada kalma süresi de hızla uzar. */
  const PULL = 165;
  const LAUNCH = 92;
  const drops = $derived(
    Array.from({ length: 46 }, (_, i) => {
      const angle = ((62 + 25 * scatter(i, 1)) * Math.PI) / 180;
      const [out, up] = [(i % 2 ? 1 : -1) * LAUNCH * q * Math.cos(angle), LAUNCH * q * Math.sin(angle)];
      const flight = (2.25 * LAUNCH * Math.sin(angle)) / PULL;
      const turn = pace(FLOW.map((flow) => 1 / flow), step, t, s) / flight + scatter(i, 2);
      const age = (((turn % 1) + 1) % 1) * flight * q;
      /** Damla, hızının yönünde kısa bir çizgidir. */
      const tail = 0.034;
      return { x: HEAD + out * age, y: top - 28 - up * age + (PULL * age ** 2) / 2, dx: -out * tail, dy: (up - PULL * age) * tail, r: 1.9 + 1.3 * scatter(i, 3) };
    }),
  );
  const buzz = $derived({ x: HEAD + 38 * Math.sin(t * 0.8), y: top - 72 - 42 * grown + 8 * Math.sin(t * 1.9) + Math.sin(t * 23), flip: Math.cos(t * 0.8) < 0 });
</script>

<defs>
  <linearGradient id="{uid}-steel" x2="0" y2="1"><stop stop-color="#e8eef9" /><stop offset="0.3" stop-color="#aebcd6" /><stop offset="1" stop-color="#5d6e92" /></linearGradient>
  <linearGradient id="{uid}-glass" x2="1" y2="0"><stop stop-color="#fff" stop-opacity="0.95" /><stop offset="0.25" stop-color="#dcebfb" stop-opacity="0.55" /><stop offset="1" stop-color="#a9c3e4" stop-opacity="0.8" /></linearGradient>
  <linearGradient id="{uid}-food" x2="0" y2="1"><stop stop-color="#c981f5" /><stop offset="1" stop-color="#8b37d0" /></linearGradient>
  <linearGradient id="{uid}-dye" gradientUnits="userSpaceOnUse" x1={TAP.throat - 4} x2={dyed}>
    {#each [[0, 0], [22, 0.75], [60, 0.6], [dyed - TAP.throat - 26, 0.6], [dyed - TAP.throat + 4, 0]] as [at, alpha], i (i)}<stop offset={clamp(at! / (dyed - TAP.throat + 4))} stop-color="#a24be0" stop-opacity={alpha} />{/each}
  </linearGradient>
  <radialGradient id="{uid}-glow"><stop offset="0.3" stop-color="#fff3b8" stop-opacity="0.9" /><stop offset="1" stop-color="#fff3b8" stop-opacity="0" /></radialGradient>
  <radialGradient id="{uid}-sun" cx="0.38" cy="0.32"><stop stop-color="#fff0a3" /><stop offset="1" stop-color="#ffb81f" /></radialGradient>
  <radialGradient id="{uid}-hub" cx="0.4" cy="0.35"><stop stop-color="#ff9d90" /><stop offset="1" stop-color="#c22b1f" /></radialGradient>
  <mask id="{uid}-window"><rect width="400" height="300" fill="#fff" /><circle cx={lens} cy={base} r="35" fill="#000" /></mask>
</defs>

{#snippet flanges(places: readonly number[])}
  {#each places as x (x)}
    <rect x={x - 5.5} y={top - 5} width="11" height={2 * (WIDE + WALL) + 10} rx="4" fill="url(#{uid}-steel)" stroke="#4f5f80" stroke-width="0.8" />
    <rect x={x - 3.5} y={top - 2} width="2.6" height={2 * (WIDE + WALL) + 4} rx="1.3" fill="#fff" opacity="0.55" />
  {/each}
{/snippet}

<Sky {t} ground={166} clouds={swap([0, 4], step, k)} />
<g transform="translate(352 46)" opacity={swap([0, 1, 2, 3, 4], step, k)}>
  <circle r="46" fill="url(#{uid}-glow)" />
  <g transform="rotate({t * 5})">{#each [0, 1, 2, 3, 4, 5, 6, 7] as i (i)}<path d="M-3.4 -23L0 -32L3.4 -23Z" fill="#ffc93c" transform="rotate({i * 45})" />{/each}</g>
  <circle r="19" fill="url(#{uid}-sun)" />
</g>
<Sprite src={tree} x={30} y={132} size={86} />
<Sprite src={tree} x={228} y={146} size={48} opacity={swap([0, 1, 3, 4], step, k)} />

<!-- Çiçekler borunun arkasındaki tarhta -->
<ellipse cx={HEAD} cy={soil + 3} rx="78" ry="8" fill="#8a5a35" /><ellipse cx={HEAD} cy={soil + 1} rx="76" ry="5.5" fill="#a8703f" />
{#each flowers as flower (flower.x)}
  <g transform="rotate({flower.lean + 1.6 * sway(t, 3.4, flower.x)} {flower.x} {soil})"><Sprite src={sunflower} x={flower.x} y={soil + 3 - flower.size / 2} size={flower.size} /></g>
{/each}

<Pipe {shape} t={running} flanges={[54, 112]} legs={[54, 300]} ground={283} drops={38} />
{#if step === 4 ? s > 0.7 : feed > 0.01}
  <g opacity={step === 4 ? clamp((dyed - TAP.throat) / 70) : feed}>
    <path d={pipePath(TAP.throat - 6, Math.max(TAP.throat, Math.min(410, dyed)), shape)} fill="url(#{uid}-dye)" />
    <path d={bandPath(TAP.throat + 6, 410, shape, -0.8, -0.66)} fill="#fff" opacity="0.4" />
  </g>
{/if}
{@render flanges([268, 300])}

<!-- Fıskiye -->
<rect x={HEAD - 4} y={top - 20} width="8" height="22" fill="url(#{uid}-steel)" />
<path d="M{HEAD - 9} {top - 19}h18l-3 -8h-12z" fill="#5f7092" /><rect x={HEAD - 9} y={top - 21} width="18" height="3" rx="1.5" fill="#dfe7f5" />
<g stroke-linecap="round">
  {#each drops as drop, i (i)}
    {@const d = `M${drop.x.toFixed(1)} ${drop.y.toFixed(1)}l${drop.dx.toFixed(1)} ${drop.dy.toFixed(1)}`}
    <path {d} stroke="#fff" stroke-width={drop.r + 1.4} opacity="0.55" /><path {d} stroke={dyed > HEAD && feed > 0.5 ? '#b469ea' : '#3ea0f3'} stroke-width={drop.r} />
  {/each}
</g>
<Sprite src={bee} x={buzz.x} y={buzz.y} size={28} flip={buzz.flip} opacity={swap([0, 4], step, k)} />
{#each [[248, -66, 0], [390, -84, 1.6], [328, -74, 3]] as [x, y, phase] (x)}
  <Sprite src={sparkles} x={x!} y={top + y!} size={24 + 6 * sway(t, 1.6, phase)} opacity={feed * clamp(fed * 3 - 1.6) * (0.75 + 0.25 * sway(t, 1.6, phase))} />
{/each}

<!-- Vana -->
<rect x="21" y={top - 13} width="14" height="15" rx="2" fill="url(#{uid}-steel)" /><rect x="25.5" y={top - 26} width="5" height="15" fill="#7f8fb0" />
<g transform="translate(28 {top - 33}) rotate({mix([0, 0, 0, 300, 480, 240], step, k)})">
  <circle r="14" fill="none" stroke="#0b1b3a" stroke-width="5" opacity="0.16" transform="translate(0 2)" />
  <path d="M0 0V-13M0 0L12.4 4M0 0L7.6 10.5M0 0L-7.6 10.5M0 0L-12.4 -4" stroke="#b3261a" stroke-width="3.4" />
  <circle r="14" fill="none" stroke="#d93a2b" stroke-width="5" /><circle r="14.6" fill="none" stroke="#ff9d90" stroke-width="1.4" /><circle r="4.6" fill="url(#{uid}-hub)" />
</g>

<!-- 1: demir borunun içi görünmez, büyüteç gösterir -->
{#if metal > 0.01}
  <g opacity={metal}>
    <g mask="url(#{uid}-window)">
      <rect x="-10" y={top} width="420" height={2 * (WIDE + WALL)} fill="#8fa0bf" />
      <rect x="-10" y={top} width="420" height="9" fill="#eef3fb" /><rect x="-10" y={top + 12} width="420" height="7" fill="#cbd6e8" opacity="0.7" />
      <rect x="-10" y={base + 12} width="420" height="18" fill="#54658a" opacity="0.45" />
      {@render flanges([54, 112, 268, 300])}
    </g>
    <g transform="translate({lens} {base})">
      <path d="M27 27l30 30" stroke="#0b1b3a" stroke-width="13" stroke-linecap="round" opacity="0.18" transform="translate(2 4)" />
      <path d="M27 27l30 30" stroke="#7a4a24" stroke-width="12" stroke-linecap="round" /><path d="M30 26l26 26" stroke="#c98a4f" stroke-width="3" stroke-linecap="round" />
      <circle r="37" fill="none" stroke="#0b1b3a" stroke-width="7" opacity="0.18" transform="translate(1 3)" />
      <circle r="37" fill="none" stroke="#26324f" stroke-width="7" /><circle r="38.5" fill="none" stroke="#7d8db0" stroke-width="1.6" />
      <path d="M-24 -17A29 29 0 0 1 -5 -29" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity="0.85" />
    </g>
    <Tag x={lens} y={base - 62} text="kaç litre?" size={16} />
  </g>
{/if}

<!-- 2: cam borular; suyun boyu oradaki basınçtır -->
{#if columns > 0.01}
  <g opacity={columns}>
    {#each [TAP.wide, TAP.throat] as x, i (x)}
      {@const foot = base - shape(x).r - WALL + 2}
      {@const water = column(x) + ripple(i * 2)}
      <rect x={x - 9} y="50" width="18" height={foot - 50} rx="7" fill="url(#{uid}-glass)" stroke="#7f9bc2" stroke-width="1" />
      <rect x={x - 5.5} y={water} width="11" height={base - shape(x).r + 2 - water} fill="#2e97ef" /><ellipse cx={x} cy={water} rx="5.5" ry="1.8" fill="#a9dcff" />
      <rect x={x - 6} y="54" width="2.6" height={foot - 60} rx="1.3" fill="#fff" opacity="0.75" />
      <rect x={x - 11} y={foot - 5} width="22" height="8" rx="2.5" fill="url(#{uid}-steel)" stroke="#4f5f80" stroke-width="0.7" />
    {/each}
    <path d="M{TAP.wide + 14} {column(TAP.wide)}H{TAP.throat + 26}" stroke="#1b2742" stroke-width="1.8" stroke-dasharray="4 5" stroke-linecap="round" opacity="0.6" />
    <Tag x={64} y={32} text="yüksek basınç" tone="#1d5fd6" /><Tag x={194} y={32} text="düşük basınç" tone="#1d5fd6" />
  </g>
{/if}
{#each [{ x: TAP.wide, label: '' }, { x: TAP.throat, label: step === 1 ? 'hızlanır' : step === 3 ? 'daha hızlı' : '' }] as { x, label } (x)}
  {@const length = 22 * q * (WIDE / shape(x).r) ** 2}
  <Push x={x + length / 2} y={base + 48} {length} tone="speed" thick={9} {label} opacity={arrows} />
{/each}

<!-- 3, 4 ve 6: iki yerin farkını okuyan gösterge -->
{#if meter > 0.01}
  <g opacity={meter}>
    {#each [{ x: TAP.wide, side: -1 }, { x: TAP.throat, side: 1 }] as const as { x, side } (x)}
      {@const d = hose(x, side)}
      <path {d} fill="none" stroke="#5f7092" stroke-width="9" /><path {d} fill="none" stroke="#2e97ef" stroke-width="5.4" /><path {d} fill="none" stroke="#fff" stroke-width="1.4" opacity="0.6" transform="translate(-1.3 -1.1)" />
      <rect x={x - 9} y={base - shape(x).r - WALL - 5} width="18" height="9" rx="2.5" fill="url(#{uid}-steel)" stroke="#4f5f80" stroke-width="0.7" />
    {/each}
    <Gauge x={dial.x} y={dial.y} r={dial.r} value={reading(q) * arrive + 0.006 * sway(t, 0.7)} stem={6} label={dial.r > 34 ? 'fark' : undefined} />
    {#if step >= 3}
      <!-- Vana açılmadan önceki okuma -->
      {@const before = ((-125 + 250 * reading(1)) * Math.PI) / 180}
      <path d="M{dial.x + dial.r * 0.2 * Math.sin(before)} {dial.y - dial.r * 0.2 * Math.cos(before)}L{dial.x + dial.r * 0.58 * Math.sin(before)} {dial.y - dial.r * 0.58 * Math.cos(before)}" stroke="#e0453a" stroke-width="3" stroke-dasharray="3 5" stroke-linecap="round" opacity={0.5 * swap([3], step, k)} />
    {/if}
    <Tag x={123} y={150} text="yüksek" size={12.5} tone="#1d5fd6" opacity={swap([2], step, k)} /><Tag x={213} y={150} text="düşük" size={12.5} tone="#1d5fd6" opacity={swap([2], step, k)} />
  </g>
{/if}
<path d="M112 {base + 40}v7H268v-7M190 {base + 47}v7" opacity={swap([2], step, k)} fill="none" stroke="#1b2742" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
<Tag x={190} y={base + 65} text="venturimetre" size={14} opacity={swap([2], step, k)} />
<Tag x={30} y={top - 66} text="vana" opacity={swap([3], step, k)} />

<!-- 5: dar yere bağlanan hortum -->
{#if feed > 0.01}
  {@const mouth = base + shape(TAP.throat).r}
  <g opacity={feed}>
    <path d="M{TAP.throat - 40} {JAR.top}V{JAR.bottom - 10}Q{TAP.throat - 40} {JAR.bottom} {TAP.throat - 30} {JAR.bottom}H{TAP.throat + 30}Q{TAP.throat + 40} {JAR.bottom} {TAP.throat + 40} {JAR.bottom - 10}V{JAR.top}" fill="#f3f9ff" fill-opacity="0.6" stroke="#7f9bc2" stroke-width="5" stroke-linecap="round" />
    <path d="M{TAP.throat - 37} {level}V{JAR.bottom - 10}Q{TAP.throat - 37} {JAR.bottom - 3} {TAP.throat - 30} {JAR.bottom - 3}H{TAP.throat + 30}Q{TAP.throat + 37} {JAR.bottom - 3} {TAP.throat + 37} {JAR.bottom - 10}V{level}Z" fill="url(#{uid}-food)" />
    <ellipse cx={TAP.throat} cy={level} rx="37" ry="3.6" fill="#dcb0fa" />
    <rect x={TAP.throat - 6.5} y={mouth + 2} width="13" height={JAR.bottom - 12 - mouth} rx="4" fill="#fff" fill-opacity="0.75" stroke="#7f9bc2" stroke-width="1.2" />
    <rect x={TAP.throat - 3.6} y={lerp(JAR.bottom - 14, mouth, lift)} width="7.2" height={lift * (JAR.bottom - 14 - mouth)} fill="#a24be0" />
    {#each [0, 1, 2, 3, 4] as i (i)}
      <circle cx={TAP.throat + 1.4 * (i % 2 ? 1 : -1)} cy={lerp(JAR.bottom - 16, mouth, (((t * 1.1 + i / 5) % 1) + 1) % 1)} r="1.9" fill="#f1d9ff" opacity={lift} />
    {/each}
    <rect x={TAP.throat - 10} y={mouth + WALL - 4} width="20" height="8" rx="2.5" fill="url(#{uid}-steel)" stroke="#4f5f80" stroke-width="0.7" />
    {#each [-1, 1] as side (side)}<Push x={TAP.throat + side * 23} y={level - 2 + 1.6 * sway(t, 1.3)} length={26} turn={90} thick={8} />{/each}
    <Tag x={72} y={272} text="bitki besini" tone="#7a2fbd" lead={[TAP.throat - 34, 272]} />
    <Tag x={280} y={232} text="dış basınç iter" tone="#1d5fd6" lead={[TAP.throat + 31, level - 15]} />
    <Tag x={150} y={112} text="düşük basınç" tone="#1d5fd6" lead={[TAP.throat, base - 4]} />
  </g>
{/if}

<!-- 6: formülün parçaları resimde -->
<g opacity={swap([5], step, k)} stroke-width="2.4" stroke-linecap="round" fill="none">
  <path d="M62 80V{base - 8}" stroke="#ef7d14" /><circle cx="62" cy={base - 8} r="4" fill="#ef7d14" stroke="#fff" stroke-width="1.4" />
  <path d="M{dial.x} 80V{dial.y - dial.r + 1}" stroke="#2f7ff0" /><circle cx={dial.x} cy={dial.y - dial.r + 1} r="4" fill="#2f7ff0" stroke="#fff" stroke-width="1.4" />
</g>
<Terms x={200} y={14} opacity={swap([5], step, k)} signs={['=', '×']} terms={[
  { tex: 'Q', name: 'debi', color: '#ef7d14', width: 62 },
  { tex: 'Δp', root: true, name: 'basınç farkı', color: '#2f7ff0', width: 100 },
  { tex: 'sabit', name: 'ölçerin boyutları', color: '#5f7092', width: 116 },
]} />
