<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { parseStreaklineParams, streaklineSim } from '@/lib/sim/streakline.sim';
  import { simParams } from '@/lib/sim/store';
  import { measureIn, readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { drawScene } from './renderer';
  import { LEGEND, readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Tepeden bakılan harita: baca, duman, ilk topun yolu ve şu anki akım çizgileri. Sahne kendiliğinden oynamaz: zamanı
   * geçen süre kaydırıcısı ilerletir (gösteri de onu oynatır), her durumun tek bir karesi vardır.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseStreaklineParams($simParams));
  const q = $derived(streaklineSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(params, q, locked));
  const summary = $derived(summaryText(params, q, locked));
  const rows = $derived(readoutRows(params, q, locked));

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
    drawScene(ctx, layout, { params, locked }, measureIn(ctx), theme);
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

    <SimToolbar sim={streaklineSim} {locked} {status}>
      {#snippet hint()}
        Zamanı t ile ilerlet, θ ile ikinci rüzgârın yönünü seç.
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
      <caption class="sr-only">Rüzgâr, duman ve ilk top</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(row.label)}</th>
            <td class:words={row.words}>{row.value}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada renk anahtarları ve sözle yazılan değerlerin kuralı. */
  .swatch--smoke {
    border-radius: 50%;
    background: var(--text);
  }

  .swatch--early {
    border-radius: 50%;
    background: color-mix(in srgb, var(--text) 50%, transparent);
  }

  .swatch--path {
    width: 1.3em;
    height: 0.25em;
    vertical-align: 0.25em;
    background: var(--c-mark);
  }

  .swatch--stream {
    width: 1.3em;
    height: 0.2em;
    vertical-align: 0.25em;
    background: repeating-linear-gradient(90deg, var(--c-dynamic) 0 0.5em, transparent 0.5em 0.8em);
  }

  /* "doğu ile kuzey arasına (30°)" 320 px'te tabloyu yana taşırırdı: yönü anlatan değer satır kırabilir. */
  .words {
    white-space: normal;
  }
</style>
