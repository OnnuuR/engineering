<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { parseSplaneParams, splaneSim } from '@/lib/sim/splane.sim';
  import { setParams, simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import DragHandle from '../shared/DragHandle.svelte';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, polesOf, type Layout } from './geometry';
  import { LEGEND, drawScene } from './renderer';
  import { alertText, readoutRows, sceneState, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * s düzleminin haritası ve basamak cevabı. Üstteki × haritada iki yönde sürüklenir; eşi onunla birlikte gezer. Sahne
   * durağandır: onu etkileyen bir şey değişince bir kez yeniden çizilir.
   */
  let { locked = false, oninteract, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);
  /** Süren sürükleme: yakalandığı an işaretçinin ve kutbun yeri */
  let grab = $state.raw<{ x: number; y: number; sigma: number; omega: number } | null>(null);

  const params = $derived(parseSplaneParams($simParams));
  const q = $derived(splaneSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const handle = $derived(layout && !locked ? polesOf(layout, params)[0] : null);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const alert = $derived(locked ? null : alertText(q));

  // Tek çizim yolu: bağımlılıklardan biri değişince kare eşzamanlı olarak yeniden çizilir.
  $effect(() => {
    if (!canvas || !layout || !theme) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = Math.round(layout.width * pixelRatio);
    const height = Math.round(layout.height * pixelRatio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawScene(ctx, layout, sceneState(params, q, locked), theme);
  });

  onMount(() => {
    const root = container;
    if (!root) return;
    theme = readTheme(document.documentElement);
    const stopResize = observeStageSize(root, (measured) => (size = measured));
    const listeners = new AbortController();
    const readPixelRatio = () => (pixelRatio = canvasPixelRatio());
    readPixelRatio();
    watchPixelRatio(readPixelRatio, listeners.signal);
    return () => {
      stopResize();
      listeners.abort();
    };
  });

  function down(event: PointerEvent): void {
    if (locked) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    grab = { x: event.clientX, y: event.clientY, sigma: params.sigma, omega: params.omega };
    // Değer yazılmadan önce: laboratuvar süren gösteriyi durdurur, yoksa gösteri yazılanı ezerdi.
    oninteract?.();
  }
  function move(event: PointerEvent): void {
    if (!grab || !layout) return;
    const moved = { sigma: grab.sigma + (event.clientX - grab.x) / layout.unit, omega: grab.omega - (event.clientY - grab.y) / layout.unit };
    const { sigma, omega } = parseSplaneParams(splaneSim.normalize(moved, { ...params }));
    // Adıma oturan yer değişmediyse depoya yazılmaz.
    if (sigma !== params.sigma || omega !== params.omega) setParams({ sigma, omega });
  }
  function up(event: PointerEvent): void {
    grab = null;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  }
</script>

<!-- Yerleşim sözleşmesinin öznitelikleri (`data-sim-*`): `SimViewProps` belgesinde. -->
<div class="view" data-sim-view>
  <div data-sim-pane>
    <div class="stage" data-sim-stage bind:this={container}>
      <!-- Tuval etkileşimli değildir; Svelte'in uyarısı burada yanlış alarmdır. -->
      <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
      <canvas
        bind:this={canvas}
        role="img"
        aria-label={label}
        style:width={size.width > 0 ? `${size.width}px` : undefined}
        style:height={size.height > 0 ? `${size.height}px` : undefined}
      ></canvas>
      {#if handle}
        <!-- Ortak tutamacın dolu dairesi ×'i örterdi: burada içi boş bir halkadır, iki yönde sürüklenir. -->
        <div class="grip" style:left="{handle[0]}px" style:top="{handle[1]}px">
          <DragHandle x={0} y={0} dragging={grab !== null} onpointerdown={down} onpointermove={move} onpointerup={up} />
        </div>
      {/if}
    </div>

    <SimToolbar sim={splaneSim} {locked} {status}>
      {#snippet hint()}
        Halkalı ×'i sürükle<span class="sr-only">{' '}ya da kaydırıcıları kullan</span>; eğriye bak.
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. -->
    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>

    {#if alert}
      <div class="alerts" data-sim-key="alerts">
        <p class="alert alert--bad">{@render symbols(alert)}</p>
      </div>
    {/if}
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Sıfırın yeri ve basamak cevabının değerleri</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th><td>{row.value}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .grip {
    position: absolute;
    width: 0;
    height: 0;
  }

  .grip :global(.handle) {
    cursor: move;
  }

  .grip :global(.handle svg) {
    display: none;
  }

  .grip :global(.handle::before) {
    border-color: var(--accent);
    background: transparent;
  }

  .swatch--pole {
    background: var(--c-dynamic);
  }

  .swatch--zero {
    background: var(--c-static);
  }

  .swatch--curve {
    background: var(--text);
  }

  .swatch--bare {
    background: color-mix(in srgb, var(--text) 50%, transparent);
  }

  .swatch--final {
    background: var(--c-mark);
  }
</style>
