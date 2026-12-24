<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { parseSiphonParams, SIPHON_NOTICES, siphonRegion, siphonSim, siphonText } from '@/lib/sim/siphon.sim';
  import { setParam, simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import DragHandle from '../shared/DragHandle.svelte';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { stageLabel, summaryText } from './text';
  import { LEGEND, computeLayout, crestHandle, drawScene, outletHandle, type Layout } from './renderer';
  import '../shared/sim-view.css';

  /**
   * Torricelli ve sifon görünümü: depo, duvardaki delik, tepesi ve çıkış ucu sürüklenebilen sifon
   * hortumu, iki jet ve tepe basıncının buhar basıncına indiği yükseklikteki kırmızı tavan çizgisi.
   * Durumu paylaşılan depodan okur; parametreyi yalnızca `setParam` ile değiştirir.
   *
   * Sahne durağandır: sürekli hareket ve duraklatma düğmesi yoktur. Tuval, onu etkileyen bir şey
   * (parametre, boyut, kilit, piksel oranı) değişince bir kez yeniden çizilir. Kapı kilitliyken
   * hız yazıları çizilmez: kapının sorusu hızdır.
   */
  let { locked = false, oninteract, status, children }: SimViewProps = $props();

  const RANGES = { crest: siphonSim.range('crest', {}), drop: siphonSim.range('drop', {}) } as const;

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);
  /** Süren sürükleme: hangi tutamaç, yakalandığı an işaretçinin konumu ve o andaki değer. */
  let grab = $state.raw<{ id: 'crest' | 'drop'; y: number; value: number } | null>(null);

  const params = $derived(parseSiphonParams($simParams));
  const q = $derived(siphonSim.solve({ ...params }));
  const region = $derived(siphonRegion(q));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const crestGrip = $derived(layout ? crestHandle(layout, params.crest) : null);
  const outletGrip = $derived(layout ? outletHandle(layout, params.drop) : null);
  /** Tablo, tuval ve özet aynı metni kullanır; sayı yoksa birimsiz "—". */
  const text = (id: string): string => siphonText(q, id);

  const label = $derived(stageLabel(q));
  const summary = $derived(summaryText(q));
  const notice = $derived(region === 'flowing' ? null : { tone: region === 'noFlow' ? '' : region === 'invalid' ? 'bad' : 'warn', text: SIPHON_NOTICES[region] });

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
    drawScene(
      ctx,
      layout,
      {
        drop: params.drop,
        crest: params.crest,
        ceiling: q.ceiling as number,
        region,
        locked,
        vHole: q.vHole as number,
        vSiphon: q.vSiphon as number,
        vHoleText: text('vHole'),
        vSiphonText: text('vSiphon'),
        pCrestText: text('pCrest'),
        dropText: text('drop'),
      },
      theme,
    );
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

  // ------------------------------------------------------------ sürükleme
  function down(id: 'crest' | 'drop') {
    return (event: PointerEvent): void => {
      if (locked) return;
      event.preventDefault();
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
      grab = { id, y: event.clientY, value: params[id] };
      // Değer yazılmadan önce: laboratuvar süren gösteriyi durdurur, yoksa gösteri yazılanı ezerdi.
      oninteract?.();
    };
  }

  function move(event: PointerEvent): void {
    if (!grab || !layout) return;
    // Tutamaç sahnenin metre ölçeğinde kayar: yukarı sürükleme tepeyi yükseltir, çıkışı yüzeye yaklaştırır.
    const dz = -(event.clientY - grab.y) / layout.scale;
    const raw = grab.id === 'crest' ? grab.value + dz : grab.value - dz;
    const { min, max, step } = RANGES[grab.id];
    const value = Math.min(max, Math.max(min, Math.round(raw / step) * step));
    const rounded = Math.round(value * 10) / 10;
    // Adıma oturan değer değişmediyse depoya yazılmaz.
    if (rounded !== params[grab.id]) setParam(grab.id, rounded);
  }

  function up(event: PointerEvent): void {
    grab = null;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  }
</script>

<!-- Yerleşim sözleşmesinin öznitelikleri (`data-sim-*`): `SimViewProps` belgesinde. -->
<div class="view" data-sim-view>
  <div data-sim-pane>
    <div class="stage" data-sim-stage bind:this={container}>
      <!-- Resim rolü kapsayıcıda değil tuvaldedir: resmin içinde düğme (tutamaç) olamaz. -->
      <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
      <canvas
        bind:this={canvas}
        role="img"
        aria-label={label}
        style:width={size.width > 0 ? `${size.width}px` : undefined}
        style:height={size.height > 0 ? `${size.height}px` : undefined}
      ></canvas>
      {#if crestGrip && !locked}
        <DragHandle
          x={crestGrip.x}
          y={crestGrip.y}
          dragging={grab?.id === 'crest'}
          onpointerdown={down('crest')}
          onpointermove={move}
          onpointerup={up}
        />
      {/if}
      {#if outletGrip && !locked}
        <DragHandle
          x={outletGrip.x}
          y={outletGrip.y}
          dragging={grab?.id === 'drop'}
          onpointerdown={down('drop')}
          onpointermove={move}
          onpointerup={up}
        />
      {/if}
    </div>

    <SimToolbar sim={siphonSim} {locked} {status}>
      {#snippet hint()}
        Tepeyi ve çıkış ucunu tutamaçlarla sürükle<span class="sr-only">{' '}ya da kaydırıcıları kullan</span>.
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. -->
    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>

    {#if notice}
      <div class="alerts" data-sim-key="alerts">
        <p class="alert" class:alert--bad={notice.tone === 'bad'} class:alert--warn={notice.tone === 'warn'}>{@render symbols(notice.text)}</p>
      </div>
    {/if}
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Çıkış hızları ve tepedeki basınç</caption>
      <tbody>
        <tr><th scope="row">Delikten çıkış hızı <span class="symbol">V</span></th><td>{text('vHole')}</td></tr>
        <tr><th scope="row">Sifondan çıkış hızı <span class="symbol">V</span></th><td>{text('vSiphon')}</td></tr>
        <tr><th scope="row">Tepede mutlak basınç</th><td>{text('pCrest')}</td></tr>
        <tr><th scope="row">Tepede gösterge basıncı</th><td>{text('pCrestGauge')}</td></tr>
        <tr>
          <th scope="row">Tepe ile çıkış arası <span class="symbol">H + h</span></th><td>{text('crestAboveOutlet')}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--water {
    background: var(--c-static-pale);
  }

  .swatch--drop {
    background: var(--c-dynamic);
  }

  .swatch--ceiling {
    background: var(--bad);
  }
</style>
