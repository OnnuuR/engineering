<script lang="ts">
  import { onMount } from 'svelte';
  import { formatNumber, formatPressure, joinValue } from '@/lib/format';
  import { FLUIDS } from '@/lib/physics/fluids';
  import { MACH_LIMIT, solveVenturi } from '@/lib/physics/venturi';
  import { setParam, simHighlight, simParams } from '@/lib/sim/store';
  import { VENTURI_A1_CM2, parseVenturiParams, toVenturiInput, venturiSim } from '@/lib/sim/venturi.sim';
  import {
    ParticleField,
    areaFractionFromY,
    computeLayout,
    drawScene,
    handlePosition,
    readTheme,
    type Highlight,
    type Layout,
    type Theme,
  } from './renderer';
  import { chartScale, requiredZoom, scaleFromRange } from './scale';

  /**
   * Venturi borusu görünümü: tuval + sürükleme tutamacı + sayısal okumalar.
   * Durumu paylaşılan depodan okur; parametreyi yalnızca `setParam` ile değiştirir.
   */
  interface Props {
    /** Kilitliyken (tahmin kapısı kapalı) animasyon oynatılmaz. */
    locked?: boolean;
    reducedMotion?: boolean;
    oninteract?: () => void;
  }

  let { locked = false, reducedMotion = false, oninteract }: Props = $props();

  const MAX_DPR = 2;
  const MAX_FRAME_SECONDS = 0.05;
  /** Ölçek kademesi değişince grafiğin yeni ölçeğe yaklaşma hızı (zaman sabiti, saniye) */
  const ZOOM_TIME_CONSTANT = 0.12;
  const A2_RANGE = venturiSim.range('a2', {});

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let dragging = $state(false);
  let announcement = $state('');

  const params = $derived(parseVenturiParams($simParams));
  const input = $derived(toVenturiInput(params));
  const result = $derived(solveVenturi(input));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const handle = $derived(layout ? handlePosition(layout, input) : null);
  const highlight = $derived(
    $simHighlight === 'static' || $simHighlight === 'dynamic' || $simHighlight === 'elevation'
      ? ($simHighlight satisfies Highlight)
      : null,
  );
  const animate = $derived(!locked && !reducedMotion);

  const pressure = (pa: number) => joinValue(formatPressure(pa));
  const speed = (v: number) => `${formatNumber(v, 2)} m/s`;

  const stations = $derived([
    { name: 'Giriş', no: 1, v: result.v1, p: result.p1Gauge, q: result.dyn1 },
    // Kavitasyondan sonra modelin verdiği boğaz basıncı gerçek değildir; tabloda üstü çizilir.
    { name: 'Boğaz', no: 2, v: result.v2, p: result.p2Gauge, q: result.dyn2, invalid: result.cavitating || result.unphysical },
    { name: 'Çıkış', no: 3, v: result.v3, p: result.p3Gauge, q: result.dyn3 },
  ]);

  const summary = $derived(
    `Boğazda hız ${speed(result.v2)}, statik basınç ${pressure(result.p2Gauge)}. ` +
      `Girişte hız ${speed(result.v1)}, statik basınç ${pressure(result.p1Gauge)}.`,
  );

  // Ekran okuyucuya her kare değil, değerler durulunca tek bir özet okunur.
  $effect(() => {
    const text = summary;
    const timer = setTimeout(() => (announcement = text), 900);
    return () => clearTimeout(timer);
  });

  // ------------------------------------------------------------ çizim döngüsü
  let theme: Theme | null = null;
  let particles: ParticleField | null = null;
  let dirty = true;
  let visible = true;

  // Çizimi etkileyen her şey değişince bir kare daha çizilmeli.
  $effect(() => {
    void [input, result, layout, highlight, animate];
    dirty = true;
  });

  function particleCount(width: number): number {
    const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4;
    const base = width < 520 ? 150 : 260;
    return lowEnd ? Math.round(base * 0.65) : base;
  }

  onMount(() => {
    const root = container;
    const surface = canvas;
    if (!root || !surface) return;
    const ctx = surface.getContext('2d');
    if (!ctx) return;

    theme = readTheme(document.documentElement);

    const resize = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const width = Math.round(entry.contentRect.width);
      // Dar ekranda sütunlar ve boru sıkışmasın diye daha uzun bir oran.
      const height = Math.round(Math.min(460, Math.max(300, width * (width < 520 ? 0.8 : 0.52))));
      if (width !== size.width || height !== size.height) size = { width, height };
    });
    resize.observe(root);

    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });
    intersection.observe(root);

    let frame = 0;
    let last = performance.now();
    let backingWidth = 0;
    let backingHeight = 0;
    let zoom = 1;
    /** Çizilen ölçek aralığı; kademe değişince hedefe yumuşakça yaklaşır. */
    let shownRange = 0;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(MAX_FRAME_SECONDS, (now - last) / 1000);
      last = now;
      if (!layout || !theme || !visible || document.hidden) return;

      zoom = requiredZoom(result.total1, Math.max(result.dyn1, result.dyn2), zoom);
      const goalRange = chartScale(result.total1, zoom).range;
      const settling = shownRange > 0 && Math.abs(shownRange - goalRange) > goalRange * 0.002;
      if (!animate && !dirty && !settling) return;
      // Kademe geçişi kısa bir animasyonla olur; hareket azaltılmışsa doğrudan atlar.
      shownRange =
        settling && !reducedMotion
          ? shownRange + (goalRange - shownRange) * (1 - Math.exp(-dt / ZOOM_TIME_CONSTANT))
          : goalRange;
      const scale = scaleFromRange(result.total1, shownRange);

      const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
      const w = Math.round(layout.width * dpr);
      const h = Math.round(layout.height * dpr);
      if (w !== backingWidth || h !== backingHeight) {
        surface.width = backingWidth = w;
        surface.height = backingHeight = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      particles ??= new ParticleField(particleCount(layout.width));
      if (animate) particles.advance(dt, input);
      drawScene(ctx, {
        layout,
        input,
        result,
        theme,
        highlight,
        particles,
        reducedMotion,
        timeSeconds: now / 1000,
        scale,
        zoom,
      });
      dirty = false;
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
    };
  });

  // ------------------------------------------------------------ sürükleme
  function dragTo(event: PointerEvent): void {
    if (!layout || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const y = ((event.clientY - rect.top) / rect.height) * layout.height;
    const raw = areaFractionFromY(layout, y) * VENTURI_A1_CM2;
    const snapped = Math.round(raw / A2_RANGE.step) * A2_RANGE.step;
    setParam('a2', snapped);
  }

  function onPointerDown(event: PointerEvent): void {
    if (locked) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dragging = true;
    oninteract?.();
  }

  function onPointerMove(event: PointerEvent): void {
    if (dragging) dragTo(event);
  }

  function onPointerUp(event: PointerEvent): void {
    dragging = false;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  }

  /** Satır üzerine gelince çizimde ilgili öğe vurgulanır. Yalnızca fare: dokunmatikte "ayrılma" olayı gelmez. */
  function hover(event: PointerEvent, kind: Highlight): void {
    if (event.pointerType === 'mouse') simHighlight.set(kind);
  }
</script>

<div class="view">
  <div
    class="stage"
    bind:this={container}
    style:height="{size.height || 320}px"
    role="img"
    aria-label="Venturi borusu: akışkan soldan sağa akar, ortadaki boğazda hızlanır ve basıncı düşer. Güncel değerler aşağıdaki tabloda."
  >
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
    {#if handle && !locked}
      <!-- Dokunmatik kısayol; klavye ve ekran okuyucu için aynı parametre aşağıdaki kaydırıcıdadır. -->
      <button
        type="button"
        class="handle"
        class:dragging
        tabindex="-1"
        aria-hidden="true"
        style:left="{handle.x}px"
        style:top="{handle.y}px"
        onpointerdown={onPointerDown}
        onpointermove={onPointerMove}
        onpointerup={onPointerUp}
        onpointercancel={onPointerUp}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M12 3l4 5H8zM12 21l-4-5h8z" fill="currentColor" />
        </svg>
      </button>
    {/if}
  </div>

  <p class="legend small muted">
    <span><i class="swatch swatch--static"></i>statik basınç (koyu: yüksek, açık: düşük)</span>
    <span><i class="swatch swatch--dynamic"></i>hız ve dinamik basınç</span>
    <span>Boğazı daraltmak için tutamacı sürükle.</span>
  </p>

  <div class="alerts" aria-live="polite">
    {#if result.cavitating}
      <p class="alert alert--bad">
        <strong>Kavitasyon.</strong> Boğazdaki mutlak basınç suyun buhar basıncına ({pressure(
          FLUIDS.water.vaporPressure ?? 0,
        )}) indi. Gerçekte basınç daha fazla düşemez, su kaynar. Bu noktadan sonra model geçerli değil.
      </p>
    {:else if result.unphysical}
      <p class="alert alert--bad">
        <strong>Model geçersiz.</strong> Mutlak basınç sıfırın altına inemez. Bu ayarlarda akış bu şekilde kurulamaz.
      </p>
    {:else if result.belowAtmosphere}
      <p class="alert">
        <strong>Vakum.</strong> Boğaz basıncı atmosferin {pressure(-result.p2Gauge)} altında: boğaza açılan bir delik
        dışarıdan içeri emer.
      </p>
    {/if}
    {#if result.compressibilityWarning}
      <p class="alert alert--warn">
        <strong>Ma = {formatNumber(result.mach2, 2)} &gt; {formatNumber(MACH_LIMIT, 1)}.</strong> Hava bu hızda artık sıkıştırılamaz
        sayılamaz; Bernoulli denklemi buradaki basıncı yanlış verir.
      </p>
    {/if}
    {#if result.loss > 0}
      <p class="alert">
        <strong>Kalıcı kayıp {pressure(result.loss)}.</strong> Çıkış basıncı giriş değerine geri dönemiyor; fark ısıya dönüştü.
      </p>
    {/if}
  </div>

  <div class="readout">
    <table>
      <caption class="sr-only">İstasyonlara göre hız ve basınç</caption>
      <thead>
        <tr>
          <th scope="col"><span class="sr-only">Büyüklük</span></th>
          {#each stations as station (station.no)}
            <th scope="col"><span class="no">{station.no}</span> {station.name}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Hız <span class="symbol">v</span></th>
          {#each stations as station (station.no)}<td>{speed(station.v)}</td>{/each}
        </tr>
        <tr
          class="row-static"
          class:active={highlight === 'static'}
          onpointerenter={(event) => hover(event, 'static')}
          onpointerleave={(event) => hover(event, null)}
        >
          <th scope="row">Statik basınç <span class="symbol">p</span></th>
          {#each stations as station (station.no)}
            <td class:invalid={station.invalid}>
              {pressure(station.p)}{#if station.invalid}<span class="sr-only"> (model geçersiz)</span>{/if}
            </td>
          {/each}
        </tr>
        <tr
          class="row-dynamic"
          class:active={highlight === 'dynamic'}
          onpointerenter={(event) => hover(event, 'dynamic')}
          onpointerleave={(event) => hover(event, null)}
        >
          <th scope="row">Dinamik basınç <span class="symbol">½ρv²</span></th>
          {#each stations as station (station.no)}<td>{pressure(station.q)}</td>{/each}
        </tr>
        <tr class="row-total">
          <th scope="row">Toplam</th>
          {#each stations as station (station.no)}<td>{pressure(station.p + station.q)}</td>{/each}
        </tr>
      </tbody>
    </table>
    <p class="small muted">
      Basınçlar gösterge basıncıdır (atmosfere göre). Alan oranı A₁/A₂ = {formatNumber(result.areaRatio, 2)}, çap oranı
      d₂/d₁ = {formatNumber(result.diameterRatio, 2)}.
    </p>
  </div>

  <p class="sr-only" role="status">{announcement}</p>
</div>

<style>
  .view {
    display: grid;
    gap: 0.75rem;
  }

  .stage {
    position: relative;
    width: 100%;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: linear-gradient(180deg, #0d1426, #0a0f1d);
    overflow: hidden;
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }

  .handle {
    position: absolute;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--accent-ink);
    transform: translate(-50%, -50%);
    cursor: ns-resize;
    touch-action: none;
  }

  .handle::before {
    content: '';
    position: absolute;
    inset: 9px;
    border: 2px solid var(--accent-ink);
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 0 0 rgb(92 200 255 / 0.5);
    animation: pulse 2.2s ease-out 3;
  }

  .handle.dragging::before {
    inset: 6px;
    animation: none;
  }

  .handle svg {
    position: relative;
  }

  @keyframes pulse {
    0% {
      box-shadow: 0 0 0 0 rgb(92 200 255 / 0.55);
    }
    100% {
      box-shadow: 0 0 0 16px rgb(92 200 255 / 0);
    }
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 1.25rem;
    margin: 0;
  }

  .swatch {
    display: inline-block;
    width: 0.8em;
    height: 0.8em;
    margin-right: 0.4em;
    border-radius: 3px;
    vertical-align: -0.05em;
  }

  .swatch--static {
    background: linear-gradient(90deg, var(--c-static-deep), var(--c-static-pale));
  }

  .swatch--dynamic {
    background: var(--c-dynamic);
  }

  .alerts {
    display: grid;
    gap: 0.5rem;
  }

  .alerts:empty {
    display: none;
  }

  .alert {
    margin: 0;
    padding: 0.65rem 0.9rem;
    border: 1px solid var(--border);
    border-left: 4px solid var(--accent);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: 0.95rem;
  }

  .alert--warn {
    border-left-color: var(--warn);
  }

  .alert--bad {
    border-left-color: var(--bad);
  }

  .readout {
    overflow-x: auto;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.95rem;
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 0.45rem 0.6rem;
    border-bottom: 1px solid var(--border);
    text-align: right;
    white-space: nowrap;
  }

  thead th {
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 600;
  }

  tbody th {
    text-align: left;
    font-weight: 600;
  }

  .symbol {
    color: var(--muted);
    font-weight: 500;
  }

  .no {
    display: inline-grid;
    place-items: center;
    width: 1.3rem;
    height: 1.3rem;
    border: 1px solid var(--muted);
    border-radius: 50%;
    color: var(--text);
    font-size: 0.75rem;
  }

  .row-static th,
  .row-static td {
    color: var(--c-static);
  }

  .row-dynamic th,
  .row-dynamic td {
    color: var(--c-dynamic);
  }

  .row-static .symbol,
  .row-dynamic .symbol {
    color: inherit;
    opacity: 0.8;
  }

  tr.active {
    background: color-mix(in srgb, currentColor 8%, transparent);
  }

  td.invalid {
    text-decoration: line-through;
    opacity: 0.6;
  }

  .row-total th,
  .row-total td {
    border-bottom: 0;
    font-weight: 700;
  }

  .readout p {
    margin: 0.5rem 0 0;
  }

  @media (max-width: 34rem) {
    table {
      font-size: 0.82rem;
    }

    th,
    td {
      padding: 0.4rem 0.3rem;
    }

    /* Satır başlıkları iki satıra kırılabilsin ki üç istasyon da ekrana sığsın. */
    tbody th {
      white-space: normal;
      line-height: 1.25;
    }

    thead .no {
      display: none;
    }
  }
</style>
