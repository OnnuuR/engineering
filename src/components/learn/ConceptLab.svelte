<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { VIEWS } from '@/components/sims/views';
  import { getProgress, updateProgress } from '@/lib/progress';
  import { startDemo, type DemoRun } from '@/lib/sim/demo';
  import { initSim, setParams, simDemoPending, simGateOpen, simUserAction } from '@/lib/sim/store';
  import type { SimParams } from '@/lib/sim/types';
  import Challenges from './Challenges.svelte';
  import ParamControls from './ParamControls.svelte';
  import PredictGate from './PredictGate.svelte';
  import type { ChallengeConfig, DemoConfig, PredictConfig, PresetConfig, StatusLine } from './types';

  /**
   * Kavram laboratuvarı: tahmin kapısı -> simülasyon -> kontroller -> görevler.
   * Simülasyondan bağımsızdır; hangi görünümün çizileceğini `simKey` belirler ve
   * görünüm kodu ancak gerektiğinde indirilir.
   *
   * Kontroller görünüme `children` olarak verilir; görünüm onları çiziminin hemen
   * altına, açıklama ve tablodan önce yerleştirir. Böylece telefonda kaydırıcı ile
   * çizim aynı anda ekranda kalır.
   */
  interface Props {
    conceptId: string;
    simKey: string;
    defaults: SimParams;
    primary: string[];
    secondary: string[];
    presets: PresetConfig[];
    demo?: DemoConfig;
    predict: PredictConfig;
    challenges: ChallengeConfig[];
  }

  let { conceptId, simKey, defaults, primary, secondary, presets, demo, predict, challenges }: Props = $props();

  /** Gösteri, çizim bu süre boyunca ekranda kaldıktan sonra başlar; kilidin bulanıklığı da o arada kalkar. */
  const DEMO_DELAY_MS = 500;
  /** Çizimin en az bu kadarı görünüyorsa ekranda sayılır. */
  const DEMO_VISIBLE_RATIO = 0.6;
  /** Tezgâhta klavyeyle odaklanabilen kontroller (sürükleme tutamacı sekme sırasında değildir). */
  const FOCUSABLE = 'a[href], button, input, select, summary, textarea, [tabindex]:not([tabindex="-1"])';
  /** Odaklanan kontrolün altında, ekranın alt kenarına kadar bırakılan pay [px]. */
  const FOCUS_BOTTOM_GAP_PX = 16;

  // İçerikten gelen prop'lar adanın ömrü boyunca sabittir; ilk değeri yakalamak bilinçlidir.
  // svelte-ignore state_referenced_locally
  const sim = initSim(simKey, defaults);
  // svelte-ignore state_referenced_locally
  const loadView = VIEWS[simKey];
  // svelte-ignore state_referenced_locally
  const viewPromise = loadView ? loadView() : Promise.reject(new Error(`"${simKey}" için görünüm tanımlı değil`));

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = $state(motionQuery.matches);
  const onMotionChange = (event: MediaQueryListEvent) => (reducedMotion = event.matches);
  motionQuery.addEventListener('change', onMotionChange);

  // svelte-ignore state_referenced_locally
  const storedPrediction = getProgress(conceptId).prediction;
  // Kayıtlı tahmin içerikte artık yoksa (seçenek kimliği değişmiş olabilir) cevaplanmamış sayılır;
  // yoksa kapı "tahmin et" derken simülasyon açık kalır, düğmeler de hiçbir şey yapmazdı.
  // svelte-ignore state_referenced_locally
  const answeredBefore = predict.options.some((o) => o.id === storedPrediction);
  let prediction = $state(answeredBefore ? storedPrediction : undefined);
  // Kapı önceki ziyarette cevaplandıysa gösteri yeniden oynamaz; simülasyon gösterinin bittiği
  // durumda açılır. Statik metin de o durumla yazılmıştır: canlı değerler canlanırken sıçramaz.
  // Açılış durumunda (düz boru) kalsaydı anlatım, çözümlü örnek ve canlı quiz maddesi "daralma
  // yok" durumunu gösterirdi (giriş = boğaz, Δp = 0). Bu durum hiçbir görevi sağlamaz (içerik
  // doğrulayıcı denetler); "Sıfırla" yine açılış durumuna döner.
  // svelte-ignore state_referenced_locally
  if (answeredBefore && demo) setParams({ [demo.param]: demo.to });
  /** Öğrenci gösteriden sonra simülasyona kendisi dokundu mu? Görevler ancak o zaman sayılır. */
  let touched = $state(false);
  /**
   * Simülasyonun o anki durumunu öğrenci kendi kontrolleriyle mi üretti (kaydırıcı, tutamaç),
   * yoksa hazır mı aldı (hazır ayar, karttaki düğme, sıfırlama, gösteri)? Görev yalnızca
   * öğrencinin kendi vardığı hedef durumda sayılır.
   */
  let learnerDriven = $state(false);
  /** Görevlerin çizimin yanında gösterilecek kısa satırı (o anki hedef ya da "tamamlandı"). */
  let taskLine = $state<StatusLine>();
  /** Gösteri kendiliğinden sonuna vardı (öğrenci kesmedi): görev listesi bir kez işaret edilir. */
  let demoEnded = $state(false);
  /** Tahmin yapıldı; gösteri, çizimin ekrana girmesini bekliyor. */
  let demoArmed = $state(false);
  let demoRunning = $state(false);
  let demoRun: DemoRun | null = null;
  let benchEl = $state<HTMLDivElement>();
  /** Görünüm indi (ya da inemedi) ve DOM'a yerleşti: çizim alanı ancak bundan sonra aranabilir. */
  let viewSettled = $state(false);

  const open = $derived(prediction !== undefined);

  $effect(() => {
    simGateOpen.set(open);
  });

  // Gösteri sabit bir gecikmeyle değil, çizim ekranda kalınca başlar. Tahmin düğmeleri çoğu
  // ekranda çizimden bir ekran yukarıdadır; gösteri hemen başlasaydı kimse görmeden biterdi.
  // Sayfa zorla kaydırılmaz: öğrenci önce kapıdaki geri bildirimi okur.
  $effect(() => {
    if (!demoArmed || !viewSettled || !demo) return;
    const drawing = benchEl?.querySelector('[data-sim-stage]');
    const config = demo;
    if (!drawing) {
      // Çizim inemedi: gösterinin oynayacağı yer yok. Beklemeyi sürdürmek metni kontrollerden
      // koparırdı; simülasyon doğrudan gösterinin bittiği duruma alınır.
      armDemo(false);
      setParams({ [config.param]: config.to });
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        // Çizim süre dolmadan ekrandan çıkarsa (ör. bağlantıyla üzerinden geçilirken) sayaç sıfırlanır.
        clearTimeout(timer);
        if ((entries.at(-1)?.intersectionRatio ?? 0) < DEMO_VISIBLE_RATIO) return;
        timer = setTimeout(() => {
          armDemo(false);
          playDemo(config);
        }, DEMO_DELAY_MS);
      },
      { threshold: DEMO_VISIBLE_RATIO },
    );
    observer.observe(drawing);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  });

  /**
   * Gösteriyi beklemeye alır ya da beklemeden çıkarır. Paylaşılan bayrak aynı anda yazılır:
   * sayfa metni ve canlı quiz maddesi, bekleyen gösteri boyunca derleme anındaki örnek durumu
   * gösterir. Bir etkiye bırakılsaydı kapının açılmasıyla yarışırdı; kapı önce açılırsa metin
   * açılış durumuyla (düz boru) yazılır ve gösteri oynayana dek öyle kalırdı.
   */
  function armDemo(armed: boolean): void {
    demoArmed = armed;
    simDemoPending.set(armed);
  }

  function stopDemo(): void {
    armDemo(false);
    // Animasyon ara değerler yazar; yarıda kesilince parametre kaydırıcı adımına oturtulur.
    demoRun?.stop();
  }

  const FRAMES = {
    now: () => performance.now(),
    request: (callback: FrameRequestCallback) => requestAnimationFrame(callback),
    cancel: (handle: number) => cancelAnimationFrame(handle),
  };

  /** Kapı açılınca oynayan kısa gösteri: parametre hedefe yumuşakça kayar. */
  function playDemo(config: DemoConfig): void {
    if (reducedMotion) {
      setParams({ [config.param]: config.to });
      demoEnded = true;
      return;
    }
    demoRun = startDemo(config, FRAMES, (arrived) => {
      demoRunning = false;
      demoRun = null;
      demoEnded = arrived;
    });
    demoRunning = demoRun !== null;
  }

  function choose(id: string): void {
    if (prediction !== undefined) return;
    // Kapıdan önce: kapının açıldığını gören herkes gösterinin beklediğini de görmeli.
    armDemo(demo !== undefined);
    prediction = id;
    updateProgress(conceptId, { prediction: id });
  }

  /**
   * `manual`: öğrenci bir kontrolü kendisi oynattı. `given`: durum hazır geldi (hazır ayar,
   * sıfırlama, karttaki düğme). İkisi de gösteriyi durdurur; görevleri yalnızca ilki etkinleştirir.
   */
  function onInteract(kind: 'manual' | 'given' = 'manual'): void {
    stopDemo();
    learnerDriven = kind === 'manual';
    if (kind === 'manual') touched = true;
  }

  // Ada dışındaki kullanıcı eylemleri (kartlardaki "Simülasyonda göster") gösteriyi durdurur,
  // ama hazır ayar gibi sayılır: o durumu öğrenci üretmemiştir.
  const offUserAction = simUserAction.listen(() => onInteract('given'));

  /**
   * Soğuk yüklemede `#bolum` bağlantısı: tarayıcı hedefe laboratuvar canlanmadan önce
   * kaydırır; laboratuvar büyüyünce (yüzlerce piksel) hedef ekranın dışına itilir. Görünüm
   * yerleşince hedef yeniden hizalanır. Kullanıcı o arada sayfaya dokunduysa karışılmaz.
   *
   * Yalnızca yeni gezinmede: yenilemede ve geri/ileri gezinmede tarayıcı önceki kaydırma
   * konumunu geri yükler; adresteki bağlantı hedefini dayatmak kullanıcıyı oradan koparırdı.
   */
  function keepHashTarget(settled: Promise<void>): () => void {
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (!location.hash || navigation?.type !== 'navigate') return () => {};
    const pending = new AbortController();
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
      addEventListener(type, () => pending.abort(), { passive: true, signal: pending.signal });
    }
    void settled.then(() => {
      // İki kare beklenir: ilkinde görünüm tuval yüksekliğini ölçer, ikincisinde yerleşim kesindir.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (pending.signal.aborted) return;
          pending.abort();
          // CSS'teki yumuşak kaydırma burada istenmez: düzeltme fark edilmemeli.
          document.querySelector(':target')?.scrollIntoView({ behavior: 'instant', block: 'start' });
        }),
      );
    });
    return () => pending.abort();
  }

  /**
   * Klavyeyle bir kaydırıcıya geçen tarayıcı, ekranda değilse onu ortalar; çizim o sırada geniş
   * ekranda yapışkan çubukların altına kayıyordu (1280x800'de yarısı) ve öğrenci değiştirdiği
   * değerin sonucunu göremiyordu. Çizimin altındaki her kontrole, çizimin üst kenarına kadar
   * uzanan bir kaydırma payı (`scroll-margin-top`) verilir: odaklanınca tarayıcı çizimi de
   * gösterir. Pay ekrandan büyükse tarayıcı onu yok sayar; bu yüzden ekranın kontrolü ve kaydırma
   * payını (yapışkan çubuklar) aşmayan kısmı kadardır. Kontrol çizimden ekranın sığdırabileceğinden
   * daha aşağıdaysa kontrol ekranın altına oturur; çizimin yalnızca sığmayan üst kısmı görünmez.
   *
   * Pay odak anında hesaplanamaz: tarayıcı, Tab ile gelen kontrolü odak olaylarından önce kaydırır.
   * Değerler yerleşim değiştikçe (boyut) ve kontroller değiştikçe (görev satırı ipucunun yerini alır,
   * vurgu düğmesi çıkar) yeniden ölçülür.
   */
  function reserveStageAbove(bench: HTMLElement): void {
    const stage = bench.querySelector('[data-sim-stage]');
    if (!stage) return;
    const stageTop = stage.getBoundingClientRect().top;
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const room = window.innerHeight - padding - FOCUS_BOTTOM_GAP_PX;
    for (const control of bench.querySelectorAll<HTMLElement>(FOCUSABLE)) {
      const own = control.getBoundingClientRect();
      // Yerel girdisi görünmez tutulan denetimde (akışkan seçimi) görünen kutu, girdiyi saran etikettir;
      // pay girdiye yazılır ama etiketin tamamı ekrana sığmalıdır.
      const box = (control.closest('label') ?? control).getBoundingClientRect();
      const reach = box.top - stageTop;
      // Kapalı bir bölümdeki (boyutsuz) ya da çizimin üstündeki kontrol pay almaz.
      const margin = own.height > 0 && reach > 0 ? Math.max(0, Math.min(reach, room - box.height)) : 0;
      control.style.scrollMarginTop = margin > 0 ? `${Math.round(margin + own.top - box.top)}px` : '';
    }
  }

  $effect(() => {
    const bench = benchEl;
    if (!viewSettled || !bench) return;
    const update = () => reserveStageAbove(bench);
    const resized = new ResizeObserver(update);
    resized.observe(bench);
    const changed = new MutationObserver(update);
    changed.observe(bench, { childList: true, subtree: true });
    addEventListener('resize', update);
    return () => {
      resized.disconnect();
      changed.disconnect();
      removeEventListener('resize', update);
    };
  });

  onMount(() => {
    const settled = viewPromise.then(tick, tick);
    void settled.then(() => (viewSettled = true));
    return keepHashTarget(settled);
  });

  onDestroy(() => {
    stopDemo();
    offUserAction();
    motionQuery.removeEventListener('change', onMotionChange);
  });
</script>

{#snippet controls()}
  <ParamControls {sim} {primary} {secondary} {presets} {demoRunning} disabled={!open} oninteract={onInteract} />
{/snippet}

<div class="lab">
  <PredictGate {predict} chosen={prediction} onchoose={choose} />

  <!-- `data-sim-bench`: ada dışındaki "Simülasyonda göster" ve "Simülasyonda gör" düğmeleri görünümü
       ve odağı buraya taşır. Yalnızca betikle odaklanır; sekme sırasına girmez. -->
  <div
    class="bench"
    class:locked={!open}
    bind:this={benchEl}
    data-sim-bench
    tabindex="-1"
    role="group"
    aria-label="Simülasyon"
  >
    <div class="bench-inner" inert={!open} aria-hidden={!open}>
      {#await viewPromise}
        <div class="placeholder" aria-hidden="true"></div>
        {@render controls()}
      {:then view}
        {@const View = view.default}
        <View locked={!open} {reducedMotion} status={taskLine} oninteract={onInteract} children={controls} />
      {:catch}
        <!-- Çizim yoksa da kontroller kalır: sayfadaki canlı değerler ve çözümlü örnek onlara bağlıdır. -->
        <p class="notice">Simülasyon yüklenemedi. Bağlantını kontrol edip sayfayı yenile.</p>
        {@render controls()}
      {/await}
    </div>
    {#if !open}
      <p class="lock"><span>Simülasyonu açmak için yukarıdan tahminini seç.</span></p>
    {/if}
  </div>

  {#if open && challenges.length > 0}
    <Challenges
      {conceptId}
      {challenges}
      {learnerDriven}
      active={touched && !demoRunning}
      invite={demoEnded}
      onstatus={(line) => (taskLine = line)}
    />
  {/if}
</div>

<style>
  .lab {
    display: grid;
    /* `minmax(0, …)`: tek sütun, içeriğinin en dar hâli kadar genişlemez; büyütülmüş yazıda sayfa yana taşmaz. */
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
  }

  .bench {
    position: relative;
  }

  .bench-inner {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
    padding: 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    transition:
      filter 0.4s ease,
      opacity 0.4s ease;
  }

  .locked .bench-inner {
    filter: blur(5px) saturate(0.6);
    opacity: 0.45;
    pointer-events: none;
    user-select: none;
  }

  /* Kilit iletisi tezgâhın ortasında değil üstünde durur ve kaydırırken ekranda kalır: tezgâh
     bir ekrandan uzundur; ortalanınca öğrenci açıklaması görünmeyen bulanık bir tuvale bakardı. */
  .lock {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: start center;
    margin: 0;
    padding: 5rem 1rem 1rem;
    text-align: center;
  }

  .lock span {
    position: sticky;
    /* Telefonda üstte yapışkan çubuk yoktur; ileti ekranın üst kenarına yakın durur. */
    top: 1rem;
    /* Ortalanan ızgara öğesi en uzun sözcüğünden dar olamaz; büyütülmüş yazıda ileti tezgâhın dışına
       taşmasın diye hem alt sınır kalkar hem genişlik hücreyle sınırlanır. */
    min-width: 0;
    max-width: 100%;
    padding: 0.7rem 1.1rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface-2);
    box-shadow: var(--shadow);
    font-weight: 650;
  }

  .placeholder {
    height: 320px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface-2);
  }

  /* Geniş ekranda site başlığı ile sayfa içi gezinme çubuğu yapışkandır; ileti ikisinin altında durur. */
  @media (min-width: 48rem) {
    .lock span {
      top: 8rem;
    }
  }

  @media (max-width: 30rem) {
    .bench-inner {
      padding: 0.75rem;
    }
  }

  /* Büyütülmüş yazıda tezgâhın yan payı kontrollerin düğmelerine kalır (eşik: global.css, `body`). */
  @container page (max-width: 16em) {
    .bench-inner {
      padding-inline: 0.25rem;
    }
  }
</style>
