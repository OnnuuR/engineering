<script lang="ts" module>
  import { VIEWS } from '@/components/sims/views';
  import { afterPageSim, pageSimKey } from '@/lib/sim/page-sim';
  import ConceptLab from './ConceptLab.svelte';

  /** Ada, sayfanın simülasyon tanımı inmeden kurulmaz: bileşen onu ilk satırında eşzamanlı ister. */
  export const then = afterPageSim(() => ConceptLab);

  // Görünümün parçası tanımı beklemez, burada istenir: bileşen kurulunca istenseydi çizim bir gidiş dönüş
  // geç gelirdi. Bileşen aynı parçayı yeniden ister ve inmişini alır; inemediğini de orada söyler.
  const pageKey = pageSimKey();
  if (pageKey) VIEWS[pageKey]?.().catch(() => {});
</script>

<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { stageVars, type StageBox } from '@/components/sims/stage';
  import { STAGES } from '@/components/sims/views';
  import { releaseHoldAfterFrames } from '@/lib/layout/hold';
  import { paneFit } from '@/lib/layout/pin';
  import { getProgress, updateProgress } from '@/lib/progress';
  import { startDemo, type DemoRun } from '@/lib/sim/demo';
  import { loadedSim } from '@/lib/sim/page-sim';
  import { initSim, setParams, simDemoPending, simGateOpen, simUserAction } from '@/lib/sim/store';
  import type { SimParams } from '@/lib/sim/types';
  import Challenges from './Challenges.svelte';
  import ParamControls from './ParamControls.svelte';
  import PredictGate from './PredictGate.svelte';
  import type { ChallengeConfig, DemoConfig, PredictConfig, PresetConfig, SimViewOptions, StatusLine } from './types';

  /**
   * Kavram laboratuvarı: tahmin kapısı -> simülasyon -> kontroller -> görevler.
   * Simülasyondan bağımsızdır; hangi görünümün çizileceğini `simKey` belirler ve
   * görünüm kodu ancak gerektiğinde indirilir.
   *
   * Kontroller görünüme `children` olarak verilir; görünüm onları çiziminin hemen
   * altına, açıklama ve tablodan önce yerleştirir. Böylece telefonda kaydırıcı ile
   * çizim aynı anda ekranda kalır.
   *
   * Geniş ekranda (60rem ve üstü) tezgâh iki sütundur: solda çizim, araç satırı, açıklama ve
   * uyarılar (sığdığında yapışkan çubukların altında yapışık), sağda kontroller, görevler ve
   * okuma tablosu. Görev listesi o zaman kontrollerle birlikte görünüme verilir; telefonda
   * tezgâhın altındadır. Yerleşim görünümün sözleşme özniteliklerine bakar (`SimViewProps`).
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
    /** Sayfa düzeyindeki çizim seçenekleri; görünüme olduğu gibi geçer (`SimViewProps.options`). */
    viewOptions?: SimViewOptions;
  }

  let { conceptId, simKey, defaults, primary, secondary, presets, demo, predict, challenges, viewOptions }: Props =
    $props();

  /** Gösteri, çizim bu süre boyunca ekranda kaldıktan sonra başlar; kilidin bulanıklığı da o arada kalkar. */
  const DEMO_DELAY_MS = 500;
  /** Çizimin en az bu kadarı görünüyorsa ekranda sayılır. */
  const DEMO_VISIBLE_RATIO = 0.6;
  /** Tezgâhta klavyeyle odaklanabilen kontroller (sürükleme tutamacı sekme sırasında değildir). */
  const FOCUSABLE = 'a[href], button, input, select, summary, textarea, [tabindex]:not([tabindex="-1"])';
  /** Odaklanan kontrolün altında, ekranın alt kenarına kadar bırakılan pay [px]. */
  const FOCUS_BOTTOM_GAP_PX = 16;
  /** Geniş ekran eşiği; CSS'teki `@media` koşuluyla aynı. */
  const WIDE_QUERY = '(min-width: 60rem)';
  /** Yapışkan sol bölmenin altında, ekranın alt kenarına kadar kalması gereken pay [px]. */
  const PANE_BOTTOM_GAP_PX = 16;
  /** Geniş ekranda sağ sütuna giden parçalar: sözleşmenin kontrolleri ve tabloları, laboratuvarın görev listesi. */
  const RIGHT_COLUMN = '[data-sim-view] > :is([data-sim-controls], [data-sim-readout], .challenges)';
  /** Kaydı olmayan görünümün çizim alanı (görünüm de yoksa yalnızca yer tutucu çizilir). */
  const FALLBACK_STAGE: StageBox = { ratio: 0.5, min: 300, max: 460 };

  // İçerikten gelen prop'lar adanın ömrü boyunca sabittir; ilk değeri yakalamak bilinçlidir.
  // svelte-ignore state_referenced_locally
  const sim = initSim(loadedSim(simKey), defaults, viewOptions);
  // svelte-ignore state_referenced_locally
  const loadView = VIEWS[simKey];
  // svelte-ignore state_referenced_locally
  const viewPromise = loadView ? loadView() : Promise.reject(new Error(`"${simKey}" için görünüm tanımlı değil`));

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = $state(motionQuery.matches);
  const onMotionChange = (event: MediaQueryListEvent) => (reducedMotion = event.matches);
  motionQuery.addEventListener('change', onMotionChange);

  // svelte-ignore state_referenced_locally
  const stageStyle = stageVars(STAGES[simKey] ?? FALLBACK_STAGE);

  /**
   * Geniş yerleşim (iki sütun) geçerli mi? Karar CSS'indir: ekran 60rem'den geniş ve laboratuvar
   * 56rem'den (kök yazı boyutuyla) geniş olmalı; yazı büyütülünce eşik büyür, sayfa tek sütuna
   * döner. Bayrak CSS'in tezgâha yazdığı `--lab-wide` değişkeninden okunur: iki taraf hiçbir
   * genişlikte ayrışmaz. İlk değer ekran sorgusudur (ada `client:only`, tezgâh henüz yok);
   * tezgâh yerleşince düzeltilir, ilk boyamadan önce.
   */
  const wideQuery = window.matchMedia(WIDE_QUERY);
  let wide = $state(wideQuery.matches);
  /** Sol bölme yapışkan çubukların altında ekrana sığıyor: yalnızca o zaman yapışır. */
  let pinned = $state(false);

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
  /** Açık görev ipuçları; görev listesi geniş ekran eşiğinde yer değiştirirken korunur. */
  let hintsOpen = $state<Record<string, boolean>>({});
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

  // Geniş ekranda çizim sol sütundadır, kontrollerin üstünde değil: kontroller onun yanında
  // kayar, pay gerekmez. Yapışkan değilken de pay verilmez: bölme ekrana sığmıyordur.
  $effect(() => {
    const bench = benchEl;
    if (!viewSettled || !bench) return;
    if (wide) {
      for (const control of bench.querySelectorAll<HTMLElement>(FOCUSABLE)) control.style.scrollMarginTop = '';
      return;
    }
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

  /**
   * CSS'in geniş yerleşimi seçip seçmediği (bkz. `wide`). Eşik geçilince görev listesi yer değiştirir
   * (yeniden kurulur); odak listedeyse aynı sıradaki öğeye geri verilir ve öğe ekrana getirilir.
   */
  function readWide(bench: HTMLElement): void {
    const next = getComputedStyle(bench).getPropertyValue('--lab-wide').trim() === '1';
    if (next === wide) return;
    const list = bench.closest('.lab')?.querySelector('.challenges');
    const focused = document.activeElement;
    const index = list && focused && list.contains(focused) ? [...list.querySelectorAll(FOCUSABLE)].indexOf(focused) : -1;
    wide = next;
    if (index < 0) return;
    void tick().then(() => {
      const target = bench.closest('.lab')?.querySelectorAll<HTMLElement>(`.challenges :is(${FOCUSABLE})`)[index];
      if (!target) return;
      target.focus({ preventScroll: true });
      // Yeni yerleşim (bölmenin ölçüsü, çizimin boyu) iki karede oturur; öğe ondan sonra ekrana getirilir.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => target.scrollIntoView({ block: 'nearest', behavior: 'instant' })),
      );
    });
  }

  $effect(() => {
    const bench = benchEl;
    if (!bench) return;
    const update = () => readWide(bench);
    update();
    // Laboratuvarın genişliği ekranla ve yazı boyutuyla değişir; ekran sorgusu da tek başına
    // değişebilir (kaydırma çubuğu, yakınlaştırma).
    const resized = new ResizeObserver(update);
    resized.observe(bench);
    wideQuery.addEventListener('change', update);
    return () => {
      resized.disconnect();
      wideQuery.removeEventListener('change', update);
    };
  });

  /**
   * Geniş ızgaranın açık satır sayısı sağ sütunun parça sayısıdır (`--right-rows`): bölme bütün
   * satırları ve en alttaki esnek satırı kaplar. Sabit bir sayı sağ sütuna sınır koyardı; fazlası
   * bölmenin altına, sol sütuna düşerdi. Parçalar görünüm inince ve görev listesi gelip gidince değişir.
   */
  $effect(() => {
    const bench = benchEl;
    if (!bench) return;
    const count = () => {
      const rows = bench.querySelectorAll(RIGHT_COLUMN).length;
      if (bench.style.getPropertyValue('--right-rows') !== String(rows)) bench.style.setProperty('--right-rows', String(rows));
    };
    count();
    const changed = new MutationObserver(count);
    changed.observe(bench, { childList: true, subtree: true });
    return () => changed.disconnect();
  });

  /**
   * Sol bölme ancak kalıcı kısmı (çizim, araç satırı, açıklama) yapışkan çubukların altında ekrana
   * sığıyorsa yapışır (`paneFit`); sığmayan yapışık bölmenin alt kısmı bölüm bitene dek görünmezdi.
   * Kısa ekranda (çizimin alt sınırı bütçeye sığmıyor) bölme yapışmaz, sayfa ile birlikte kayar.
   * Uyarılar (`data-sim-key="alerts"`) karara girmez ve yapışık bölmeyi oynatmaz: ekrana sığmayan
   * uyarının alt kısmı ekranın altına taşar, çizim çubukların altında yerinde kalır. Çizimin dışındaki
   * kalıcı yükseklik tezgâha yazılır (`--pane-rest`): CSS çizimin en çok yüksekliğini ona göre verir.
   *
   * Aynı ölçümle araç satırının bölmenin üst kenarına uzaklığı tezgâha yazılır (`--toolbar-reach`):
   * satırdaki bir düğmeye klavyeyle aşağıdan (Shift+Tab) gelen tarayıcı onu çubukların altına
   * oturtur, çizim de satırın üstünde çubukların altında kalırdı. Kaydırma payı çizimi de gösterir.
   *
   * Sürükleme (basılı işaretçi) sürerken bölmenin yeri değişmez: parmağın altından kayıp gitmesin;
   * işaretçi bırakılınca yeniden ölçülür, pencere odağını kaybedince ya da sekme gizlenince de (bırakılış
   * sayfaya hiç gelmeyebilir).
   */
  $effect(() => {
    const bench = benchEl;
    const props = ['--toolbar-reach', '--pane-rest'];
    if (!wide || !viewSettled || !bench) {
      pinned = false;
      for (const prop of props) bench?.style.removeProperty(prop);
      return;
    }
    const pane = bench.querySelector<HTMLElement>('[data-sim-pane]');
    if (!pane) return;
    const toolbar = pane.querySelector('[data-sim-toolbar]');
    const stage = pane.querySelector('[data-sim-stage]');
    let pressed = false;
    const update = () => {
      const box = pane.getBoundingClientRect();
      if (toolbar) bench.style.setProperty('--toolbar-reach', `${Math.round(toolbar.getBoundingClientRect().top - box.top)}px`);
      if (pressed) return;
      const gap = parseFloat(getComputedStyle(pane).rowGap) || 0;
      let alerts = 0;
      for (const alert of pane.querySelectorAll('[data-sim-key="alerts"]')) {
        const height = alert.getBoundingClientRect().height;
        if (height > 0) alerts += height + gap;
      }
      const fit = paneFit({
        pane: box.height,
        // İçerik kutusu: CSS'in en çok yüksekliği ona uygulanır (`box-sizing: content-box`), kenarlık `rest`e girer.
        stage: stage ? parseFloat(getComputedStyle(stage).height) || 0 : 0,
        alerts,
        readerTop: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0,
        viewport: window.innerHeight,
        gap: PANE_BOTTOM_GAP_PX,
      });
      bench.style.setProperty('--pane-rest', `${fit.rest}px`);
      pinned = fit.pinned;
    };
    const release = () => {
      pressed = false;
      update();
    };
    update();
    const resized = new ResizeObserver(update);
    resized.observe(pane);
    const listeners = new AbortController();
    const { signal } = listeners;
    addEventListener('resize', update, { signal });
    // Yalnızca birincil düğme: sağ tıklama bağlam menüsünü açar, bırakılışı sayfaya gelmeyebilir.
    bench.addEventListener('pointerdown', (event) => (pressed = event.button === 0), { signal });
    addEventListener('pointerup', release, { signal });
    addEventListener('pointercancel', release, { signal });
    // Bırakılış başka pencerede ya da gizli sekmede kaybolursa karar donmuş kalmaz.
    addEventListener('blur', release, { signal });
    document.addEventListener('visibilitychange', release, { signal });
    return () => {
      resized.disconnect();
      listeners.abort();
      for (const prop of props) bench.style.removeProperty(prop);
    };
  });

  /**
   * Geniş ekranda yapışkan bölme tezgâhın alt kenarına gelince onunla birlikte yukarı itilir. Sağ
   * sütun bölmeden az uzunsa (az satırlı tablo, kısa görevler) tarayıcının klavyeyle gelinen kontrolü
   * ortalaması bölmeyi çubukların altına iter; çizimin üstü örtülürdü. Tarayıcı kaydırdıktan sonra
   * (odak olayı kaydırmadan sonra gelir) sayfa, kontrol ekranın altından çıkmadan, bölme yapıştığı
   * yere dönene dek geri kaydırılır. Yalnızca klavye odağında (`:focus-visible`): tıklanan kontrolün
   * altındaki sayfa kaymaz.
   */
  $effect(() => {
    const bench = benchEl;
    if (!wide || !pinned || !viewSettled || !bench) return;
    const pane = bench.querySelector<HTMLElement>('[data-sim-pane]');
    if (!pane) return;
    const onFocus = (event: FocusEvent) => {
      const control = event.target;
      if (!(control instanceof HTMLElement) || pane.contains(control) || !control.matches(':focus-visible')) return;
      const covered = (parseFloat(getComputedStyle(pane).top) || 0) - pane.getBoundingClientRect().top;
      if (covered <= 0.5) return;
      const box = (control.closest('label') ?? control).getBoundingClientRect();
      const shift = Math.min(covered, window.innerHeight - FOCUS_BOTTOM_GAP_PX - box.bottom);
      if (shift > 0) window.scrollBy({ top: -shift, behavior: 'instant' });
    };
    bench.addEventListener('focusin', onFocus);
    return () => bench.removeEventListener('focusin', onFocus);
  });

  onMount(() => {
    const settled = viewPromise.then(tick, tick);
    // Görünüm yerleşince (inemediyse hata iletisiyle) sayfadaki yuva bırakılır (`releaseHold`): o ana
    // dek laboratuvar ayrılan yükseklikte kırpılı durur, canlanırken sayfanın geri kalanını oynatmaz.
    void settled
      .then(() => {
        viewSettled = true;
        return tick();
      })
      .then(() => releaseHoldAfterFrames(benchEl));
    return keepHashTarget(settled);
  });

  onDestroy(() => {
    stopDemo();
    offUserAction();
    motionQuery.removeEventListener('change', onMotionChange);
  });
</script>

{#snippet tasks()}
  {#if open && challenges.length > 0}
    <Challenges
      {conceptId}
      {challenges}
      {learnerDriven}
      active={touched && !demoRunning}
      invite={demoEnded}
      oninvited={() => (demoEnded = false)}
      onstatus={(line) => (taskLine = line)}
      bind:hintsOpen
    />
  {/if}
{/snippet}

<!-- Geniş ekranda görevler kontrollerin arkasından, sağ sütunda gelir. -->
{#snippet controls()}
  <ParamControls {sim} {primary} {secondary} {presets} {demoRunning} disabled={!open} oninteract={onInteract} />
  {#if wide}
    {@render tasks()}
  {/if}
{/snippet}

<div class="lab">
  <PredictGate {predict} chosen={prediction} onchoose={choose} />

  <!-- `data-sim-bench`: ada dışındaki "Simülasyonda göster" ve "Simülasyonda gör" düğmeleri görünümü
       ve odağı buraya taşır. Yalnızca betikle odaklanır; sekme sırasına girmez. -->
  <div
    class="bench"
    class:locked={!open}
    class:pin={pinned}
    style={stageStyle}
    bind:this={benchEl}
    data-sim-bench
    tabindex="-1"
    role="group"
    aria-label="Simülasyon"
  >
    <div class="bench-inner" inert={!open} aria-hidden={!open}>
      {#await viewPromise}
        <!-- Görünümün iskeletiyle aynı: yer tutucu çizim alanının kutusunu, çizimin yerinde ayırır. -->
        <div data-sim-view>
          <div data-sim-pane>
            <div class="placeholder" aria-hidden="true"></div>
          </div>
          {@render controls()}
        </div>
      {:then view}
        {@const View = view.default}
        <View
          locked={!open}
          {reducedMotion}
          status={taskLine}
          oninteract={onInteract}
          options={viewOptions}
          children={controls}
        />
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

  {#if !wide}
    {@render tasks()}
  {/if}
</div>

<style>
  .lab {
    display: grid;
    /* `minmax(0, …)`: tek sütun, içeriğinin en dar hâli kadar genişlemez; büyütülmüş yazıda sayfa yana taşmaz. */
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
    /* Geniş yerleşimin ikinci koşulu laboratuvarın kendi genişliğidir (aşağıda). */
    container: lab / inline-size;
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
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface-2);
  }

  /* ------------------------------------------------------------ görünümün yerleşimi
     Görünüm parçalarını sözleşme öznitelikleriyle işaretler (`SimViewProps`); kurallar yalnızca
     onlara bakar, her görünüm için aynıdır. Telefonda tek sütun: çizim, araç satırı, kontroller,
     açıklama, uyarılar, tablolar. Bölme (`data-sim-pane`) kutusuzdur; açıklama ve uyarılar DOM'da
     kontrollerden önce gelir ama `order` ile onların altında görünür (odaklanabilen öğeleri yoktur,
     sekme sırası değişmez). */
  .bench :global([data-sim-view]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
    /* Çizim alanının dar sahne koşulu bu kaba (geniş ekranda bölmeye) bakar. */
    container-type: inline-size;
  }

  .bench :global([data-sim-pane]) {
    display: contents;
  }

  .bench :global(:is([data-sim-key], [data-sim-readout])) {
    order: 1;
  }

  /* Çizim alanının boyu CSS'tendir: genişlikten bir oranla, alt ve üst sınırla (değişkenler tezgâhta,
     `STAGES`). Görünüm kutuyu ölçüp tuvalini ona göre çizer; yer tutucu aynı kutuyu ayırır. Oran içerik
     kutusuna uygulanır: kenarlık yükseklikten düşülseydi tuval piksel boyutundan kısa kalırdı. */
  .bench :global([data-sim-stage]),
  .placeholder {
    box-sizing: content-box;
    /* Oranlı kutunun genişliği açıkça hücreden gelir; yoksa alt sınır (300 px) oranla genişliğe
       aktarılır ve dar telefonda kutu sütundan taşar. */
    justify-self: stretch;
    min-width: 0;
    aspect-ratio: var(--stage-ratio);
    min-height: var(--stage-min);
    max-height: var(--stage-max);
  }

  /* Dar sahne: iç genişlik `COMPACT_STAGE_BELOW` (520 px) altında; kap çizim alanından iki kenarlık
     (2 px) geniştir. Sorgu koşulu değişken alamaz, eşik bu yüzden burada sayıdır (stage.ts). */
  @container (width < 522px) {
    .bench :global([data-sim-stage]),
    .placeholder {
      aspect-ratio: var(--stage-compact-ratio);
      min-height: var(--stage-compact-min);
      max-height: var(--stage-compact-max);
    }
  }

  /* Geniş ekran: solda bölme, sağda (DOM sırasıyla) kontroller, görevler ve tablolar. Eşik rem iledir;
     laboratuvarın 56rem'lik koşulu kök yazı boyutuyla büyür: yazı iki katına çıkınca 1280 px'lik
     pencere de tek sütuna döner. `--lab-wide` bayrağı laboratuvarın betiğine kararı bildirir.
     Bölme bütün satırları kaplar; son satır esnektir ve bölmenin fazla boyunu o alır: sağ sütunun
     satırları bölmenin boyuna göre aralanmaz. Açık satır sayısı sağ sütunun parça sayısıdır
     (`--right-rows`, betik sayar; sayılana dek 10): sağ sütunun parça sınırı yoktur. Satır aralığı
     yoktur, sağdaki parçaların arasını üst payları açar. */
  @media (min-width: 60rem) {
    @container lab (min-width: 56rem) {
      .bench {
        --lab-wide: 1;
      }

      .bench :global([data-sim-view]) {
        grid-template-columns: minmax(0, 1fr) minmax(19rem, 22rem);
        grid-template-rows: repeat(var(--right-rows, 10), auto) 1fr;
        gap: 0 1.25rem;
        align-items: start;
      }

      .bench :global([data-sim-pane]) {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        grid-column: 1;
        grid-row: 1 / -1;
        gap: 0.75rem;
        container-type: inline-size;
      }

      /* Sağ sütun yalnızca sözleşmenin parçalarıdır: kontroller, görev listesi (laboratuvarın kendisi
         koyar) ve tablolar. Sözleşme dışı bir çocuk (ekran okuyucu iletisi gibi) pay almaz. */
      .bench :global([data-sim-view] > :is([data-sim-controls], [data-sim-readout], .challenges)) {
        grid-column: 2;
        margin-block-start: 1.25rem;
      }

      .bench :global([data-sim-view] > [data-sim-pane] + [data-sim-controls]) {
        margin-block-start: 0;
      }

      .bench :global(:is([data-sim-key], [data-sim-readout])) {
        order: 0;
      }

      /* Bölmenin kalıcı kısmı (çizim, araç satırı, açıklama) ve iki satırlık bir uyarının yeri
         (`--alert-room`) yapışkan çubukların altında ekrana sığar; çizimin alt sınırı buna izin
         verdiği sürece. Çizimin dışındaki kalıcı kısmı betik ölçer (`--pane-rest`, `paneFit`);
         ölçülene dek araç satırı kadar (tek satırda 2,75rem ve satır aralığı). Alt boşluk
         `PANE_BOTTOM_GAP_PX`'tir. Uyarının yeri sabittir: uyarı çıkınca çizim küçülmez, ölçeği
         (kapların karşılaştırılan boyu) değişmez; sığmayan fazlası ekranın altına taşar. */
      .bench {
        --alert-room: 5.5rem;
      }

      .bench :global([data-sim-stage]),
      .placeholder {
        max-height: min(
          var(--stage-max),
          calc(
            100svh - var(--sticky-height, var(--header-sticky)) - 0.5rem - var(--pane-rest, 3.5rem) -
              var(--alert-room) - 1rem
          )
        );
      }

      /* Araç satırındaki düğmeye klavyeyle gelinince çizim de görünür (`--toolbar-reach`, betik ölçer). */
      .bench :global([data-sim-pane] [data-sim-toolbar] :is(a[href], button)) {
        scroll-margin-top: var(--toolbar-reach, 0px);
      }

      /* Yalnızca sığarsa yapışır (`pinned`, betik ölçer). Üst kenar sayfanın kaydırma payıyla aynıdır;
         uyarıyla ekrandan uzayan bölme de orada durur. */
      .pin :global([data-sim-pane]) {
        position: sticky;
        top: calc(var(--sticky-height, var(--header-sticky)) + 0.5rem);
      }
    }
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
