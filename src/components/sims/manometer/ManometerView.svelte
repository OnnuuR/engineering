<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { manometerSim, parseManometerParams } from '@/lib/sim/manometer.sim';
  import { simParams } from '@/lib/sim/store';
  import { measureIn, readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, gaugeAt, sceneOf, type Layout } from './geometry';
  import { placeLabels, type Placed } from './labels';
  import { START, advance, legsOf, whereabouts } from './loop';
  import { drawScene, type Diver } from './renderer';
  import { CONSTANTS, LEGEND, panelTexts, readoutRows, sceneTexts, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Gaz tankına bağlı U borulu manometre. Borunun içinde yürüyen dalgıcın göstergesi inerken büyür, çıkarken küçülür; yatay
   * çizginin iki ucunda aynı sayıyı yazar. Hareket azaltılmışsa ya da dalgıç durdurulduysa kare durağandır: iki eş dalgıç
   * çizginin iki ucundadır. Kapı kilitliyken yalnızca düzenek çizilir. Ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parseManometerParams($simParams));
  const q = $derived(manometerSim.solve({ ...params }));
  const scene = $derived(sceneOf(params, q, locked, sceneTexts(q)));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, params, locked));
  const summary = $derived(summaryText(q, params, locked));
  /** Dalgıç yürüyor mu: sıvı taşarken yürünecek bir sütun yoktur. */
  const walks = $derived(!locked && !reducedMotion && !scene.spills);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Dalgıcı durdur', resumeLabel: 'Dalgıcı yürüt', ontoggle: () => (paused = !paused) },
  );

  let walk = START;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [layout, scene, walks, paused, theme];
    dirty = true;
    wake();
  });

  onMount(() => {
    const root = container;
    const surface = canvas;
    const ctx = surface?.getContext('2d');
    if (!root || !surface || !ctx) return;
    theme = readTheme(document.documentElement);
    const measure = measureIn(ctx);

    let labels: Placed[] = [];
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = 0;
      const seconds = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (!layout || !theme || !visible || document.hidden) return;
      const moving = walks && !paused;
      const legs = legsOf(scene);
      if (moving) walk = advance(walk, legs, seconds);
      if (moving || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (dirty) labels = placeLabels(layout, scene, measure);
        const { s, pace } = walks ? whereabouts(walk, legs, params.tilt) : { s: scene.at.rightEnd, pace: 'level' as const };
        const [value, note] = panelTexts(walks ? gaugeAt(scene, s) : (q.level as number), pace);
        const diver: Diver = { s, value, note };
        drawScene(ctx, layout, scene, theme, { labels, walker: walks ? diver : null, panel: locked ? null : diver });
        dirty = false;
      }
      if (moving) frame = requestAnimationFrame(tick);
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

    <SimToolbar sim={manometerSim} {locked} {status} {motion}>
      {#snippet hint()}
        Basıncı, sıvıyı ve kolun eğimini değiştir; çizginin iki ucunu karşılaştır.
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
      <caption class="sr-only">Tanktan açık yüzeye yürürken basınç, yüzeylerin farkı ve durum</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th>
            <td>{row.value}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="small muted">{CONSTANTS}</p>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--water {
    background: var(--c-static);
  }

  .swatch--oil {
    background: #d8a13a;
  }

  .swatch--mercury {
    background: #9ba8bd;
  }

  .swatch--level {
    background: var(--c-static-pale);
  }

  .swatch--height {
    background: var(--c-elevation);
  }

  .swatch--length {
    background: var(--c-dynamic);
  }

  .readout p {
    margin: 0.5rem 0 0;
  }

  /* Durum bir sayı değil cümledir: dar tabloda iki satıra kırılır. */
  tbody tr:last-child td {
    white-space: normal;
    font-weight: 600;
  }
</style>
