<script lang="ts">
  import boat from '../sprites/motor-boat.webp?inline';
  import coral from '../sprites/coral.webp?inline';
  import fish from '../sprites/tropical-fish.webp?inline';
  import house from '../sprites/house-with-garden.webp?inline';
  import turtle from '../sprites/turtle.webp?inline';
  import { clamp, during, lerp, loop, mix, ramp, seaPath, sway, type SceneProps } from '../engine';
  import { cue } from '../kit/cue';
  import Diver from '../kit/Diver.svelte';
  import Gauge from '../kit/Gauge.svelte';
  import Measure from '../kit/Measure.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Tag from '../kit/Tag.svelte';
  import Terms from '../kit/Terms.svelte';

  /**
   * Denize dalan dalgıç: 1 yüzeyde gösterge sıfır, 2 indikçe ibre yükselir ve balon küçülür, 3 göstergenin üstündeki su
   * sütunu, 4 balonu her yönden iten su, 5 kıyıdaki dar kuyuda aynı derinlik, 6 formül. Her şey göstergenin çizildiği
   * derinlikten hesaplanır: ibre ve okların boyu derinlikle doğru orantılıdır, balonun ve kabarcıkların çapı mutlak basıncın
   * küp kökünün tersiyle küçülür.
   */
  let { step, t, k, s }: SceneProps = $props();

  const SEA = 70;
  /** Bir metrenin çizimdeki boyu */
  const M = 8.5;
  const DEEP = 20;
  /** Yüzeyde gösterge suyun hemen üstündedir. */
  const FLOAT = -1.7;
  const X = 196;
  const WELL = 470;
  const FACE = 24;

  // Derinlik: 2. adımda 10 metrede durarak iner; 3. ve 5. adımda bir kez yükselip geri döner, adım biterken hep diptedir.
  const trip = (at: number, up: number, down: number) => ramp(at, up, up + 1.6) - ramp(at, down, down + 1.9);
  const dive = (at: number): number => {
    if (step === 0) return FLOAT;
    if (step === 1) return lerp(FLOAT, 10, ramp(at, 0.6, 2.6)) + 10 * ramp(at, 3.2, 5.3);
    return DEEP - (step === 2 ? 11 * trip(at, 2.2, 4.1) : step === 4 ? 12 * trip(at, 1.6, 3.7) : 0);
  };
  const chest = $derived(SEA + M * dive(s) + 1.4 * sway(t, 3.4));
  const depth = $derived(Math.max(0, (chest - SEA) / M));
  const reading = $derived(depth / 25);
  /** Hava dolu bir şeyin çapı, yüzeydekine göre: hacim mutlak basınçla ters orantılı (p_atm = 101,3 kPa, metre başına 9,81 kPa) */
  const squeeze = (metres: number) => Math.cbrt(101.3 / (101.3 + 9.81 * Math.max(0, metres)));

  const line = $derived(mix([20, 20, 20, 56], step, k));
  const R = $derived(25 * squeeze(depth - (line + 24) / M));
  const taut = $derived(chest - 4 - line - R - 3);
  const ballY = $derived(Math.max(SEA - 0.8 * R, taut) - (step > 3 ? 90 * k * k : 0));
  const ballX = $derived(X + lerp(-62, -43, ramp(taut, SEA - 26, SEA + 30)) + 1.6 * sway(t, 3.7));
  const slack = $derived(clamp((ballY - taut) / 20));

  // Kamera: yüzeye yakın, bütün deniz, balona yakın, kıyıya kayış, uzaktan.
  const camera = $derived({ x: mix([186, 200, 200, 180, 362, 166], step, k), y: mix([92, 150, 150, 177, 135, 120], step, k), z: mix([1.28, 1, 1, 1.75, 0.95, 0.84], step, k) });
  const px = (x: number) => 200 + (x - camera.x) * camera.z;
  const py = (y: number) => 150 + (y - camera.y) * camera.z;

  const column = $derived(during([2, 4, 5], step, k));
  const ring = $derived(during([3], step, k));
  const coast = $derived(during([4], step, k));
  const floor = $derived(during([1, 2, 4, 5], step, k));
  const RING = Array.from({ length: 8 }, (_, i) => -90 + 45 * i);

  /** Kabarcık, ağızdan çıktığı andaki yerden yükselir: dalgıç inerken geride kalır. Yükseldikçe, balon gibi, büyür. */
  const bubbles = $derived(
    Array.from({ length: 16 }, (_, i) => {
      const age = loop(t, 5.2, Math.floor(i / 4) / 4 + (i % 4) * 0.026) * 5.2;
      const from = dive(s - age);
      const y = SEA + M * from - 24 - 36 * age;
      return { x: X + 9 + 9 * clamp(age) + 4 * Math.sin(age * 2.6 + i) + (i % 4) * 2.4, y, r: (2.2 + (i % 3)) * squeeze((y - SEA) / M), show: from > 3 && y > SEA + 4 ? clamp(age * 3) : 0 };
    }),
  );
  /** Balıklar, anlatılanın önünden geçmeyen yerlerde gidip gelir; kaplumbağa ilk adımda soldan gelir, sağda kalır. */
  const SWIM = [
    { src: fish, x: 350, y: 226, wide: 32, size: 34, period: 17, phase: 3.6, steps: [1, 2] },
    { src: fish, x: 86, y: 263, wide: 18, size: 23, period: 13, phase: 1.2, steps: [1, 2, 5] },
  ];
  const uid = $props.id();
</script>

<Sky {t} clouds={0} />
<defs>
  <radialGradient id="{uid}-sun"><stop stop-color="#fff6c9" /><stop offset="0.38" stop-color="#ffe27a" /><stop offset="0.42" stop-color="#ffe27a" stop-opacity="0.45" /><stop offset="1" stop-color="#ffe27a" stop-opacity="0" /></radialGradient>
  <linearGradient id="{uid}-sea" gradientUnits="userSpaceOnUse" x1="0" y1={SEA} x2="0" y2="300"><stop stop-color="#52cbf8" /><stop offset="0.35" stop-color="#2e97ef" /><stop offset="1" stop-color="#12489a" /></linearGradient>
  <linearGradient id="{uid}-ray" gradientUnits="userSpaceOnUse" x1="0" y1={SEA} x2="0" y2="270"><stop stop-color="#fff" stop-opacity="0.22" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
  <linearGradient id="{uid}-veil" gradientUnits="userSpaceOnUse" x1="0" y1={SEA} x2="0" y2="150"><stop stop-color="#2e97ef" stop-opacity="0.42" /><stop offset="1" stop-color="#2e97ef" stop-opacity="0" /></linearGradient>
  <linearGradient id="{uid}-sand" x2="0" y2="1"><stop stop-color="#ffe6a8" /><stop offset="1" stop-color="#d9a45e" /></linearGradient>
  <linearGradient id="{uid}-earth" x2="0" y2="1"><stop stop-color="#d79a62" /><stop offset="1" stop-color="#8a5432" /></linearGradient>
  <linearGradient id="{uid}-roof" x2="0" y2="1"><stop stop-color="#ff7a5c" /><stop offset="1" stop-color="#c9382a" /></linearGradient>
  <radialGradient id="{uid}-ball" cx="0.36" cy="0.3" r="0.85"><stop stop-color="#ff9b8c" /><stop offset="0.45" stop-color="#f3392f" /><stop offset="1" stop-color="#a3152f" /></radialGradient>
</defs>
<circle cx="338" cy="40" r="44" fill="url(#{uid}-sun)" opacity={during([0, 1, 2], step, k)} />
{#each [[3, 42, 38, 1], [2, 236, 26, 0.75], [4, 420, 52, 0.6]] as [speed, start, y, size], i (i)}
  <g transform="translate({((start! + t * speed! + 60) % 520) - 60} {y}) scale({size})" fill="#fff" opacity="0.94"><ellipse rx="26" ry="11" /><circle cx="-10" cy="-7" r="11" /><circle cx="7" cy="-10" r="14" /></g>
{/each}

<g transform="translate(200 150) scale({camera.z}) translate({-camera.x} {-camera.y})">
  <Sprite src={boat} x={72} y={SEA - 11 + sway(t, 3)} size={74} turn={1.6 * sway(t, 4.1)} opacity={during([0, 1, 2, 3], step, k)} />
  <path d={seaPath(-140, 420, SEA - 3, 400, t + 1.7, 2.6, 74)} fill="#8fdcfb" />
  <path d={seaPath(-140, 420, SEA, 400, t)} fill="url(#{uid}-sea)" />
  {#each [[-70, 26], [36, 18], [120, 34], [236, 20], [318, 30]] as [x, w], i (i)}
    {@const drift = 14 * sway(t, 9, i * 1.9)}
    <path d="M{x} {SEA + 2}H{x! + w!}L{x! + w! * 2.4 + 34 + drift} 270H{x! + 18 + drift}Z" fill="url(#{uid}-ray)" />
  {/each}

  <path d="M-140 292Q-60 280 20 288T190 288T330 284T430 292V420H-140Z" fill="url(#{uid}-sand)" />
  {#each [[118, 26, 0], [128, 36, 1], [139, 22, 2], [352, 34, 3], [362, 24, 4]] as [x, h, i] (i)}
    {@const lean = 6 * sway(t, 3.6, i)}
    <path d="M{x} 291C{x} {291 - h! * 0.5} {x! + lean} {291 - h! * 0.6} {x! + lean * 1.6} {291 - h!}" fill="none" stroke={i! % 2 ? '#3fae5a' : '#2f8f52'} stroke-width="5" stroke-linecap="round" opacity={1 - ring} />
  {/each}
  <Sprite src={coral} x={20} y={270} size={44} opacity={floor} /><Sprite src={coral} x={318} y={266} size={52} flip opacity={floor} />
  {#each SWIM as { src, x, y, wide, size, period, phase, steps }, i (i)}
    {@const at = sway(t, period, phase)}
    <Sprite {src} x={x + wide * at} y={y + 4 * sway(t, 4.4, phase)} {size} turn={3 * sway(t, 5, phase)} flip={sway(t, period, phase + Math.PI / 2) > 0} opacity={during(steps, step, k)} />
  {/each}

  <Sprite src={turtle} x={lerp(10, 352, ramp(t, -4, 9)) + 10 * sway(t, 19)} y={160 + 6 * sway(t, 7)} size={50} turn={4 * sway(t, 7, 1)} flip opacity={during([0, 1], step, k)} />

  <!-- Kıyı ve kuyu -->
  {#if coast > 0.01}
    <g opacity={coast}>
      <path d="M392 420C396 330 402 200 405 92Q406 60 424 58H760V420Z" fill="url(#{uid}-earth)" />
      {#each [[432, 128, 9], [520, 104, 12], [546, 190, 8], [424, 214, 11], [512, 262, 13], [580, 250, 10]] as [x, y, r], i (i)}<ellipse cx={x} cy={y} rx={r} ry={r! * 0.62} fill={i % 2 ? '#e7b483' : '#7c4a2c'} opacity="0.5" />{/each}
      <path d="M405 78Q405 52 426 52H760V64H430Q414 66 405 78Z" fill="#6cba58" /><path d="M412 58Q418 52 428 52H760V55H430Q418 55 412 58Z" fill="#b4e67f" />
      <Sprite src={house} x={541} y={28} size={58} />
      <path d="M{WELL - 30} 50V264Q{WELL - 30} 276 {WELL - 18} 276H{WELL + 18}Q{WELL + 30} 276 {WELL + 30} 264V50Z" fill="#5a3a24" stroke="#cfd6e4" stroke-width="5" />
      <path d="M{WELL - 27.5} {SEA + 0.8 * sway(t, 2.6)}H{WELL + 27.5}V262Q{WELL + 27.5} 273.5 {WELL + 16} 273.5H{WELL - 16}Q{WELL - 27.5} 273.5 {WELL - 27.5} 262Z" fill="url(#{uid}-sea)" stroke="#bfeaff" stroke-width="1" />
      <path d="M{WELL} 8V{chest - 20}" stroke="#f0d9a8" stroke-width="2.4" />
      <path d="M{WELL - 27} 40V4M{WELL + 27} 40V4" stroke="#8a5432" stroke-width="5" /><path d="M{WELL - 27} 9H{WELL + 27}" stroke="#a96a3f" stroke-width="5" />
      <path d="M{WELL - 38} 6L{WELL - 7} -15Q{WELL} -19 {WELL + 7} -15L{WELL + 38} 6Z" fill="url(#{uid}-roof)" stroke="#fff" stroke-width="1.4" stroke-linejoin="round" />
      <rect x={WELL - 33} y="33" width="66" height="21" rx="5" fill="#aeb9cd" /><path d="M{WELL - 33} 43.5H{WELL + 33}M{WELL - 14} 33V43.5M{WELL + 13} 33V43.5M{WELL} 43.5V54M{WELL - 23} 43.5V54M{WELL + 23} 43.5V54" stroke="#7d8aa6" stroke-width="1.6" /><rect x={WELL - 35} y="30" width="70" height="6" rx="3" fill="#dfe5f0" />
    </g>
  {/if}

  <!-- Derinlik ipi -->
  <g opacity={during([1, 2, 3], step, k)}>
    <path d="M46 62V290" stroke="#f0d9a8" stroke-width="2.6" />
    {#each [5, 10, 15, 20] as metres (metres)}<circle cx="46" cy={SEA + M * metres} r={metres % 10 ? 2.6 : 4.4} fill="#fff" />{/each}
  </g>
  <path d="M68 {chest}H{X - 44}" stroke="#fff" stroke-width="1.6" stroke-dasharray="3 5" stroke-linecap="round" opacity={0.75 * during([1], step, k) * ramp(depth, 0, 1.5)} />

  {#each [[X + 52, column], [WELL, coast]] as const as [x, shown] (x)}
    {@const top = chest - FACE}
    {#if shown > 0.01}
      <g opacity={shown}>
        <rect x={x - FACE} y={SEA} width={2 * FACE} height={Math.max(0, top - SEA)} fill="#b9ffc9" opacity="0.36" />
        {#each [5, 10, 15] as metres (metres)}{#if SEA + M * metres < top}<path d="M{x - FACE} {SEA + M * metres}h{2 * FACE}" stroke="#eafff0" stroke-width="1.4" opacity="0.7" />{/if}{/each}
        <path d="M{x - FACE} {top}V{SEA}M{x + FACE} {top}V{SEA}" stroke="#eafff0" stroke-width="2" stroke-dasharray="6 5" />
      </g>
    {/if}
  {/each}
  <Push x={X + 52} y={chest - FACE - 5 + 2 * sway(t, 1.5)} length={2.7 * depth} turn={90} tone="height" thick={15} opacity={during([2], step, k)} />

  {#each bubbles as bubble, i (i)}{#if bubble.show > 0}<circle cx={bubble.x} cy={bubble.y} r={bubble.r} fill="#fff" fill-opacity="0.35" stroke="#fff" stroke-width="0.9" opacity={bubble.show} />{/if}{/each}

  <g opacity={during([0, 1, 2, 3], step, k)}>
    <path d="M{X - 33} {chest - 4}Q{(X - 33 + ballX) / 2} {(chest + ballY + R) / 2 + 26 * slack} {ballX} {ballY + R + 2}" fill="none" stroke="#fff" stroke-width="1.5" />
    <path d="M{ballX - 3.6} {ballY + R + 4.4}L{ballX} {ballY + R - 1.5}L{ballX + 3.6} {ballY + R + 4.4}Z" fill="#b51c33" stroke="#b51c33" stroke-linejoin="round" />
    <circle cx={ballX} cy={ballY} r={R} fill="url(#{uid}-ball)" />
    <ellipse cx={ballX - R * 0.38} cy={ballY - R * 0.44} rx={R * 0.26} ry={R * 0.16} transform="rotate(-38 {ballX - R * 0.38} {ballY - R * 0.44})" fill="#fff" opacity="0.8" />
  </g>
  {#if ring > 0.01}
    <circle cx={ballX} cy={ballY} r="25" fill="none" stroke="#fff" stroke-width="1.4" stroke-dasharray="4 4" opacity={ring} />
    {#each RING as angle, i (angle)}
      {@const reach = 27.5 + 2 * (1 + sway(t, 1.5))}
      <Push x={ballX + reach * Math.cos((angle * Math.PI) / 180)} y={ballY + reach * Math.sin((angle * Math.PI) / 180)} length={21} turn={angle + 180} thick={7.5} opacity={ring * (step === 3 ? ramp(s, 0.7 + 0.25 * i, 1.1 + 0.25 * i) : 1)} />
    {/each}
  {/if}

  <Diver x={X} y={chest} {t}><Gauge x={52} y={0} r={FACE} value={reading} stem={0} /></Diver>
  <path d={seaPath(-140, 403, SEA, 150, t)} fill="url(#{uid}-veil)" opacity={1 - ramp(chest, SEA, SEA + 50)} />

  {#if coast > 0.01}
    <path d="M{X + 82} {chest}H{WELL - 27}" stroke="#fff" stroke-width="2.4" stroke-dasharray="7 6" stroke-linecap="round" opacity={coast} />
    <Gauge x={WELL} y={chest} r={FACE} value={reading} stem={0} opacity={coast} />
  {/if}
  <Measure x={X + 98} y0={SEA} y1={chest} opacity={during([5], step, k)} />
  <path d="M{X + 80} {chest}H{X + 110}M{X + 80} {SEA}H{X + 110}" stroke="#fff" stroke-width="1.8" stroke-dasharray="3 4" stroke-linecap="round" opacity={during([5], step, k)} />
</g>

{#each [10, 20] as metres (metres)}
  <Tag x={px(46)} y={py(SEA + M * metres)} text="{metres} m" opacity={cue([1, 2], step, k)} />
{/each}
<Tag x={px(X + 52) + 85} y={py(chest - FACE - 5 - 1.35 * depth)} text="suyun ağırlığı" size={12} tone="#2f9e52" opacity={cue([2], step, k)} />
<Tag x={302} y={196} text="basınç göstergesi" lead={[px(X + 60), py(chest + 20)]} opacity={cue([0], step, k)} />
<Tag x={76} y={240} text="yüzeydeki boyu" lead={[px(ballX - 25 * Math.sin(Math.PI / 8)), py(ballY + 25 * Math.cos(Math.PI / 8))]} opacity={cue([3], step, k)} />
<Tag x={px(X + 98) + 50} y={py(SEA + 90)} text="derinlik" tone="#2f9e52" opacity={cue([5], step, k)} />
<Tag x={(px(X + 82) + px(WELL - 27)) / 2} y={py(chest) - 17} text="aynı derinlik" opacity={cue([4], step, k)} />

<Terms x={200} y={18} opacity={cue([5], step, k)} signs={['=', '×', '×']} terms={[
  { tex: 'p_gösterge', name: 'okunan basınç', color: '#2f7ff0', width: 98 },
  { tex: 'ρ', name: 'yoğunluk', color: '#0f8fa8', width: 70 },
  { tex: 'g', name: 'yerçekimi', color: '#5b6b8c', width: 74 },
  { tex: 'h', name: 'derinlik', color: '#2f9e52', width: 66 },
]} />
