<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { castingSim, parseCastingParams } from '@/lib/sim/casting.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { LEGEND, drawScene } from './renderer';
  import { pairRows, sceneState, singleRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Kum kalıpta levha ve besleyici: katı kabuk içeri yürür, son sıvının söndüğü yerde boşluk açılır. Sahne durağandır: onu
   * etkileyen bir şey değişince bir kez yeniden çizilir. Kapı kilitliyken iki ayrı, bütünüyle sıvı parça çizilir; kabuk,
   * boşluk, süre çubukları ve "besleyici" adı yoktur, tablo yalnızca hacimleri yazar.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseCastingParams($simParams));
  const q = $derived(castingSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const pairs = $derived(pairRows(q, locked));
  const singles = $derived(singleRows(q, locked));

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

    <SimToolbar sim={castingSim} {locked} {status}>
      {#snippet hint()}
        Süreyi ilerlet: son sıvının söndüğü yeri izle.
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. -->
    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Hacim, yüzey, katılaşma modülü ve süre; çekme boşluğunun yeri</caption>
      <thead>
        <tr><td></td><th scope="col">Levha</th><th scope="col">{locked ? 'Silindir' : 'Besleyici'}</th></tr>
      </thead>
      <tbody>
        {#each pairs as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}<span class="symbol">{@render symbols(row.symbol)}</span></th>
            <td>{row.plate}</td>
            <td>{row.riser}</td>
          </tr>
        {/each}
        {#each singles as row (row.id)}
          <tr><th scope="row">{@render symbols(row.label)}</th><td colspan="2">{row.value}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--liquid {
    background: var(--c-dynamic);
  }

  .swatch--solid {
    background: var(--c-loss);
  }

  .swatch--hollow {
    border: 1.5px solid var(--text);
    background: #04060b;
  }

  .swatch--unsure {
    border: 1.5px dashed var(--text);
  }

  .swatch--time {
    background: var(--warn);
  }
</style>
