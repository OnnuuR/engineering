<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { instantcenterSim, parseInstantcenterParams } from '@/lib/sim/instantcenter.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { LEGEND, drawScene } from './renderer';
  import { readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Yolda giden telli tekerin tek kare fotoğrafı ve üstüne konan C, hız okları, hıza dik doğrular. Sahne kendiliğinden
   * oynamaz: her durumun tek bir karesi vardır. Araç satırındaki düğme işaretleri kaldırıp yalnızca fotoğrafı bırakır;
   * hiçbir okumayı değiştirmez. Kapı kilitliyken teker bulanıksız ve işaretsizdir, okumalar yazılmaz.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);
  let marked = $state(true);

  const params = $derived(parseInstantcenterParams($simParams));
  const q = $derived(instantcenterSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(params, q, locked, marked));
  const summary = $derived(summaryText(params, q, locked));
  const rows = $derived(readoutRows(q, locked));
  /** Araç satırının iki durumlu düğmesi burada duraklatma değil, işaretleri gizleme düğmesidir. */
  const toggle = $derived(
    locked ? undefined : { paused: !marked, pauseLabel: "C'yi ve okları gizle", resumeLabel: "C'yi ve okları göster", ontoggle: () => (marked = !marked) },
  );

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
    drawScene(ctx, layout, { params, q, locked, marked }, theme);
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
    </div>

    <SimToolbar sim={instantcenterSim} {locked} {status} motion={toggle}>
      {#snippet hint()}
        Kaydırıcıları oynat, tel uçlarının izini izle.
      {/snippet}
    </SimToolbar>

    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Tekerin dört noktası: ani dönme merkezine (C) uzaklık ve yere göre sürat</caption>
      <thead>
        <tr>
          <th scope="col"><span class="sr-only">Nokta</span></th>
          <th scope="col">C'ye uzaklık</th>
          <th scope="col">Yere göre sürat</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(row.label)}</th>
            <td>{row.distance}</td>
            <td>{row.speed}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--photo {
    background: linear-gradient(90deg, var(--text), transparent);
  }

  .swatch--speed {
    background: var(--c-dynamic);
  }

  .swatch--profile {
    background: repeating-linear-gradient(90deg, var(--c-dynamic) 0 4px, transparent 4px 7px);
  }

  .swatch--normal {
    background: linear-gradient(135deg, transparent 42%, var(--c-mark) 42% 58%, transparent 58%);
  }

  .swatch--center {
    border: 2px solid var(--c-mark);
    border-radius: 50%;
  }
</style>
