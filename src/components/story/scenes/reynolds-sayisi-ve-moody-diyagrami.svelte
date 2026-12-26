<script lang="ts">
  import { pipeFlow } from '@/lib/physics/moody';
  import honeyPot from '../sprites/honey-pot.webp?inline';
  import { clamp, lerp, loop, mix, ramp, sway, type SceneProps } from '../engine';
  import Equation from '../kit/Equation.svelte';
  import InkPipe from '../kit/InkPipe.svelte';
  import Push from '../kit/Push.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Tag from '../kit/Tag.svelte';

  /**
   * Mutfakta bir musluk: 1 bal düzgün, su çalkantılı akar; 2 musluğun borusu camdan, su yavaş, mürekkep çizgisi düz (laminer);
   * 3 musluk açılır, çizgi dağılır (türbülanslı); 4 Reynolds göstergesi: hız büyütür, bal küçültür; 5 pompa ve boru boyunca
   * düşen su sütunları, pürüz kaybı büyütür; 6 formül. Boru 2 cm'dir: su 0,1 m/s'de Re 2000, 0,3 m/s'de Re 6000.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();
  /** Öğe verilen adımlarda durur; gidenler geçişin başında çekilir, gelenler sonunda belirir: ikisi üst üste binmez. */
  const show = $derived((...steps: number[]) => {
    const [was, is] = [steps.includes(Math.max(0, step - 1)), steps.includes(step)];
    return was && is ? 1 : was ? 1 - ramp(k, 0, 0.4) : is ? ramp(k, 0.4, 0.9) : 0;
  });

  // ---- akış: hız [m/s], ağdalılık (kinematik viskozite) [m²/s] ve onlardan Re. Çizginin dağılması 2300 ile 4000 arasında başlar ve tamamlanır.
  const INK = '#7420d0';
  const D = 0.02;
  const [SLOW, FAST] = [0.1, 0.3];
  const [WATER, HONEY] = [1e-6, 7e-3];
  // 4. adım: musluk kısılır (Re 2000), açılır (Re 6000), sonra boruya aynı hızla bal gelir.
  const speed = $derived(step === 3 ? lerp(FAST, SLOW, ramp(s, 0.1, 1.1) - ramp(s, 2, 3.1)) : mix([FAST, SLOW, FAST], step, k));
  const honey = $derived(step === 3 ? ramp(s, 4.3, 6) : 0);
  const re = $derived((speed * D) / (WATER * (HONEY / WATER) ** ramp(honey, 0.1, 0.85)));
  const chaos = $derived(ramp((speed * D) / WATER, 2300, 4000));
  const open = $derived((speed - SLOW) / (FAST - SLOW));

  // ---- boru ve musluk; 5. adımda görüntü sola kayar, musluk çıkar, pompa girer
  const y = $derived(mix([72, 116, 116, 104, 186, 186], step, k));
  const r = $derived(mix([7, 32, 32, 32, 22, 22], step, k));
  const metal = $derived(show(0));
  const shift = $derived(mix([0, 0, 0, 0, 150, 150], step, k));
  const x1 = $derived(280 + shift);

  // ---- musluktan düşen su: hızlandıkça incelen sütun, çalkantılıysa pürüzlü
  const mouth = $derived(y + 42);
  const SINK = 257;
  const TAP = 343;
  const rough = $derived(chaos * (1 - ramp(honey, 0.85, 1)));
  const half = $derived((py: number) => 7 * (1 + (2 * 9.81 * Math.max(0, py - mouth) * 0.0016) / (speed * (D / 0.012) ** 2) ** 2) ** -0.25);
  const edge = $derived((py: number, side: number) => half(py) * (1 + 0.35 * rough) + rough * ramp(py, mouth, mouth + 40) * (1.6 * Math.sin(py * 0.19 - t * 19 + side * 1.4) + 1.1 * Math.sin(py * 0.41 - t * 29 + side * 2.6)));
  const stream = $derived.by(() => {
    const rows = Array.from({ length: 48 }, (_, i) => lerp(mouth, SINK, i / 47));
    const side = (sign: number) => rows.map((py) => `${(TAP + sign * edge(py, sign)).toFixed(1)} ${py.toFixed(1)}`);
    return `M${side(-1).join('L')}L${side(1).reverse().join('L')}Z`;
  });

  // ---- Reynolds göstergesi: 0-8000, ibre yukarıdaki hesabı okur
  const DIAL = { x: 150, y: 222, r: 50 };
  const turnOf = (value: number) => -125 + 250 * clamp(value / 8000);
  const spot = (degrees: number, radius: number) => {
    const a = ((degrees - 90) * Math.PI) / 180;
    return `${(radius * Math.cos(a)).toFixed(2)} ${(radius * Math.sin(a)).toFixed(2)}`;
  };
  const arc = (from: number, to: number) => `M${spot(turnOf(from), 38)}A38 38 0 ${turnOf(to) - turnOf(from) > 180 ? 1 : 0} 1 ${spot(turnOf(to), 38)}`;
  const reading = $derived(re > 100 ? Math.round(re / 100) * 100 : Math.max(1, Math.round(re)));

  // ---- pompa ve kayıp: pürüzün payı sayfanın modelinden (1 m/s'lik suda 0,045 mm'lik ve 0,26 mm'lik duvar)
  const loss = (roughness: number) => pipeFlow(1, { density: 1000, viscosity: WATER }, { diameter: 0.05, length: 10, roughness }).head;
  const WORSE = loss(0.26e-3) / loss(0.045e-3);
  const rust = $derived(step === 4 ? ramp(s, 4, 5.8) : step > 4 ? 1 : 0);
  const fall = $derived(0.27 * lerp(1, WORSE, rust));
  const TUBES = [120, 214, 308] as const;
  const level = $derived((x: number) => y - r - 38 - fall * (308 - x) + 0.8 * sway(t, 0.7, x));
  const LUMPS = Array.from({ length: 76 }, (_, i) => ({ x: 86 + 4.3 * i, side: i % 2 ? 1 : -1, tall: 4 + 5 * ((i * 0.618) % 1), wide: 4 + 3 * ((i * 0.7549) % 1) }));
  // Pompanın çarkı, kayıp büyüyünce hızlanır: hızın zaman içindeki toplamı.
  const spin = $derived(t * 200 + (step === 4 ? 90 * Math.max(0, s - 4.9) : 0));
</script>

<defs>
  <linearGradient id="{uid}-wall" x2="0" y2="1"><stop stop-color="#fff6e6" /><stop offset="1" stop-color="#ffe2bd" /></linearGradient>
  <linearGradient id="{uid}-wood" x2="0" y2="1"><stop stop-color="#e2ad74" /><stop offset="1" stop-color="#b97b45" /></linearGradient>
  <linearGradient id="{uid}-steel" x2="0" y2="1"><stop stop-color="#f6f9fe" /><stop offset="0.4" stop-color="#bccadf" /><stop offset="1" stop-color="#64769a" /></linearGradient>
  <linearGradient id="{uid}-honey" x2="1"><stop stop-color="#ffcf55" /><stop offset="0.5" stop-color="#f8a81c" /><stop offset="1" stop-color="#d97f08" /></linearGradient>
  <linearGradient id="{uid}-pool" gradientUnits="userSpaceOnUse" x1="104" y1="224" x2="164" y2="254"><stop stop-color="#ffd05a" /><stop offset="0.5" stop-color="#f7a71c" /><stop offset="1" stop-color="#d97f08" /></linearGradient>
  <linearGradient id="{uid}-cake" x2="0" y2="1"><stop stop-color="#eeb469" /><stop offset="1" stop-color="#c17931" /></linearGradient>
  <linearGradient id="{uid}-stick" x2="1"><stop stop-color="#e9b277" /><stop offset="1" stop-color="#a8652c" /></linearGradient>
  <linearGradient id="{uid}-fall" x2="1"><stop stop-color="#a9dcfd" /><stop offset="1" stop-color="#4fa9f1" /></linearGradient>
  <linearGradient id="{uid}-pump" x2="0" y2="1"><stop stop-color="#5fa3ff" /><stop offset="1" stop-color="#1c55c4" /></linearGradient>
  <radialGradient id="{uid}-rim" cx="0.35" cy="0.3" r="0.9"><stop stop-color="#fff" /><stop offset="1" stop-color="#8795b2" /></radialGradient>
</defs>

<rect width="400" height="300" fill="url(#{uid}-wall)" />
<path d="M0 180H400M0 209H400{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `M${i * 54 + 10} 180v58`).join('')}" stroke="#f3cfa2" stroke-width="1.2" opacity="0.7" />
<rect y="238" width="400" height="62" fill="url(#{uid}-wood)" />
<rect y="238" width="400" height="3.5" fill="#f4cf9e" />
<path d="M0 262H400M0 284H400" stroke="#a36a37" stroke-width="1.1" opacity="0.4" />

<!-- bal: kavanoz, gözleme ve kaşıktan inen bal -->
<Sprite src={honeyPot} x={38} y={222} size={66} opacity={show(0, 1, 2, 3)} />
{#if show(0, 1, 2) > 0.01}
  <g opacity={show(0, 1, 2)}>
    <ellipse cx="134" cy="272" rx="62" ry="13" fill="#7b4a1d" opacity="0.25" />
    <ellipse cx="134" cy="267" rx="60" ry="13" fill="#fff" /><ellipse cx="134" cy="265" rx="46" ry="9" fill="#e8edf5" />
    {#each [252, 241, 230] as top (top)}
      <path d="M94 {top}v8a40 9 0 0 0 80 0v-8z" fill="url(#{uid}-cake)" /><ellipse cx="134" cy={top} rx="40" ry="9" fill="#f9d79a" />
    {/each}
    <g fill="url(#{uid}-pool)"><ellipse cx="134" cy="230" rx="33" ry="7" />{#each [[109, 13], [122, 6], [137, 19], [150, 8], [160, 12]] as [x, long] (x)}<rect x={x! - 4.4} y="230" width="8.8" height={long! + 6} rx="4.4" />{/each}<path d="M103 231H165Q163 239 156 239H112Q105 239 103 231Z" /></g>
    <ellipse cx="122" cy="229" rx="9" ry="1.8" fill="#fff" opacity="0.45" />
  </g>
{/if}
{#if metal > 0.01}
  <g opacity={metal}>
    {#each [0, 0.5] as from (from)}{@const at = loop(s, 3.4, from)}<ellipse cx="134" cy="229" rx={5 + 18 * at} ry={1.4 + 3.6 * at} fill="none" stroke="#fff2c4" stroke-width="1.4" opacity={0.8 * (1 - at)} />{/each}
    <path d="M127 142C127 164 131 174 131 228H137C137 174 141 164 142 142Z" fill="url(#{uid}-honey)" />
    {#each [0, 0.25, 0.5, 0.75] as from (from)}{@const at = loop(s, 4.6, from)}<ellipse cx={132.4 + 1.2 * (1 - at)} cy={148 + 76 * at ** 1.4} rx={lerp(1.8, 1, at)} ry={lerp(3, 7, at)} fill="#fff6d5" opacity={0.85 * Math.sin(Math.PI * at)} />{/each}
    <g transform="translate(146 128) rotate(42)">
      <rect x="-3.6" y="-60" width="7.2" height="46" rx="3.6" fill="url(#{uid}-stick)" />
      <path d="M-10 -15Q-20 0 -11 15Q0 23 11 15Q20 0 10 -15Z" fill="#f3a51d" />
      {#each [[-14, 11.5], [-7, 16], [0, 17.5], [7, 16], [14, 11.5]] as [dy, wide] (dy)}<rect x={-wide!} y={dy! - 2.6} width={2 * wide!} height="5.2" rx="2.6" fill="url(#{uid}-stick)" />{/each}
      <path d="M-13 9Q-6 4 1 9T14 8Q16 16 6 21Q-3 24 -10 19Q-14 15 -13 9Z" fill="url(#{uid}-honey)" />
    </g>
    <path d="M123 139Q131 147 143 142Q142 151 141.5 158H127.5Q127 149 123 139Z" fill="#f8a81c" />
    <Tag x={198} y={194} text="düzgün" size={15} tone="#0f7f71" /><Tag x={264} y={150} text="çalkantılı" size={15} tone="#a3267f" />
  </g>
{/if}

<!-- lavabo ve akan su -->
{#if shift < 148}
  <g transform="translate({shift} 0)">
    <ellipse cx={TAP} cy="260" rx="50" ry="17" fill="#8a5a2b" opacity="0.35" /><ellipse cx={TAP} cy="258" rx="50" ry="17" fill="#fff" />
    <ellipse cx={TAP} cy="258" rx="42" ry="12" fill="#6f86ad" /><ellipse cx={TAP} cy="260.5" rx="39" ry="9.4" fill="#7cc6f9" />
    {#each [0, 0.33, 0.66] as from (from)}{@const at = loop(t, 1.3, from)}<ellipse cx={TAP} cy="260" rx={8 + 28 * at} ry={2 + 6.4 * at} fill="none" stroke="#fff" stroke-width="1.6" opacity={0.8 * (1 - at)} />{/each}
    <path d={stream} fill="url(#{uid}-fall)" /><path d={stream} fill="url(#{uid}-honey)" opacity={ramp(honey, 0.85, 1)} />
    <path d={stream} fill={INK} opacity={0.24 * rough * show(1, 2, 3)} />
    <path d="M{TAP} {mouth}V{SINK - 2}" stroke={INK} stroke-width="1.7" opacity={0.75 * (1 - chaos) * show(1, 2, 3) * (step === 1 ? ramp(s, 4.9, 5.5) : 1)} />
    {#each [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as i (i)}
      {@const at = loop(t, 0.5, i * 0.618)}
      {@const py = lerp(mouth, SINK - 8, at ** 1.4)}
      <path d="M{TAP + (((i * 0.7549) % 1) - 0.5) * 1.7 * half(py)} {py}v{lerp(5, 13, at)}" stroke="#fff" stroke-width={lerp(1.3, 2.2, rough)} stroke-linecap="round" opacity={(i < 4 ? 0.8 : 0.9 * rough) * (1 - ramp(honey, 0.8, 0.9))} />
    {/each}
    {#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as i (i)}
      {@const at = loop(t, 0.6, i * 0.377)}
      {@const side = (i % 2 ? 1 : -1) * (8 + 5 * (i % 4))}
      <circle cx={TAP + side * (0.4 + at)} cy={256 - (16 + 6 * (i % 3)) * 4 * at * (1 - at)} r={2.9 - 1.3 * at} fill="#e4f4ff" stroke="#5fb2f3" stroke-width="0.8" opacity={rough * (1 - at ** 3)} />
    {/each}
  </g>
{/if}

<!-- cam boru; ilk adımda metaldir -->
{#if show(0, 1, 2, 3, 4) > 0.01}
  <g opacity={show(0, 1, 2, 3, 4)}>
    <InkPipe {x1} {y} {r} {t} {chaos} {honey} reach={step === 1 ? clamp((s - 0.9) / 4) : 1} ink={show(1, 2, 3)} opacity={1 - 0.999 * metal ** 6} />
    {#if metal > 0.01}
      <g opacity={metal}><rect x="-10" y={y - r - 6} width={x1 + 10} height={2 * r + 12} fill="url(#{uid}-steel)" /><rect x="-10" y={y - r - 3.5} width={x1 + 10} height="3.6" fill="#fff" opacity="0.75" /></g>
    {/if}
  </g>
{/if}
{#if shift < 148}
  <g transform="translate({shift - 15} {y})">
    <path d="M296 {-r - 4}L318 -15V15L296 {r + 4}Z" fill="url(#{uid}-steel)" />
    <g fill="none"><path d="M314 0H336Q358 0 358 22V40" stroke="#5d6e90" stroke-width="28" /><path d="M314 0H336Q358 0 358 22V40" stroke="#b4c3da" stroke-width="22" /><path d="M314 -6H338Q364 -5 364 22V38" stroke="#fff" stroke-width="4.5" opacity="0.85" /></g>
    <rect x="342" y="35" width="32" height="7" rx="3.5" fill="url(#{uid}-steel)" stroke="#5d6e90" stroke-width="0.8" />
    <rect x="288" y={-r - 11} width="11" height={2 * r + 22} rx="4" fill="url(#{uid}-steel)" stroke="#4f5f80" stroke-width="0.8" />
    <rect x="319" y="-28" width="14" height="16" rx="3" fill="url(#{uid}-steel)" />
    <g transform="translate(326 -30) rotate({lerp(-4, -40, open)})"><rect x="-7" y="-6" width="50" height="12" rx="6" fill="#ef7d14" /><rect x="-2" y="-4" width="40" height="3.4" rx="1.7" fill="#fff" opacity="0.55" /></g>
    <circle cx="326" cy="-30" r="7.5" fill="url(#{uid}-steel)" stroke="#5d6e90" stroke-width="0.8" />
  </g>
{/if}

<!-- mürekkep şişesi ve iğnesi -->
{#if show(1, 2, 3) > 0.01}
  <g opacity={show(1, 2, 3)} transform="translate(0 {y - r})">
    <path d="M52 -30V{r - 8}Q52 {r} 60 {r}H76" fill="none" stroke="#66789c" stroke-width="5" /><path d="M51 -30V{r - 8}Q51 {r - 1.4} 60 {r - 1.4}H76" fill="none" stroke="#eef3fb" stroke-width="1.5" />
    <rect x="44" y="-12" width="16" height="8" rx="2.5" fill="#3a4a6b" />
    <path d="M46 -28h12v-6q14 -3 14 -14v-14q0 -6 -6 -6h-28q-6 0 -6 6v14q0 11 14 14z" fill="#fff" opacity="0.92" stroke="#9fb0cb" stroke-width="1" />
    <path d="M36 -56h32v8q0 8 -11 10h-10q-11 -2 -11 -10z" fill={INK} /><rect x="38" y="-65" width="4" height="22" rx="2" fill="#fff" opacity="0.8" />
  </g>
{/if}

<!-- Reynolds göstergesi -->
{#if show(3) > 0.01}
  <g opacity={show(3)} transform="translate({DIAL.x} {DIAL.y})">
    <ellipse cy="58" rx="46" ry="8" fill="#7b4a1d" opacity="0.3" />
    <path d="M-34 38L-43 57Q-43 61 -38 61H38Q43 61 43 57L34 38Z" fill="url(#{uid}-steel)" />
    <circle r={DIAL.r + 2} cy="2.5" fill="#5b3a12" opacity="0.2" /><circle r={DIAL.r} fill="url(#{uid}-rim)" /><circle r="45" fill="#fbfdff" />
    <g fill="none" stroke-width="10"><path d={arc(0, 2300)} stroke="#1fae9b" /><path d={arc(2300, 4000)} stroke="#cfd8e6" /><path d={arc(4000, 8000)} stroke="#c3389a" /></g>
    <path d="M-2.6 6L0 -34L2.6 6Z" fill="#1b2742" transform="rotate({turnOf(re)})" /><circle r="5" fill="#1b2742" /><circle r="1.8" fill="#fff" />
    <text y="27" text-anchor="middle" font-size="17" font-weight="800" fill="#1b2742">{reading}</text>
    <rect x="-37" y="44" width="74" height="17" rx="5" fill="#26324f" /><text y="56.6" text-anchor="middle" font-size="12.5" font-weight="700" fill="#fff">Reynolds</text>
  </g>
  <Tag x={74} y={170} text="düzgün" size={14.5} tone="#0f7f71" opacity={show(3)} />
  <Tag x={240} y={170} text="çalkantılı" size={14.5} tone="#a3267f" opacity={show(3)} />
{/if}

<!-- laminer ve türbülanslı: adları ve hızları -->
<Push x={206 + 26 * (speed / SLOW)} y={196} length={26 * (speed / SLOW)} tone="speed" thick={11} label="hız" opacity={show(1, 2)} />
<Tag x={98} y={179} text="laminer" size={16} tone="#0f7f71" opacity={show(1)} />
<Tag x={108} y={179} text="türbülanslı" size={16} tone="#a3267f" opacity={show(2)} />

<!-- pompa, basınç tüpleri ve pürüz -->
{#if show(4) > 0.01}
  <g opacity={show(4)}>
    {#each [167, 261, 355] as x (x)}<path d="M{x - 6} {y + r + 4}h12l3 {250 - y - r}h-18z" fill="url(#{uid}-steel)" />{/each}
    {#each LUMPS as { x, side, tall, wide } (x)}
      <path d="M{x - wide} {y + side * (r + 0.5)}Q{x} {y + side * (r - 2 * tall * rust)} {x + wide} {y + side * (r + 0.5)}Z" fill={side > 0 ? '#9a5321' : '#b8682c'} opacity={ramp(rust, 0, 0.2)} />
    {/each}
    {#each TUBES as x (x)}
      <rect x={x - 10.5} y="26" width="21" height={y - r - 28} rx="4" fill="#fff" opacity="0.75" stroke="#8fa9cb" stroke-width="1" />
      <rect x={x - 7.5} y={level(x)} width="15" height={y - r - level(x) + 1} fill="url(#{uid}-fall)" /><ellipse cx={x} cy={level(x)} rx="7.5" ry="2.2" fill="#d5eeff" />
      <rect x={x - 6} y="32" width="2.6" height={y - r - 40} rx="1.3" fill="#fff" opacity="0.8" />
    {/each}
    <path d="M{TUBES[0]} {level(TUBES[0])}H366" stroke="#1b2742" stroke-width="1.8" stroke-dasharray="2 5" stroke-linecap="round" />
    <path d="M{TUBES[2] + 12} {level(TUBES[2])}H366" stroke="#1b2742" stroke-width="1.8" stroke-dasharray="2 5" stroke-linecap="round" />
    <path d="M354 {level(TUBES[0]) + 8}V{level(TUBES[2]) - 8}" stroke="#d93a2b" stroke-width="4" />
    <path d="M354 {level(TUBES[0]) + 1}l7 11h-14zM354 {level(TUBES[2]) - 1}l7 -11h-14z" fill="#d93a2b" />
    <Tag x={364} y={level(TUBES[0]) - 15} text="kayıp" size={15} tone="#d93a2b" />
    <g transform="translate(44 {y})">
      <ellipse cy="64" rx="42" ry="7" fill="#7b4a1d" opacity="0.3" />
      <path d="M-20 22L-28 64H-10L-4 26ZM20 22L28 64H10L4 26Z" fill="#33507f" />
      <rect x="18" y={-r - 4} width="28" height={2 * r + 8} rx="4" fill="url(#{uid}-pump)" /><rect x="38" y={-r - 11} width="10" height={2 * r + 22} rx="4" fill="url(#{uid}-steel)" stroke="#4f5f80" stroke-width="0.8" />
      <circle r="37" fill="url(#{uid}-pump)" /><circle r="37" fill="none" stroke="#fff" stroke-width="2.5" opacity="0.35" /><circle r="25" fill="#133a86" /><circle r="23" fill="#8ccdfa" />
      <g transform="rotate({spin % 360})">{#each [0, 60, 120, 180, 240, 300] as a (a)}<path d="M4 0Q13 -11 22 -5Q14 -3 9 5Z" fill="#fff" stroke="#33507f" stroke-width="0.8" transform="rotate({a})" />{/each}<circle r="6" fill="#ef7d14" /></g>
      <path d="M-27 -16A31 31 0 0 1 -5 -30.5" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.6" />
    </g>
    <Push x={98 + 30 * lerp(1, WORSE, rust) - 6} {y} length={30 * lerp(1, WORSE, rust)} thick={11} />
    <Tag x={46} y={130} text="pompa" size={15} />
    <Tag x={214} y={266} text="pürüz" size={15} lead={[214, y + r - 3]} opacity={ramp(rust, 0.3, 0.7)} />
  </g>
{/if}

<!-- formül; altında iki akış yan yana -->
{#if show(5) > 0.01}
  <g opacity={show(5)}>
    <InkPipe x1={410} y={132} r={17} {t} chaos={0} inkX={-12} />
    <InkPipe x1={410} y={214} r={17} {t} chaos={1} inkX={-12} />
    <Tag x={200} y={172} text="2300'ün altı: düzgün" size={14.5} tone="#0f7f71" /><Tag x={200} y={255} text="4000'in üstü: çalkantılı" size={14.5} tone="#a3267f" />
  </g>
{/if}
<Equation x={200} y={17} opacity={show(5)} signs={['=', '×', '÷']} parts={[
  { tex: 'Re', name: 'Reynolds', color: INK, width: 84 },
  { tex: 'V', name: 'hız', color: '#ef7d14', width: 62 },
  { tex: 'D', name: 'boru çapı', color: '#1f8f9e', width: 76 },
  { tex: 'ν', name: 'ağdalılık', color: '#a8620e', width: 78 },
]} />
