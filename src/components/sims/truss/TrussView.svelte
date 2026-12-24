<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { cubicInOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { cutAt, diagonalAt } from '@/lib/physics/truss';
  import { simParams } from '@/lib/sim/store';
  import { parseTrussParams, trussSim } from '@/lib/sim/truss.sim';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { drawScene } from './renderer';
  import { LEGEND, readoutRows, sceneTexts, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Kafes köprü ve kesiminin büyütülmüşü. Durum adım adım değişir, çizim arayı kayarak kapatır: kesim komşu çapraza
   * giderken arada kestiği çubukların kuvvetleri çizilir ve yazılır. Kapı kilitliyken köprü bütündür.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseTrussParams($simParams));
  const q = $derived(trussSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(params, q, locked));
  const summary = $derived(summaryText(params, q, locked));
  const rows = $derived(readoutRows(q, locked));

  /** Çizilen kesim ve parçaların ayrılması; hareket azaltılmışsa doğrudan durumun kendisi */
  const drawn = new Tween({ x: 0, open: 0 }, { duration: 0, easing: cubicInOut });
  // Tek tek değerler: depo her değişiklikte yeni bir nesne yazar, aynı kesim kaymayı baştan başlatmasın.
  const target = $derived(cutAt(params.cut));
  const open = $derived(locked ? 0 : 1);
  let placed = false;
  $effect.pre(() => {
    const next = { x: target, open };
    const from = untrack(() => drawn.current);
    const duration = !placed || locked || reducedMotion ? 0 : 500 + 100 * Math.abs(next.x - from.x);
    placed = true;
    void drawn.set(next, { duration });
  });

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
    const { x, open: gap } = drawn.current;
    const { a, seek } = params;
    // Yazılar çizilen kesimindir: kayma sürerken ok ile yanındaki sayı birbirini tutar.
    const texts = sceneTexts(trussSim.solve({ cut: diagonalAt(x), seek, a }), seek);
    drawScene(ctx, layout, { x, a, seek, locked, open: gap, texts }, theme);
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

    <SimToolbar sim={trussSim} {locked} {status}>
      {#snippet hint()}
        Kesimi ve aranan çubuğu değiştir, raptiyeyi izle.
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
      <caption class="sr-only">Kesimin solundaki parçaya etkiyen kuvvetler ve aranan çubuk</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th>
            <td>{row.value}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--tension {
    background: var(--c-dynamic);
  }

  .swatch--compression {
    background: var(--c-static);
  }

  .swatch--pin {
    border-radius: 50%;
    background: var(--c-mark);
  }

  .swatch--cut {
    background: var(--warn);
  }

  .swatch--external {
    background: var(--text);
  }

  /* İnce ve kalın iki renkli çizgi */
  .swatch--map {
    border-radius: 0;
    background: linear-gradient(var(--c-static) 0 1.5px, transparent 1.5px calc(100% - 5px), var(--c-dynamic) calc(100% - 5px));
  }
</style>
