<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { involuteSim, pairOf, parseInvoluteParams } from '@/lib/sim/involute.sim';
  import { formatById } from '@/lib/sim/display';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, momentAt, type Layout } from './geometry';
  import { sceneLabels } from './labels';
  import { REST_PHASE, phaseAt } from './loop';
  import { LEGEND, drawScene } from './renderer';
  import { GAPPED_TEXT, readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Evolvent dişli çifti: dişliler durmadan döner, değme noktaları kavrama hattı üstünde ilerler. Kontrol değişince
   * dönme sürer, yalnızca düzen yenilenir. Hareket azaltılmışsa ya da kapı kilitliyse kare durağandır. Ekranda
   * olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parseInvoluteParams($simParams));
  const q = $derived(involuteSim.solve({ ...params }));
  const pair = $derived(pairOf(params));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const rows = $derived(readoutRows(q, locked));
  const shown = $derived({ ratio: formatById(involuteSim, q, 'ratio'), angle: formatById(involuteSim, q, 'angle') });
  const label = $derived(stageLabel(q, params.view, locked));
  const summary = $derived(summaryText(q, params.view, locked));
  const animate = $derived(!locked && !reducedMotion && !paused);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Dönmeyi durdur', resumeLabel: 'Döndür', ontoggle: () => (paused = !paused) },
  );

  /** Dönmenin başından beri geçen süre [s] */
  let elapsed = 0;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [layout, pair, params, animate, theme, locked, reducedMotion];
    dirty = true;
    wake();
  });

  onMount(() => {
    const root = container;
    const surface = canvas;
    const ctx = surface?.getContext('2d');
    if (!root || !surface || !ctx) return;
    theme = readTheme(document.documentElement);

    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (!layout || !theme || !visible || document.hidden) return;
      if (animate) elapsed += dt;
      if (animate || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const moment = momentAt(pair, reducedMotion || locked ? REST_PHASE : phaseAt(elapsed));
        const live = locked ? null : { ...shown, touching: moment.contacts.length };
        drawScene(ctx, layout, { labels: sceneLabels(layout, pair, params.view, live), pair, view: params.view, moment, locked }, theme);
        dirty = false;
      }
      if (animate) frame = requestAnimationFrame(tick);
    };
    wake = () => {
      if (frame !== 0) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const stopResize = observeStageSize(root, (measured) => (size = measured));
    const intersection = new IntersectionObserver((entries) => {
      visible = entries.at(-1)?.isIntersecting ?? true;
      if (visible) wake();
    });
    intersection.observe(root);
    const listeners = new AbortController();
    document.addEventListener('visibilitychange', () => !document.hidden && wake(), { signal: listeners.signal });
    watchPixelRatio(() => {
      dirty = true;
      wake();
    }, listeners.signal);
    wake();
    return () => {
      wake = () => {};
      cancelAnimationFrame(frame);
      stopResize();
      intersection.disconnect();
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

    <SimToolbar sim={involuteSim} {locked} {status} {motion}>
      {#snippet hint()}
        Eksen aralığını ve diş sayılarını değiştir; “İpi göster” dişlerin yerine ipi çizer.
      {/snippet}
    </SimToolbar>

    <ul class="legend small muted" data-sim-key>
      {#each LEGEND[params.view] as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>

    {#if q.gapped && !locked}
      <div class="alerts" data-sim-key="alerts">
        <p class="alert alert--bad">{@render symbols(GAPPED_TEXT)}</p>
      </div>
    {/if}
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Dişli çiftinin değerleri</caption>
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
  .swatch--line {
    background: var(--c-mark);
  }

  .swatch--touch {
    background: var(--text);
  }

  .swatch--push {
    background: var(--c-dynamic);
  }

  .swatch--base {
    background: repeating-linear-gradient(90deg, var(--text) 0 3px, transparent 3px 6px);
  }

  .swatch--first {
    background: var(--c-static);
  }

  .swatch--second {
    background: var(--c-elevation);
  }
</style>
