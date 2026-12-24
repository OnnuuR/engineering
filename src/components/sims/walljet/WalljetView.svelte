<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { parseWallJetParams, walljetSim } from '@/lib/sim/walljet.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { LEGEND, computeLayout, drawScene, type Layout } from './renderer';
  import { readoutRows, sceneTexts, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Eğri levhayı izleyen hava jeti: ağız, düz bölüm, sabit uzunlukta eğri bölüm ve levhanın ucunda
   * teğet ayrılan jet. Eğri bölümde yüzeyden dışarı basınç düşüşü okları ve levhaya etkiyen net kuvvet
   * oku, ikisi de sabit ölçekte. Durumu paylaşılan depodan okur; parametreyi yalnızca kaydırıcılar değiştirir.
   *
   * Sahne durağandır: tuval, onu etkileyen bir şey (parametre, boyut, kilit, piksel oranı) değişince
   * bir kez yeniden çizilir. Kapı kilitliyken oklar ve sayılar çizilmez, tabloda yazılmaz: kapının
   * cevabı düz bölümde farkın olmamasıdır.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseWallJetParams($simParams));
  const q = $derived(walljetSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q));
  const rows = $derived(readoutRows(q, locked));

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
    drawScene(ctx, layout, { r: params.r, deltaP: q.deltaP as number, force: q.force as number, locked, ...sceneTexts(q) }, theme);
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

    <SimToolbar sim={walljetSim} {locked} {status}>
      {#snippet hint()}
        Yarıçapı ve jet hızını kaydırıcılarla değiştir.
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
      <caption class="sr-only">Yüzeydeki basınç düşüşü ve levhaya etkiyen net kuvvet</caption>
      <tbody>
        {#each rows as row (row.label)}
          <tr><th scope="row">{@render symbols(`${row.label} `)}<span class="symbol">{@render symbols(row.symbol)}</span></th><td>{row.value}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--jet {
    background: var(--c-static);
  }

  .swatch--dp {
    background: var(--c-dynamic);
  }

  .swatch--force {
    background: var(--c-mark);
  }
</style>
