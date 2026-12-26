<script lang="ts">
  import car from '../sprites/automobile.webp?inline';
  import tree from '../sprites/deciduous-tree.webp?inline';
  import pine from '../sprites/evergreen-tree.webp?inline';
  import { isa } from '@/lib/physics/atmosphere';
  import { clamp, during, ease, lerp, loop, mix, ramp, seaPath, sway, type SceneProps } from '../engine';
  import Airliner from '../kit/Airliner.svelte';
  import Around from '../kit/Around.svelte';
  import { laneOf } from '../kit/around';
  import Equation from '../kit/Equation.svelte';
  import Push from '../kit/Push.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Tag from '../kit/Tag.svelte';

  /**
   * Uçan uçak ve burnundaki tüp: 1 araba tekerleğinden, uçak tüpünden; 2 yakın çekim, hava ağızda durur; 3 basınç yükselir;
   * 4 yandaki delikler; 5 fark hızla büyür; 6 yükseldikçe hava seyrelir; 7 denklem.
   *
   * Yakın çekimde uçak `ZOOM` kat büyür. Havanın yolu kör burunlu cismin çevresindeki gerçek akıştır (`kit/around.ts`);
   * göstergedeki turuncu dilim ½ρV² ile, yani hızın karesiyle açılır. 6. adımda çizgilerin sıklığı standart atmosferindir.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();

  // ---- yakın çekimin ölçüleri; başlangıç noktası uçağın burnunun ucu
  const ZOOM = 9;
  const MOUTH = -178;
  const TUBE = 26;
  const HOLE = -78;
  const AIR = { x0: -300, x1: 140, bodies: [{ nose: MOUTH, r: TUBE }, { nose: 0, r: 215, backdrop: true }] };
  const TUBE_PATH = `M${MOUTH} -10C${MOUTH + 4} -20 ${MOUTH + 20} ${-TUBE} ${MOUTH + 48} ${-TUBE}H14V${TUBE}H${MOUTH + 48}C${MOUTH + 20} ${TUBE} ${MOUTH + 4} 20 ${MOUTH} 10Z`;
  /** Havanın akış hızı [birim/s] */
  const SPEED = 104;

  /** Yazılar sırayla: eskisi sönmeden yenisi belirmez. */
  const words = (steps: readonly number[]) => ramp(during(steps, step, k), 0.5, 1);

  // ---- kamera: burnun ekrandaki yeri ve büyütme
  const zoom = $derived(Math.exp(mix([0, 1, 1, 1, 1, -0.2, 1].map((share) => share * Math.log(ZOOM)), step, k)));
  const climb = $derived(ramp(s, 0.7, 5));
  const nose = $derived({
    x: mix([106, 274, 274, 274, 274, 138, 274], step, k),
    y: step === 5 ? lerp(lerp(150, 214, ease(k)), 78, climb) : step === 6 ? lerp(78, 206, ease(k)) : mix([98, 150], step, k),
  });
  const pitch = $derived(step === 5 ? 11 * Math.sin(Math.PI * climb) : 0);
  const close = $derived(during([1, 2, 3, 4, 6], step, k));
  const road = $derived(during([0], step, k));
  const high = $derived(during([5], step, k));

  // ---- hız: 5. adımda uçak hızlanır; alınan yol hızın toplamıdır
  const FAST = 1.9;
  const [FROM, TO] = [1.2, 4.2];
  const speed = $derived(step === 4 ? 1 + (FAST - 1) * ramp(s, FROM, TO) : 1);
  const travel = $derived.by(() => {
    if (step !== 4) return SPEED * t;
    const u = clamp((s - FROM) / (TO - FROM));
    return SPEED * (t + (FAST - 1) * ((TO - FROM) * (u ** 3 - u ** 4 / 2) + Math.max(0, s - TO)));
  });

  // ---- iki basınç, göstergenin kesri: durma = statik + pay · V²
  const STATIC = 0.15;
  const settle = (time: number) => (time <= 0 ? 0 : 1 - Math.exp(-2.4 * time) * Math.cos(5 * time));
  const difference = $derived(0.22 * speed ** 2 * (step < 2 ? 0 : step === 2 ? settle(s - 0.8) : 1));
  const total = $derived(STATIC + difference);
  const glow = $derived(clamp(difference / 0.8));

  // ---- izlenen hava parçası: 2. adımda eksende ağza gelip durur, 4. adımda yandan durmadan geçer
  const centre = laneOf(0.4, AIR);
  const side = laneOf(-24, AIR);
  const PERIOD = 3.6;
  const parcel = $derived.by(() => {
    const passes = step === 3;
    const run = loop(s, PERIOD) * PERIOD;
    const lane = passes ? side : centre;
    const [at, next] = [lane.at(run * SPEED), lane.at(run * SPEED + 8)];
    const limit = MOUTH - 6;
    const moving = passes || at.x < limit;
    // Ağza yaklaşınca hız oku küçülür, tüpün içine uzanmaz
    const room = passes ? 99 : Math.max(0, MOUTH - at.x - 15);
    return { x: moving ? at.x : limit, y: passes ? at.y : 0, arrow: moving ? Math.min(room, 38 * clamp((next.x - at.x) / 8)) : 0, opacity: 1 - ramp(run, PERIOD - 0.5, PERIOD) };
  });
  const tracked = $derived(during([1, 3], step, k));

  // ---- gösterge
  const DIAL = 45;
  const angle = (value: number) => -125 + 250 * clamp(value);
  const polar = (degrees: number, radius: number) => {
    const a = ((degrees - 90) * Math.PI) / 180;
    return `${(radius * Math.cos(a)).toFixed(2)} ${(radius * Math.sin(a)).toFixed(2)}`;
  };
  const wedge = $derived(`M0 0L${polar(angle(STATIC), DIAL * 0.72)}A${DIAL * 0.72} ${DIAL * 0.72} 0 ${angle(total) - angle(STATIC) > 180 ? 1 : 0} 1 ${polar(angle(total), DIAL * 0.72)}Z`);
  const panel = $derived(during([2, 3, 4, 6], step, k));
  const both = $derived(during([3, 4, 6], step, k));
  const apart = $derived(during([4, 6], step, k));

  // ---- 6. adım: sahnenin altı deniz seviyesi, üstü 8,5 km; hava çizgilerinin sıklığı yoğunlukla orantılı
  const SEA = 258;
  const grains = (() => {
    const rows = Array.from({ length: SEA }, (_, y) => isa((8.5 * (SEA - y)) / SEA).density);
    const sum = rows.reduce((a, b) => a + b, 0);
    /** Sırası karışık görünen, hep aynı kalan sayı: 0 ile 1 arası */
    const scatter = (i: number, seed: number) => Math.abs((Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453) % 1);
    const COUNT = 190;
    let passed = 0;
    let row = 0;
    return Array.from({ length: COUNT }, (_, i) => {
      while (row < SEA - 1 && passed + rows[row]! < ((i + 0.5) / COUNT) * sum) passed += rows[row++]!;
      return { x: ((i * 0.61803398875) % 1) * 470 + 26 * scatter(i, 1), y: row + 9 * (scatter(i, 2) - 0.5), pace: 66 + 18 * scatter(i, 3) };
    });
  })();
</script>

<defs>
  <linearGradient id="{uid}-sky" x2="0" y2="1"><stop stop-color="#5bb4f7" /><stop offset="1" stop-color="#cdeeff" /></linearGradient>
  <linearGradient id="{uid}-near" x2="0" y2="1"><stop stop-color="#3f9ff0" /><stop offset="1" stop-color="#8fd0fb" /></linearGradient>
  <linearGradient id="{uid}-deep" x2="0" y2="1"><stop stop-color="#2f7fdc" /><stop offset="1" stop-color="#8fd0fb" /></linearGradient>
  <linearGradient id="{uid}-grass" x2="0" y2="1"><stop stop-color="#b4e67f" /><stop offset="1" stop-color="#55ab4c" /></linearGradient>
  <linearGradient id="{uid}-rock" x2="0.5" y2="1"><stop stop-color="#b98a72" /><stop offset="1" stop-color="#7f5a4c" /></linearGradient>
  <linearGradient id="{uid}-metal" x2="0" y2="1"><stop stop-color="#fbfcff" /><stop offset="0.3" stop-color="#d3dcec" /><stop offset="1" stop-color="#6d7ea2" /></linearGradient>
  <linearGradient id="{uid}-rim" x2="0.6" y2="1"><stop stop-color="#fff" /><stop offset="1" stop-color="#7f8eae" /></linearGradient>
  <radialGradient id="{uid}-press"><stop stop-color="#0f49b8" /><stop offset="0.45" stop-color="#1f62d8" stop-opacity="0.75" /><stop offset="1" stop-color="#2f7ff0" stop-opacity="0" /></radialGradient>
</defs>

{#snippet cloud(x: number, y: number, size: number)}
  <g transform="translate({x} {y}) scale({size})"><ellipse rx="26" ry="11" /><circle cx="-10" cy="-7" r="11" /><circle cx="7" cy="-10" r="14" /></g>
{/snippet}

<rect width="400" height="300" fill="url(#{uid}-sky)" />
<g fill="#fff" opacity={0.92 * road}>
  {#each [[26, 330, 30, 1], [17, 200, 160, 0.6], [34, 60, 176, 0.8]] as [pace, start, y, size], i (i)}{@render cloud(((start! + t * pace!) % 540) - 70, y!, size!)}{/each}
</g>
<rect width="400" height="300" fill="url(#{uid}-near)" opacity={close} />

{#if high > 0.01}
  <g opacity={high}>
    <rect width="400" height="300" fill="url(#{uid}-deep)" />
    <g stroke="#fff" stroke-width="2.4" stroke-linecap="round">
      {#each grains as { x, y, pace }, i (i)}<path d="M{(((x + t * pace) % 470) - 40).toFixed(1)} {y.toFixed(1)}h{(pace / 8).toFixed(1)}" opacity={0.6 + 0.36 * ((i * 0.37) % 1)} />{/each}
    </g>
    <path d="M214 {SEA + 4}C262 236 292 172 312 146Q324 132 337 147C360 176 384 220 420 236V{SEA + 4}Z" fill="url(#{uid}-rock)" />
    <path d="M291 176C300 162 307 152 312 146Q324 132 337 147C343 154 350 165 357 175C350 181 345 171 337 176S325 187 318 178 299 183 291 176Z" fill="#fff" />
    <path d="M205 {SEA + 4}C244 238 280 234 316 244S380 236 410 240V{SEA + 4}Z" fill="url(#{uid}-grass)" />
    <path d={seaPath(0, 400, SEA, 300, t, 2.2)} fill="#2e97ef" /><path d={seaPath(0, 400, SEA + 13, 300, t * 0.8 + 3, 2)} fill="#1c78d2" opacity="0.6" />
  </g>
{/if}

{#if road > 0.01}
  <!-- Araba ve yol; kamera burna yaklaşınca büyüyüp kadrajdan çıkar -->
  <g transform="translate({nose.x} {nose.y}) scale({zoom}) translate(-106 -98)" opacity={road}>
    <path d="M-60 208Q60 197 200 206T460 202V330H-60Z" fill="url(#{uid}-grass)" />
    {#each [[pine, 0, 46], [tree, 150, 54], [pine, 236, 36], [tree, 392, 46]] as [src, start, size], i (i)}
      <Sprite src={String(src)} x={((Number(start) + t * 62) % 520) - 60} y={211 - Number(size) / 2} size={Number(size)} />
    {/each}
    <rect x="-60" y="232" width="520" height="46" fill="#5d6780" /><rect x="-60" y="232" width="520" height="3" fill="#8892aa" />
    <path d="M-60 256H460" stroke="#fff" stroke-width="3" stroke-dasharray="26 24" stroke-dashoffset={-((t * 118) % 50)} opacity="0.85" />
    <ellipse cx="110" cy="270" rx="50" ry="4" fill="#0b1b3a" opacity="0.28" />
    <Sprite src={car} x={110} y={230 + 0.5 * sway(t, 0.42)} size={112} />
    {#each [79.6, 140.6] as x (x)}
      <g transform="translate({x} 253.4) rotate({(-t * 118 * 57.3) / 14})">
        <circle r="8" fill="#dfe5f3" /><path d="M0 0V-7.4M0 0L7 -2.3M0 0L4.4 6M0 0L-4.4 6M0 0L-7 -2.3" stroke="#6c7797" stroke-width="2.2" stroke-linecap="round" /><circle r="2.4" fill="#f7f9ff" />
      </g>
    {/each}
  </g>
{/if}

<!-- Yakın çekim: tüpün çevresinden akan hava -->
<g transform="translate({nose.x} {nose.y}) scale({zoom / ZOOM})" opacity={close}>
  <Around {...AIR} axis={0} half={160} {travel} trail={26 * speed} lanes={14} gap={112} guide={0.2} opacity={0.95 - 0.3 * tracked} />
  <circle cx={MOUTH - 3} r="38" fill="url(#{uid}-press)" opacity={0.2 + 0.8 * glow} />
</g>

<!-- Tüp uçağa bağlıdır: uzaktan ince bir çubuk, yakından kesiti görünen iki kanallı tüp -->
<g transform="translate({nose.x} {nose.y}) scale({zoom / ZOOM}) rotate({pitch})"><path d={TUBE_PATH} fill="url(#{uid}-metal)" stroke="#5d6d90" stroke-width="1.4" /></g>
<Airliner x={nose.x} y={nose.y} scale={zoom} {pitch} />

{#if close > 0.01}
  <g transform="translate({nose.x} {nose.y}) scale({zoom / ZOOM})" opacity={close}>
    <rect x="-9" y="-33" width="17" height="66" rx="6" fill="url(#{uid}-metal)" stroke="#5d6d90" stroke-width="1.2" /><rect x="-5.5" y="-29" width="4" height="58" rx="2" fill="#fff" opacity="0.6" />
    <g opacity={panel}><circle cx="70" r="57" fill="#22335c" /><circle cx="70" r="57" fill="none" stroke="#c4cfe4" stroke-width="4" /></g>

    <!-- yan delikler ve halka kanal: statik basınç -->
    {#each ['#8b9bba', '#8cc4ff'] as fill, i (i)}
      <g {fill} opacity={i ? both : 1}>
        <path d="M{MOUTH + 62} -20.5H{lerp(4, 30, panel)}V-13.5H{MOUTH + 62}Q{MOUTH + 56} -17 {MOUTH + 62} -20.5ZM{MOUTH + 62} 20.5H{lerp(4, 30, panel)}V13.5H{MOUTH + 62}Q{MOUTH + 56} 17 {MOUTH + 62} 20.5Z" />
        <rect x={HOLE - 7} y="-27.2" width="14" height="8" /><rect x={HOLE - 7} y="19.2" width="14" height="8" />
      </g>
    {/each}
    <!-- orta kanal: durma basıncı -->
    {#each ['#8cc4ff', '#134fc0'] as fill, i (i)}<path d="M{MOUTH - 1} -9H{lerp(4, 30, panel)}V9H{MOUTH - 1}Z" {fill} opacity={i ? 0.12 + 0.88 * glow : 1} />{/each}
    <path d="M{MOUTH} -9H{lerp(4, 30, panel)}M{MOUTH} 9H{lerp(4, 30, panel)}" stroke="#5d6d90" stroke-width="1.6" />
    {#each Array.from({ length: 11 }, (_, i) => i) as i (i)}
      <circle cx={MOUTH + 10 + i * 16.4 + 1.1 * sway(t, 1.3 + 0.17 * (i % 5), i * 2.1)} cy={4.4 * (((i * 0.618) % 1) * 2 - 1) + 0.9 * sway(t, 1.1 + 0.13 * (i % 4), i)} r="2" fill="#fff" />
      <circle cx={MOUTH + 70 + i * 10.4} cy={(i % 2 ? 17 : -17) + 0.7 * sway(t, 1.2 + 0.11 * (i % 5), i * 1.7)} r="1.6" fill="#fff" opacity={both} />
    {/each}
    <Push x={MOUTH + 6 + 3 * sway(t, 1.1)} y={0} length={42} thick={15} opacity={words([2])} />
    {#each [-26, 26] as y (y)}<circle cx={HOLE} cy={y} r={13 + 2 * sway(t, 1.4)} fill="none" stroke="#fff" stroke-width="2.6" opacity={words([3])} />{/each}

    {#if tracked > 0.01}
      <g opacity={tracked * parcel.opacity}>
        <Push x={parcel.x + 13 + parcel.arrow} y={parcel.y} length={parcel.arrow} tone="speed" thick={10} />
        <circle cx={parcel.x} cy={parcel.y} r="9" fill="#fff" stroke="#1b5fc4" stroke-width="1.6" /><circle cx={parcel.x - 2.6} cy={parcel.y - 2.8} r="2.4" fill="#cfe6ff" />
      </g>
    {/if}

    {#if panel > 0.01}
      <g transform="translate(70 0)" opacity={panel}>
        <circle r={DIAL} fill="url(#{uid}-rim)" /><circle r={DIAL * 0.88} fill="#fcfdff" />
        <path d="M{polar(-125, DIAL * 0.76)}A{DIAL * 0.76} {DIAL * 0.76} 0 1 1 {polar(125, DIAL * 0.76)}" fill="none" stroke="#dbe3f0" stroke-width="5" stroke-linecap="round" />
        <path d={wedge} fill="#ef7d14" opacity={0.88 * apart} />
        {#each Array.from({ length: 11 }, (_, i) => -125 + 25 * i) as at (at)}<path d="M{polar(at, DIAL * 0.8)}L{polar(at, DIAL * 0.68)}" stroke="#8e9bb6" stroke-width="1.6" />{/each}
        <path d="M0 0L{polar(angle(STATIC), DIAL * 0.66)}" stroke="#5aa8ff" stroke-width="5" stroke-linecap="round" opacity={both} />
        <path d="M0 0L{polar(angle(total), DIAL * 0.7)}" stroke="#1650c2" stroke-width="5" stroke-linecap="round" />
        <circle r="6" fill="#1b2742" /><circle cx="-1.6" cy="-1.8" r="1.8" fill="#fff" opacity="0.6" />
        <text y="27" text-anchor="middle" font-size="12" font-weight="700" fill="#1b2742">{step > 3 ? 'hız' : 'basınç'}</text>
      </g>
    {/if}
  </g>
{/if}

<!-- 1. adım -->
<circle cx={nose.x - 11} cy={nose.y} r={17 + 2.5 * sway(t, 1.4)} fill="none" stroke="#fff" stroke-width="3" opacity={words([0])} />
<Tag x={64} y={44} text="Pitot tüpü" size={14} lead={[91, 93]} opacity={words([0])} />
<Tag x={226} y={279} text="tekerlek" size={14} lead={[150, 261]} opacity={words([0])} />

<!-- 2-5. adımlar -->
<Tag x={108} y={60} text="hava burada durur" lead={[92, 136]} opacity={words([1])} />
<Tag x={112} y={60} text="durma basıncı" size={14} tone="#1650c2" lead={[120, 146]} opacity={words([2, 3])} />
<Tag x={150} y={248} text="statik basınç" size={14} tone="#2f7ff0" lead={[196, 178]} opacity={words([3])} />
{#each [42, 262] as y (y)}<Push x={26 + 40 * speed} {y} length={38 * speed} tone="speed" thick={14} label={y === 42 ? 'hız' : undefined} opacity={words([4])} />{/each}
<Tag x={208} y={62} text="fark" size={15} tone="#d96a08" lead={[334, 122]} opacity={words([4])} />

<!-- 6. adım -->
{#if high > 0.01}
  <g opacity={words([5])}>
    <Tag x={66} y={26} text="seyrek hava" /><Tag x={66} y={234} text="yoğun hava" />
    <g transform="translate(346 60)">
      <circle cy="3" r="39" fill="#0b1b3a" opacity="0.2" /><circle r="38" fill="url(#{uid}-rim)" /><circle r="33" fill="#fcfdff" />
      <path d="M{polar(-125, 28)}A28 28 0 1 1 {polar(125, 28)}" fill="none" stroke="#dbe3f0" stroke-width="5" stroke-linecap="round" />
      <text y={8 + 1.4 * sway(t, 1.2)} text-anchor="middle" font-size="28" font-weight="800" fill="#ef7d14">?</text>
      <text y="25" text-anchor="middle" font-size="12" font-weight="700" fill="#1b2742">hız</text>
    </g>
  </g>
{/if}

<!-- 7. adım -->
<Tag x={112} y={134} text="p₀" size={16} tone="#1650c2" lead={[98, 202]} opacity={words([6])} />
<Tag x={196} y={134} text="p" size={16} tone="#2f7ff0" lead={[196, 180]} opacity={words([6])} />
<Push x={62} y={262} length={46} tone="speed" thick={13} label="V" opacity={words([6])} />
<Equation x={200} y={24} opacity={words([6])} signs={['=', '×']} parts={[
  { tex: 'p₀ − p', name: 'basınç farkı', color: '#2f7ff0', width: 98 },
  { tex: '½ρ', name: 'havanın yoğunluğu', color: '#5a6b91', width: 126 },
  { tex: 'V²', name: 'hızın karesi', color: '#ef7d14', width: 90 },
]} />
