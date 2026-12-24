<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { impactSim, parseImpactParams } from '@/lib/sim/impact.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { drawScene } from './renderer';
  import { LEGEND, READING, lossLine, readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Çarpışmanın flaşlı fotoğrafı ve uç uca momentum okları. Parametreleri yalnızca kaydırıcılar değiştirir. Bütün
   * hareket tek bir durağan karededir: onu etkileyen bir şey değişince bir kez yeniden çizilir. Kapı kilitliyken
   * çarpmadan sonrası çizilmez, tablo boştur.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseImpactParams($simParams));
  const q = $derived(impactSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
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
    drawScene(ctx, layout, { params, q, locked }, theme);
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

    <SimToolbar sim={impactSim} {locked} {status}>
      {#snippet hint()}
        e'yi oynat: hangi çizgi hiç kıpırdamıyor?
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. -->
    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.swatch)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
      <li>{@render symbols(READING)}</li>
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Çarpışmadan önce ve sonra hızlar, momentum ve kinetik enerji</caption>
      <thead>
        <tr>
          <th scope="col"><span class="sr-only">Büyüklük</span></th>
          <th scope="col">Önce</th>
          <th scope="col">Sonra</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th>
            <td>{row.before}</td>
            <td>{row.after}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="small muted">{lossLine(q, locked)}</p>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--a {
    border-radius: 50%;
    background: var(--c-dynamic);
  }

  .swatch--b {
    border-radius: 50%;
    background: var(--c-static);
  }

  /* Çizimdeki gibi köşesi üstünde duran kare */
  .swatch--centre {
    border-radius: 0;
    background: var(--c-mark);
    transform: rotate(45deg) scale(0.8);
  }

  .swatch--gap {
    background: var(--text);
  }

  .readout p {
    margin: 0.6rem 0 0;
  }
</style>
