<script lang="ts">
  import house from '../sprites/house-with-garden.webp?inline';
  import tree from '../sprites/evergreen-tree.webp?inline';
  import { CRITICAL_ANGLE, liftPerSpan, separationPoint, WEIGHT } from '@/lib/physics/stall';
  import { clamp, during, lerp, mix, ramp, sway, type SceneProps } from '../engine';
  import { airflow } from '../kit/airflow';
  import Airflow from '../kit/Airflow.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import SmallPlane from '../kit/SmallPlane.svelte';
  import Tag from '../kit/Tag.svelte';
  import Terms from '../kit/Terms.svelte';
  import Wing from '../kit/Wing.svelte';

  /**
   * Burnunu fazla kaldıran küçük uçak: 1 düz uçuş, 2 burun kalkar ve taşıma büyür, 3 hava kanadın üstünden kopar, 4 taşıma
   * ağırlığın altına düşer ve uçak alçalır, 5 hız artar ama hava kopuk kalır, 6 burun iner ve hava yeniden yapışır, 7 denklem;
   * her bloğun rengi uçaktaki karşılığınınkidir. Kopmanın yeri ve taşıma sayfanın modelinden okunur (`lib/physics/stall.ts`);
   * uçak burnunu kaldırdıkça yavaşlar, ilk ve son adımda taşıma ağırlığa eşittir.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();
  /** Giden önce solar, gelen sonra belirir: yazılar üst üste binmez. */
  const only = (...steps: number[]) => clamp(2 * during(steps, step, k) - 1);

  /** Adımın sonundaki hücum açısı [°] ve hız [m/s]; açının değiştiği süre [s] */
  const ANGLES = [6, 13, 18, 18, 18, 10, 10];
  const SPEEDS = [50, 44, 40, 36, 50, 44, 39.6];
  const TURNS = [[0, 1], [0.3, 3], [0.3, 2.4], [0, 1], [0, 1], [0.6, 2.8], [0, 1]] as const;
  const glide = (values: readonly number[], from: number, to: number) => lerp(values[Math.max(0, step - 1)]!, values[step]!, ramp(s, from, to));
  const angle = $derived.by(() => {
    const [from, to] = TURNS[step]!;
    return Math.round(glide(ANGLES, from, to) * 10) / 10;
  });
  const BEFORE = liftPerSpan(ANGLES[1]!, SPEEDS[1]!);
  const STALLED = liftPerSpan(ANGLES[3]!, SPEEDS[3]!);
  // 4. adımda ok, hava kopmadan önceki boyundan bugünküne iner; 6. adımda yeniden uzar.
  const lift = $derived(step === 3 ? lerp(BEFORE, STALLED, ramp(s, 0.9, 2.6)) : step === 5 ? lerp(STALLED, liftPerSpan(ANGLES[5]!, SPEEDS[5]!), ramp(s, 1.2, 3)) : liftPerSpan(angle, glide(SPEEDS, 0.3, 2)));
  const broken = $derived(ramp(angle, 15, 17));

  /** Uçak alçalırken yer yaklaşır; burun inince yeniden yükselir. */
  const sink = $derived([0, 0, 0, ramp(s, 1.8, 5.6), 1, 1 - ramp(s, 2, 5.2), 0][step]!);
  const size = $derived(mix([1, 1, 1, 1, 1, 1, 0.74], step, k));
  const x = $derived(mix([192, 200, 200, 200, 200, 200, 212], step, k));
  const y = $derived(mix([154, 162, 162, 150, 150, 156, 208], step, k) + 32 * sink + 1.2 * sway(t, 0.13) * broken + 2.5 * sway(t, 3.6) * (1 - broken));
  const land = $derived(mix([284, 284, 284, 284, 284, 284, 286], step, k) - 40 * sink);
  const chord = $derived(130 * size);
  const range = $derived({ from: -Math.ceil(((x + 30) / chord) * 5) / 5, to: Math.ceil(((440 - x) / chord) * 5) / 5 });
  const flow = $derived(airflow({ thick: 0.12, camber: 0 }, angle, separationPoint(angle), range));

  /** 5. adımda hava hızlanır; aldığı yol hızın toplamıdır. */
  const RUSH = [1.6, 3.6] as const;
  const GAIN = SPEEDS[4]! / SPEEDS[3]! - 1;
  const rush = $derived(step === 4 ? ramp(s, RUSH[0], RUSH[1]) : 0);
  const rushed = $derived.by(() => {
    if (step !== 4) return 0;
    const [span, u] = [RUSH[1] - RUSH[0], clamp((s - RUSH[0]) / (RUSH[1] - RUSH[0]))];
    return GAIN * (span * (u ** 3 - u ** 4 / 2) + Math.max(0, s - RUSH[1]));
  });

  /** 1000 N/m kaç birim; kuvvet okları pilotun yüzünü örtmesin diye biraz arkadadır */
  const SCALE = 0.074;
  const pull = $derived(x + 14);
  const [climbing, falling, faster, saved, formula] = $derived([only(1), only(3), only(4), only(5), only(6)]);
  const pulling = $derived(Math.max(climbing, falling, saved));
  const gauge = $derived(during([1, 2, 3, 4, 5], step, k));
  /** Hücum açısı, burnun önündeki yayda okunur: yeşil bölümde hava yapışık, kırmızıda kopuk */
  const R = $derived(mix([152, 152, 152, 152, 152, 152, 142], step, k));
  const onArc = (degrees: number, radius = R) => {
    const a = (degrees * Math.PI) / 180;
    return `${(x - radius * Math.cos(a)).toFixed(1)} ${(y - radius * Math.sin(a)).toFixed(1)}`;
  };
  const spot = (degrees: number, radius: number): [number, number] => onArc(degrees, radius).split(' ').map(Number) as [number, number];
  /** Kanatla birlikte dönen nokta: `u` veter boyunca (burun −0,25), `v` vetere dik ve aşağı [veter] */
  const turned = (u: number, v: number) => {
    const a = (angle * Math.PI) / 180;
    return `${(x + (u * Math.cos(a) - v * Math.sin(a)) * chord).toFixed(1)} ${(y + (u * Math.sin(a) + v * Math.cos(a)) * chord).toFixed(1)}`;
  };
  const span = $derived(`M${turned(-0.25, 0.26)}L${turned(0.75, 0.26)}M${turned(-0.25, 0.2)}L${turned(-0.25, 0.32)}M${turned(0.75, 0.2)}L${turned(0.75, 0.32)}`);
  /** Yerdekiler: ağaç ya da ev, yeri, büyüklüğü */
  const LANDMARKS = [['tree', 20, 1], ['house', 130, 1.5], ['tree', 210, 0.8], ['tree', 330, 1.1], ['house', 430, 1.3]] as const;
</script>

{#snippet dial(cx: number, cy: number, r: number, value: number)}
  {@const at = (degrees: number, radius: number) => `${(cx + radius * Math.sin((degrees * Math.PI) / 180)).toFixed(1)} ${(cy - radius * Math.cos((degrees * Math.PI) / 180)).toFixed(1)}`}
  {@const turn = -120 + 240 * value}
  <circle {cx} cy={cy + 3} r={r + 3} fill="#0b1b3a" opacity="0.2" />
  <circle {cx} {cy} r={r + 3} fill="#fff" /><circle {cx} {cy} {r} fill="#26324f" />
  <path d="M{at(-120, r * 0.76)}A{r * 0.76} {r * 0.76} 0 1 1 {at(120, r * 0.76)}" fill="none" stroke="#4a587c" stroke-width={r * 0.2} />
  <path d="M{at(-120, r * 0.76)}A{r * 0.76} {r * 0.76} 0 {turn > 60 ? 1 : 0} 1 {at(turn, r * 0.76)}" fill="none" stroke="#ef7d14" stroke-width={r * 0.2} />
  <path d="M{cx} {cy}L{at(turn, r * 0.72)}" stroke="#fff" stroke-width="3.5" stroke-linecap="round" /><circle {cx} {cy} r="5" fill="#fff" />
  <text x={cx} y={cy + r * 0.72} text-anchor="middle" font-size="13.5" font-weight="700" fill="#fff">hız</text>
{/snippet}

<Sky {t} ground={land} />
<defs>{#each [['tree', tree], ['house', house]] as const as [name, src] (name)}<image id="{uid}-{name}" href={src} x="-1" y="-1.84" width="2" height="2" />{/each}</defs>
{#each LANDMARKS as [name, start, scale] (start)}
  <use href="#{uid}-{name}" transform="translate({((start + (t + rushed) * 7) % 520) - 50} {land}) scale({lerp(8.5, 17, sink) * scale})" />
{/each}

<SmallPlane {x} {y} {size} turn={angle} {t} />
<Airflow {flow} {x} {y} {chord} run={0.75 * (t + rushed)} stretch={1 + GAIN * rush} />

{#if gauge > 0.01}
  <g opacity={gauge} fill="none">
    <path d="M{x} {y}L{onArc(0)}A{R} {R} 0 0 1 {onArc(angle)}Z" fill="#ffe48a" opacity="0.5" />
    <path d="M{x} {y}L{onArc(0, R + 16)}" stroke="#1b2742" stroke-width="1.8" stroke-dasharray="5 4" />
    <path d="M{onArc(-2)}A{R} {R} 0 0 1 {onArc(24)}" stroke="#fff" stroke-width="13" stroke-linecap="round" />
    <path d="M{onArc(-1)}A{R} {R} 0 0 1 {onArc(CRITICAL_ANGLE)}" stroke="#2f9e52" stroke-width="8" />
    <path d="M{onArc(CRITICAL_ANGLE)}A{R} {R} 0 0 1 {onArc(23)}" stroke="#d93a2b" stroke-width="8" />
    <path d="M{x} {y}L{onArc(angle, R + 16)}" stroke="#1b2742" stroke-width="3" stroke-linecap="round" />
  </g>
{/if}
{#if formula > 0.01}
  <g opacity={formula} fill="none" stroke-linecap="round">
    <path d="M{x} {y}L{onArc(0)}A{R} {R} 0 0 1 {onArc(angle)}Z" fill="#7a4fd0" fill-opacity="0.45" stroke="#7a4fd0" stroke-width="3" stroke-linejoin="round" />
    <path d={span} stroke="#fff" stroke-width="7" opacity="0.85" /><path d={span} stroke="#5b6b8c" stroke-width="3.4" />
  </g>
{/if}
<Wing {flow} {x} {y} {chord} />

<path d="M{pull - 7} {y - 12}V{y - 12 - BEFORE * SCALE + 16}h-8L{pull} {y - 12 - BEFORE * SCALE}l15 16h-8V{y - 12}" fill="#fff" fill-opacity="0.35" stroke="#1d5fd6" stroke-width="1.6" stroke-dasharray="4 4" opacity={falling * ramp(s, 0.9, 1.6)} />
<Push x={pull} y={y - 12 - lift * SCALE} length={lift * SCALE} turn={-90} thick={15} opacity={pulling} />
<Push x={pull} y={y + 14 + WEIGHT * SCALE} length={WEIGHT * SCALE} turn={90} thick={15} tone="height" opacity={Math.max(falling, saved)} />
<Tag x={pull + 52} y={y - 4 - lift * SCALE} text="taşıma" tone="#1d5fd6" opacity={pulling} />
<Tag x={pull + 56} y={y + 6 + WEIGHT * SCALE} text="ağırlık" tone="#2f7d45" opacity={Math.max(falling, saved)} />

<Tag x={300} y={234} text="kanat" lead={[x + 62 * size, y + 10]} opacity={only(0)} />
<Tag x={44} y={60} text="hava" lead={[56, y + (flow.over[4]!.find(([px]) => x + px * chord >= 56) ?? [0, 0])[1] * chord]} opacity={only(0)} />
<Tag x={62} y={62} text="hücum açısı" lead={spot(angle * 0.5, R - 16)} opacity={climbing} />
<Tag x={62} y={y - 92} text="sınır 15°" tone="#d93a2b" lead={spot(CRITICAL_ANGLE, R)} opacity={only(2, 4)} />
<Tag x={326} y={68} text="hava koptu" tone="#d93a2b" lead={[x + 92, y - 26]} opacity={only(2) * broken} />
<Tag x={338} y={y - 62} text="hava yapıştı" tone="#2f7d45" lead={[x + 62, y - 1]} opacity={saved * ramp(s, 2.4, 3)} />
{#if faster > 0.01}<g opacity={faster}>{@render dial(56, 242, 36, lerp(SPEEDS[3]!, SPEEDS[4]!, step === 4 ? rush : 1) / 60)}</g>{/if}
{#if formula > 0.01}
  <Push x={x + 10} y={y - 84} length={70} turn={-90} thick={14} opacity={formula} />
  <Push x={62} {y} length={48} tone="speed" thick={14} opacity={formula} />
{/if}

<Terms x={200} y={26} opacity={formula} signs={['=', '×', '×']} terms={[
  { tex: 'L′', name: 'taşıma', color: '#2f7ff0', width: 66 },
  { tex: 'c_l', name: 'açının payı', color: '#7a4fd0', width: 86 },
  { tex: '½ρV²', name: 'hızın payı', color: '#ef7d14', width: 84 },
  { tex: 'c', name: 'kanat eni', color: '#5b6b8c', width: 72 },
]} />
