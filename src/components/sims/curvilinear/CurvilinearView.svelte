<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { curvilinearSim, parseCurvilinearParams } from '@/lib/sim/curvilinear.sim';
  import { setParam, simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { LEGEND, drawScene } from './renderer';
  import { readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Kuş bakışı yol, araba, radar ve üç gösterge. Sahne kendiliğinden oynamaz: arabayı konum kaydırıcısı yolda
   * başka yere koyar (gösteri de onu oynatır). İvme okunun hangi eksenlere bölündüğünü buradaki iki düğme seçer;
   * seçim çizimdir, hiçbir okumayı değiştirmez. Kapı kilitliyken oklar, eksenler ve okumalar çizilmez.
   */
  let { locked = false, oninteract, status, children }: SimViewProps = $props();

  const uid = $props.id();
  const axesMeta = curvilinearSim.params.find((param) => param.id === 'axes');
  const options = axesMeta?.kind === 'choice' ? axesMeta.options : [];

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseCurvilinearParams($simParams));
  const q = $derived(curvilinearSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(params, q, locked));
  const summary = $derived(summaryText(params, q, locked));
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

  function split(value: string): void {
    oninteract?.();
    setParam('axes', value);
  }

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

    <SimToolbar sim={curvilinearSim} {locked} {status}>
      {#snippet hint()}
        Arabayı s ile gezdir, göstergeleri okla karşılaştır.
      {/snippet}
    </SimToolbar>

    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{item.text}</li>
      {/each}
    </ul>
  </div>

  <!-- Eksen düğmeleri: sözleşmenin kontrol parçası. Telefonda çizimin hemen altında, geniş ekranda sağ sütunun başında. -->
  <fieldset class="axes" data-sim-controls>
    <legend>{axesMeta?.label}</legend>
    <div class="segmented">
      {#each options as option (option.value)}
        <label class="segment" class:selected={params.axes === option.value}>
          <input
            type="radio"
            name="{uid}-axes"
            value={option.value}
            checked={params.axes === option.value}
            disabled={locked}
            onchange={() => split(option.value)}
          />
          <span>{option.label}</span>
        </label>
      {/each}
    </div>
  </fieldset>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Arabanın ivmesi: yola göre, radara göre ve toplam</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr class="row--{row.id}">
            <th scope="row">
              {row.label}
              <span class="symbol">{row.symbol.base}{#if row.symbol.sub}<sub>{row.symbol.sub}</sub>{/if}{row.symbol.rest ?? ''}</span>
            </th>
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
  .swatch--arrow {
    background: var(--text);
  }

  .swatch--t {
    background: var(--c-dynamic);
  }

  .swatch--n {
    background: var(--c-static);
  }

  .swatch--r {
    background: var(--c-elevation);
  }

  .swatch--o {
    background: var(--c-mark);
  }

  .swatch--reading {
    background: repeating-linear-gradient(135deg, var(--c-elevation) 0 2px, transparent 2px 4px);
  }

  .axes {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 0.35rem;
    padding: 0;
    font-size: 0.95rem;
    font-weight: 600;
  }

  /* Seçenekler yan yana sığmazsa alt satıra iner (büyütülmüş yazı). */
  .segmented {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    padding: 0.25rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .segment {
    display: grid;
    flex: 1;
    place-items: center;
    min-height: 2.75rem;
    padding-inline: 0.4rem;
    border-radius: 6px;
    font-size: 0.95rem;
    font-weight: 600;
    text-align: center;
    cursor: pointer;
  }

  .segment input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .segment.selected {
    background: var(--accent);
    color: var(--accent-ink);
  }

  .segment:has(input:focus-visible) {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }

  .segment:has(input:disabled) {
    cursor: not-allowed;
    opacity: 0.55;
  }

  /* Zorunlu renklerde dolgu silinir, yerel radyo düğmesi görünmez: seçim sistemin vurgu renkleriyle gösterilir. */
  @media (forced-colors: active) {
    .segment.selected {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }
  }

  /* Toplam, iki takımın da altındadır: onları kalın bir çizgi ayırır. */
  .row--total :is(th, td) {
    border-top: 2px solid var(--muted);
  }

  .readout sub {
    font-size: 0.75em;
    line-height: 0;
  }
</style>
