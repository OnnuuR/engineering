<script lang="ts">
  import { speedShare } from '@/lib/physics/boundarylayer';
  import oak from '../sprites/deciduous-tree.webp?inline';
  import pine from '../sprites/evergreen-tree.webp?inline';
  import { clamp, lerp, loop, mix, ramp, sway, type SceneProps } from '../engine';
  import Equation from '../kit/Equation.svelte';
  import Push from '../kit/Push.svelte';
  import Sky from '../kit/Sky.svelte';
  import Sprite from '../kit/Sprite.svelte';
  import Tag from '../kit/Tag.svelte';

  /**
   * Yolda sola giden yuvarlak bir araba; görüntü arabayla birlikte gider, hava soldan gelir. 1 kaputtaki toz kıpırdamaz;
   * 2 kaputa yaklaşırız: yüzeyde hava durur, yukarı doğru hızlanır (sınır tabaka); 3 önden tavana basınç azalır, hava yüzeyi
   * izler; 4 arkaya yaklaşırız: basınç artar, dipteki hava durur ve geri döner, akış ayrılır; 5 arkası incelince çalkantı
   * küçülür; 6 formül. Mor, sınır tabakanın yavaş havasıdır; kalınlığı görülsün diye büyütülmüştür.
   */
  let { step, t, k, s }: SceneProps = $props();
  const uid = $props.id();
  const SLOW = '#6a3fd6';
  /** Gidenler geçişin başında çekilir, gelenler sonunda belirir. */
  const show = $derived((...steps: number[]) => {
    const [was, is] = [steps.includes(Math.max(0, step - 1)), steps.includes(step)];
    return was && is ? 1 : was ? 1 - ramp(k, 0, 0.4) : is ? ramp(k, 0.55, 1) : 0;
  });

  // ---- arabanın üst çizgisi: noktalardan geçen yumuşak eğri. `tail` arkayı uzatıp inceltir.
  type Point = readonly [number, number];
  function curve(points: readonly Point[]): (x: number) => number {
    const slopes = points.map((_, i) => {
      const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!];
      return (b[1] - a[1]) / (b[0] - a[0]);
    });
    return (x) => {
      let i = 0;
      while (i < points.length - 2 && points[i + 1]![0] < x) i++;
      const [[x0, y0], [x1, y1]] = [points[i]!, points[i + 1]!];
      const u = clamp((x - x0) / (x1 - x0));
      return lerp(y0, y1, u * u * (3 - 2 * u)) + u * (1 - u) * (x1 - x0) * ((1 - u) * slopes[i]! - u * slopes[i + 1]!);
    };
  }
  const GROUND = 238;
  const FRONT: readonly Point[] = [[90, 203], [97, 189], [112, 182], [132, 178], [156, 173], [172, 157], [190, 143], [214, 137]];
  const ROUND: readonly Point[] = [[242, 141], [268, 155], [290, 176], [304, 199], [309, 214]];
  const LONG: readonly Point[] = [[246, 140], [292, 151], [340, 170], [392, 194], [432, 211]];
  const tail = $derived(step === 4 ? ramp(s, 2.8, 5.2) : step > 4 ? 1 : 0);
  const top = $derived(curve([...FRONT, ...ROUND.map(([x, y], i): Point => [lerp(x, LONG[i]![0], tail), lerp(y, LONG[i]![1], tail)])]));
  const rear = $derived(lerp(309, 432, tail));
  const range = (from: number, to: number, by: number) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);
  const trace = (xs: number[], y: (x: number) => number) => xs.map((x) => `${x.toFixed(1)} ${y(x).toFixed(2)}`).join('L');
  const body = $derived(`M100 224Q86 222 90 203L${trace([...range(91, 170, 1), ...range(172, rear, 2)], top)}Q${rear + 3} ${lerp(222, 217, tail)} ${rear - 9} ${lerp(224, 217, tail)}L300 224Z`);

  // ---- hava. Yüzeyi, ayrılmadan sonra da çalkantının sırtını izleyen en alttaki çizgi:
  const apart = $derived(lerp(252, 398, tail));
  /** 4. adımda akış önce yüzeydedir, sonra kopar. 3. adım yalnızca önü anlatır: arkadaki hava çizilmez (`front`). */
  const off = $derived(step === 3 ? ramp(s, 2.6, 4.6) : step === 2 ? 0 : 1);
  const front = $derived(mix([0, 0, 1, 0], step, k));
  const lifted = $derived.by(() => {
    const [y, tilt] = [top(apart), (top(apart + 2) - top(apart - 2)) / 4];
    return (x: number) => y + 0.06 * (x - apart) + (tilt - 0.06) * 22 * (1 - Math.exp(-(x - apart) / 22));
  });
  const shell = $derived((x: number) => {
    if (x < 90) return GROUND - 35 * Math.exp((x - 90) / 26);
    const near = x <= rear ? top(x) : GROUND - 3 - (GROUND - 3 - top(rear)) * Math.exp(-(x - rear) / 40);
    return x <= apart ? near : lerp(near, lifted(x), off);
  });
  /**
   * Üstteki akım çizgileri: dalgalı bir sınırın üstündeki ideal akışta tümseğin etkisi yükseldikçe yayılıp söner; `h`
   * yüksekliğindeki çizgi, sınırın `h` genişliğinde yumuşatılmış hâli kadar kalkar. Çizgilerin sıklaştığı yerde hava hızlanır.
   */
  const [X0, X1, DX, V] = [-160, 600, 5, 170];
  const LINES = [11, 25, 43, 65, 92, 124] as const;
  const COLUMNS = range(X0, X1, DX);
  const bumps = $derived(COLUMNS.map((x) => GROUND - shell(x)));
  /** Yumuşatmanın payları, `h` için bir kez hesaplanır: iki sütunun uzaklığına göre pay ve her sütunda payların toplamı */
  const kernel = (h: number) => {
    const share = COLUMNS.map((_, d) => 1 / (1 + ((d * DX) / (0.8 * h)) ** 2));
    return { share, all: COLUMNS.map((_, i) => COLUMNS.reduce((sum, _x, j) => sum + share[Math.abs(i - j)]!, 0)) };
  };
  const smooth = (heights: number[], { share, all }: ReturnType<typeof kernel>) =>
    all.map((total, i) => {
      let sum = 0;
      for (let j = 0; j < heights.length; j++) sum += share[Math.abs(i - j)]! * heights[j]!;
      return sum / total;
    });
  const SMOOTHERS = LINES.map((h) => ({ h, near: kernel(h), above: kernel(h + 4) }));
  const tracks = $derived(
    SMOOTHERS.map(({ h, near, above }) => {
      const [low, high] = [smooth(bumps, near), smooth(bumps, above)];
      const times = [0];
      for (let i = 1; i < low.length; i++) times.push(times[i - 1]! + (DX / V) * clamp(1 + (high[i]! - low[i]!) / 4, 0.4, 1.4));
      return { h, times, ys: low.map((b) => GROUND - h - b) };
    }),
  );
  const paths = $derived(tracks.map(({ ys }) => `M${ys.map((y, i) => `${X0 + i * DX} ${y.toFixed(1)}`).join('L')}`));
  const streaks = $derived(
    tracks.flatMap(({ ys, times }, line) => {
      const total = times.at(-1)!;
      const at = (time: number) => {
        let [low, high] = [0, times.length - 1];
        while (high - low > 1) {
          const middle = (low + high) >> 1;
          if (times[middle]! <= time) low = middle;
          else high = middle;
        }
        const u = clamp((time - times[low]!) / (times[high]! - times[low]!));
        return `${(X0 + (low + u) * DX).toFixed(1)} ${lerp(ys[low]!, ys[high]!, u).toFixed(1)}`;
      };
      return range(0, 6, 1).map((i) => {
        const from = (t + ((i + 0.37 * line + 0.3 * ((i * 0.618) % 1)) * total) / 7) % total;
        return `M${[0, 0.04, 0.08, 0.12, 0.16].map((d) => at(Math.min(total, from + d))).join('L')}`;
      });
    }),
  );

  // ---- yüzeydeki yavaş hava (mor): ayrılana dek yüzeyi izler, sonra onunla birlikte havalanır
  const layer = $derived((x: number) => shell(x) - lerp(2, 8, ramp(x, 100, apart)) - 0.05 * Math.max(0, x - apart));
  const skin = $derived.by(() => {
    const xs = range(100, Math.max(apart + 90, 340), 3);
    return `M${trace(xs, shell)}L${trace(xs.reverse(), layer)}Z`;
  });
  /** Dipteki hava ayrılma noktasına yaklaşırken yavaşlar; öbür yandan geri gelenle birlikte yüzeyden kalkar. */
  interface Mote { x: number; y: number; turn: number; back: boolean; seen: number }
  const mote = (x: number, y: (x: number) => number, back: boolean, seen: number): Mote => ({
    x, y: y(x), turn: (Math.atan((y(x + 1) - y(x - 1)) / 2) * 180) / Math.PI + (back ? 180 : 0), back, seen,
  });
  const motes = $derived([
    ...range(0, 7, 1).map((i) => {
      const u = loop(t, 5, i / 8);
      const x = u < 0.62 ? lerp(172, apart - 2, 1 - (1 - u / 0.62) ** (1 + 0.9 * off)) : apart - 2 + 92 * ((u - 0.62) / 0.38) ** 1.3;
      return mote(x, (at) => (shell(at) + layer(at)) / 2, false, Math.min(1, 8 * u, 5 * (1 - u)));
    }),
    ...range(0, 2, 1).map((i) => {
      const u = loop(t, 2.8, i / 3);
      return mote(lerp(rear - 6, apart + 8, u), (at) => top(at) - 4, true, off * Math.min(1, 5 * u, 5 * (1 - u)));
    }),
  ]);

  // ---- çalkantı: arkadaki boşlukta dönen girdaplar ve savrulan yapraklar
  const CURL = `M${range(0, 48, 1).map((i) => {
    const angle = (i / 48) * Math.PI * 3.2;
    const far = 0.06 + (0.94 * i) / 48;
    return `${(far * Math.cos(angle)).toFixed(3)} ${(far * Math.sin(angle)).toFixed(3)}`;
  }).join('L')}`;
  const deep = $derived(GROUND - 4 - lifted(rear));
  const swirls = $derived([
    // Üstteki girdap akışla birlikte (saat yönünde), yere yakın olan ters yönde döner.
    { x: rear + deep * 0.46, y: lifted(rear) + deep * 0.3, r: deep * 0.22, turn: t * 200, side: 1, seen: 1 },
    { x: rear + deep * 0.34, y: GROUND - 5 - deep * 0.17, r: deep * 0.16, turn: -t * 250, side: -1, seen: 1 },
    ...range(0, 5, 1).map((i) => {
      const u = loop(t, 2.8, i / 6);
      const x = rear + 12 + deep * 0.8 + u * 140;
      const side = i % 2 ? 1 : -1;
      return { x, y: lerp(lifted(x), GROUND - 4, side > 0 ? 0.32 : 0.72), r: deep * (0.13 + 0.12 * u), turn: side * (t * 210 + i * 60), side, seen: Math.min(1, 6 * u) * (1 - ramp(u, 0.7, 1)) };
    }),
  ]);
  /** Çalkantının arabayı geri çeken kuvveti, çalkantının boyuyla birlikte küçülür. */
  const pull = $derived(0.82 * deep);
  const LEAF = ['#f0862a', '#e2b02c', '#c8542a', '#8fae3a', '#f0862a', '#e2b02c'];
  const leaves = $derived(
    LEAF.map((color, i) => {
      const u = loop(t, 3.6, i * 0.29);
      const x = rear + 12 + 150 * u + 10 * Math.sin(t * 3 + i * 2);
      return { color, x, y: lerp(lifted(x) + 6, GROUND - 8, 0.5 + 0.44 * Math.sin(t * 2.6 + i * 1.7)), turn: t * 240 * (i % 2 ? 1 : -1) + i * 70, seen: Math.min(1, 5 * u, 5 * (1 - u)) };
    }),
  );

  // ---- kamera: `focus` dünyadaki nokta, `anchor` ekrandaki yeri
  const HOOD = 128;
  const CLOSE = 8;
  const zoom = $derived(Math.exp(mix([1.06, CLOSE, 1.06, 2.3, lerp(1.06, 0.83, tail), 0.83].map(Math.log), step, k)));
  const focus = $derived([mix([200, HOOD, 208, 270, lerp(236, 262, tail), 262], step, k), 150 + mix([0, top(HOOD) - 150, 0, 10, 0, 0], step, k)] as const);
  const anchor = $derived([mix([200, 200, 200, 190, 200, 200], step, k), mix([166, 238, 170, 166, 172, 200], step, k)] as const);
  /** Yakın planda çevre çekilir; çok yakında akım çizgileri ve çalkantı da görünmez. */
  const near = $derived(clamp(zoom - 1.06));
  const wide = $derived(1 - ramp(zoom, 3, 6));
  const wake = $derived(off * (1 - front) * wide);
  const screen = $derived((x: number, y: number) => [anchor[0] + zoom * (x - focus[0]), anchor[1] + zoom * (y - focus[1])] as const);

  // ---- 2. adım: kaputun üstündeki tabaka; hız payları sayfanın laminer profilinden
  const THICK = 118;
  const share = (eta: number) => (eta >= 1 ? 1 : speedShare('laminar', 1, eta));
  const ROWS = [0.13, 0.33, 0.55, 0.79, 1.04, 1.29] as const;
  const tilt = $derived((Math.atan((top(HOOD - 5) - top(HOOD - 11)) / 6) * 180) / Math.PI);
  const over = $derived((x: number, eta: number) => top(x) - (eta * THICK) / CLOSE);
  const GRAINS = range(0, 45, 1).map((i) => ({ x: 100 + i * 1.18 + 0.7 * Math.sin(i * 5), r: 0.42 + 0.5 * ((i * 0.618) % 1), up: i % 5 === 3 ? 0.9 : 0, color: ['#8d6b45', '#b08d60', '#7b5a39', '#c4a376'][i % 4] }));
</script>

<defs>
  <linearGradient id="{uid}-paint" gradientUnits="userSpaceOnUse" x1="0" y1="137" x2="0" y2="224"><stop stop-color="#ffe588" /><stop offset="0.4" stop-color="#fdc52f" /><stop offset="1" stop-color="#e0900c" /></linearGradient>
  <linearGradient id="{uid}-window" x2="0" y2="1"><stop stop-color="#d9f2ff" /><stop offset="1" stop-color="#79bdea" /></linearGradient>
  <linearGradient id="{uid}-road" x2="0" y2="1"><stop stop-color="#8b95a8" /><stop offset="1" stop-color="#6b7488" /></linearGradient>
  <linearGradient id="{uid}-chrome" x2="0" y2="1"><stop stop-color="#f6f9fe" /><stop offset="1" stop-color="#8797b5" /></linearGradient>
  <linearGradient id="{uid}-air" gradientUnits="userSpaceOnUse" x1="215" x2="320"><stop stop-color="#fff" /><stop offset="1" stop-color="#fff" stop-opacity={1 - front} /></linearGradient>
  <linearGradient id="{uid}-skin" gradientUnits="userSpaceOnUse" x1="100" x2={lerp(Math.max(apart + 90, 340), 270, front)}><stop stop-color={SLOW} stop-opacity="0.35" /><stop offset="0.55" stop-color={SLOW} stop-opacity="0.6" /><stop offset="1" stop-color={SLOW} stop-opacity="0" /></linearGradient>
</defs>

<Sky {t} ground={lerp(218, 340, near)} clouds={1 - 0.5 * near} />
{#if near < 0.99}
  <g opacity={1 - near}>
    {#each [[0, 52], [150, 40], [265, 56], [390, 42], [470, 50]] as [from, size], i (i)}<Sprite src={i % 2 ? pine : oak} x={((from! + t * 34) % 540) - 60} y={222 - size! * 0.42} size={size!} />{/each}
  </g>
{/if}

<g transform="translate({anchor[0]} {anchor[1]}) scale({zoom}) translate({-focus[0]} {-focus[1]})">
  <rect x="-300" y="228" width="1100" height="34" fill="url(#{uid}-road)" /><rect x="-300" y="228" width="1100" height="2.5" fill="#c9d1de" />
  {#each range(0, 10, 1) as i (i)}<rect x={((i * 90 + t * 150) % 990) - 280} y="249" width="42" height="4" rx="2" fill="#fff" opacity="0.85" />{/each}
  <ellipse cx={lerp(200, 250, tail)} cy="240" rx={lerp(118, 170, tail)} ry="6" fill="#1b2742" opacity="0.28" />

  <!-- kaputun üstündeki tabaka, yakından -->
  {#if show(1) > 0.01}
    <g opacity={show(1) * ramp(zoom, 5.6, 7.4)}>
      {#each range(0, 7, 1) as i (i)}<path d="M{trace(range(98, 158, 1), top)}L{trace(range(98, 158, 1).reverse(), (x) => over(x, 1 - i / 8))}Z" fill={SLOW} opacity="0.085" />{/each}
      <path d="M{trace(range(98, 158, 1), (x) => over(x, 1))}" fill="none" stroke={SLOW} stroke-width="0.26" stroke-dasharray="0.9 0.8" />
      {#each ROWS as eta, row (eta)}
        {#each [0, 1, 2, 3] as i (i)}
          {@const x = lerp(94, 158, loop(t, 64 / (40 * share(eta)), (i + 0.41 * row) / 4))}
          <path d="M{trace([x, x + 0.4 + 1.8 * share(eta), x + 0.8 + 3.6 * share(eta)], (at) => over(at, eta))}" fill="none" stroke="#fff" stroke-width="0.4" stroke-linecap="round" />
        {/each}
      {/each}
    </g>
  {/if}

  <!-- araba -->
  <path d={body} fill="url(#{uid}-paint)" />
  <path d="M{trace(range(98, rear - 6, 2), (x) => top(x) + 4.5)}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity={0.55 * (1 - 0.6 * ramp(zoom, 2.4, 6))} />
  <path d="M172 171Q178 157 192 149Q200 146.5 211 146.5V171ZM217 146.5Q240 146 256 156Q266 163 270 171H217Z" fill="url(#{uid}-window)" stroke="#c57d0a" stroke-width="1.6" stroke-linejoin="round" />
  <path d="M186 169L199 149M192 169L205 148M228 169L238 149.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity="0.6" />
  <path d="M166 174H276M213 174V216" stroke="#c57d0a" stroke-width="1.4" opacity="0.65" /><rect x="219" y="181" width="13" height="3.6" rx="1.8" fill="url(#{uid}-chrome)" />
  <path d="M94 216H306" stroke="#c57d0a" stroke-width="2" opacity="0.4" />
  <circle cx="98" cy="203" r="7.5" fill="url(#{uid}-chrome)" /><circle cx="97.5" cy="203" r="5.4" fill="#fffbe0" /><rect x="83" y="215" width="26" height="6.5" rx="3.2" fill="url(#{uid}-chrome)" />
  <ellipse cx={rear - lerp(5, 13, tail)} cy={lerp(206, 209, tail)} rx="3.6" ry={lerp(6, 3, tail)} fill="#e5392d" />
  {#each [136, 262] as cx (cx)}
    <path d="M{cx - 27} 224A27 27 0 0 1 {cx + 27} 224Z" fill="#a4660a" /><circle {cx} cy="220" r="19" fill="#2a3350" /><circle {cx} cy="220" r="18" fill="none" stroke="#4b5676" stroke-width="2" />
    <circle {cx} cy="220" r="10.5" fill="url(#{uid}-chrome)" />
    <g transform="translate({cx} 220) rotate({-((t * 560) % 360)})">{#each [0, 72, 144, 216, 288] as a (a)}<circle cx="0" cy="-6.3" r="1.9" fill="#5d6c8c" transform="rotate({a})" />{/each}</g><circle {cx} cy="220" r="2.6" fill="#5d6c8c" />
  {/each}
  <path d="M{trace(range(99, 155, 1), (x) => top(x) - 0.2)}" fill="none" stroke="#b08d60" stroke-width="1.1" stroke-linecap="round" opacity="0.8" />
  {#each GRAINS as grain, i (i)}<circle cx={grain.x} cy={top(grain.x) - grain.r * 0.5 - 0.3 - grain.up} r={grain.r} fill={grain.color} />{/each}

  <!-- hava -->
  <g fill="none" stroke="url(#{uid}-air)" stroke-linecap="round" stroke-linejoin="round" opacity={wide}>
    {#each paths as d, i (i)}<path {d} stroke-width={1.3 / Math.sqrt(zoom)} opacity={0.45 * show(2, 3, 4, 5)} />{/each}
    {#each streaks as d, i (i)}<path {d} stroke-width={2.7 / Math.sqrt(zoom)} />{/each}
  </g>
  {#if show(2, 3, 4, 5) > 0.01}
    <g opacity={show(2, 3, 4, 5)}>
      <path d={skin} fill="url(#{uid}-skin)" />
      {#if show(3) > 0.01}
        {#each motes as { x, y, turn, back, seen }, i (i)}<path d="M-4.2 0H2M-0.6 -2.5L2.3 0L-0.6 2.5" transform="translate({x.toFixed(1)} {y.toFixed(1)}) rotate({turn.toFixed(0)})" fill="none" stroke={back ? SLOW : '#fff'} stroke-width={back ? 1.9 : 1.5} stroke-linecap="round" stroke-linejoin="round" opacity={seen * show(3)} />{/each}
      {/if}
    </g>
  {/if}
  {#each swirls as { x, y, r, turn, side, seen }, i (i)}
    <path d={CURL} transform="translate({x.toFixed(1)} {y.toFixed(1)}) rotate({turn.toFixed(0)}) scale({(r * side).toFixed(2)} {r.toFixed(2)})" fill="none" stroke="#fff" stroke-width={(Math.min(2.5 / Math.sqrt(zoom), 0.26 * r) / r).toFixed(3)} stroke-linecap="round" opacity={0.9 * seen * wake} />
  {/each}
  {#each leaves as { color, x, y, turn, seen }, i (i)}
    <path d="M0 -6.5C6 -3 5 4 0 6.5C-5 4 -6 -3 0 -6.5ZM0 -5V9" transform="translate({x.toFixed(1)} {y.toFixed(1)}) rotate({turn.toFixed(0)}) scale({(1 / Math.sqrt(zoom)).toFixed(2)})" fill={color} stroke="#8a4a1a" stroke-width="0.8" opacity={seen * wake} />
  {/each}
</g>

<!-- 1 -->
<Push x={26} y={226} length={42} turn={180} tone="speed" thick={11} label="hız" opacity={show(0)} />
<Tag x={96} y={118} text="toz" size={15} lead={screen(120, top(120) - 1)} opacity={show(0)} />

<!-- 2: hız okları -->
{#if show(1) > 0.01}
  {@const foot = screen(HOOD - 8, top(HOOD - 8))}
  <g opacity={show(1)}>
    <g transform="translate({foot[0]} {foot[1]}) rotate({tilt})">
      <path d="M0 0V{-1.4 * THICK}" stroke="#1b2742" stroke-width="2.5" stroke-linecap="round" />
      {#each ROWS as eta, row (eta)}
        {@const long = (6 + 124 * share(eta)) * ramp(s, 0.9 + 0.16 * row, 1.8 + 0.16 * row)}
        <Push x={long + 2} y={-eta * THICK} length={long} tone="speed" thick={11} />
      {/each}
    </g>
    <Tag x={318} y={44} text="tam hız" size={15} tone="#c25f06" opacity={ramp(s, 1.9, 2.4)} />
    <Tag x={328} y={130} text="sınır tabaka" size={15} tone="#5a2fc4" opacity={ramp(s, 1.4, 2)} />
    <Tag x={318} y={264} text="toz: hız sıfır" size={15} opacity={ramp(s, 1.2, 1.8)} />
  </g>
{/if}

<!-- 3: önden tavana -->
{#if show(2) > 0.01}
  {@const [tipX, tipY] = screen(182, 131)}
  <g opacity={show(2)}>
    <Push x={tipX + 4 * sway(t, 1.4)} y={tipY - 2 * sway(t, 1.4)} length={62} turn={-33} thick={15} />
    <Tag x={68} y={144} text="yüksek basınç" size={14.5} tone="#1d5fd6" lead={screen(90, 201)} /><Tag x={238} y={112} text="düşük basınç" size={14.5} tone="#1d5fd6" lead={screen(216, 137)} />
  </g>
{/if}

<!-- 4: ayrılma -->
{#if show(3) > 0.01}
  {@const [pointX, pointY] = screen(apart, top(apart))}
  {@const [tipX, tipY] = screen(300, 164)}
  <g opacity={show(3)}>
    <Push x={tipX - 5 * sway(t, 1.2)} y={tipY - 3 * sway(t, 1.2)} length={74 * ramp(s, 1.2, 2.4)} turn={212} thick={16} />
    <Tag x={340} y={254} text="basınç" size={15} tone="#1d5fd6" opacity={ramp(s, 1.6, 2.2)} />
    <Tag x={66} y={46} text="yavaş hava" size={14.5} tone="#5a2fc4" lead={screen(206, layer(206) + 2.5)} />
    <circle cx={pointX} cy={pointY} r="6" fill="#d93a2b" stroke="#fff" stroke-width="2" opacity={ramp(s, 3.8, 4.4)} />
    <Tag x={272} y={46} text="ayrılma noktası" size={14.5} tone="#d93a2b" lead={[pointX, pointY]} opacity={ramp(s, 3.8, 4.4)} />
  </g>
{/if}

<!-- 5: çalkantı arabayı geri çeker; arkası incelince ikisi de küçülür -->
{#if show(4) > 0.01}
  {@const [doorX, doorY] = screen(170, 201)}
  {@const behind = rear + lerp(44, 30, tail)}
  <g opacity={show(4)}>
    <Push x={doorX + pull} y={doorY} length={pull} tone="warn" thick={14} />
    <Tag x={doorX + 31} y={doorY + 59} text="geri çeker" size={14.5} tone="#d93a2b" />
    <Tag x={342} y={lerp(112, 156, tail)} text="çalkantı" size={14.5} lead={screen(behind, lifted(behind) + deep * 0.2)} />
  </g>
{/if}

<!-- 6: formül; V gelen havanın, U yüzeyin üstündeki havanın hızı -->
{#if show(5) > 0.01}
  {@const [pointX, pointY] = screen(apart, top(apart))}
  <g opacity={show(5)}>
    <Push x={66} y={176} length={54} tone="speed" thick={11} label="V" />
    <Push x={358} y={176} length={54 * 0.7} tone="speed" thick={11} label="U" />
    <circle cx={pointX} cy={pointY} r="5" fill="#d93a2b" stroke="#fff" stroke-width="2" />
    <Tag x={258} y={283} text="ayrılma noktası" size={14.5} tone="#d93a2b" lead={[pointX, pointY]} />
  </g>
{/if}
<Equation x={200} y={18} opacity={show(5)} signs={['=', '−']} parts={[
  { tex: 'p − p₁', name: 'basınç artışı', color: '#2f7ff0', width: 96 },
  { tex: '½ρV²', name: 'ilk hız payı', color: '#ef7d14', width: 88 },
  { tex: '½ρU²', name: 'kalan hız payı', color: '#ef7d14', width: 100 },
]} />
