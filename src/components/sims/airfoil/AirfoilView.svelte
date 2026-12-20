<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import type { ProfileId } from '@/lib/physics/airfoil';
  import { AIRFOIL_ALPHA_RANGE, AIRFOIL_PROFILES, airfoilSim, parseAirfoilParams } from '@/lib/sim/airfoil.sim';
  import { simParams } from '@/lib/sim/store';
  import { FONT, readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import {
    bareGeometry,
    computeLayout,
    flowReady,
    heroAge,
    sceneGeometry,
    travelStartAge,
    warmStep,
    type Layout,
    type SceneGeometry,
  } from './geometry';
  import { LABEL_WEIGHT, placeLabels, type Placed } from './labels';
  import { heroLoop, loopFrame, tickLoop, type LoopState } from './loop';
  import { LEGEND, drawScene } from './renderer';
  import { readoutRows, sceneTexts, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Kanat ve duman çizgisi: rüzgâr tünelinde kanat kesiti, burnun önünde akışa dik bırakılan duman
   * darbesi, firar kenarında iki parçanın arasındaki ayraç ve sabit ölçekli taşıma oku. Durumu
   * paylaşılan depodan okur; parametreyi yalnızca kontroller değiştirir.
   *
   * Döngü (`loop.ts`): darbe yukarı akımdan kahraman karesine yürür, orada en az 2,5 s durur, solar ve
   * baştan başlar. Açı ya da kanat değişince sayaç sıfırlanır ve kahraman karesi yeniden en az 2,5 s
   * kalır. Hareket azaltılmışsa, duraklatılınca ve kapı kilitliyken tek kare çizilir. Ekranda olmayan
   * tuval çizilmez. Kapı kilitliyken ayraç, ok ve yazılar çizilmez, tabloda varış yazılmaz.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);
  /** Yazı tipi yüklenince artar: ölçülmüş genişlikler atılır, yazılar yeniden yerleşir. */
  let fontEpoch = $state(0);
  let measureCtx = $state.raw<CanvasRenderingContext2D | null>(null);

  const params = $derived(parseAirfoilParams($simParams));
  const q = $derived(airfoilSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const animate = $derived(!locked && !reducedMotion && !paused);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Dumanı durdur', resumeLabel: 'Dumanı oynat', ontoggle: () => (paused = !paused) },
  );

  // Yazı genişlikleri önbellekte: tuvalin `font` ataması pahalıdır.
  const widths = new Map<string, number>();
  function measure(text: string, px: number, weight: number): number {
    const ctx = measureCtx;
    if (!ctx) return text.length * px * 0.6;
    const key = `${weight}|${px}|${text}`;
    let w = widths.get(key);
    if (w === undefined) {
      ctx.font = `${weight} ${px}px ${FONT}`;
      w = ctx.measureText(text).width;
      widths.set(key, w);
    }
    return w;
  }

  /** `bare`: dumanı henüz hesaplanmamış durumun geçici karesi (kanat ve akım çizgileri; yazı, ok, ayraç yok). */
  type Hero = { geometry: SceneGeometry; labels: Placed[]; bare?: boolean };
  /**
   * Kahraman kareleri önbellekte: anahtar boyut, durum ve kilit. Isınma bittikten sonra o anki boyutun
   * 63 karesi de önceden yerleşir; sürüklemede yalnızca çizim kalır. Boyut, yazı tipi ya da yazı ölçüsü
   * (harf aralığı) değişince önbellek boşalır.
   */
  const heroes = new Map<string, Hero>();
  let heroesFor = '';
  /** Son ölçülen imza ve zamanı: imza bir an içinde (ısınmanın ardışık adımları, bir sürükleme karesi) bir kez ölçülür. */
  let signature = '';
  let signatureAt = -Infinity;
  /**
   * Yazı ölçüsünün imzası: örnek bir yazının o anki genişliği. Tarayıcı tuvalin yazısına öğenin CSS harf
   * aralığını da uygular (metin aralığı ayarı, WCAG 1.4.12); ayar değişince ölçülmüş genişlikler ve
   * yerleşmiş yazılar geçersizdir. Olay yoktur; imza her kahraman karesi istenirken bir kez ölçülür.
   */
  function measureSignature(): string {
    const ctx = measureCtx;
    if (!ctx) return '';
    ctx.font = `${LABEL_WEIGHT} 12px ${FONT}`;
    return ctx.measureText('üstteki 0,0 ms önce').width.toFixed(2);
  }
  function currentSignature(): string {
    const now = performance.now();
    if (now - signatureAt > 100) {
      signature = measureSignature();
      signatureAt = now;
    }
    return signature;
  }
  function heroFor(l: Layout, profile: ProfileId, alpha: number, isLocked: boolean): Hero {
    const scope = `${l.width}x${l.height}|${fontEpoch}|${currentSignature()}`;
    if (scope !== heroesFor) {
      heroes.clear();
      widths.clear();
      heroesFor = scope;
    }
    const key = `${profile}|${alpha}|${isLocked}`;
    let h = heroes.get(key);
    if (!h) {
      const sq = airfoilSim.solve({ profile, alpha });
      const lift = sq.lift as number;
      const geometry = sceneGeometry(l, { profile, alpha, lift, locked: isLocked, age: null });
      h = { geometry, labels: placeLabels(l, geometry, { ...sceneTexts(sq), locked: isLocked, lift }, measure) };
      heroes.set(key, h);
    }
    return h;
  }

  /**
   * Kahraman karesinin geometrisi ve yazıları: durum ya da boyut değişince bir kez. Dumanı henüz
   * hesaplanmamış durumda (ısınmadan önce: ilk çizim, erken sürükleme) önce dumansız kare çizilir, tam kare
   * bir sonraki görev olarak hesaplanır: ilk çizim dumanın hesabını beklemez.
   */
  let hero = $state.raw<Hero | null>(null);
  $effect(() => {
    const l = layout;
    const { profile, alpha } = params;
    const isLocked = locked;
    void fontEpoch;
    if (!l || !measureCtx) {
      hero = null;
      return;
    }
    if (flowReady(profile, alpha)) {
      hero = heroFor(l, profile, alpha, isLocked);
      return;
    }
    hero = { geometry: bareGeometry(l, profile, alpha), labels: [], bare: true };
    // Dumansız kare çizildikten sonra (bir sonraki karenin ardından) tam kare hesaplanır.
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => (hero = heroFor(l, profile, alpha, isLocked)), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  });

  // ------------------------------------------------------------ çizim döngüsü
  /** Döngünün sayacı bileşen düzeyinde: açı ya da kanat değişince sıfırlanır (kahraman karesi). */
  let loop: LoopState = heroLoop();
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [params.alpha, params.profile, locked];
    loop = heroLoop();
  });
  $effect(() => {
    void [hero, animate, theme];
    dirty = true;
    wake();
  });

  onMount(() => {
    const root = container;
    const surface = canvas;
    if (!root || !surface) return;
    const ctx = surface.getContext('2d');
    if (!ctx) return;
    theme = readTheme(document.documentElement);
    measureCtx = ctx;

    let frame = 0;
    let last = 0;
    let backingWidth = 0;
    let backingHeight = 0;
    let drawnAge: number | null | undefined;
    let drawnOpacity = -1;

    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const scene = hero;
      if (!layout || !theme || !scene || !visible || document.hidden) return;
      if (!animate && !dirty) return;

      // Dumansız karede döngü işlemez: bekleme tam kare çizilince başlar.
      const looping = animate && !scene.bare;
      if (looping) loop = tickLoop(loop, dt, heroAge(params.profile, params.alpha), travelStartAge(layout));
      const { age, opacity } = looping ? loopFrame(loop) : { age: null, opacity: 1 };
      if (dirty || age !== drawnAge || opacity !== drawnOpacity) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (w !== backingWidth || h !== backingHeight) {
          surface.width = backingWidth = w;
          surface.height = backingHeight = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const geometry =
          age === null
            ? scene.geometry
            : sceneGeometry(layout, { profile: params.profile, alpha: params.alpha, lift: q.lift as number, locked, age });
        drawScene(ctx, layout, { geometry, labels: scene.labels, locked, opacity }, theme);
        drawnAge = age;
        drawnOpacity = opacity;
        dirty = false;
        // Tarayıcı denetimi için: kahraman karesi (ayraç ve yazılarıyla) mı çizili?
        const heroShown = String(age === null && !locked && !scene.bare);
        if (root.dataset.hero !== heroShown) root.dataset.hero = heroShown;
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
    // Yazı tipi geç yüklenirse eski genişlikler atılır, yazılar yeniden yerleşir.
    document.fonts?.addEventListener(
      'loadingdone',
      () => {
        widths.clear();
        fontEpoch += 1;
      },
      { signal: listeners.signal },
    );

    // Önceden hesaplama: 63 durumun dumanı boşta kalınan anlarda küçük parçalarla. Önce o anki kanat,
    // açılış açısından uzaklaşarak; sonra öbür kanatlar.
    const alphas: number[] = [];
    for (let a = AIRFOIL_ALPHA_RANGE.min; a <= AIRFOIL_ALPHA_RANGE.max; a += AIRFOIL_ALPHA_RANGE.step) alphas.push(a);
    const start = params.profile;
    const order: Array<readonly [ProfileId, number]> = [];
    for (const p of [start, ...AIRFOIL_PROFILES.filter((x) => x !== start)]) {
      const sorted = [...alphas].sort((a, b) => Math.abs(a - params.alpha) - Math.abs(b - params.alpha) || a - b);
      for (const a of sorted) order.push([p, a] as const);
    }
    // Fizik bitince o anki boyutun kahraman kareleri (geometri ve yazı yerleşimi): önce kilitsiz
    // (sürükleme kapı açıldıktan sonra olur), sonra kilitli.
    let heroIndex = 0;
    const warmHero = (): boolean => {
      if (!layout || !measureCtx || heroIndex >= 2 * order.length) return false;
      const [p, a] = order[heroIndex % order.length]!;
      heroFor(layout, p, a, heroIndex >= order.length);
      heroIndex += 1;
      return true;
    };
    const hasIdle = typeof window.requestIdleCallback === 'function';
    let idle = 0;
    const work = (deadline?: IdleDeadline) => {
      let more = true;
      do more = warmStep(order, 8) || warmHero();
      while (more && deadline !== undefined && deadline.timeRemaining() > 3);
      if (more) idle = hasIdle ? window.requestIdleCallback(work, { timeout: 500 }) : window.setTimeout(work, 16);
      // Isınma bitti: bütün durumların dumanı ve kahraman kareleri önbellekte (tarayıcı denetimi bu işarete bakar).
      else root.dataset.warm = 'done';
    };
    idle = hasIdle ? window.requestIdleCallback(work, { timeout: 500 }) : window.setTimeout(work, 16);

    wake();

    return () => {
      wake = () => {};
      cancelAnimationFrame(frame);
      stopResize();
      intersection.disconnect();
      listeners.abort();
      if (hasIdle) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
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

    <SimToolbar sim={airfoilSim} {locked} {status} {motion}>
      {#snippet hint()}
        Hücum açısını kaydırıcıyla, kanadı düğmelerle değiştir.
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. -->
    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{item.text}</li>
      {/each}
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Firar kenarına varış ve taşıma</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row"
              >{row.label}
              {#if row.id === 'cl'}<span class="symbol">c<sub>l</sub></span>{:else if row.symbol}<span class="symbol">{row.symbol}</span>{/if}</th
            ><td>{row.value}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--upper {
    background: var(--c-static-pale);
  }

  .swatch--lower {
    background: var(--c-dynamic);
  }

  .swatch--lift {
    background: var(--c-mark);
  }
</style>
