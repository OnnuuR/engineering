<svelte:options css="injected" />

<script lang="ts">
  import type { Verdict } from '@/lib/content/classify';
  import type { ClassifyFigureName } from './index';

  /**
   * Örneklerin ortak görsel dili: iddianın karşılaştırdığı iki yer (1 ve 2, adlarıyla), akış ve,
   * hükümden sonra, aralarındaki yol ile "arada ne var". Hükümden önce yol çizilmez: süreklisi "aynı
   * akış", kesik ve çarpılısı "iki ayrı akış" demektir. Çizimler ölçekli değildir.
   *
   * Yazılar 16 birimdir: 320 px'lik telefonda 12 px'in altına inmez. Stil `css="injected"` ile parçada
   * gelir (gerekçe: ClassifyLab.svelte).
   */
  interface Props {
    name: string;
    /** Şemanın sözle anlatımı; cevabı söylemez */
    alt: string;
    places: ReadonlyArray<string>;
    between: string;
    /** Örnek bitti: yol ve "arada ne var" çizilir */
    revealed: boolean;
    /** Yolun rengini verir; anlamı renkten önce çizginin biçimi ve yazı taşır */
    verdict: Verdict;
  }
  let { name, alt, places, between, revealed, verdict }: Props = $props();
  const uid = $props.id();

  const TONES: Record<Verdict, string> = { genuine: 'var(--ok)', partial: 'var(--warn)', misattributed: 'var(--bad)' };
  const tone = $derived(TONES[verdict]);

  type Pt = readonly [x: number, y: number];
  interface Layout {
    points: readonly [Pt, Pt];
    /** Yer adlarının ortası */
    labels: readonly [Pt, Pt];
    /** "Arada ne var" yazısının ortası */
    note: Pt;
    path: string;
    /** Yolun üstündeki işaret: enerji ekleyen makine (artı) ya da kopukluk (çarpı) */
    mark?: { kind: 'machine' | 'break'; at: Pt };
  }
  const LAYOUTS: Record<ClassifyFigureName, Layout> = {
    // 2 numaralı yer fandan yaklaşık iki çap ötededir: hemen önünde basınç odanınkinden yüksektir.
    fan: {
      points: [[34, 82], [266, 82]],
      labels: [[38, 114], [262, 114]],
      note: [160, 186],
      path: 'M34 82H266',
      mark: { kind: 'machine', at: [98, 82] },
    },
    valve: {
      points: [[62, 78], [190, 78]],
      labels: [[70, 162], [212, 162]],
      note: [160, 188],
      path: 'M62 78H190',
    },
    spin: {
      points: [[172, 134], [172, 34]],
      labels: [[172, 168], [172, 13]],
      note: [160, 188],
      path: 'M18 83H88C128 83 126 34 172 34M88 83C128 83 126 134 172 134',
    },
    jet: {
      points: [[252, 104], [110, 112]],
      labels: [[252, 136], [46, 118]],
      note: [234, 184],
      path: 'M238 104.8L124 111.2',
      mark: { kind: 'break', at: [181, 108] },
    },
    nozzle: {
      points: [[56, 82], [214, 82]],
      labels: [[56, 154], [222, 124]],
      note: [160, 184],
      path: 'M56 82H214',
    },
  };
  /** Doğrulayıcı bilinmeyen anahtarı derlemede reddeder. */
  const layout = $derived(LAYOUTS[name as ClassifyFigureName]);
</script>

{#snippet flow(d: string)}<path {d} marker-end="url(#{uid}-ok)" />{/snippet}

<svg viewBox="0 -4 320 200" role="img" aria-label={alt} font-size="16" font-weight="650" fill="currentColor">
  <defs>
    <marker id="{uid}-ok" viewBox="0 0 8 8" refX="5" refY="4" markerWidth="5" markerHeight="5" orient="auto">
      <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
    </marker>
  </defs>

  {#if name === 'fan'}
    <g class="air">
      {@render flow('M40 50H72')}{@render flow('M40 138H72')}
      {@render flow('M124 38H300')}{@render flow('M124 58H300')}{@render flow('M124 138H300')}
    </g>
    <path class="solid" d="M92 90L86 164H110L104 90Z" />
    <ellipse class="solid" cx="98" cy="58" rx="8" ry="22" />
    <ellipse class="solid" cx="98" cy="106" rx="8" ry="22" />
    <circle class="solid" cx="98" cy="82" r="8" />
  {:else if name === 'valve'}
    <rect class="blood" x="6" y="20" width="308" height="116" />
    <g class="blood-flow">
      {@render flow('M18 38C90 38 140 66 190 68C230 68 252 62 292 56')}
      {@render flow('M18 118C90 118 140 90 190 88C230 88 252 94 292 100')}
      {@render flow('M212 78H300')}
    </g>
    <path class="tissue" d="M6 14H314V24H164C166 38 174 50 184 60C178 64 170 62 162 54C152 44 144 34 142 24H6Z" />
    <path class="tissue" d="M6 142H314V132H164C166 118 174 106 184 96C178 92 170 94 162 102C152 112 144 122 142 132H6Z" />
  {:else if name === 'spin'}
    <g class="air">
      {@render flow('M18 64C100 64 122 20 172 20C216 20 240 66 302 88')}
      {@render flow('M18 108C90 110 122 152 172 152C222 152 250 132 302 130')}
      {@render flow('M18 83H78')}
    </g>
    <circle class="ball" cx="172" cy="83" r="34" />
    <path class="turn" d="M154 84A18 18 0 0 1 189 77" marker-end="url(#{uid}-ok)" />
  {:else if name === 'jet'}
    <g class="air">
      {@render flow('M103 148V92C103 78 82 70 82 50C82 32 92 22 98 10')}
      {@render flow('M117 148V92C117 78 138 70 138 50C138 32 128 22 122 10')}
    </g>
    <circle class="ball" cx="110" cy="50" r="22" />
    <path class="solid" d="M96 154H124L130 192H90Z" />
  {:else if name === 'nozzle'}
    <path class="water" d="M6 48H118C146 48 168 68 202 70H314V94H202C168 96 146 116 118 116H6Z" />
    <g class="water-flow">
      {@render flow('M16 62H36')}{@render flow('M16 102H36')}{@render flow('M234 82H306')}
    </g>
    <path class="rubber" d="M6 36H104V48H6ZM6 116H104V128H6Z" />
    <path class="brass" d="M96 32H122C150 34 172 58 206 60V70C170 68 148 48 118 48H96ZM96 132H122C150 130 172 106 206 104V94C170 96 148 116 118 116H96Z" />
  {/if}

  {#if revealed}
    <path class="path" d={layout.path} stroke={tone} stroke-dasharray={layout.mark?.kind === 'break' ? '5 7' : undefined} />
    {#if layout.mark}
      {@const { kind, at: [x, y] } = layout.mark}
      {#if kind === 'machine'}
        <circle cx={x} cy={y} r="14" fill={tone} />
        <path d="M{x - 8} {y}h16M{x} {y - 8}v16" stroke="var(--bg)" stroke-width="3" />
      {:else}
        <path d="M{x - 7} {y - 8}l14 16M{x + 7} {y - 8}l-14 16" stroke={tone} stroke-width="4" />
      {/if}
    {/if}
    <text class="label" x={layout.note[0]} y={layout.note[1]} fill={tone}>{between}</text>
  {/if}

  {#each layout.points as [x, y], n (n)}
    <text class="label" x={layout.labels[n]![0]} y={layout.labels[n]![1]}>{places[n]}</text>
    <circle class="point" cx={x} cy={y} r="12" />
    <text class="digit" {x} y={y + 5.5}>{n + 1}</text>
  {/each}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .air,
  .water-flow,
  .blood-flow,
  .turn,
  .path {
    fill: none;
  }
  .air {
    stroke: var(--muted);
    stroke-width: 2.2;
  }
  .water-flow,
  .blood-flow {
    stroke-width: 2.2;
  }
  .water-flow {
    stroke: color-mix(in srgb, var(--accent) 80%, white);
  }
  .blood-flow {
    stroke: color-mix(in srgb, var(--bad) 55%, white);
  }
  .water {
    fill: color-mix(in srgb, var(--accent) 38%, var(--surface-2));
  }
  .blood {
    fill: color-mix(in srgb, var(--bad) 26%, var(--surface-2));
  }
  .tissue {
    fill: color-mix(in srgb, var(--bad) 45%, #f3d9c9);
  }
  .solid {
    fill: color-mix(in srgb, var(--muted) 45%, var(--surface-2));
    stroke: var(--muted);
    stroke-width: 1.5;
  }
  .rubber {
    fill: color-mix(in srgb, var(--muted) 35%, var(--surface-2));
  }
  .brass {
    fill: #c9a24a;
  }
  .ball {
    fill: #e8edf7;
  }
  .turn {
    stroke: var(--bg);
    stroke-width: 3;
  }
  .path {
    stroke-width: 4.5;
  }
  .label {
    text-anchor: middle;
    font-size: 16px;
    paint-order: stroke;
    stroke: var(--surface-2);
    stroke-width: 4;
    stroke-linejoin: round;
  }
  /* Geniş ekranda şema iki kat büyür; yazılar onunla birlikte büyümesin. */
  @media (min-width: 60rem) {
    .label {
      font-size: 12px;
    }
  }
  .point {
    fill: var(--text);
    stroke: var(--bg);
    stroke-width: 2;
  }
  .digit {
    fill: var(--bg);
    font-weight: 800;
    text-anchor: middle;
  }
</style>
