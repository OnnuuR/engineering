<script lang="ts">
  import bear from '../sprites/teddy-bear.webp?inline';
  import plant from '../sprites/potted-plant.webp?inline';
  import stethoscope from '../sprites/stethoscope.webp?inline';
  import teapot from '../sprites/teapot.webp?inline';
  import { clamp, during, lerp, loop, mix, ramp, sway, type SceneProps } from '../engine';
  import { cue } from '../kit/cue';
  import Measure from '../kit/Measure.svelte';
  import Push from '../kit/Push.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Tag from '../kit/Tag.svelte';
  import Terms from '../kit/Terms.svelte';
  import UTube from '../kit/UTube.svelte';

  /**
   * Masadaki U boru: 1 iki ucu açık, su aynı düzeyde, 2 sol uca bağlanan balon suyu iter, 3 fazladan su balonu dengeler,
   * 4 ayıcık balona oturunca fark iki katına çıkar, 5 aynı basınç cıvada 13,6 kat kısa sütun açar, 6 formül. Balonun
   * gösterge basıncı (1 kPa, sıkışınca 2 kPa) tek kaynaktır: bütün yüzeyler h = p / (ρ g) ile ondan hesaplanır.
   */
  let { step, t, k, s }: SceneProps = $props();

  const TABLE = 262;
  /** Bir santimetrenin çizimdeki boyu */
  const CM = 5;
  const [A, B] = [244, 318];
  const [C, D] = [406, 458];
  const REST = 152;
  const REST_HG = 176;
  const heightCm = (kPa: number, density: number) => (kPa * 1e5) / (density * 9.81);
  /** Yerine oturan suyun küçük salınımı */
  const settle = (from: number) => (s > from ? Math.exp(-1.5 * (s - from)) * Math.sin(5.6 * (s - from)) : 0);

  // Ayıcık: 4. adımda pencereden balona atlar, sonra bir kez zıplar; 5. adımda bir kez daha zıplar.
  const HOP = $derived(step === 3 ? 4.2 : step === 4 ? 2.8 : 1e9);
  /** Zıplarken balona binmediği süre: `off` saniyede kalkar, inince `on` saniyede yerine oturur. */
  const lifted = (off: number, on: number) => ramp(s, HOP, HOP + off) - ramp(s, HOP + 0.9, HOP + 0.9 + on);
  const seat = $derived(step < 3 ? 0 : (step === 3 ? ramp(s, 1.35, 1.6) : 1) - lifted(0.15, 0.2));
  /** Balonun gösterge basıncı [kPa]: etikette bundan çıkan yükseklik okunur. Yerine oturan suyun salınımı yalnızca yüzeyleri oynatır. */
  const steady = $derived(step === 0 ? 0 : step === 1 ? ramp(s, 1.2, 3) : step === 2 ? 1 : (step === 3 ? 1 + ramp(s, 1.35, 2.5) : 2) - lifted(0.7, 1.1));
  const kPa = $derived(steady + 0.09 * (step === 1 ? settle(2.7) : step === 3 ? settle(2.3) + settle(6) : step === 4 ? settle(4.6) : 0));
  const water = $derived(heightCm(kPa, 1000));
  const mercury = $derived(heightCm(kPa, 13600));

  // 1. adımda demlikten renkli su dökülür: iki kol birlikte dolar.
  const pour = $derived(step === 0 ? ramp(s, 0.7, 0.9) - ramp(s, 2.7, 2.9) : 0);
  const filled = $derived(step === 0 ? clamp((s - 0.8) / 2) : 1);
  const tilt = $derived(step === 0 ? 3.5 * pour + 3.5 * settle(2.8) : 0);
  const base = $derived(REST + 36 * (1 - filled));
  const left = $derived(base - tilt + (water * CM) / 2);
  const right = $derived(base + tilt - (water * CM) / 2);
  const away = $derived(step === 0 ? ramp(s, 2.9, 4.2) : 1);

  // Balon ve hortum
  const attach = $derived(step === 0 ? 0 : step === 1 ? ramp(s, 0, 1.2) : 1);
  const BX = 88;
  const rx = $derived(38 * (1 + 0.14 * seat));
  const ry = $derived(36 * (1 - 0.26 * seat));
  const by = $derived(TABLE - ry);
  type Point = readonly [number, number];
  const bend = ([p, q, r, e]: readonly [Point, Point, Point, Point], u: number): Point => {
    const at = (i: 0 | 1) => (1 - u) ** 3 * p[i] + 3 * (1 - u) ** 2 * u * q[i] + 3 * (1 - u) * u * u * r[i] + u ** 3 * e[i];
    return [at(0), at(1)];
  };
  const hose = $derived<[Point, Point, Point, Point][]>([
    [[BX + rx + 12, by], [BX + rx + 66, by], [160, 30], [212, 28]],
    [[212, 28], [236, 27], [A, 40], [A, 62]],
  ]);
  const branch: [Point, Point, Point, Point] = [[212, 28], [262, 20], [C, 8], [C, 62]];
  const curve = ([p, q, r, e]: readonly [Point, Point, Point, Point]) => `M${p}C${q} ${r} ${e}`;

  const camera = $derived({ x: mix([200, 200, 281, 200, 268.5, 216], step, k), y: mix([150, 150, 162, 150, 150, 104], step, k), z: mix([1, 1, 1.5, 1, 0.87, 0.74], step, k) });
  const px = (x: number) => 200 + (x - camera.x) * camera.z;
  const py = (y: number) => 150 + (y - camera.y) * camera.z;

  const balance = $derived(during([2], step, k));
  const second = $derived(during([4], step, k));
  const measured = $derived(during([2, 3, 4, 5], step, k));
  const bearX = $derived(step < 3 ? 72 : step === 3 ? lerp(72, BX, clamp(s - 0.4)) : BX);
  const bearY = $derived.by(() => {
    const seated = TABLE - 2 * ry - 24;
    if (step < 3) return 79;
    if (step === 3 && s < 1.4) { const v = clamp(s - 0.4); return lerp(79, TABLE - 72 - 24, v * v) - 22 * 4 * v * (1 - v); }
    const v = clamp((s - HOP) / 0.95);
    return seated - 34 * 4 * v * (1 - v);
  });
  /** Etikette okunan fark */
  const read = (density: number, digits: number) => `${heightCm(steady, density).toFixed(digits).replace('.', ',')} cm`;
  const uid = $props.id();
</script>

<defs>
  <linearGradient id="{uid}-wall" x2="0" y2="1"><stop stop-color="#fff4e2" /><stop offset="1" stop-color="#fbd9b0" /></linearGradient>
  <linearGradient id="{uid}-sky" x2="0" y2="1"><stop stop-color="#7cc8fb" /><stop offset="1" stop-color="#e2f4ff" /></linearGradient>
  <linearGradient id="{uid}-wood" x2="0" y2="1"><stop stop-color="#e3a566" /><stop offset="1" stop-color="#b06c37" /></linearGradient>
  <linearGradient id="{uid}-beam" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="0.55" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
  <linearGradient id="{uid}-board" x2="0" y2="1"><stop stop-color="#fff" /><stop offset="1" stop-color="#e9f0fa" /></linearGradient>
  <radialGradient id="{uid}-ball" cx="0.36" cy="0.28" r="0.85"><stop stop-color="#ff9b8c" /><stop offset="0.45" stop-color="#f3392f" /><stop offset="1" stop-color="#a3152f" /></radialGradient>
  <clipPath id="{uid}-pane"><rect x="30" y="22" width="116" height="88" rx="4" /></clipPath>
</defs>

{#snippet board(x0: number, x1: number)}
  <rect x={x0 + 3} y="50" width={x1 - x0} height="212" rx="12" fill="#7a4a24" opacity="0.18" />
  <rect x={x0} y="46" width={x1 - x0} height="214" rx="12" fill="url(#{uid}-board)" stroke="#d3deee" stroke-width="1.5" />
{/snippet}

{#snippet foot(x0: number, x1: number)}
  <rect x={x0 - 8} y="253" width={x1 - x0 + 16} height="11" rx="5" fill="#9a5a2c" /><rect x={x0 - 5} y="254.5" width={x1 - x0 + 10} height="3" rx="1.5" fill="#e3a566" opacity="0.8" />
{/snippet}

{#snippet stopper(x: number)}
  <rect x={x - 14} y="56" width="28" height="15" rx="4.5" fill="#3a4766" /><rect x={x - 11} y="58" width="22" height="3.4" rx="1.7" fill="#fff" opacity="0.35" />
{/snippet}

{#snippet tubing(path: string)}
  <path d={path} stroke="#7d92b8" stroke-width="12" /><path d={path} stroke="#dbe7f6" stroke-width="9" /><path d={path} stroke="#fff" stroke-width="2.6" opacity="0.9" transform="translate(-1.6 -1.8)" />
{/snippet}

<g transform="translate(200 150) scale({camera.z}) translate({-camera.x} {-camera.y})">
  <rect x="-120" y="-120" width="760" height="400" fill="url(#{uid}-wall)" />
  <!-- Pencere -->
  <rect x="22" y="14" width="132" height="104" rx="9" fill="#fff" /><rect x="30" y="22" width="116" height="88" rx="4" fill="url(#{uid}-sky)" />
  <g clip-path="url(#{uid}-pane)">
    <g transform="translate({30 + ((40 + t * 2.4) % 170) - 25} 44)" fill="#fff"><ellipse rx="19" ry="8" /><circle cx="-7" cy="-5" r="8" /><circle cx="5" cy="-7" r="10" /></g>
    <path d="M20 104Q58 80 92 96T160 88V120H20Z" fill="#7cc765" />
  </g>
  <path d="M88 22V110M30 60H146" stroke="#fff" stroke-width="5" /><rect x="14" y="110" width="148" height="10" rx="4" fill="#fff" /><rect x="14" y="116" width="148" height="4" rx="2" fill="#d9c3a6" />
  <path d="M30 120H146L262 262H92Z" fill="url(#{uid}-beam)" opacity="0.5" />

  <!-- Masa -->
  <rect x="-120" y={TABLE - 1} width="760" height="150" fill="url(#{uid}-wood)" /><rect x="-120" y={TABLE - 1} width="760" height="6" fill="#f6cd97" />
  <path d="M-60 281H120M170 291H330M380 279H560" stroke="#8f5527" stroke-width="1.6" stroke-linecap="round" opacity="0.4" />

  <Sprite src={plant} x={373} y={TABLE - 29} size={62} turn={1.5 * sway(t, 5)} opacity={1 - second} />

  {@render board(214, 348)}
  <!-- Cetvel -->
  <rect x="268" y="82" width="26" height="140" rx="4" fill="#ffe08a" stroke="#d9a62e" stroke-width="1.2" />
  <path d={Array.from({ length: 26 }, (_, i) => `M268 ${89 + i * CM}h${i % 5 ? 5 : 10}`).join('')} stroke="#8a6414" stroke-width="1.2" />
  <UTube x0={A} x1={B} top={70} bend={208} {left} {right} />
  {@render foot(214, 348)}

  {#if second > 0.01}
    <g opacity={second}>
      {@render board(380, 484)}
      <UTube x0={C} x1={D} top={70} bend={219} left={REST_HG + (mercury * CM) / 2} right={REST_HG - (mercury * CM) / 2} liquid="mercury" />
      {@render foot(380, 484)}
      <path d="M{C - 16} {REST_HG + (mercury * CM) / 2}H{D + 16}M{C + 14} {REST_HG - (mercury * CM) / 2}H{D + 16}" stroke="#1b2742" stroke-width="1.4" stroke-dasharray="3 3" />
    </g>
  {/if}

  <!-- Demlik ve dökülen su -->
  {#if step === 0 || k < 1}
    {@const shown = step === 0 ? 1 : 1 - ramp(k, 0, 0.4)}
    {#if pour > 0.02}<path d="M{A + 1} 57V{left}" stroke="#2e97ef" stroke-width={4.5 * pour} stroke-linecap="round" /><path d="M{A} 58V{left}" stroke="#a9dcff" stroke-width={1.4 * pour} stroke-linecap="round" />{/if}
    <Sprite src={teapot} x={lerp(273, 92, away)} y={lerp(50, TABLE - 27, away * away) - 42 * away * (1 - away)} size={62} turn={-12 * (1 - away) - 27 * ramp(s, 0.3, 0.7) * (1 - ramp(s, 2.6, 3.1)) * (step === 0 ? 1 : 0)} opacity={shown} />
  {/if}

  <!-- Balon ve hortum -->
  {#if attach > 0}
    <g transform="translate({-190 * (1 - attach)} 0)" opacity={clamp(attach * 3)}>
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        {#if second > 0.01}<g opacity={second}>{@render tubing(curve(branch))}</g>{/if}
        {@render tubing(hose.map(curve).join(''))}
      </g>
      {#each Array.from({ length: 10 }, (_, i) => 2 * loop(0.11 * water + 0.012 * sway(t, 2.2, i), 1, i / 10)) as u, i (i)}
        {@const [x, y] = bend(hose[u < 1 ? 0 : 1]!, u % 1)}
        <circle cx={x} cy={y} r="2.5" fill="#2f7ff0" opacity="0.75" />
      {/each}
      {@render stopper(A)}
      {#if second > 0.01}<g opacity={second}>{@render stopper(C)}</g>{/if}
      <ellipse cx={BX} cy={TABLE + 1} rx={rx * 0.8} ry="4" fill="#5a3010" opacity="0.28" />
      <path d="M{BX + rx - 7} {by - 11}Q{BX + rx + 2} {by - 5} {BX + rx + 11} {by - 5.5}V{by + 5.5}Q{BX + rx + 2} {by + 5} {BX + rx - 7} {by + 11}Z" fill="#c0202f" />
      <ellipse cx={BX} cy={by} {rx} {ry} fill="url(#{uid}-ball)" />
      <ellipse cx={BX - rx * 0.42} cy={by - ry * 0.46} rx={rx * 0.22} ry={ry * 0.13} transform="rotate(-32 {BX - rx * 0.42} {by - ry * 0.46})" fill="#fff" opacity="0.8" />
      <rect x={BX + rx + 7} y={by - 7.5} width="6" height="15" rx="2.4" fill="#3a4766" />
    </g>
  {/if}
  <Sprite src={bear} x={bearX} y={bearY} size={64} turn={2 * sway(t, 4.6)} />
  <Sprite src={stethoscope} x={bearX + 7} y={bearY + 13} size={32} turn={2 * sway(t, 4.6)} opacity={second} />

  <!-- Denge: çizginin üstünde kalan su, balonun fazladan itmesi -->
  <g opacity={measured}>
    <path d="M{A - 22} {left}H{B + 22}" stroke="#1b2742" stroke-width="1.6" stroke-dasharray="4 4" stroke-linecap="round" /><path d="M282 {right}H{B - 11}" stroke="#1b2742" stroke-width="1.6" stroke-dasharray="4 4" stroke-linecap="round" />
  </g>
  <Push x={A} y={left - 2 + 1.5 * sway(t, 1.6)} length={36 * steady} turn={90} thick={9} opacity={during([1, 2], step, k)} />
  {#if balance > 0.01}
    <rect x={B - 11} y={right} width="22" height={left - right} fill="#b9ffc9" opacity={0.6 * balance} />
    <Push x={B} y={left - 2 + 1.5 * sway(t, 1.6)} length={36} turn={90} thick={9} tone="height" opacity={balance} />
  {/if}
  <Measure x={281} y0={right} y1={left} opacity={measured} />
</g>

<g opacity={step === 0 ? ramp(s, 3.7, 4.2) : 1 - ramp(k, 0, 0.5)}>
  {#if step < 2}<path d="M{A - 26} {REST}H{B + 26}" stroke="#1b2742" stroke-width="1.8" stroke-dasharray="4 4" stroke-linecap="round" /><Tag x={164} y={REST} text="aynı düzey" />{/if}
</g>
<Tag x={62} y={py(left - 22)} text="balonun itmesi" size={12} tone="#1d5fd6" opacity={cue([2], step, k)} />
<Tag x={340} y={py((left + right) / 2)} text="suyun ağırlığı" size={12} tone="#2f9e52" opacity={cue([2], step, k)} />
<Tag x={px(281)} y={py((left + right) / 2)} text={read(1000, 0)} size={12} tone="#2f9e52" opacity={cue([2, 3, 5], step, k)} />
<Tag x={px(281)} y={py(281)} text="su: {read(1000, 0)}" opacity={cue([4], step, k)} />
<Tag x={px(432)} y={py(281)} text="cıva: {read(13600, 1)}" opacity={cue([4], step, k)} />

<Terms x={200} y={16} opacity={cue([5], step, k)} signs={['=', '×', '×']} terms={[
  { tex: 'Δp', name: 'basınç farkı', color: '#2f7ff0', width: 88 },
  { tex: 'ρ_m', name: 'yoğunluk', color: '#0f8fa8', width: 70 },
  { tex: 'g', name: 'yerçekimi', color: '#5b6b8c', width: 74 },
  { tex: 'h', name: 'yükseklik', color: '#2f9e52', width: 72 },
]} />
