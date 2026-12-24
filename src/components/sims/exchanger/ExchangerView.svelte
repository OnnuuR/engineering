<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { exchangerSim, parseExchangerParams } from '@/lib/sim/exchanger.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { LEGEND, drawScene } from './renderer';
  import { readoutRows, sceneState, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Aynı duvar, aynı iki su, iki akış düzeni. Her panelde duvar boyunca iki suyun sıcaklığı, altında aynı ölçekte
   * kanallar. Sahne durağandır: onu etkileyen bir şey değişince bir kez yeniden çizilir. Kapı kilitliyken yalnızca
   * kanallar ve giriş sıcaklıkları durur; şeritler, çıkışlar ve geçen ısı çizilmez, tabloda yazılmaz.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseExchangerParams($simParams));
  const q = $derived(exchangerSim.solve({ ...params }));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const rows = $derived(readoutRows(q, locked));

  // Tek çizim yolu: bağımlılıklardan biri değişince kare eşzamanlı olarak yeniden çizilir.
  $effect(() => {
    if (!canvas || size.width <= 0 || !theme) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = Math.round(size.width * pixelRatio);
    const height = Math.round(size.height * pixelRatio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawScene(ctx, size.width, size.height, sceneState(params, q, locked), theme);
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

    <SimToolbar sim={exchangerSim} {locked} {status}>
      {#snippet hint()}
        Alanı ve soğuk suyun debisini değiştir; iki şeridin arasını izle.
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
      <caption class="sr-only">Aynı yönlü ve ters akışta geçen ısı, çıkış sıcaklıkları, ortalama fark ve etkenlik</caption>
      <thead>
        <tr><th scope="col"><span class="sr-only">Büyüklük</span></th><th scope="col">Aynı yönlü</th><th scope="col">Ters akış</th></tr>
      </thead>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th>
            {#each row.values as value, i (i)}<td colspan={row.values.length === 1 ? 2 : undefined}>{value}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  /* Tek değerli satır iki düzenindir: ortada durur ki ters akış sütununun değeri sanılmasın. */
  .readout td[colspan] {
    text-align: center;
  }

  .swatch--hot {
    background: var(--bad);
  }

  .swatch--cold {
    background: var(--c-static);
  }

  .swatch--heat {
    background: var(--c-dynamic);
  }

  /* Çizimdeki ısı oku gibi aşağı bakar */
  .swatch--arrow {
    border-radius: 0;
    background: var(--c-dynamic);
    clip-path: polygon(40% 0, 60% 0, 60% 55%, 90% 55%, 50% 100%, 10% 55%, 40% 55%);
  }

  /* Ortak genişlikte (0,8em) tarayıcı kesikleri birleştirir; düz kırmızı çizgi ise çizimde sıcak suyun şerididir. */
  .swatch--line {
    width: 1.5em;
    height: 0;
    border-top: 2px dashed var(--bad);
    border-radius: 0;
    vertical-align: 0.25em;
  }
</style>
