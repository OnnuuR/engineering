<script lang="ts">
  import lemon from '../sprites/lemon.webp?inline';
  import plant from '../sprites/potted-plant.webp?inline';
  import teapot from '../sprites/teapot.webp?inline';
  import tree from '../sprites/deciduous-tree.webp?inline';
  import wind from '../sprites/wind-face.webp?inline';
  import { during, lerp, loop, mix, ramp, type SceneProps } from '../engine';
  import Equation from '../kit/Equation.svelte';
  import Gauge from '../kit/Gauge.svelte';
  import Probe from '../kit/Probe.svelte';
  import Push from '../kit/Push.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Stream from '../kit/Stream.svelte';
  import Tag from '../kit/Tag.svelte';
  import { along, course, ribbon, trace, type Course, type Stop } from '../kit/stream';

  /**
   * Mutfak: 1 musluk suyuna değen kaşık, 2 aynı kıvrım bir yol olur (viraj), 3 suyu içeri iten basınç farkı, 4 suya
   * yapışan kaşık, 5 üstünden üflenen kâğıt şerit, 6 formül: geniş ve keskin dönüş.
   * Su ağırlığıyla hızlanır ve hızlandıkça incelir (süreklilik); kıvrımdaki basınç farkı her yerde aynı ölçekle ρV²t/R'dir.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();
  const degrees = (a: number) => (a * 180) / Math.PI;

  // ---- su: kaşığa değdiği yerde hızı V, kalınlığı W. V²/G = 230 birim: 6 cm'lik kaşıkta 1,3 m/s.
  const [R, W, V, G] = [46, 16, 150, 98];
  const TAP = 215;
  const TIP = 1.02;
  /** `bend` yolunda kıvrımın ilk ve son durağı */
  const [ENTER, LEAVE] = [14, 32];

  interface Bend { x: number; top: number; cy: number; radius: number; turn: number; end: number; g?: number; w?: number }
  /** x'te inen, `radius` yarıçaplı yuvarlak yüzeyi `turn` kadar izleyip bırakan akıntı; `g` ağırlığı, `end` düştüğü yer. */
  function bend({ x: x0, top, cy, radius, turn, end, g = G, w = W }: Bend): Course[] {
    const r = radius + w / 2;
    const stops: Stop[] = [];
    const add = (x: number, y: number) => {
      const v = Math.sqrt(Math.max(900, V * V + 2 * g * (y - cy)));
      stops.push({ x, y, v, w: w * Math.sqrt(V / v) });
    };
    for (let i = 0; i < ENTER; i++) add(x0, lerp(top, cy, i / ENTER));
    for (let i = 0; i <= LEAVE - ENTER; i++) {
      const a = (turn * i) / (LEAVE - ENTER);
      add(x0 - r + r * Math.cos(a), cy + r * Math.sin(a));
    }
    const { x, y, v } = stops[LEAVE]!;
    const down = v * Math.cos(turn);
    const fall = Math.max(0.01, g < 1 ? (end - y) / down : (Math.sqrt(down * down + 2 * g * (end - y)) - down) / g);
    for (let i = 1; i <= 14; i++) {
      const at = (fall * i) / 14;
      add(x - v * Math.sin(turn) * at, y + down * at + (g * at * at) / 2);
    }
    return course(stops);
  }
  /** Kıvrımın iki yanı arasındaki basınç farkının ok boyu: ρV²t/R ile orantılı [birim] */
  const pushFor = (radius: number) => (108 * W) / radius;

  // ---- kaşık: askıdan sarkan sarkaç. Suya değince sırtı suyun kenarında kalır; askı geri çekilirse ip eğilir.
  const HOOK = 22;
  const [CX, CY] = [-32, 140];
  const touch = TAP - W / 2 - R;
  const back = $derived(step === 0 ? 14 * ramp(s, 2.6, 3.8) : 14 + 30 * during([3, 4], step, k) * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 5 + 2)));
  const hook = $derived(touch - CX - back - (step === 0 ? 58 * (1 - ramp(s, 0.4, 1.9)) : 0));
  const grip = $derived(step === 0 ? ramp(s, 1.85, 2.5) : 1);
  const tilt = $derived(Math.asin((CX + back) / Math.hypot(CX, CY)) - Math.atan2(CX, CY));
  const bowl = $derived({ x: hook + CX * Math.cos(tilt) + CY * Math.sin(tilt), y: HOOK - CX * Math.sin(tilt) + CY * Math.cos(tilt) });

  // ---- 2. adımda su yola döner: ağırlık yok, genişlik sabit.
  const road = $derived(during([1], step, k));
  const stream = $derived(
    bend({ x: TAP + road * 7, top: lerp(76, 40, road), cy: bowl.y, radius: R, turn: grip * (TIP - tilt), end: lerp(269, 300, road), g: G * (1 - road), w: lerp(W, 30, road) }),
  );
  const land = $derived(stream[stream.length - 1]!);
  const [enter, leave] = $derived([stream[ENTER]!.time, stream[LEAVE]!.time]);

  // ---- kamera
  const cam = $derived({ x: mix([200, 212, 208, 200, 600, 1000], step, k), y: mix([150, 176, 176, 150, 150, 150], step, k), z: mix([1, 1.85, 1.9, 1, 1, 1], step, k) });
  const at = (x: number, y: number) => ({ x: 200 + (x - cam.x) * cam.z, y: 150 + (y - cam.y) * cam.z });
  /** Akıntının `share` kesrindeki noktası (1 iç, -1 dış kenar) ekranda, içeri bakan yönün açısıyla */
  const spot = (stop: Course, share: number) => ({ ...at(stop.x + (stop.nx * stop.w * share) / 2, stop.y + (stop.ny * stop.w * share) / 2), turn: degrees(Math.atan2(stop.ny, stop.nx)) });
  /** Kıvrımda 1, düz yolda 0: içeri itme yalnızca dönerken vardır */
  const turning = (time: number) => ramp(time, enter - 0.03, enter + 0.05) * (1 - ramp(time, leave - 0.05, leave + 0.03));

  const driving = $derived(0.32 + 1.45 * loop(s, 4.2, 0.2));
  const car = $derived(along(stream, driving));
  const ghost = $derived(bowl.y + V * Math.max(0, driving - enter));

  // 3. adım ağır çekimdir: su parçası ve parıltılar aynı hızla gider, parça kıvrımı LAP saniyede bir geçer.
  const LAP = 2.73;
  const close = $derived(during([2], step, k));
  const slow = $derived((leave - enter + 0.36) / LAP);
  const parcel = $derived(lerp(enter - 0.2, leave + 0.16, loop(s, LAP, 0.51)));
  const drop = $derived(along(stream, parcel));
  const dropShape = $derived(ribbon(Array.from({ length: 9 }, (_, i) => along(stream, parcel - 0.055 + 0.0138 * i)), -1, 1));

  // ---- 5. adım: kâğıt şerit. Hava üst yüzünü izler; şerit, fark ağırlığını karşılayana dek kalkar.
  const blowing = $derived(during([4], step, k));
  const blow = $derived(step === 4 ? ramp(s, 1.5, 2) : step > 4 ? 1 : 0);
  const sag = $derived(lerp(1.4, 0.44, step === 4 ? ramp(s, 1.7, 3) : step > 4 ? 1 : 0));
  const strip = $derived.by(() => {
    const stops: Stop[] = [];
    let [x, y] = [96, 150];
    for (let i = 0; i <= 30; i++) {
      const u = i / 30;
      const angle = 0.04 + sag * (1 - (1 - u) ** 2) + blow * 0.1 * u * Math.sin(8 * t - 5 * u) + (1 - blow) * 0.03 * u * Math.sin(2 * t);
      stops.push({ x, y, w: 1, v: 130 });
      x += 5.4 * Math.cos(angle);
      y += 5.4 * Math.sin(angle);
    }
    return course(stops);
  });
  /** Kâğıdın derinliği: hafif yukarıdan bakıyoruz */
  const [DX, DY] = [28, -15];
  const breath = $derived.by(() => {
    const stops: Stop[] = [];
    for (let i = 0; i <= 30; i++) {
      const { x, y, nx, ny } = strip[i]!;
      const near = 1 - ramp(i, 0, 9);
      stops.push({ x: lerp(x + DX / 2 - nx * 13, 98 + 5 * i, near), y: lerp(y + DY / 2 - ny * 13, 137, near), w: 9 + 0.7 * i, v: 150 });
    }
    const { x, y } = stops[stops.length - 1]!;
    const { nx, ny } = strip[30]!;
    for (let i = 1; i <= 5; i++) stops.push({ x: x + ny * 20 * i, y: y - nx * 20 * i, w: 30 + 3 * i, v: 150 - 9 * i });
    return course(stops);
  });

  // ---- 6. adım: aynı su, iki yarıçap.
  const turns = [
    { x: 136, radius: 80, cy: 176, from: -0.86, to: 0.98, name: 'geniş dönüş' },
    { x: 327, radius: 30, cy: 172, from: -1.05, to: 0.98, name: 'keskin dönüş' },
  ].map((one) => ({ ...one, line: bend({ x: 800 + one.x, top: 60, cy: one.cy, radius: one.radius, turn: one.to, end: 269 }) }));
</script>

{#snippet scoop(radius: number, from: number, to: number)}
  <!-- Kaşığın çukuru: merkezi (0, 0), sırtı sağda; `from`-`to` sırtın açıları -->
  {@const [x0, y0, x1, y1] = [radius * Math.cos(from), radius * Math.sin(from), radius * Math.cos(to), radius * Math.sin(to)]}
  {@const [mx, my, inner] = [(x0 + x1) / 2, (y0 + y1) / 2, radius - 7]}
  <path d="M{x0} {y0}A{radius} {radius} 0 0 1 {x1} {y1}Z" fill="url(#{uid}-back)" stroke="#76849f" />
  <path d="M{inner * Math.cos(from * 0.62)} {inner * Math.sin(from * 0.62)}A{inner} {inner} 0 0 1 {inner * Math.cos(0.12)} {inner * Math.sin(0.12)}" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity="0.85" />
  <ellipse cx={mx} cy={my} rx={(y1 - y0) * 0.11} ry={(y1 - y0) / 2} transform="rotate({degrees(Math.atan2(x0 - x1, y1 - y0))} {mx} {my})" fill="url(#{uid}-hollow)" stroke="#eef2fa" stroke-width="2" />
{/snippet}

{#snippet basin(cx: number, rx: number, drain: number)}
  <ellipse {cx} cy="272" rx={rx + 5} ry="21" fill="#fff" opacity="0.5" /><ellipse {cx} cy="272" {rx} ry="18" fill="url(#{uid}-steel)" /><ellipse cx={cx - 3} cy="277" rx={rx * 0.8} ry="10" fill="#7cc4ff" opacity="0.75" />
  {#each [0, 1, 2] as i (i)}
    {@const p = loop(t, 1.5, i / 3)}
    <ellipse cx={drain} cy="274" rx={7 + 34 * p} ry={2 + 6.5 * p} fill="none" stroke="#fff" stroke-width="1.8" opacity={0.85 * (1 - p)} />
  {/each}
{/snippet}

{#snippet splash(x: number)}
  <ellipse cx={x} cy="273.5" rx="15" ry="5" fill="#e8f5ff" /><circle cx={x - 9} cy="271" r="3.4" fill="#fff" /><circle cx={x + 7} cy="270.5" r="4" fill="#fff" /><circle cx={x - 1} cy="270" r="4.4" fill="#fff" />
  {#each [0, 1, 2, 3] as i (i)}
    {@const p = loop(t, 0.7, i / 4)}
    <circle cx={x + (i % 2 ? 1 : -1) * (4 + 15 * p)} cy={269 - 42 * p * (1 - p) - 2 * i * p} r={2.6 * (1 - p * 0.5)} fill="#a9d8ff" opacity={1 - p} />
  {/each}
{/snippet}

{#snippet auto()}
  <!-- Yukarıdan bakılan araba, sağa gider -->
  <rect x="-12" y="-5" width="26" height="14" rx="5" fill="#0b1b3a" opacity="0.25" />
  {#each [-8.5, 5] as x (x)}<rect {x} y="-7.6" width="5.5" height="15.2" rx="1.6" fill="#26324f" />{/each}
  <rect x="-13" y="-6.6" width="26" height="13.2" rx="4.6" fill="url(#{uid}-car)" /><rect x="-11" y="-5.6" width="22" height="2.6" rx="1.3" fill="#fff" opacity="0.4" />
  <path d="M3.4-5.2Q7.6 0 3.4 5.2L.6 4V-4Z" fill="#d3ecff" /><path d="M-9.4-4.6V4.6L-7-3.6Z" fill="#d3ecff" /><path d="M-9.6-4.4Q-10.6 0-9.6 4.4L-7.2 3.6V-3.6Z" fill="#d3ecff" />
  <circle cx="11.6" cy="-4" r="1.3" fill="#fff3b0" /><circle cx="11.6" cy="4" r="1.3" fill="#fff3b0" />
{/snippet}

<defs>
  <pattern id="{uid}-tiles" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#f3dcb9" /><rect x="1.2" y="1.2" width="37.6" height="37.6" rx="4" fill="#fff4e2" /><path d="M5 4.5H33" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity="0.8" /></pattern>
  <linearGradient id="{uid}-light" x2="0.5" y2="1"><stop stop-color="#fff" stop-opacity="0.55" /><stop offset="0.5" stop-color="#fff" stop-opacity="0" /><stop offset="1" stop-color="#e79a4b" stop-opacity="0.22" /></linearGradient>
  <linearGradient id="{uid}-wood" x2="0" y2="1"><stop stop-color="#f0c48e" /><stop offset="0.16" stop-color="#dda066" /><stop offset="1" stop-color="#b97640" /></linearGradient>
  <linearGradient id="{uid}-steel" x2="0" y2="1"><stop stop-color="#7d8ca9" /><stop offset="0.45" stop-color="#c3cddf" /><stop offset="1" stop-color="#eaf0f8" /></linearGradient>
  <linearGradient id="{uid}-back"><stop stop-color="#8b99b5" /><stop offset="0.45" stop-color="#e3e9f4" /><stop offset="1" stop-color="#a5b2ca" /></linearGradient>
  <linearGradient id="{uid}-hollow"><stop stop-color="#aab6cd" /><stop offset="1" stop-color="#66758f" /></linearGradient>
  <linearGradient id="{uid}-handle"><stop stop-color="#8f9db8" /><stop offset="0.4" stop-color="#f6f8fc" /><stop offset="1" stop-color="#94a1bb" /></linearGradient>
  <linearGradient id="{uid}-grass" x2="0" y2="1"><stop stop-color="#a5dd74" /><stop offset="1" stop-color="#62b553" /></linearGradient>
  <linearGradient id="{uid}-car" x2="0" y2="1"><stop stop-color="#ff8d80" /><stop offset="1" stop-color="#d93a2b" /></linearGradient>
  <linearGradient id="{uid}-paper" x2="1" y2="1"><stop stop-color="#fff" /><stop offset="1" stop-color="#d5deef" /></linearGradient>
  <linearGradient id="{uid}-view" x2="0" y2="1"><stop stop-color="#8fd0fb" /><stop offset="1" stop-color="#e6f6ff" /></linearGradient>
  <linearGradient id="{uid}-air" gradientUnits="userSpaceOnUse" x1="230" x2="330" y1="0" y2="0"><stop stop-color="#4fa8ee" /><stop offset="1" stop-color="#4fa8ee" stop-opacity="0" /></linearGradient>
  <clipPath id="{uid}-head"><rect x="-10" y="-10" width="107" height="220" /></clipPath>
</defs>

<g transform="translate(200 150) scale({cam.z}) translate({-cam.x} {-cam.y})">
  <rect x="-20" y="-20" width="1260" height="340" fill="url(#{uid}-tiles)" /><rect x="-20" y="-20" width="1260" height="340" fill="url(#{uid}-light)" />
  <rect x="-20" y="246" width="1260" height="70" fill="url(#{uid}-wood)" /><rect x="-20" y="246" width="1260" height="3" fill="#fff" opacity="0.45" />
  <!-- askı ve havlu -->
  <rect x="-20" y="8" width="222" height="7" rx="3.5" fill="url(#{uid}-steel)" stroke="#76849f" stroke-width="0.6" /><circle cx="198" cy="11.5" r="6" fill="#c3cddf" stroke="#76849f" stroke-width="0.8" />
  <path d="M22 13H74V96Q61 92 48 96T22 96Z" fill="#fff" /><path d="M22 13H74V20H22Z" fill="#0b1b3a" opacity="0.08" />
  {#each [40, 52, 64, 76] as y (y)}<path d="M22 {y}H74" stroke="#f0705f" stroke-width="5" opacity="0.85" />{/each}
  <path d="M60 14V93" stroke="#0b1b3a" stroke-width="7" opacity="0.05" />
  <Sprite src={teapot} x={52} y={222} size={66} /><Sprite src={plant} x={378} y={217} size={66} />
  {@render basin(196, 131, land.x)}
  <!-- musluk -->
  <g fill="none" stroke-linecap="round">
    <path d="M315 246V66A50 50 0 0 0 215 66V70" stroke="#6d7c98" stroke-width="22" stroke-linecap="butt" /><path d="M315 246V66A50 50 0 0 0 215 66V70" stroke="#c9d3e4" stroke-width="18.5" stroke-linecap="butt" />
    <path d="M321 244V66A56 56 0 0 0 304.6 26.4M221 68V66A44 44 0 0 1 296 35" stroke="#8796b3" stroke-width="4" opacity="0.55" /><path d="M310.5 244V72M210 66A55 55 0 0 1 296 21.5" stroke="#fff" stroke-width="5" opacity="0.92" />
    <path d="M322 212L340 201" stroke="#8796b3" stroke-width="7" />
  </g>
  <circle cx="342" cy="200" r="7" fill="#e0453a" /><circle cx="340" cy="198" r="2.4" fill="#fff" opacity="0.8" />
  <rect x="297" y="240" width="36" height="13" rx="5" fill="url(#{uid}-steel)" stroke="#6d7c98" stroke-width="0.8" /><rect x="202" y="68" width="26" height="9" rx="3" fill="url(#{uid}-steel)" stroke="#6d7c98" stroke-width="0.8" />

  {#if step < 5 && road < 0.99}
    <Stream line={stream} {t} shine={1 - close} count={20} /><Stream line={stream} t={t * slow} shine={close} opacity={close} count={20} />
    {@render splash(land.x)}
    <circle cx={hook} cy="12" r="6.5" fill="none" stroke="#5f6f8d" stroke-width="2.6" />
    <g transform="translate({hook} {HOOK}) rotate({-degrees(tilt)})">
      <path d="M0 -4V17" stroke="#d9534a" stroke-width="2.2" /><circle cy="17" r="3" fill="none" stroke="#d9534a" stroke-width="1.8" />
      <path d="M-13.5 104C-12.5 86-9 74-6.5 54L-6 22A6 6 0 0 1 6 22L5 56C3 76-3.5 86-7.5 104Z" fill="url(#{uid}-handle)" stroke="#76849f" /><circle cy="22" r="2.4" fill="#5b6884" />
      <g transform="translate({CX} {CY})">{@render scoop(R, -1.08, 1.05)}</g>
    </g>
    {#if close > 0.01}<path d={dropShape} fill="#fff" opacity={0.62 * close} stroke="#fff" stroke-width="1.4" stroke-linejoin="round" />{/if}
  {/if}

  <!-- 2. adım: aynı kıvrım, bu kez yol -->
  {#if road > 0.01}
    <g opacity={road}>
      <rect x="-20" y="-20" width="440" height="340" fill="url(#{uid}-grass)" />
      <path d={trace(stream)} transform="translate(2 4)" fill="none" stroke="#0b1b3a" stroke-width="36" opacity="0.14" />
      <path d={trace(stream)} fill="none" stroke="#fff" stroke-width="36" /><path d={trace(stream)} fill="none" stroke="#5a6478" stroke-width="31" /><path d={trace(stream)} fill="none" stroke="#ffe08a" stroke-width="1.8" stroke-dasharray="8 7" />
      <Sprite src={tree} x={132} y={138} size={46} /><Sprite src={tree} x={162} y={166} size={34} /><Sprite src={tree} x={290} y={118} size={38} />
      <path d="M{stream[0]!.x} {bowl.y + 12}V262" stroke="#fff" stroke-width="2.4" stroke-dasharray="1 7" stroke-linecap="round" />
      <g transform="translate({stream[0]!.x} {ghost}) rotate(90)" opacity={0.45 * ramp(ghost, bowl.y + 6, bowl.y + 22)}>{@render auto()}</g>
      <g transform="translate({car.x} {car.y}) rotate({degrees(Math.atan2(car.ny, car.nx)) - 90})">{@render auto()}</g>
    </g>
  {/if}

  <!-- pencere -->
  <rect x="648" y="22" width="112" height="104" rx="7" fill="#0b1b3a" opacity="0.1" transform="translate(2 4)" /><rect x="648" y="22" width="112" height="104" rx="7" fill="#fff" />
  <rect x="655" y="29" width="98" height="90" rx="3" fill="url(#{uid}-view)" /><circle cx="684" cy="52" r="8" fill="#fff" opacity="0.95" /><circle cx="694" cy="48" r="10" fill="#fff" opacity="0.95" /><circle cx="704" cy="53" r="7" fill="#fff" opacity="0.95" /><rect x="677" y="52" width="33" height="8" rx="4" fill="#fff" opacity="0.95" />
  <path d="M655 102Q690 88 753 100V116Q753 119 750 119H658Q655 119 655 116Z" fill="#7cc862" /><Sprite src={tree} x={732} y={86} size={38} />
  <path d="M704 29V119M655 74H753" stroke="#fff" stroke-width="5" /><rect x="640" y="124" width="128" height="8" rx="4" fill="#fff" /><rect x="640" y="129" width="128" height="3" rx="1.5" fill="#0b1b3a" opacity="0.1" />
  <Sprite src={lemon} x={770} y={232} size={42} turn={14} /><Sprite src={lemon} x={738} y={238} size={36} turn={-60} />

  <!-- 6. adım: kepçe ve çay kaşığı -->
  {#if step === 5 || (step === 4 && k < 1)}
    {@render basin(1000, 186, turns[0]!.line[LEAVE]!.x - 40)}
    {#each turns as { radius, cy, x, from, to, line } (radius)}
      {@const top = [radius * Math.cos(from), radius * Math.sin(from)] as const}
      <Stream {line} {t} count={18} />
      {@render splash(line[line.length - 1]!.x)}
      <g transform="translate({800 + x - W / 2 - radius} {cy})">
        <path d="M{top[0] - 5} {top[1] + 4}C{top[0] - 5} {top[1] - 20} {top[0] - 1} {top[1] - 30} {top[0] - 1} -140H{top[0] + 9}C{top[0] + 9} {top[1] - 30} {top[0] + 3} {top[1] - 20} {top[0] + 3} {top[1] + 4}Z" fill="url(#{uid}-handle)" stroke="#76849f" />
        {@render scoop(radius, from, to + 0.06)}
      </g>
    {/each}
  {/if}
</g>

<!-- 2. adım -->
{#if road > 0.01}
  {@const side = spot(car, -0.52)}
  <Push x={side.x} y={side.y} turn={side.turn} length={52} thick={15} label="itme" opacity={road * turning(driving)} />
  <Tag x={at(stream[0]!.x, 0).x + 66} y={268} text="itme olmasa" opacity={road} />
{/if}

<!-- 3. adım -->
{#if close > 0.01}
  {@const outside = spot(drop, -1)}
  {@const inside = spot(drop, 1)}
  {@const tap = at(bowl.x + R * Math.cos(0.4), bowl.y + R * Math.sin(0.4))}
  {@const rim = at(bowl.x + (R + W) * Math.cos(0.12), bowl.y + (R + W) * Math.sin(0.12))}
  <Probe d="M64 146C64 196 110 {tap.y} {tap.x} {tap.y}" x={tap.x} y={tap.y} opacity={close} /><Probe d="M326 112C300 140 270 {rim.y} {rim.x} {rim.y}" x={rim.x} y={rim.y} opacity={close} />
  <Gauge x={64} y={104} r={31} stem={12} value={0.74 - pushFor(R) / 100} opacity={close} /><Tag x={64} y={56} text="kaşık yanı" opacity={close} />
  <Gauge x={326} y={84} r={31} stem={0} value={0.74} opacity={close} /><Tag x={326} y={36} text="dış yan" opacity={close} />
  <Push x={outside.x} y={outside.y} turn={outside.turn} length={62} thick={17} opacity={close} />
  <Push x={inside.x} y={inside.y} turn={inside.turn + 180} length={62 - pushFor(R) * turning(parcel)} thick={17 - 7 * turning(parcel)} opacity={close} />
{/if}

<!-- 4. adım -->
{#if during([3], step, k) > 0.01}
  {@const shown = during([3], step, k)}
  {@const hang = at(hook, HOOK)}
  {@const palm = at(bowl.x + 19 * Math.cos(tilt), bowl.y - 19 * Math.sin(tilt))}
  <g opacity={shown}>
    <path d="M{hang.x} {hang.y}V{hang.y + 176}" stroke="#1b2742" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round" opacity="0.6" />
    <path d="M{hang.x} {hang.y + 150}A150 150 0 0 0 {hang.x + 150 * Math.sin(tilt)} {hang.y + 150 * Math.cos(tilt)}L{hang.x} {hang.y}Z" fill="#2f7ff0" opacity="0.14" />
  </g>
  <Push x={palm.x} y={palm.y} turn={-degrees(tilt)} length={46} thick={17} opacity={shown} />
  <Tag x={palm.x - 46 * Math.cos(tilt) - 29} y={palm.y + 46 * Math.sin(tilt)} text="hava" opacity={shown} />
  {#each [0, 1] as i (i)}<path d="M{hang.x - 14 - 9 * i} 7l-6 5l6 5" fill="none" stroke="#26324f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity={shown * (0.35 + 0.65 * loop(t, 1, 0.5 - i * 0.35))} />{/each}
{/if}

<!-- 5. adım -->
{#if blowing > 0.01}
  {@const mid = strip[17]!}
  <g transform="translate({-300 * (1 - blowing)} 0)">
    <path d="M{strip.map(({ x, y }) => `${x} ${y}`).join('L')}L{[...strip].reverse().map(({ x, y }) => `${x + DX} ${y + DY}`).join('L')}Z" transform="translate(3 6)" fill="#0b1b3a" opacity="0.12" />
    <path d="M{strip.map(({ x, y }) => `${x} ${y}`).join('L')}L{[...strip].reverse().map(({ x, y }) => `${x + DX} ${y + DY}`).join('L')}Z" fill="url(#{uid}-paper)" stroke="#9fb0cc" stroke-width="1.2" stroke-linejoin="round" />
    {#each [0.28, 0.52, 0.76] as share (share)}<path d="M{strip.slice(3, 28).map(({ x, y }) => `${x + DX * share} ${y + DY * share}`).join('L')}" fill="none" stroke="#9db7de" stroke-width="1.2" opacity="0.7" />{/each}
    <Stream line={breath} {t} kind="air" count={24} lasts={0.2} tint="url(#{uid}-air)" opacity={blow} />
    <g clip-path="url(#{uid}-head)"><Sprite src={wind} x={82} y={92} size={172} /></g>
    <Push x={mid.x + mid.nx * 3} y={mid.y + mid.ny * 3} turn={degrees(Math.atan2(-mid.ny, -mid.nx))} length={56} thick={18} opacity={blow} />
    <Push x={mid.x + DX - mid.nx * 4} y={mid.y + DY - mid.ny * 4} turn={degrees(Math.atan2(mid.ny, mid.nx))} length={Math.max(12, 56 - 74 * sag)} thick={9} opacity={blow} />
    <Tag x={mid.x + mid.nx * 80} y={mid.y + mid.ny * 80} text="alttaki hava" opacity={step === 4 ? ramp(s, 2.6, 3.2) : 1} />
  </g>
{/if}

<!-- 6. adım -->
{#if during([5], step, k) > 0.01}
  {@const shown = during([5], step, k)}
  {@const left = at(800, 0).x}
  {#each turns as { radius, line, name, x } (name)}
    {@const mid = spot(line[23]!, -1)}
    <Push x={mid.x} y={mid.y} turn={mid.turn} length={pushFor(radius)} thick={15} opacity={shown} />
    <Tag x={left + x + (radius > 50 ? 74 : 14)} y={radius > 50 ? 224 : 246} text={name} opacity={shown} />
    <g transform="translate({left + x - W / 2 - radius} {line[ENTER]!.y})" opacity={shown} stroke-linecap="round">
      <path d="M0 0H{radius}" stroke="#fff" stroke-width="5" /><path d="M0 0H{radius}" stroke="#2f9e52" stroke-width="2.6" stroke-dasharray="4 4.5" /><circle r="4.5" fill="#2f9e52" stroke="#fff" stroke-width="1.6" />
      <text x={radius > 50 ? 18 : -13} y={radius > 50 ? -9 : 5} text-anchor="middle" font-size="16" font-style="italic" font-weight="700" fill="#2f9e52" stroke="#fff" stroke-width="3.5" paint-order="stroke">R</text>
    </g>
  {/each}
  <Equation x={200} y={18} opacity={shown} signs={['=', '÷']} parts={[
    { tex: '∂p/∂n', name: 'basınç artışı', color: '#2f7ff0', width: 100 },
    { tex: 'ρV²', name: 'yoğunluk × hız²', color: '#ef7d14', width: 112 },
    { tex: 'R', name: 'dönüş yarıçapı', color: '#2f9e52', width: 108 },
  ]} />
{/if}
