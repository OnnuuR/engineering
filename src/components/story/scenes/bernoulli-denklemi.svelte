<script lang="ts">
  import house from '../sprites/house-with-garden.webp?inline';
  import tree from '../sprites/evergreen-tree.webp?inline';
  import { during, lerp, loop, mix, ramp, type SceneProps, type Shape } from '../engine';
  import Equation from '../kit/Equation.svelte';
  import Gauge from '../kit/Gauge.svelte';
  import Pipe from '../kit/Pipe.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Stack from '../kit/Stack.svelte';
  import Tag from '../kit/Tag.svelte';

  /**
   * Eve su götüren boru: 1 düz boru, 2 daralma (hız), 3 suyu iten basınç farkı, 4 tepeye çıkan boru, 5 üç payın toplamı
   * sabit, 6 denklem. Göstergeler ve paylar aynı hesaptan çıkar: hız payı kesitin karesinin tersiyle, yükseklik payı
   * yükselmeyle büyür, gerisi basınçtır; toplam her yerde 1'dir.
   */
  let { step, t, k, s }: SceneProps = $props();

  const WIDE = 27;
  const HILL = 78;
  const throat = $derived(mix([WIDE, 13], step, k));
  const base = $derived(mix([205, 205, 205, 222, 236, 236], step, k));
  const rise = $derived(mix([0, 0, 0, HILL, 58, 58], step, k));
  const shape = $derived<Shape>((x) => ({
    y: base - rise * ramp(x, 246, 332),
    r: lerp(WIDE, throat, ramp(x, 128, 176) * (1 - ramp(x, 212, 256))),
  }));
  const speedShare = (x: number) => 0.03 * (WIDE / shape(x).r) ** 4;
  const heightShare = (x: number) => (0.36 * (base - shape(x).y)) / 58;
  const pressure = (x: number) => 1 - speedShare(x) - heightShare(x);

  const SPOTS = [66, 194, 350] as const;
  const stacks = $derived(during([4], step, k));
  const pushing = $derived(during([2], step, k));
  // 3. adım: aynı su parçası geniş yerden boğaza tekrar tekrar girer.
  const parcel = $derived(lerp(104, 170, loop(s, 3.2) ** 1.7));
</script>

<Sky {t} ground={158} clouds={during([0, 1, 2, 3, 5], step, k)} />
<Sprite src={tree} x={24} y={140} size={46} /><Sprite src={tree} x={128} y={147} size={30} /><Sprite src={tree} x={262} y={146} size={34} opacity={during([0, 1, 2], step, k)} />
<path d="M232 300C262 296 288 {262 - rise * 1.3} 336 {240 - rise * 1.3}S400 {244 - rise * 1.3} 420 {244 - rise * 1.3}V300Z" fill="#6cba58" opacity={during([3, 4, 5], step, k)} />
<Sprite src={house} x={352} y={lerp(128, 128 - rise, rise > 0 ? 1 : 0) + (rise > 0 ? 6 : 0)} size={74} opacity={during([0, 1, 2, 3], step, k)} />

<Pipe {shape} {t} flanges={[24, 122, 262, 340]} legs={[24, 122]} ground={278} />

{#if pushing > 0.01}
  {@const { y, r } = shape(parcel)}
  <g opacity={pushing}>
    <ellipse cx={parcel} cy={y} rx={9} ry={r * 0.96} fill="#fff" opacity="0.6" stroke="#fff" stroke-width="2" />
    <Push x={parcel - 10} {y} length={50} thick={16} />
    <Push x={parcel + 11} {y} length={21} turn={180} thick={8} />
  </g>
{/if}

{#each [[66, 1, 'hız'], [194, 3, ''], [330, 1, '']] as [x, fast, label] (x)}
  <Push x={Number(x) + 15 * (step === 0 ? 1 : lerp(1, Number(fast), step === 1 ? k : 1)) + 4} y={base + 52} length={34 * (step === 0 ? 1 : lerp(1, Number(fast), step === 1 ? k : 1))} tone="speed" thick={9} label={String(label)} opacity={during([0, 1], step, k)} />
{/each}

<Gauge x={66} y={base - 85} value={pressure(66) * 0.92} stem={26} opacity={during([2, 3], step, k)} />
<Gauge x={194} y={base - 72} value={pressure(194) * 0.92} stem={26} opacity={during([2, 3], step, k)} />
<Gauge x={296} y={base - rise * 0.62 - 86} value={pressure(350) * 0.92} stem={30} opacity={during([3], step, k)} />
<Tag x={130} y={28} text="basınç göstergesi" lead={[80, base - 104]} opacity={during([2], step, k)} />
<Tag x={66} y={base + 48} text="geniş" opacity={during([2, 3], step, k)} />
<Tag x={194} y={base + 48} text="dar" opacity={during([2, 3], step, k)} />
<Tag x={352} y={base - rise + 50} text="yüksek" opacity={during([3], step, k)} />

{#if stacks > 0.01}
  {#each SPOTS as x (x)}
    {@const v = speedShare(x) * 118}
    {@const h = heightShare(x) * 118}
    <path d="M{x} {shape(x).y - 30}V{154}" stroke="#1b2742" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round" opacity={stacks * 0.7} />
    <Stack {x} y={148} opacity={stacks} parts={[{ value: 118 - v - h, color: '#2f7ff0', label: 'basınç' }, { value: v, color: '#ef7d14', label: 'hız' }, { value: h, color: '#2f9e52', label: 'yükseklik' }]} />
  {/each}
  <path d="M20 26H388" stroke="#1b2742" stroke-width="2" stroke-dasharray="6 5" opacity={stacks} />
  <Tag x={130} y={14} text="toplam hep aynı" size={12.5} opacity={stacks} />
{/if}

<Equation x={200} y={62} opacity={during([5], step, k)} signs={['+', '+', '=']} end="hep aynı" parts={[
  { tex: 'p', name: 'basınç', color: '#2f7ff0', width: 62 },
  { tex: '½ρv²', name: 'hız payı', color: '#ef7d14', width: 72 },
  { tex: 'ρgz', name: 'yükseklik payı', color: '#2f9e52', width: 88 },
]} />
