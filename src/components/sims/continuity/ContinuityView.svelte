<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import type { StatusLine } from '@/components/learn/types';
  import { formatNumber } from '@/lib/format';
  import { MACH_LIMIT } from '@/lib/physics/fluids';
  import { CONTINUITY_A1_CM2, continuitySim, parseContinuityParams } from '@/lib/sim/continuity.sim';
  import { formatById } from '@/lib/sim/display';
  import { setParam, simParams } from '@/lib/sim/store';
  import DragHandle from '../shared/DragHandle.svelte';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import { ParticleField } from '../shared/particles';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, draggedArea, drawnFlow, flowProfile, handlePosition, type Layout } from './geometry';
  import { drawScene, readTheme, type Theme } from './renderer';
  import '../shared/sim-view.css';

  /**
   * Süreklilik görünümü: kesiti alanla orantılı çizilen boru, eşit hacimli dilimler, akış izleri,
   * orta bölümde sürükleme tutamacı ve kesitlere göre A, v, Q tablosu. Durumu paylaşılan depodan
   * okur; parametreyi yalnızca `setParam` ile değiştirir. Bu görünümde basınç yoktur.
   */
  interface Props {
    /** Kilitliyken (tahmin kapısı kapalı) animasyon oynatılmaz. */
    locked?: boolean;
    reducedMotion?: boolean;
    oninteract?: () => void;
    /** Laboratuvarın tuvalin yanında göstermek istediği kısa satır (bkz. `SimViewProps`). */
    status?: StatusLine;
    /** Parametre kontrolleri: tuvalin hemen altına yerleşir (bkz. `SimViewProps`). */
    children?: Snippet;
  }

  let { locked = false, reducedMotion = false, oninteract, status, children }: Props = $props();

  const MAX_FRAME_SECONDS = 0.05;
  /** Dokunmatik sürüklemede parmağın yolu tutamacın yolunun bu kadar katıdır (bkz. Venturi). */
  const TOUCH_DRAG_GAIN = 3;

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  /** Süren sürükleme: tutamacın yakalandığı an (işaretçi konumu, o andaki alan, kazanç). */
  let grab = $state.raw<{ y: number; area: number; gain: number } | null>(null);
  let paused = $state(false);

  const params = $derived(parseContinuityParams($simParams));
  const quantities = $derived(continuitySim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const handle = $derived(layout ? handlePosition(layout, params.a2) : null);
  const animate = $derived(!locked && !reducedMotion && !paused);
  /** Akış durağan çizilir (parçacık yerine hız okları): hareket azaltılmış ya da kullanıcı duraklatmış. */
  const still = $derived(reducedMotion || paused);
  const motion = $derived(
    locked || reducedMotion
      ? undefined
      : { paused, pauseLabel: 'Akışı duraklat', resumeLabel: 'Akışı sürdür', ontoggle: () => (paused = !paused) },
  );

  const text = (id: string) => formatById(continuitySim, quantities, id);
  const doubtful = $derived(quantities.compressibilityWarning === true);
  const air = $derived(params.fluid === 'air');
  const machText = $derived(formatNumber(quantities.mach2 as number, 3));

  const stations = $derived([
    { no: 1, name: 'Giriş', a: 'a1', v: 'v1', q: 'q1', doubtful: false },
    { no: 2, name: 'Orta bölüm', a: 'a2', v: 'v2', q: 'q2', doubtful },
    { no: 3, name: 'Çıkış', a: 'a3', v: 'v3', q: 'q3', doubtful: false },
  ]);

  const stageLabel = $derived(
    (params.a2 < CONTINUITY_A1_CM2
      ? 'Ortası daralan boru: akışkan soldan sağa akar; aynı hacimli dilimler dar bölümde uzar ve hızlanır.'
      : params.a2 > CONTINUITY_A1_CM2
        ? 'Ortası genişleyen boru: akışkan soldan sağa akar; aynı hacimli dilimler geniş bölümde kısalır ve yavaşlar.'
        : 'Düz boru: kesit her yerde aynı; dilimler aynı boyda, hız her kesitte aynı.') + ' Güncel değerler tabloda.',
  );

  const summary = $derived(
    (air ? `Girişteki debi ${text('q')}.` : `Debi her kesitte ${text('q')}.`) +
      ` Girişte hız ${text('v1')}, orta bölümde ${text('v2')}.` +
      (doubtful ? " Uyarı: Mach sayısı 0,3'ün üstünde; hacimsel debi artık her kesitte aynı değil." : ''),
  );

  // ------------------------------------------------------------ çizim döngüsü
  let theme: Theme | null = null;
  let particles: ParticleField | null = null;
  /** Girişten geçen hacim (boyutsuz): dilimler bununla ilerler. Hareket azaltılmışsa sabit kalır. */
  let flowed = 0;
  let dirty = true;
  let visible = true;
  /** Uyuyan döngüden bir kare ister; döngü kurulunca (onMount) atanır. */
  let wake: () => void = () => {};

  $effect(() => {
    void [params, quantities, layout, animate, still];
    dirty = true;
    wake();
  });

  function particleCount(width: number): number {
    const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4;
    const base = width < 520 ? 110 : 180;
    return lowEnd ? Math.round(base * 0.65) : base;
  }

  onMount(() => {
    const root = container;
    const surface = canvas;
    if (!root || !surface) return;
    const ctx = surface.getContext('2d');
    if (!ctx) return;

    theme = readTheme(document.documentElement);

    let frame = 0;
    let last = 0;
    let backingWidth = 0;
    let backingHeight = 0;

    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, (now - last) / 1000));
      last = now;
      if (!layout || !theme || !visible || document.hidden) return;
      if (!animate && !dirty) return;

      const dpr = canvasPixelRatio();
      const w = Math.round(layout.width * dpr);
      const h = Math.round(layout.height * dpr);
      if (w !== backingWidth || h !== backingHeight) {
        surface.width = backingWidth = w;
        surface.height = backingHeight = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = particleCount(layout.width);
      particles ??= new ParticleField(count);
      particles.resize(count);
      if (animate) {
        const flow = drawnFlow(quantities.v1 as number, params.fluid);
        particles.advance(dt, flow, flowProfile(params.a2));
        flowed += flow * dt;
      }
      if (reducedMotion) flowed = 0;
      drawScene(ctx, { layout, params, quantities, theme, particles, still, flowed });
      dirty = false;
      if (animate) frame = requestAnimationFrame(tick);
    };

    wake = () => {
      if (frame !== 0) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const stopResize = observeStageSize(root, (measured) => (size = measured));

    const intersection = new IntersectionObserver((entries) => {
      visible = entries.at(-1)?.isIntersecting ?? true;
      if (visible) wake();
    });
    intersection.observe(root);

    const listeners = new AbortController();
    document.addEventListener(
      'visibilitychange',
      () => {
        if (!document.hidden) wake();
      },
      { signal: listeners.signal },
    );
    watchPixelRatio(() => {
      dirty = true;
      wake();
    }, listeners.signal);

    wake();

    return () => {
      wake = () => {};
      cancelAnimationFrame(frame);
      stopResize();
      intersection.disconnect();
      listeners.abort();
    };
  });

  // ------------------------------------------------------------ sürükleme
  function onPointerDown(event: PointerEvent): void {
    if (locked) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    grab = { y: event.clientY, area: params.a2, gain: event.pointerType === 'mouse' ? 1 : TOUCH_DRAG_GAIN };
    oninteract?.();
  }

  function onPointerMove(event: PointerEvent): void {
    if (!grab || !layout) return;
    setParam('a2', draggedArea(layout, grab.area, event.clientY - grab.y, grab.gain));
  }

  function onPointerUp(event: PointerEvent): void {
    grab = null;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  }
</script>

<!-- Yerleşim sözleşmesinin öznitelikleri (`data-sim-*`): `SimViewProps` belgesinde. -->
<div class="view" data-sim-view>
  <div data-sim-pane>
    <div class="stage" data-sim-stage bind:this={container}>
      <!-- Resim rolü kapsayıcıda değil tuvaldedir: resmin içinde düğme (tutamaç) olamaz. -->
      <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
      <canvas
        bind:this={canvas}
        role="img"
        aria-label={stageLabel}
        style:width={size.width > 0 ? `${size.width}px` : undefined}
        style:height={size.height > 0 ? `${size.height}px` : undefined}
      ></canvas>
      {#if handle && !locked}
        <DragHandle
          x={handle.x}
          y={handle.y}
          dragging={grab !== null}
          onpointerdown={onPointerDown}
          onpointermove={onPointerMove}
          onpointerup={onPointerUp}
        />
      {/if}
    </div>

    <SimToolbar sim={continuitySim} {locked} {status} {motion}>
      {#snippet hint()}
        Orta bölümün kesitini değiştirmek için tutamacı sürükle<span class="sr-only">{' '}ya da kaydırıcıyı kullan</span>.
      {/snippet}
    </SimToolbar>

    <ul class="legend small muted" data-sim-key>
      <li><i class="swatch swatch--slice"></i>dilim: her biri {air ? 'girişte ' : ''}0,2&#x202F;L {air ? 'hava' : 'su'}</li>
      <li><i class="swatch swatch--mark"></i>işaretli dilim: {air ? 'girişteki' : 'hep'} aynı 0,2&#x202F;L, dar yerde uzun ve ince</li>
      <li><i class="swatch swatch--flow"></i>izler ve oklar: hız (krem: yavaş, turuncu: hızlı)</li>
      <li>
        Çizimde borunun yüksekliği kesit alanıyla orantılıdır: eşit alanlı dilimler eşit hacimdir. Hareket suda 10, havada
        100 kat yavaşlatılmıştır.
      </li>
    </ul>

    {#if doubtful}
      <div class="alerts" data-sim-key="alerts">
        <p class="alert alert--warn">
          <!-- Üç basamak: sınırın hemen üstünde iki basamak "Ma = 0,30 > 0,3" yazardı (q = 52 L/s, A₂ = 5 cm²). -->
          <strong>Ma ≈ {machText} &gt; {formatNumber(MACH_LIMIT, 1)}.</strong> Bu hızda orta bölümde havanın yoğunluğu belirgin
          biçimde azalır: hacimsel debi artık her kesitte aynı değildir, kütlesel debi aynıdır. Orta bölümdeki v, Q ve Ma sabit
          yoğunlukla hesaplanmış tahminlerdir.
        </p>
      </div>
    {/if}
  </div>

  {@render children?.()}

  <!-- Değer ile birimi arasında yalnızca en dar telefonda açılan bir kırılma yeri (bkz. `td wbr`). -->
  {#snippet quantity(value: string)}
    {@const cut = value.lastIndexOf('\u202f') + 1}{value.slice(0, cut)}<wbr />{value.slice(cut)}
  {/snippet}
  {#snippet cell(value: string, shaky: boolean)}
    {#if shaky}
      <td class="doubtful">{@render quantity(value)}<span class="sr-only">{' '}(Ma &gt; 0,3: yaklaşık)</span></td>
    {:else}
      <td>{@render quantity(value)}</td>
    {/if}
  {/snippet}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Kesitlere göre kesit alanı, ortalama hız ve debi</caption>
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
          <th scope="row">Kesit alanı <span class="symbol">A</span></th>
          {#each stations as station (station.no)}<td>{@render quantity(text(station.a))}</td>{/each}
        </tr>
        <tr>
          <th scope="row">Ortalama hız <span class="symbol">v</span></th>
          {#each stations as station (station.no)}{@render cell(text(station.v), station.doubtful)}{/each}
        </tr>
        <tr class="row-flow">
          <th scope="row">Debi <span class="symbol">Q = A·v</span></th>
          {#each stations as station (station.no)}{@render cell(text(station.q), station.doubtful)}{/each}
        </tr>
      </tbody>
    </table>
    <p class="small muted">
      Kütlesel debi ṁ = ρQ = {text('mdot')}{air ? '; havada Q girişteki hacimsel debidir' : ''}.
    </p>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--slice {
    border: 1px solid color-mix(in srgb, var(--text) 45%, transparent);
    background: repeating-linear-gradient(
      90deg,
      color-mix(in srgb, var(--text) 30%, transparent) 0 0.4em,
      color-mix(in srgb, var(--text) 12%, transparent) 0.4em 0.8em
    );
  }

  .swatch--mark {
    border: 1px solid var(--text);
    background: var(--c-mark);
  }

  .swatch--flow {
    background: linear-gradient(90deg, rgb(255 240 214), var(--c-dynamic));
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

  .row-flow th,
  .row-flow td {
    border-bottom: 0;
    font-weight: 700;
  }

  td wbr {
    display: none;
  }

  td.doubtful {
    text-decoration: underline wavy var(--warn);
    text-underline-offset: 0.2em;
  }

  .readout p {
    margin: 0.5rem 0 0;
  }

  @container (max-width: 29.875rem) {
    thead .no {
      display: none;
    }
  }

  /* Dar telefon: dört sütun yan yana sığsın diye birim sayının altına inebilir; satır başlığı
     sütunu en dar hâline çekilir (bkz. VenturiView). */
  @container (max-width: 20.375rem) {
    tbody th {
      width: 1%;
    }

    /* "Orta bölüm" iki satıra iner: DejaVu Sans'ta tek satır, havanın en uzun değerleriyle "Çıkış"
       sütununu kutunun dışına iterdi (320 px ekranda 19 px). */
    thead th {
      white-space: normal;
    }

    td wbr {
      display: revert;
    }
  }
</style>
