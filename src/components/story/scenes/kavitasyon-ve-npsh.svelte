<script lang="ts">
  import check from '../sprites/check-mark-button.webp?inline';
  import house from '../sprites/house-with-garden.webp?inline';
  import ice from '../sprites/ice.webp?inline';
  import { symbolParts } from '@/lib/symbols';
  import { clamp, during, lerp, mix, seaPath, sway, type SceneProps } from '../engine';
  import BubbleStrike from '../kit/BubbleStrike.svelte';
  import Gauge from '../kit/Gauge.svelte';
  import Kettle from '../kit/Kettle.svelte';
  import Measure from '../kit/Measure.svelte';
  import PumpWheel from '../kit/PumpWheel.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Tag from '../kit/Tag.svelte';
  import Terms from '../kit/Terms.svelte';
  import { pace, swap } from '../kit/timing';

  /**
   * Dağın eteğindeki sudan eve su alan pompa: 1 kıyıda ve dağın tepesinde kaynayan çaydanlık, 2 girişindeki basıncı düşüren
   * pompa ve suyu iten hava, 3 çok yükselen pompanın çarkında doğan kabarcıklar, 4 basınç artınca çöken kabarcığın oyduğu
   * metal, 5 alçak pompa, geniş ve kısa boru, serin su, 6 formül. Sayılar sayfanın modelindendir: 20 °C'lik su, girişte
   * 10,33 m − z − h_L kalan basınç yükü; pompanın istediği 3 m sağlanmayınca (z = 8 m) kabarcık başlar. Dağın tepesi 5137 m:
   * hava basıncı kıyıdakinin 0,52 katı, kaynama noktası 83 °C.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();

  /** Su yüzeyinin çizimdeki yeri ve ölçek [birim/m] */
  const SEA = 240;
  const METER = 21.5;
  const PUMP = { x: 284, r: 27 } as const;
  /** Hava basıncının su sütunu karşılığı [m] */
  const AIR = 10.33;
  /** Çark gözünde kaynama, girişte bu kadar yük kalınca başlar: istenen 3 m ile 20 °C'lik suyun buhar basıncı [m] */
  const DANGER = 3.24;

  const z = $derived(mix([4, 4, 8, 8, 1.4, 3], step, k));
  const loss = $derived(mix([1, 1, 1, 1, 0.2, 1], step, k));
  const y = $derived(SEA - METER * z);
  /** Emme borusunun yarıçapı ve içindeki suyun hızı: aynı su geniş boruda yavaş akar */
  const BORE = [7, 7, 7, 7, 11.5, 7];
  const bore = $derived(mix(BORE, step, k));
  const running = $derived(pace(BORE.map((r) => 36 * (7 / r) ** 2), step, t, s));
  const dip = $derived(mix([112, 112, 112, 112, 170, 112], step, k));
  const site = $derived(swap([1, 2, 3, 4, 5], step, k));
  const shore = $derived(swap([0], step, k));

  /** Gösterge: girişte kalan basınç, hava basıncına göre. İkinci adımda pompa çalışınca düşer. */
  const FULL = 0.92;
  const left = $derived((AIR - z - loss) / AIR);
  const reading = $derived(FULL * (step === 1 ? lerp(1, left, clamp((s - 0.5) / 0.6) ** 0.7) : left));
  const dial = $derived({ x: (dip + PUMP.x) / 2 - 8, y: y - bore - 34, r: 22 });
  const red = $derived.by(() => {
    const point = (share: number) => {
      const angle = ((-125 + 250 * share - 90) * Math.PI) / 180;
      return `${(dial.x + dial.r * 0.7 * Math.cos(angle)).toFixed(1)} ${(dial.y + dial.r * 0.7 * Math.sin(angle)).toFixed(1)}`;
    };
    return `M${point(0)}A${dial.r * 0.7} ${dial.r * 0.7} 0 0 1 ${point((FULL * DANGER) / AIR)}`;
  });

  const suction = (shift: number) => {
    const bend = 13;
    return `M${dip + shift} ${SEA + 38}V${y + bend + shift}Q${dip + shift} ${y + shift} ${dip + bend + shift} ${y + shift}H${PUMP.x - 3}`;
  };
  const outlet = $derived.by(() => {
    const from = y - PUMP.r * 0.79;
    const bend = clamp(178 - from, 0, 12);
    return bend > 1 ? `M${PUMP.x + 20} ${from}H${346 - bend}Q346 ${from} 346 ${from + bend}V180` : `M${PUMP.x + 20} ${from}H346`;
  });
  /** Borudaki suyun üç şeridi: yeri (yarıçapın kesri) ve çizgilerinin düzeni */
  const LANES = [[-0.5, '8 17'], [0.05, '6 13'], [0.55, '9 20']] as const;

  // Büyüteç: pompanın içi, sonra çarkın bir noktası
  const inside = $derived(swap([2, 3, 4], step, k));
  const lens = $derived({
    x: mix([PUMP.x, PUMP.x, 300, 94, 336, PUMP.x], step, k),
    y: mix([154, 154, 192, 156, 72, 175], step, k),
    r: mix([14, 14, 84, 80, 50, 14], step, k),
  });
  const dark = $derived(during([3], step, k));
  const spot = $derived({ x: lens.x + lens.r * 0.56, y: lens.y - lens.r * 0.16, r: 10 });
  const close = $derived({ x: lerp(spot.x, 291, dark), y: lerp(spot.y, 150, dark), r: lerp(8, 99, dark) });

  /** İki daireyi saran dış teğetler: büyütecin gösterdiği yer */
  const beam = (a: { x: number; y: number; r: number }, b: { x: number; y: number; r: number }) => {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const turn = Math.atan2(dy, dx);
    const open = Math.acos(clamp((a.r - b.r) / Math.max(1, Math.hypot(dx, dy)), -1, 1));
    const on = (c: { x: number; y: number; r: number }, side: number) => `${(c.x + c.r * Math.cos(turn + side * open)).toFixed(1)} ${(c.y + c.r * Math.sin(turn + side * open)).toFixed(1)}`;
    return { fill: `M${on(a, 1)}L${on(b, 1)}L${on(b, -1)}L${on(a, -1)}Z`, lines: `M${on(a, 1)}L${on(b, 1)}M${on(a, -1)}L${on(b, -1)}` };
  };
  const light = $derived(beam({ x: PUMP.x, y, r: PUMP.r }, lens));
</script>

{#snippet badge(text: string, bx: number, by: number, color: string)}
  {@const wide = symbolParts(text).reduce((sum, part, i) => sum + [...part].length * (i % 2 ? 6.2 : 10), 0) + 15}
  <rect x={bx - wide / 2} y={by - 11} width={wide} height="22" rx="11" fill={color} stroke="#fff" stroke-width="2" />
  <text x={bx} y={by + 5} text-anchor="middle" font-size="15" font-weight="700" fill="#fff">{#each symbolParts(text) as part, i}<tspan dy={i ? (i % 2 ? 3.5 : -3.5) : undefined} font-size={i % 2 ? 11 : undefined}>{part}</tspan>{/each}</text>
{/snippet}

{#snippet done(text: string, cx: number, cy: number)}
  {@const wide = [...text].length * 7.4 + 42}
  <rect x={cx - wide / 2} y={cy - 13} width={wide} height="26" rx="13" fill="#fff" opacity="0.96" />
  <Sprite src={check} x={cx - wide / 2 + 15} y={cy} size={19} />
  <text x={cx + 10} y={cy + 4.8} text-anchor="middle" font-size="13.5" font-weight="700" fill="#1b2742">{text}</text>
{/snippet}

{#snippet ring(cx: number, cy: number, r: number)}
  <circle {cx} {cy} {r} fill="none" stroke="#26324f" stroke-width="6" /><circle {cx} {cy} r={r + 1} fill="none" stroke="#8c9cc0" stroke-width="1.6" />
  <path d="M{cx - r * 0.8} {cy - r * 0.42}A{r * 0.9} {r * 0.9} 0 0 1 {cx - r * 0.34} {cy - r * 0.83}" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity="0.6" />
{/snippet}

<defs>
  <linearGradient id="{uid}-rock" x2="1" y2="0.4"><stop stop-color="#c4b3c4" /><stop offset="0.5" stop-color="#9d90ad" /><stop offset="1" stop-color="#7a7399" /></linearGradient>
  <linearGradient id="{uid}-far" x2="0" y2="1"><stop stop-color="#a9b6d6" /><stop offset="1" stop-color="#c4d3ea" /></linearGradient>
  <linearGradient id="{uid}-snow" x2="1" y2="0"><stop stop-color="#ffffff" /><stop offset="1" stop-color="#cfdcf2" /></linearGradient>
  <linearGradient id="{uid}-sea" x2="0" y2="1"><stop stop-color="#5cbcf8" /><stop offset="0.4" stop-color="#2e97ef" /><stop offset="1" stop-color="#1763bd" /></linearGradient>
  <linearGradient id="{uid}-grass" x2="0" y2="1"><stop stop-color="#a9df74" /><stop offset="1" stop-color="#4fa348" /></linearGradient>
  <linearGradient id="{uid}-deep" x2="0" y2="1"><stop stop-color="#2f78d6" /><stop offset="1" stop-color="#0f2f6d" /></linearGradient>
  <linearGradient id="{uid}-steel" x2="0" y2="1"><stop stop-color="#e8eef9" /><stop offset="0.3" stop-color="#aebcd6" /><stop offset="1" stop-color="#5d6e92" /></linearGradient>
  <clipPath id="{uid}-lens"><circle cx={lens.x} cy={lens.y} r={lens.r} /></clipPath>
</defs>

<Sky {t} clouds={swap([0, 1, 4], step, k)} />

<!-- Dağ ve su -->
<path d="M190 240C232 226 264 190 288 160Q294 153 302 160C326 194 356 226 404 240Z" fill="url(#{uid}-far)" />
<path d="M288 160Q294 153 302 160L313 175L306 172L299 180L292 172L284 178L277 173Z" fill="#fff" opacity="0.9" />
<path d="M-44 244C20 230 64 172 100 120Q108 108 118 107H140Q150 108 158 120C194 172 234 228 326 244Z" fill="url(#{uid}-rock)" />
<path d="M140 107Q150 108 158 120C194 172 234 228 326 244H214C176 226 152 172 136 132Z" fill="#4b4a73" opacity="0.24" />
<path d="M100 120Q108 108 118 107H140Q150 108 158 120L181 151L169 146L160 162L148 147L136 168L124 149L111 165L103 151L90 158L80 148Z" fill="url(#{uid}-snow)" />
<path d="M-10 244Q50 218 130 230T290 228T410 224V250H-10Z" fill="#8fd06c" />
<path d={seaPath(-10, 250, SEA - 3, 310, t + 2, 1.8, 80)} fill="#a9defc" />
<path d={seaPath(-10, 250, SEA, 310, t, 1.8, 96)} fill="url(#{uid}-sea)" />

{#if site > 0.01}
  <g opacity={site} fill="none">
    <!-- Ayak: pompa yükseldikçe yerin altından uzar -->
    {#each [0, 1, 2, 3, 4, 5] as i (i)}<path d="M{PUMP.x - 17} {y + 20 + i * 34}L{PUMP.x + 17} {y + 54 + i * 34}M{PUMP.x + 17} {y + 20 + i * 34}L{PUMP.x - 17} {y + 54 + i * 34}" stroke="#8c9bba" stroke-width="3" />{/each}
    <path d="M{PUMP.x - 18} {y + 10}V300M{PUMP.x + 18} {y + 10}V300" stroke="#66779c" stroke-width="5" /><path d="M{PUMP.x - 19} {y + 10}V300M{PUMP.x + 17} {y + 10}V300" stroke="#c9d4e8" stroke-width="1.6" />
    <!-- Eve giden boru, pompa ve emme borusu -->
    <path d={outlet} stroke="#7484a6" stroke-width="15" /><path d={outlet} stroke="#dbe4f3" stroke-width="11.5" /><path d={outlet} stroke="#2e97ef" stroke-width="8.5" /><path d={outlet} stroke="#fff" stroke-width="1.8" stroke-dasharray="7 12" stroke-dashoffset={-t * 36} stroke-linecap="round" opacity="0.8" />
    {#if inside > 0.01}<g opacity={Math.min(1, inside * 2)}><path d={light.fill} fill="#fff" opacity="0.5" /><path d={light.lines} stroke="#26324f" stroke-width="1.6" opacity="0.6" /></g>{/if}
    <PumpWheel x={PUMP.x} {y} r={PUMP.r} turn={(t * 92) % 360} {t} plain />
    <path d={suction(0)} stroke="#7484a6" stroke-width={2 * bore + 7.5} /><path d={suction(0)} stroke="#dbe4f3" stroke-width={2 * bore + 4} /><path d={suction(0)} stroke="#2e97ef" stroke-width={2 * bore} />
    <circle cx={PUMP.x - 2} cy={y} r={bore + 3} fill="#2e97ef" stroke="#5f7092" stroke-width="4" /><circle cx={PUMP.x - 2} cy={y} r={bore + 3} stroke="#eef3fb" stroke-width="1.8" />
    {#each LANES as [lane, dashes] (lane)}<path d={suction(lane * bore)} stroke="#fff" stroke-width="1.8" stroke-dasharray={dashes} stroke-dashoffset={-running} stroke-linecap="round" opacity="0.8" />{/each}
    <rect x={dip - bore - 6} y={SEA + 32} width={2 * bore + 12} height="16" rx="4" fill="url(#{uid}-steel)" stroke="#4f5f80" stroke-width="0.8" /><path d="M{dip - bore - 1} {SEA + 36}v8M{dip - 3} {SEA + 36}v8M{dip + 3} {SEA + 36}v8M{dip + bore + 1} {SEA + 36}v8" stroke="#4f5f80" stroke-width="1.6" />
    <path d={seaPath(-10, 250, SEA, 310, t, 1.8, 96)} fill="#2e97ef" opacity="0.32" />
  </g>
{/if}

<!-- Kıyı -->
<path d="M196 310C204 280 208 246 228 239C264 229 340 236 410 233V310Z" fill="url(#{uid}-grass)" /><path d="M196 310C204 280 208 246 228 239C238 236 252 235 266 235C238 240 226 262 218 310Z" fill="#ead7a4" />

<!-- 1: iki yerde kaynayan çaydanlık -->
{#if shore > 0.01}
  <g opacity={shore}>
    <Kettle x={129} y={107} size={46} {t} /><Kettle x={318} y={247} size={92} {t} />
    <Push x={129} y={46 + 1.2 * sway(t, 1.5)} length={56 * 0.523} turn={90} thick={12} /><Push x={318} y={120 + 2 * sway(t, 1.5)} length={56} turn={90} thick={12} />
    <Tag x={180} y={28} text="az hava" tone="#1d5fd6" /><Tag x={318} y={44} text="çok hava" tone="#1d5fd6" />
    <Tag x={190} y={84} text="83 °C" size={17} tone="#d93a2b" /><Tag x={318} y={273} text="100 °C" size={17} tone="#d93a2b" />
  </g>
{/if}

{#if site > 0.01}
  <g opacity={site}>
    <Sprite src={house} x={360} y={202} size={76} />
    <Gauge x={dial.x} y={dial.y} r={dial.r} value={reading + 0.006 * sway(t, 0.6)} stem={12} />
    <path d={red} fill="none" stroke="#e5483a" stroke-width={dial.r * 0.17} stroke-linecap="round" opacity="0.92" />
  </g>
{/if}
<Measure x={dip + 34} y0={SEA} y1={y + bore + 6} opacity={swap([1, 2, 5], step, k)} />
<Tag x={dip + 34} y={(SEA + y) / 2 + 5} text="4 m" size={14} tone="#2f9e52" opacity={swap([1], step, k)} /><Tag x={dip + 34} y={(SEA + y) / 2 + 5} text="8 m" size={14} tone="#2f9e52" opacity={swap([2], step, k)} />
{#each [[34, 0], [68, 1.4]] as [x, phase] (x)}
  <Push x={x!} y={SEA - 2 + 1.6 * sway(t, 1.4, phase)} length={42} turn={90} thick={11} opacity={swap([1, 5], step, k)} />
{/each}
<Tag x={52} y={178} text="hava iter" tone="#1d5fd6" opacity={swap([1], step, k)} />
<Tag x={dial.x} y={dial.y - 38} text="basınç düşer" tone="#1d5fd6" opacity={swap([1], step, k)} />

<!-- 3-5: pompanın içi büyüteçte; dördüncü adımda sahne koyulaşır, ikinci büyüteç metali gösterir -->
{#if dark > 0.01}<rect width="400" height="300" fill="url(#{uid}-deep)" opacity={dark} />{/if}
{#if inside > 0.01}
  <g opacity={Math.min(1, inside * 2)}>
    <circle cx={lens.x + 2} cy={lens.y + 5} r={lens.r + 3} fill="#0b1b3a" opacity="0.22" />
    <g clip-path="url(#{uid}-lens)"><PumpWheel x={lens.x} y={lens.y} r={lens.r * 1.2} turn={(t * 46) % 360} {t} bubbles={swap([2, 3], step, k)} pits={dark} /></g>
    {@render ring(lens.x, lens.y, lens.r)}
  </g>
{/if}
<Tag x={300} y={284} text="buhar kabarcığı" opacity={swap([2], step, k)} /><Tag x={52} y={272} text="su 20 °C" tone="#1d5fd6" opacity={swap([2], step, k)} />
{#if dark > 0.01}
  {@const zoom = beam(spot, close)}
  <g opacity={dark}>
    <path d={zoom.fill} fill="#fff" opacity="0.22" /><path d={zoom.lines} stroke="#fff" stroke-width="1.6" opacity="0.7" /><circle cx={spot.x} cy={spot.y} r={spot.r} fill="none" stroke="#fff" stroke-width="2.6" />
    <BubbleStrike x={close.x} y={close.y} r={close.r} {s} {t} />
    <g opacity={clamp((dark - 0.7) / 0.3)}><Tag x={94} y={260} text="kenarda basınç artar" tone="#1d5fd6" size={12.5} /><Tag x={291} y={76} text="kabarcık çöker" /><Tag x={291} y={230} text="metal oyulur" tone="#d93a2b" /></g>
  </g>
{/if}

<!-- 5: önlemler -->
{#if swap([4], step, k) > 0.01}
  <g opacity={swap([4], step, k)}>
    <Sprite src={ice} x={62} y={235 + 1.5 * sway(t, 3)} size={40} turn={6 * sway(t, 4)} />
    {@render done('serin su', 62, 275)}{@render done('geniş boru', 86, 188)}{@render done('suya yakın', 300, 266)}
    <Sprite src={check} x={lens.x + 38} y={lens.y + 40} size={28} />
  </g>
{/if}

<!-- 6: formül; parçaları resimde aynı renkle -->
{#if swap([5], step, k) > 0.01}
  <g opacity={swap([5], step, k)}>{@render badge('p_atm', 51, 182, '#2f7ff0')}{@render badge('z', dip + 34, (SEA + y) / 2 + 4, '#2f9e52')}{@render badge('h_L', dip, SEA - 24, '#d93a2b')}{@render badge('NPSH_a', 236, y + 28, '#5b4bc9')}</g>
{/if}
<Terms x={200} y={14} gap={17} opacity={swap([5], step, k)} signs={['=', '−', '−']} terms={[
  { tex: 'NPSH_a', name: 'eldeki pay', color: '#5b4bc9', width: 74 },
  { tex: 'p_atm − p_v', under: 'ρg', name: 'hava − buhar', color: '#2f7ff0', width: 106 },
  { tex: 'z', name: 'yükseklik', color: '#2f9e52', width: 66 },
  { tex: 'h_L', name: 'boru kaybı', color: '#d93a2b', width: 72 },
]} />
