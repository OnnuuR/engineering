<script lang="ts">
  import car from '../sprites/automobile-256.webp?inline';
  import hand from '../sprites/leftwards-hand.webp?inline';
  import tree from '../sprites/deciduous-tree.webp?inline';
  import woman from '../sprites/woman-red-hair.webp?inline';
  import { clamp, during, ease, lerp, mix, ramp, sway, type SceneProps } from '../engine';
  import { airflow, type Point } from '../kit/airflow';
  import Airflow from '../kit/Airflow.svelte';
  import Gauge from '../kit/Gauge.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import SmallPlane from '../kit/SmallPlane.svelte';
  import Tag from '../kit/Tag.svelte';
  import Terms from '../kit/Terms.svelte';
  import Wing from '../kit/Wing.svelte';

  /**
   * Arabanın camından uzanan el uçağın kanadına dönüşür: 1 eğik eli hava yukarı iter, 2 kanat havayı aşağı çevirir, 3 etki ve
   * tepki, 4 üst ve alt yüzün basıncı, 5 kâğıt uçağın düz kanadı, 6 denklem; her bloğun rengi uçaktaki karşılığınınkidir. Hava
   * her adımda sayfanın akış modeliyle çizilir (`kit/airflow.ts`): basınç okları ve göstergeler yüzeydeki basınçtan, turuncu
   * oklar akan havanın yönünden çıkar.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();
  /** Giden önce solar, gelen sonra belirir: yazılar üst üste binmez. */
  const only = (...steps: number[]) => clamp(2 * during(steps, step, k) - 1);

  /** 1. adım: el önce düz durur, sonra önü kalkar; hava onu hemen ardından yükseltir. */
  const tilt = $derived(step === 0 ? ramp(s, 1.3, 2.7) : 1);
  const raised = $derived(step === 0 ? ramp(s, 1.7, 3.1) : 1);
  const angle = $derived(Math.round((step === 0 ? 16 * tilt : mix([16, 9], step, k)) * 10) / 10);
  const shape = $derived({ thick: Math.round(mix([0.05, 0.12, 0.12, 0.12, 0.012, 0.12], step, k) * 250) / 250, camber: Math.round(mix([0, 0.077, 0.077, 0.077, 0, 0.077], step, k) * 250) / 250 });
  const chord = $derived(mix([100, 130, 130, 206, 184, 98], step, k));
  const x = $derived(mix([130, 192, 192, 118, 140, 206], step, k));
  const y = $derived(mix([116, 146, 152, 152, 136, 204], step, k) + 24 * (1 - raised) + 2.4 * sway(t, 3.4));
  const range = $derived({ from: -Math.ceil(((x + 30) / chord) * 5) / 5, to: Math.ceil(((440 - x) / chord) * 5) / 5 });
  const flow = $derived(airflow(shape, angle, 1, range));
  const place = ([px, py]: Point): [number, number] => [x + px * chord, y + py * chord];
  /** Kanatla birlikte dönen nokta: `u` veter boyunca (burun −0,25), `v` vetere dik ve aşağı [veter] */
  const turned = (u: number, v: number): [number, number] => {
    const a = (angle * Math.PI) / 180;
    return [x + (u * Math.cos(a) - v * Math.sin(a)) * chord, y + (u * Math.sin(a) + v * Math.cos(a)) * chord];
  };
  const path = (points: readonly (readonly [number, number])[]) => `M${points.map(([u, v]) => turned(u, v).map((value) => value.toFixed(1)).join(' ')).join('L')}`;
  /** Akım çizgisi boyunca ok: iki ucu çizginin üstündedir. */
  const along = (line: readonly Point[], from: number, until: number) => {
    const [[ax, ay], [bx, by]] = [from, until].map((px) => place(line.find(([qx]) => qx >= px) ?? line.at(-1)!)) as [[number, number], [number, number]];
    return { x: bx, y: by, length: Math.hypot(bx - ax, by - ay), turn: (Math.atan2(by - ay, bx - ax) * 180) / Math.PI };
  };

  const riding = $derived(during([0], step, k));
  /** Kol çabuk solar; el, kanada dönüşürken biraz daha kalır. */
  const sleeve = $derived(step === 0 ? 1 : step === 1 ? clamp(1 - 4 * k) : 0);
  const paper = $derived(during([4], step, k));
  const [bending, forces, pressures, equal, formula] = $derived([only(1), only(2), only(3), only(4), only(5)]);

  /** Kamera yükselir: araba ve yol, uçağın altında küçücük kalır. */
  const far = $derived(step === 0 ? 0 : step === 1 ? ease(clamp(k)) : 1);
  const camera = $derived(`translate(${lerp(0, 24, far)} ${lerp(0, 228, far)}) scale(${lerp(1, 0.2, far)})`);
  const beat = $derived(0.88 + 0.12 * sway(t, 2.4));

  const SHARES = [0.08, 0.2, 0.32, 0.56, 0.68, 0.8, 0.92];
  const mean = (side: 'over' | 'under') => SHARES.reduce((sum, share) => sum + flow.skin(side, share).cp, 0) / SHARES.length;
  /** İki yol aynı anda, aynı uzunluğa çizilir. */
  const measured = $derived(step === 4 ? ramp(s, 1, 2.8) : 1);

  /** Dolaşım: kanadın çevresinde, havanın üstte ileri altta geri gittiği yönde dönen halka */
  const onRing = (degrees: number) => {
    const a = (degrees * Math.PI) / 180;
    return turned(0.25 + 0.68 * Math.cos(a), 0.4 * Math.sin(a));
  };
  const arc = (from: number, until: number) => `M${Array.from({ length: 19 }, (_, i) => onRing(lerp(from, until, i / 18)).map((value) => value.toFixed(1)).join(' ')).join('L')}`;
  const tip = (degrees: number) => {
    const [[ax, ay], [bx, by]] = [onRing(degrees - 6), onRing(degrees + 4)];
    return { x: bx, y: by, turn: (Math.atan2(by - ay, bx - ax) * 180) / Math.PI };
  };
</script>

<Sky {t} ground={mix([222, 272, 272, 330, 272, 272], step, k)} />

<defs>
  <image id="{uid}-tree" href={tree} x="-31" y="-31" width="62" height="62" />
  <clipPath id="{uid}-window"><path d="M237 193L255 150H299V193Z" /></clipPath>
  <g id="{uid}-car">
    <image href={car} x="176" y={53 + 0.8 * sway(t, 0.4)} width="235" height="235" />
    <g clip-path="url(#{uid}-window)"><image href={woman} x="256" y="150" width="41" height="41" /></g>
  </g>
  <clipPath id="{uid}-air"><rect width="400" height={mix([400, 271, 271, 400, 271, 271], step, k)} /></clipPath>
</defs>
{#if during([0, 1, 2, 4, 5], step, k) > 0.01}
  <g opacity={during([0, 1, 2, 4, 5], step, k)} transform={camera}>
    {#each [-600, -300, 40, 210, 380, 700, 1100, 1500, 1800] as start (start)}<use href="#{uid}-tree" x={start + ((t * 46) % 170)} y="196" />{/each}
    <rect x="-400" y="240" width="2600" height={lerp(60, 140, far)} fill="#59647f" /><rect x="-400" y="240" width="2600" height="4" fill="#98a3bd" />
    <path d="M{((t * 150) % 84) - 404} 276H2200" stroke="#fff" stroke-width="5" stroke-dasharray="46 38" opacity="0.9" />
    <use href="#{uid}-car" />
  </g>
{/if}
<SmallPlane {x} {y} size={chord / 130} turn={angle} {t} opacity={during([1, 2, 5], step, k)} />

{#if paper > 0.01}
  <g opacity={paper} stroke="#5f7096" stroke-width="1.4" stroke-linejoin="round">
    <defs><linearGradient id="{uid}-paper" x2="0" y2="1"><stop stop-color="#fff" /><stop offset="1" stop-color="#eaf0fb" /></linearGradient></defs>
    <path d="{path([[-0.25, 0], [0.75, 0], [0.64, 0.27]])}Z" transform="translate(2 5)" fill="#0b1b3a" stroke="none" opacity="0.16" />
    <path d="{path([[-0.25, 0], [0.75, 0], [0.84, -0.19]])}Z" fill="#dce5f6" />
    <path d="{path([[-0.25, 0], [0.75, 0], [0.64, 0.27]])}Z" fill="#a5b6da" />
    <path d="{path([[-0.25, 0], [0.75, 0], [0.89, 0.16]])}Z" fill="url(#{uid}-paper)" />
    {#each [0.22, 0.45, 0.68] as part (part)}
      <path d={path([[0.2, 0.063 * part], [0.75 + 0.14 * part, 0.16 * part]])} stroke="#7db4f2" /><path d={path([[0.2, -0.078 * part], [0.75 + 0.09 * part, -0.19 * part]])} stroke="#7db4f2" />
    {/each}
  </g>
{/if}

{#if pressures > 0.01}
  <defs>
    <radialGradient id="{uid}-high"><stop stop-color="#2f7ff0" stop-opacity="0.55" /><stop offset="1" stop-color="#2f7ff0" stop-opacity="0" /></radialGradient>
    <radialGradient id="{uid}-low"><stop stop-color="#fff" stop-opacity="0.75" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></radialGradient>
  </defs>
  <ellipse cx={x + 0.22 * chord} cy={y - 34} rx="130" ry="56" fill="url(#{uid}-low)" opacity={pressures} /><ellipse cx={x + 0.25 * chord} cy={y + 46} rx="140" ry="58" fill="url(#{uid}-high)" opacity={pressures} />
{/if}
<g clip-path="url(#{uid}-air)"><Airflow {flow} {x} {y} {chord} run={0.75 * t} opacity={mix([1, 1, 1, 0.75, 1, 1], step, k)} /></g>
<Wing {flow} {x} {y} {chord} opacity={(1 - riding) * (1 - paper)} />

{#if riding > 0.01}
  {@const wrist = turned(0.6, 0.02)}
  <use href="#{uid}-car" transform={camera} opacity={riding} />
  <g transform="translate({x} {y}) rotate({angle})" opacity={riding}><image href={hand} x={-0.36 * chord} y={-0.57 * chord} width={1.14 * chord} height={1.14 * chord} transform="scale(1 0.44)" /></g>
  <g opacity={sleeve} fill="none" stroke-linecap="round">
    {#each [[27, 0, '#4b3bd6'], [21, -2, '#8f5cff'], [5, -8, '#c3a6ff']] as const as [width, up, color] (width)}
      <path d="M282 {199 + up}C246 {195 + up} 236 {y + 34 + up} {wrist[0]} {wrist[1] + up}" stroke={color} stroke-width={width} />
    {/each}
  </g>
  <Push x={turned(0.2, 0)[0]} y={turned(0.2, 0.17)[1]} length={52 * raised} turn={-90} thick={17} opacity={sleeve} />
  <Tag x={turned(0.2, 0)[0] + 2} y={turned(0.2, 0)[1] + 84} text="hava iter" tone="#1d5fd6" opacity={sleeve * ramp(raised, 0.5, 1)} />
{/if}
{#if bending > 0.01}
  {#each [flow.over[4]!, flow.under[2]!] as line, i (i)}
    <Push {...along(line, -1.36, -0.96)} tone="speed" thick={13} opacity={bending} /><Push {...along(line, 1, 1.46)} tone="speed" thick={13} opacity={bending} />
  {/each}
  <Tag x={322} y={244} text="hava aşağı döner" tone="#c25e05" opacity={bending} />
{/if}
{#if forces > 0.01}
  <Push x={x + 14} y={y - 12 - 92 * beat} length={92 * beat} turn={-90} thick={17} opacity={forces} />
  <Push x={x + 14} y={y + 18 + 92 * beat} length={92 * beat} turn={90} thick={17} tone="speed" opacity={forces} />
  <Tag x={x + 104} y={54} text="hava kanadı iter" tone="#1d5fd6" opacity={forces} /><Tag x={x + 104} y={248} text="kanat havayı iter" tone="#c25e05" opacity={forces} />
{/if}
{#if pressures > 0.01}
  {@const [tap, low] = place(flow.skin('under', 0.44).at)}
  <g opacity={pressures}>
    {#each SHARES as share (share)}
      {#each ['over', 'under'] as const as side (side)}
        {@const { at, out, cp } = flow.skin(side, share)}
        {@const [px, py] = place(at)}
        <Push x={px + out[0] * 3} y={py + out[1] * 3} length={Math.max(9, 30 + 11 * cp)} turn={(Math.atan2(-out[1], -out[0]) * 180) / Math.PI} thick={8} />
      {/each}
    {/each}
    <Gauge x={tap} y={62} r={27} stem={place(flow.skin('over', 0.44).at)[1] - 88} value={0.5 + 0.3 * mean('over')} />
    <rect x={tap - 5} y={low} width="10" height={226 - low} fill="#9aa8c4" /><rect x={tap - 3} y={low} width="3" height={226 - low} fill="#e7edf8" />
    <Gauge x={tap} y={250} r={27} stem={0} value={0.5 + 0.3 * mean('under')} />
    <Tag x={tap + 92} y={62} text="düşük basınç" /><Tag x={tap + 96} y={250} text="yüksek basınç" />
  </g>
{/if}
{#if equal > 0.01}
  <g opacity={equal}>
    {#each [[-0.3, 'üst yol'], [0.38, 'alt yol']] as const as [v, text] (v)}
      {@const end = lerp(-0.25, 0.75, measured)}
      {@const d = `${path([[-0.25, v], [end, v]])}${path([[-0.25, v - 0.035], [-0.25, v + 0.035]])}${path([[end, v - 0.035], [end, v + 0.035]])}`}
      <path {d} stroke="#fff" stroke-width="6" stroke-linecap="round" opacity="0.8" /><path {d} stroke="#1b2742" stroke-width="2.6" stroke-linecap="round" />
      <Tag x={turned(0.25, v)[0]} y={turned(0.25, v)[1]} {text} />
    {/each}
    <Tag x={350} y={turned(0.75, 0)[1]} text="eşit" tone="#2f7d45" size={15} opacity={ramp(measured, 0.8, 1)} />
  </g>
{/if}
{#if formula > 0.01}
  <g opacity={formula}>
    {#each [['#fff', 9, 11], ['#7a4fd0', 4.5, 8]] as const as [color, width, head] (color)}
      <path d="{arc(198, 332)}{arc(18, 152)}" fill="none" stroke={color} stroke-width={width} stroke-linecap="round" />
      {#each [336, 156] as end (end)}{@const { x: tx, y: ty, turn } = tip(end)}<path d="M{head} 0L{-head * 0.7} {-head * 0.9}V{head * 0.9}Z" transform="translate({tx} {ty}) rotate({turn})" fill={color} stroke={color} stroke-width="2" stroke-linejoin="round" />{/each}
    {/each}
    <Push x={x + 10} y={y - 84} length={70} turn={-90} thick={14} /><Push x={84} y={y - 4} length={58} tone="speed" thick={14} />
  </g>
{/if}

<Terms x={200} y={26} opacity={formula} signs={['=', '×', '×']} terms={[
  { tex: 'L′', name: 'taşıma', color: '#2f7ff0', width: 72 },
  { tex: 'ρ', name: 'yoğunluk', color: '#5b6b8c', width: 78 },
  { tex: 'V_∞', name: 'hız', color: '#ef7d14', width: 66 },
  { tex: 'Γ', name: 'dolaşım', color: '#7a4fd0', width: 76 },
]} />
