<script lang="ts">
  import { onMount } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { parseTorsionParams, shaftOf, torsionSim } from '@/lib/sim/torsion.sim';
  import { simParams } from '@/lib/sim/store';
  import { measureIn, readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { placeLabels } from './labels';
  import { drawScene, ringSwatch } from './renderer';
  import { LEGEND, readoutRows, sceneTexts, stageLabel } from './text';
  import '../shared/sim-view.css';

  /**
   * Burulan mil: kesit, çıkan göbek, yandan görünüş ve dolu mile göre iki çubuk. Kaydırıcılar adım adım gider, çizim
   * arayı kayarak kapatır; yazılar her zaman durumun kendisidir. Kapı kilitliyken yalnızca mil, tork ve boya çizgisi
   * çizilir.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseTorsionParams($simParams));
  const q = $derived(torsionSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(q, locked));
  const rows = $derived(readoutRows(q, locked));
  const texts = $derived(sceneTexts(q, locked));

  /** Çizilen durum; hareket azaltılmışsa doğrudan durumun kendisi */
  const drawn = new Tween({ k: 0, torque: 0, d: 0 }, { duration: 0 });
  // Tek tek değerler: depo her karede yeni bir nesne yazar, aynı değer kaymayı baştan başlatmasın.
  const k = $derived(params.k);
  const torque = $derived(params.torque);
  const d = $derived(params.d);
  let placed = false;
  $effect.pre(() => {
    void drawn.set({ k, torque, d }, { duration: !placed || locked || reducedMotion ? 0 : 280, easing: cubicOut });
    placed = true;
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
    const shaft = shaftOf(drawn.current);
    const labels = placeLabels(layout, texts, (shaft.k * shaft.d * layout.metre) / 2, measureIn(ctx));
    drawScene(ctx, layout, { shaft, labels, locked }, theme);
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

    <SimToolbar sim={torsionSim} {locked} {status}>
      {#snippet hint()}
        Deliği büyüt; göbeği, okları ve iki çubuğu izle.
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. -->
    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li>
          <i class="swatch swatch--{item.swatch}" style:background={item.swatch === 'rings' && theme ? ringSwatch(theme) : undefined}></i>{@render symbols(item.text)}
        </li>
      {/each}
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Bu mil ve aynı torku taşıyan, aynı dış çaplı dolu mil</caption>
      <thead>
        <tr>
          <th scope="col"><span class="sr-only">Büyüklük</span></th>
          <th scope="col">Bu mil</th>
          <th scope="col">Dolu olsa</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th>
            <td>{row.value}</td>
            <td>{row.solid}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={label} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--shear {
    background: var(--c-dynamic);
  }

  .swatch--twist {
    background: var(--c-mark);
  }

  .swatch--mass {
    background: var(--c-loss);
  }

  /* Dört halka yan yana seçilsin diye geniş anahtar */
  .swatch--rings {
    width: 2.4em;
  }

  tbody td:nth-of-type(1) {
    font-weight: 700;
  }
</style>
