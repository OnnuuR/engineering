<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { simParams } from '@/lib/sim/store';
  import { parseTmdParams, tmdSim } from '@/lib/sim/tmd.sim';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { AT_REST, STILL_ANGLE, advance, computeLayout, curveOf, momentAt, type Layout } from './geometry';
  import { sceneLabels } from './labels';
  import { drawScene, type SceneFrame } from './renderer';
  import { LEGEND, readoutRows, sceneTexts, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Ayarlı kütle sönümleyici: rüzgârın ittiği kule, tepesindeki blok ve kulenin genlik eğrisi. Rüzgârın açısı zamanla r
   * ile orantılı ilerler; kule ile blok her karede kalıcı rejimin o andaki yerindedir. Ayar değişince açı sıfırlanmaz,
   * rüzgâr sıçramaz. Hareket azaltılmışsa durağan kare (`STILL_ANGLE`) çizilir; ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parseTmdParams($simParams));
  const q = $derived(tmdSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const labels = $derived(layout ? sceneLabels(layout, params.link, locked ? null : sceneTexts(q, params.link)) : []);
  const live = $derived<SceneFrame['live']>(
    layout && !locked
      ? {
          r: params.r,
          tower: q.tower as number,
          bare: q.bare as number,
          locked: q.locked as number,
          block: params.link === 'none' ? null : (q.block as number),
          curve: curveOf(layout, params),
          bareCurve: curveOf(layout, { ...params, link: 'none' }),
        }
      : null,
  );
  const rows = $derived(readoutRows(q, params.link, locked));
  const label = $derived(stageLabel(q, params.link, locked));
  const summary = $derived(summaryText(q, params, locked));
  const animate = $derived(!locked && !reducedMotion && !paused);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Hareketi durdur', resumeLabel: 'Hareketi oynat', ontoggle: () => (paused = !paused) },
  );

  /** Rüzgârın açısı [rad]; durağan kareden başlar. */
  let angle = STILL_ANGLE;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [layout, labels, live, params, animate, theme, reducedMotion];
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
      if (animate) angle = advance(angle, params.r, dt);
      if (animate || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const moment = locked ? AT_REST : momentAt(params, reducedMotion ? STILL_ANGLE : angle);
        drawScene(ctx, layout, { link: params.link, moment, labels, live }, theme);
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

    <SimToolbar sim={tmdSim} {locked} {status} {motion}>
      {#snippet hint()}
        Bloğun bağlantısını, ayarını ve rüzgârın frekansını değiştir.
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
      <caption class="sr-only">Kulenin ve bloğun salınımı, bloğun kuleyi çekişi</caption>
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
  .swatch--tower {
    background: var(--c-static);
  }

  .swatch--block {
    background: var(--c-dynamic);
  }

  .swatch--bare {
    background: var(--muted);
  }

  .swatch--wind {
    background: var(--c-mark);
  }

  .swatch--natural {
    background: repeating-linear-gradient(180deg, var(--text) 0 0.25em, transparent 0.25em 0.4em) center / 2px 100% no-repeat;
  }
</style>
