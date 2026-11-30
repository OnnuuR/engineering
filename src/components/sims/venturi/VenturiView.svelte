<script lang="ts">
  import { onMount, tick, type Snippet } from 'svelte';
  import { formatNumber, formatPressure, joinValue } from '@/lib/format';
  import { FLUIDS } from '@/lib/physics/fluids';
  import { MACH_LIMIT, solveVenturi } from '@/lib/physics/venturi';
  import { setParam, simHighlight, simParams, simPinned, togglePin } from '@/lib/sim/store';
  import { isTermKind } from '@/lib/sim/terms';
  import { VENTURI_A1_CM2, parseVenturiParams, toVenturiInput, venturiSim } from '@/lib/sim/venturi.sim';
  import {
    ParticleField,
    chartDrop,
    computeLayout,
    draggedAreaFraction,
    drawScene,
    handlePosition,
    pressureLimit,
    pressureTrust,
    readTheme,
    speedLabel as speed,
    type Highlight,
    type Layout,
    type Theme,
  } from './renderer';
  import { formatLoss } from './readout';
  import { chartScale, requiredZoom, scaleFromRange } from './scale';

  /**
   * Venturi borusu görünümü: tuval + sürükleme tutamacı + sayısal okumalar.
   * Durumu paylaşılan depodan okur; parametreyi yalnızca `setParam` ile değiştirir.
   */
  interface Props {
    /** Kilitliyken (tahmin kapısı kapalı) animasyon oynatılmaz. */
    locked?: boolean;
    reducedMotion?: boolean;
    oninteract?: () => void;
    /**
     * Laboratuvarın tuvalin yanında göstermek istediği kısa satır (o anki görev ya da
     * "tamamlandı" iletisi). Verilince kullanım ipucunun yerini alır; ayrı bir satırı yalnızca
     * vurgu düğmesiyle birlikteyken açar.
     */
    status?: string;
    /**
     * Parametre kontrolleri. Tuvalin hemen altına yerleşir: telefonda kaydırıcı ile
     * tuval aynı anda ekranda olmazsa öğrenci parametreyi değiştirip sonucu göremez.
     */
    children?: Snippet;
  }

  let { locked = false, reducedMotion = false, oninteract, status = '', children }: Props = $props();

  const MAX_DPR = 2;
  const MAX_FRAME_SECONDS = 0.05;
  /** Ölçek kademesi değişince grafiğin yeni ölçeğe yaklaşma hızı (zaman sabiti, saniye) */
  const ZOOM_TIME_CONSTANT = 0.12;
  /**
   * Dokunmatik sürüklemede parmağın yolu tutamacın yolunun bu kadar katıdır. Fare
   * imleci tutamacı bire bir izler; parmak için 30 px'lik yol fazla kısadır.
   */
  const TOUCH_DRAG_GAIN = 3;
  const A2_RANGE = venturiSim.range('a2', {});

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  /** Süren sürükleme: tutamacın yakalandığı an (işaretçi konumu, o andaki alan kesri, kazanç). */
  let grab = $state.raw<{ y: number; fraction: number; gain: number } | null>(null);
  let paused = $state(false);
  let announcement = $state('');

  const params = $derived(parseVenturiParams($simParams));
  const input = $derived(toVenturiInput(params));
  const result = $derived(solveVenturi(input));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const handle = $derived(layout ? handlePosition(layout, input) : null);
  /** Depodaki vurgu, bu çizimin gösterebildiği bir terimse; değilse vurgu yok sayılır. */
  const highlight = $derived<Highlight>(
    isTermKind($simHighlight) && venturiSim.highlights.some((term) => term.kind === $simHighlight) ? $simHighlight : null,
  );
  /** Sabitlenen terimin adı; formül bölümündeki vurgu düğmeleri de aynı tanımdan yazılır. */
  const pinnedLabel = $derived(venturiSim.highlights.find((term) => term.kind === $simPinned)?.label);
  /** Vurgu düğmesi çizimin yanında: bir terim sabit ve simülasyon açık. */
  const pinned = $derived(pinnedLabel !== undefined && !locked);
  const animate = $derived(!locked && !reducedMotion && !paused);
  /** Akış durağan çizilir (parçacık yerine hız okları): hareket azaltılmış ya da kullanıcı duraklatmış. */
  const still = $derived(reducedMotion || paused);
  /** Model geçerliliğini yitirdiyse basıncın inebildiği en düşük değer; altındaki sayılar gerçek değildir. */
  const limit = $derived(pressureLimit(input, result));

  const pressure = (pa: number) => joinValue(formatPressure(pa));
  /**
   * Kesitlerdeki statik basınca güven: geçerlilik sınırının altındaki değerin üstü çizilir;
   * Ma > 0,3 iken boğaz basıncı imkânsız değil ama yanlıştır, şüpheli diye işaretlenir.
   * Kayıp açıkken çıkış değerleri boğazdaki düşüşten türer ve onun kaderini paylaşır.
   */
  const trust = $derived(pressureTrust(input, result));
  /** Model geçersizken kayıp da hesaplanamaz: gerçek olmayan bir basınç farkının kesridir. */
  const lossInvalid = $derived(limit !== null && result.loss > 0);

  const stations = $derived([
    { name: 'Giriş', no: 1, v: result.v1, p: result.p1Gauge, q: result.dyn1, trust: trust[0], totalTrust: 'ok' },
    // Boğazdaki toplam, yapı gereği giriştekine eşittir: statik değer geçersizken de doğrudur.
    { name: 'Boğaz', no: 2, v: result.v2, p: result.p2Gauge, q: result.dyn2, trust: trust[1], totalTrust: 'ok' },
    { name: 'Çıkış', no: 3, v: result.v3, p: result.p3Gauge, q: result.dyn3, trust: trust[2], totalTrust: trust[2] },
  ]);

  const stageLabel = $derived(
    (result.areaRatio > 1.01
      ? 'Venturi borusu: akışkan soldan sağa akar, ortadaki boğazda hızlanır ve basıncı düşer.'
      : 'Düz boru: daralma yok, hız ve basınç her kesitte aynı.') + ' Güncel değerler aşağıdaki tabloda.',
  );

  const hasAlerts = $derived(
    result.cavitating || result.unphysical || result.belowAtmosphere || result.compressibilityWarning || result.loss > 0,
  );

  const warnings = $derived(
    (result.cavitating
      ? ' Uyarı: kavitasyon, model geçerli değil.'
      : result.unphysical
        ? ' Uyarı: model geçersiz.'
        : result.belowAtmosphere
          ? ' Boğazda vakum var.'
          : '') +
      (result.compressibilityWarning ? ' Uyarı: Mach sayısı sınırın üstünde.' : '') +
      (lossInvalid ? ' Kalıcı kayıp hesaplanamıyor.' : result.loss > 0 ? ` Kalıcı kayıp ${formatLoss(result.loss)}.` : ''),
  );

  const summary = $derived(
    `Boğazda hız ${speed(result.v2)}, statik basınç ${pressure(result.p2Gauge)}. ` +
      `Girişte hız ${speed(result.v1)}, statik basınç ${pressure(result.p1Gauge)}.` +
      warnings,
  );

  // Ekran okuyucuya her kare değil, değerler durulunca tek bir özet okunur. Uyarılar da
  // bu özete eklenir: uyarı kutuları canlı bölge olsaydı içlerindeki sayı her adımda
  // değiştiği için bütün cümle her adımda yeniden okunurdu.
  //
  // Sayfa açılışındaki durum duyurulmaz: canlı bölgenin ilk içeriği de okunur ve geri gelen
  // ziyaretçi (kapı açık) hiçbir şeye dokunmadan bir simülasyon özeti dinlerdi. İlk çalışma
  // yalnızca başlangıç metnini kaydeder; duyuru, o metnin değişmesini bekler.
  let settled: string | null = null;
  $effect(() => {
    const text = summary;
    if (settled === null) {
      settled = text;
      return;
    }
    const timer = setTimeout(() => {
      if (text !== settled) announcement = text;
      settled = text;
    }, 900);
    return () => clearTimeout(timer);
  });

  // ------------------------------------------------------------ çizim döngüsü
  let theme: Theme | null = null;
  let particles: ParticleField | null = null;
  let dirty = true;
  let visible = true;
  /**
   * Çizim döngüsü yalnızca çizilecek bir şey varken döner (animasyon, ölçek geçişi
   * ya da değişen bir değer); aksi halde uyur ki sekme boşta kalabilsin. `wake`
   * uyuyan döngüden bir kare ister; döngü kurulunca (onMount) atanır.
   */
  let wake: () => void = () => {};

  // Çizimi etkileyen her şey değişince bir kare daha çizilmeli.
  $effect(() => {
    void [input, result, layout, highlight, animate, still];
    dirty = true;
    wake();
  });

  function particleCount(width: number): number {
    const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4;
    const base = width < 520 ? 150 : 260;
    return lowEnd ? Math.round(base * 0.65) : base;
  }

  onMount(() => {
    const root = container;
    const surface = canvas;
    if (!root || !surface) return;
    const ctx = surface.getContext('2d');
    if (!ctx) return;

    theme = readTheme(document.documentElement);

    let frame = 0;
    let last = 0;
    let backingWidth = 0;
    let backingHeight = 0;
    let zoom = 1;
    /** Çizilen ölçek aralığı; kademe değişince hedefe yumuşakça yaklaşır. */
    let shownRange = 0;

    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, (now - last) / 1000));
      last = now;
      // Görünmüyorken döngü uyur; görünür olunca gözlemciler yeniden uyandırır.
      if (!layout || !theme || !visible || document.hidden) return;

      zoom = requiredZoom(result.total1, chartDrop(input, result), zoom);
      const goalRange = chartScale(result.total1, zoom).range;
      const settling = shownRange > 0 && Math.abs(shownRange - goalRange) > goalRange * 0.002;
      if (!animate && !dirty && !settling) return;
      // Kademe geçişi kısa bir animasyonla olur; hareket azaltılmışsa doğrudan atlar.
      shownRange =
        settling && !reducedMotion
          ? shownRange + (goalRange - shownRange) * (1 - Math.exp(-dt / ZOOM_TIME_CONSTANT))
          : goalRange;
      const scale = scaleFromRange(result.total1, shownRange);

      const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
      const w = Math.round(layout.width * dpr);
      const h = Math.round(layout.height * dpr);
      if (w !== backingWidth || h !== backingHeight) {
        surface.width = backingWidth = w;
        surface.height = backingHeight = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Parçacık sayısı genişliğe bağlıdır; ekran döndürülünce ya da pencere daralınca güncellenir.
      const count = particleCount(layout.width);
      particles ??= new ParticleField(count);
      particles.resize(count);
      if (animate) particles.advance(dt, input);
      drawScene(ctx, {
        layout,
        input,
        result,
        theme,
        highlight,
        particles,
        still,
        timeSeconds: now / 1000,
        scale,
        zoom,
      });
      dirty = false;
      if (animate || settling) frame = requestAnimationFrame(tick);
    };

    wake = () => {
      if (frame !== 0) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const resize = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const width = Math.round(entry.contentRect.width);
      // Dar ekranda sütunlar ve boru sıkışmasın diye daha uzun bir oran.
      const height = Math.round(Math.min(460, Math.max(300, width * (width < 520 ? 0.8 : 0.52))));
      if (width !== size.width || height !== size.height) size = { width, height };
    });
    resize.observe(root);

    // Tek geri çağrıda birden çok kayıt gelebilir; geçerli durum en sonuncusudur.
    const intersection = new IntersectionObserver((entries) => {
      visible = entries.at(-1)?.isIntersecting ?? true;
      if (visible) wake();
    });
    intersection.observe(root);

    const listeners = new AbortController();
    document.addEventListener(
      'visibilitychange',
      () => {
        if (!document.hidden) wake();
      },
      { signal: listeners.signal },
    );

    // Piksel oranı değişince (pencere başka ekrana taşındı, tarayıcı yakınlaştırması) tuvalin
    // piksel boyutu da değişmeli. Sorgu o anki orana bağlıdır; her değişimde yeniden kurulur.
    const watchPixelRatio = () => {
      window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
        'change',
        () => {
          watchPixelRatio();
          dirty = true;
          wake();
        },
        { once: true, signal: listeners.signal },
      );
    };
    watchPixelRatio();

    wake();

    return () => {
      wake = () => {};
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      listeners.abort();
    };
  });

  // ------------------------------------------------------------ sürükleme
  function onPointerDown(event: PointerEvent): void {
    if (locked) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    grab = {
      y: event.clientY,
      fraction: params.a2 / VENTURI_A1_CM2,
      gain: event.pointerType === 'mouse' ? 1 : TOUCH_DRAG_GAIN,
    };
    oninteract?.();
  }

  function onPointerMove(event: PointerEvent): void {
    if (!grab || !layout) return;
    const fraction = draggedAreaFraction(layout, grab.fraction, event.clientY - grab.y, grab.gain);
    setParam('a2', Math.round((fraction * VENTURI_A1_CM2) / A2_RANGE.step) * A2_RANGE.step);
  }

  function onPointerUp(event: PointerEvent): void {
    grab = null;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  }

  /**
   * Satır üzerine gelince çizimde ilgili öğe vurgulanır; ayrılınca vurgu, formülde
   * sabitlenmiş terime (varsa) döner. Yalnızca fare: dokunmatikte "ayrılma" olayı gelmez.
   */
  function hover(event: PointerEvent, kind: Highlight): void {
    if (event.pointerType === 'mouse') simHighlight.set(kind ?? simPinned.get());
  }

  /** Sabit vurguyu tuvalin yanından kaldırır. */
  async function unpin(): Promise<void> {
    togglePin(null);
    // Düğme kendini kaldırır ve odak <body>'ye düşer; laboratuvarın tezgâhına (`data-sim-bench`,
    // ConceptLab) taşınır ki klavye kullanıcısı simülasyonun başında kalsın.
    await tick();
    if (document.activeElement === document.body) {
      container?.closest<HTMLElement>('[data-sim-bench]')?.focus({ preventScroll: true });
    }
  }
</script>

<div class="view">
  <!-- `data-sim-stage`: laboratuvar, gösteriyi bu alan ekrana girince başlatır (ConceptLab). -->
  <div class="stage" data-sim-stage bind:this={container} style:height="{size.height || 320}px">
    <!-- Resim rolü kapsayıcıda değil tuvaldedir: resmin içinde düğme (tutamaç) olamaz.
         Tuval etkileşimli değildir; Svelte'in uyarısı burada yanlış alarmdır. -->
    <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
    <canvas bind:this={canvas} role="img" aria-label={stageLabel}></canvas>
    {#if handle && !locked}
      <!-- Dokunmatik kısayol; klavye ve ekran okuyucu için aynı parametre aşağıdaki kaydırıcıdadır. -->
      <button
        type="button"
        class="handle"
        class:dragging={grab !== null}
        tabindex="-1"
        aria-hidden="true"
        style:left="{handle.x}px"
        style:top="{handle.y}px"
        onpointerdown={onPointerDown}
        onpointermove={onPointerMove}
        onpointerup={onPointerUp}
        onpointercancel={onPointerUp}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M12 3l4 5H8zM12 21l-4-5h8z" fill="currentColor" />
        </svg>
      </button>
    {/if}
  </div>

  <div class="toolbar" class:toolbar--pinned={pinned}>
    {#if pinned}
      <!-- Formülde sabitlenen vurgu çizimin geri kalanını soluklaştırır; formül ekranlarca aşağıdadır.
           Nedeni ve geri alma yolu çizimin yanında durur; kullanım ipucunun yerini alır. -->
      <button type="button" class="pin-chip" onclick={unpin}>
        Vurgu: {pinnedLabel}
        <span aria-hidden="true">✕</span><span class="sr-only">(vurguyu kaldır)</span>
      </button>
    {/if}
    {#if status}
      <!-- Görevin tam metni ve tamamlanma duyurusu görev listesindedir (orada canlı bölge de var);
           bu satır onların görünen kısa kopyasıdır, ekran okuyucuya ikinci kez okunmaz. -->
      <p class="small status" aria-hidden="true">{status}</p>
    {:else if !pinned}
      <!-- Tutamaç ekran okuyucuya kapalıdır; ona yalnızca tutamacı anlatmak, olmayan bir kontrolü
           aratır. Kaydırıcı görenler için zaten hemen alttadır: ek cümle yalnızca okunur, telefonda
           tuval ile kaydırıcıların arasına iki satır daha sokmaz. -->
      <p class="small muted">
        Boğazı daraltmak için tutamacı sürükle<span class="sr-only">{' '}ya da aşağıdaki kaydırıcıyı kullan</span>.
      </p>
    {/if}
    {#if !locked && !reducedMotion}
      <!-- Duraklatılınca akış, hareket azaltılmış kipteki hız oklarıyla gösterilir. -->
      <button type="button" class="motion-toggle" onclick={() => (paused = !paused)}>
        {paused ? 'Akışı sürdür' : 'Akışı duraklat'}
      </button>
    {/if}
  </div>

  {@render children?.()}

  <!-- Liste: ekran okuyucu dört girdiyi tek cümle gibi art arda okumasın. Her girdi görsel
       anahtarıyla başlar; sayfanın metni dilimleri renk adıyla anar ("mavi dilim", "turuncu dilim"). -->
  <ul class="legend small muted">
    <li><i class="swatch swatch--static"></i>mavi: statik basınç (koyu: yüksek, açık: düşük; girişe göre)</li>
    <li><i class="swatch swatch--dynamic"></i>turuncu: hız ve dinamik basınç</li>
    <li><i class="swatch swatch--vacuum"></i>taralı: atmosfer basıncının altı (vakum)</li>
    <li><i class="swatch swatch--loss"></i>gri taralı: kalıcı kayıp</li>
  </ul>

  {#if hasAlerts}
    <div class="alerts">
      {#if result.cavitating}
        <p class="alert alert--bad">
          <strong>Kavitasyon.</strong> Boğazdaki mutlak basınç suyun buhar basıncına ({pressure(
            FLUIDS.water.vaporPressure ?? 0,
          )}) indi. Gerçekte basınç daha fazla düşemez, su kaynar. Bu noktadan sonra model geçerli değil.
        </p>
      {:else if result.unphysical}
        <p class="alert alert--bad">
          <strong>Model geçersiz.</strong> Mutlak basınç sıfırın altına inemez; bu ayarlarla böyle bir akış gerçekte oluşamaz.
        </p>
      {:else if result.belowAtmosphere}
        <p class="alert">
          <strong>Vakum.</strong> Boğaz basıncı atmosfer basıncının {pressure(-result.p2Gauge)} altında: boğaza açılan bir
          delikten dışarıdaki akışkan içeri emilir.
        </p>
      {/if}
      {#if result.compressibilityWarning}
        <p class="alert alert--warn">
          <strong>Ma = {formatNumber(result.mach2, 2)} &gt; {formatNumber(MACH_LIMIT, 1)}.</strong> Mach sayısı sınırın üstünde:
          bu hızda havanın yoğunluğu belirgin biçimde değişir; Bernoulli denklemi buradaki basıncı yanlış verir.
        </p>
      {/if}
      {#if lossInvalid}
        <p class="alert">
          <strong>Kalıcı kayıp hesaplanamıyor.</strong> Kayıp, giriş ile boğaz arasındaki basınç farkının %10'udur; model bu
          ayarlarda o farkı doğru veremiyor. Çıkış değerleri de gerçek değildir.
        </p>
      {:else if result.loss > 0}
        <p class="alert">
          <strong>Kalıcı kayıp {formatLoss(result.loss)}</strong> (giriş-boğaz basınç farkının %10'u). Çıkış basıncı giriş
          değerine geri dönemiyor; fark ısıya dönüştü.
        </p>
      {/if}
    </div>
  {/if}

  <!-- Değer ile birimi arasında yalnızca en dar telefonda açılan bir kırılma yeri (bkz. `td wbr`).
       Metin değişmez: aradaki dar bölünemez boşluk yerinde durur. -->
  {#snippet quantity(text: string)}
    {@const cut = text.lastIndexOf('\u202f') + 1}{text.slice(0, cut)}<wbr />{text.slice(cut)}
  {/snippet}
  {#snippet cell(text: string, state: string)}
    {#if state === 'invalid'}
      <td class="invalid">{@render quantity(text)}<span class="sr-only">{' '}(model geçersiz)</span></td>
    {:else if state === 'doubtful'}
      <td class="doubtful">{@render quantity(text)}<span class="sr-only">{' '}(Ma &gt; 0,3: güvenilir değil)</span></td>
    {:else}
      <td>{@render quantity(text)}</td>
    {/if}
  {/snippet}

  <div class="readout">
    <table>
      <caption class="sr-only">Kesitlere göre hız ve basınç</caption>
      <thead>
        <tr>
          <th scope="col"><span class="sr-only">Büyüklük</span></th>
          {#each stations as station (station.no)}
            <th scope="col"><span class="no">{station.no}</span> {station.name}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Hız <span class="symbol">v</span></th>
          {#each stations as station (station.no)}<td>{@render quantity(speed(station.v))}</td>{/each}
        </tr>
        <tr
          class="row-static"
          class:active={highlight === 'static'}
          onpointerenter={(event) => hover(event, 'static')}
          onpointerleave={(event) => hover(event, null)}
        >
          <th scope="row">Statik basınç <span class="symbol">p</span></th>
          {#each stations as station (station.no)}{@render cell(pressure(station.p), station.trust)}{/each}
        </tr>
        <tr
          class="row-dynamic"
          class:active={highlight === 'dynamic'}
          onpointerenter={(event) => hover(event, 'dynamic')}
          onpointerleave={(event) => hover(event, null)}
        >
          <th scope="row">Dinamik basınç <span class="symbol">½ρv²</span></th>
          {#each stations as station (station.no)}<td>{@render quantity(pressure(station.q))}</td>{/each}
        </tr>
        <tr class="row-total">
          <th scope="row">Toplam</th>
          {#each stations as station (station.no)}{@render cell(pressure(station.p + station.q), station.totalTrust)}{/each}
        </tr>
      </tbody>
    </table>
    <p class="small muted">
      Basınçlar gösterge basıncıdır (atmosfer basıncına göre). Alan oranı A₁/A₂ = {formatNumber(result.areaRatio, 2)}, çap
      oranı d₂/d₁ = {formatNumber(result.diameterRatio, 2)}.
    </p>
  </div>

  <p class="sr-only" role="status">{announcement}</p>
</div>

<style>
  .view {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
  }

  .stage {
    position: relative;
    /* Satır içi yükseklik içerik kutusunu belirlemeli: kenarlık yükseklikten düşülürse
       tuval, piksel boyutundan 2 px kısa bir kutuya sıkıştırılıp bulanıklaşır. */
    box-sizing: content-box;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: linear-gradient(180deg, #0d1426, #0a0f1d);
    overflow: hidden;
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }

  .handle {
    position: absolute;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--accent-ink);
    transform: translate(-50%, -50%);
    cursor: ns-resize;
    touch-action: none;
  }

  .handle::before {
    content: '';
    position: absolute;
    inset: 9px;
    border: 2px solid var(--accent-ink);
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 0 0 rgb(92 200 255 / 0.5);
    animation: pulse 2.2s ease-out 3;
  }

  .handle.dragging::before {
    inset: 6px;
    animation: none;
  }

  .handle svg {
    position: relative;
  }

  @keyframes pulse {
    0% {
      box-shadow: 0 0 0 0 rgb(92 200 255 / 0.55);
    }
    100% {
      box-shadow: 0 0 0 16px rgb(92 200 255 / 0);
    }
  }

  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    /* Düğme boyu: vurgu düğmesi ipucunun yerini alırken satır büyüyüp altındaki içeriği yerinden
       oynatmasın. Görev satırı da varken düğme bir satır ekler; formül bölümünde terime dokunan
       parmağın altındaki yeri sayfa betiği korur (`pinFrom`, concept-page.ts). */
    min-height: 2.75rem;
  }

  .toolbar p {
    margin: 0;
  }

  .toolbar .status {
    font-weight: 600;
  }

  /* Vurgu düğmesi varken görev satırı kendi satırına iner: vurguyu açık bırakan öğrenci de
     hedefi ve "tamamlandı" iletisini çizimin yanında görür. Düğme, satır ve duraklatma düğmesi
     dar telefonda yan yana sığmaz; alt alta ise çizim ile iki kaydırıcı yine aynı ekrandadır.
     Izgara, satır kıran esnek kutu değil: orada vurgu düğmesi daralmaz, duraklatma düğmesini
     üçüncü bir satıra iterdi. */
  .toolbar--pinned {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .toolbar--pinned .pin-chip {
    justify-self: start;
  }

  .toolbar--pinned .status {
    grid-row: 2;
    grid-column: 1 / -1;
  }

  .motion-toggle {
    flex: none;
    min-height: 2.75rem;
    padding: 0.35rem 0.9rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface-2);
    font-size: 0.92rem;
    font-weight: 600;
    cursor: pointer;
  }

  .motion-toggle:hover {
    border-color: var(--accent);
  }

  /* Duraklatma düğmesiyle aynı görünüm; ama daralabilir: dar ekranda yazısı kendi içinde kırılır. */
  .pin-chip {
    min-width: 0;
    min-height: 2.75rem;
    padding: 0.35rem 0.9rem;
    border: 1px solid var(--border);
    border-radius: 1.375rem;
    background: var(--surface-2);
    font-size: 0.92rem;
    font-weight: 600;
    /* İki satıra kırıldığında da yerini aldığı iki satırlık ipucuyla aynı boyda kalsın. */
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
  }

  .pin-chip:hover {
    border-color: var(--accent);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 1.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .legend li {
    margin: 0;
  }

  .swatch {
    display: inline-block;
    width: 0.8em;
    height: 0.8em;
    margin-right: 0.4em;
    border-radius: 3px;
    vertical-align: -0.05em;
  }

  .swatch--static {
    background: linear-gradient(90deg, var(--c-static-deep), var(--c-static-pale));
  }

  .swatch--dynamic {
    background: var(--c-dynamic);
  }

  /* Tuvaldeki taramalarla aynı: turuncu sütun üstünde koyu çizgi ve mavi çerçeve. */
  .swatch--vacuum {
    border: 1px solid var(--c-static);
    background: repeating-linear-gradient(
      135deg,
      var(--c-dynamic) 0 3px,
      color-mix(in srgb, var(--surface) 50%, var(--c-dynamic)) 3px 4.5px
    );
  }

  .swatch--loss {
    background: repeating-linear-gradient(
      135deg,
      color-mix(in srgb, var(--c-loss) 35%, transparent) 0 3px,
      var(--c-loss) 3px 4.5px
    );
  }

  .alerts {
    display: grid;
    /* `minmax(0, …)`: uyarı kutusu en uzun sözcüğü ("hesaplanamıyor.") kadar genişlemez; büyütülmüş yazıda sözcük içinden bölünür. */
    grid-template-columns: minmax(0, 1fr);
    gap: 0.5rem;
  }

  .alert {
    margin: 0;
    padding: 0.65rem 0.9rem;
    border: 1px solid var(--border);
    border-left: 4px solid var(--accent);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: 0.95rem;
  }

  .alert--warn {
    border-left-color: var(--warn);
  }

  .alert--bad {
    border-left-color: var(--bad);
  }

  .readout {
    /* Hücrelerdeki görsel olarak gizli metinler mutlak konumludur; kapsayıcıları bu kutu
       olmazsa kaydırma kutusunun kırpmasından kaçıp bütün sayfayı yana doğru genişletirler. */
    position: relative;
    overflow-x: auto;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.95rem;
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 0.45rem 0.6rem;
    border-bottom: 1px solid var(--border);
    text-align: right;
    white-space: nowrap;
  }

  thead th {
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 600;
  }

  tbody th {
    text-align: left;
    font-weight: 600;
  }

  .symbol {
    color: var(--muted);
    font-weight: 500;
  }

  .no {
    display: inline-grid;
    place-items: center;
    width: 1.3rem;
    height: 1.3rem;
    border: 1px solid var(--muted);
    border-radius: 50%;
    color: var(--text);
    font-size: 0.75rem;
  }

  .row-static th,
  .row-static td {
    color: var(--c-static);
  }

  .row-dynamic th,
  .row-dynamic td {
    color: var(--c-dynamic);
  }

  .row-static .symbol,
  .row-dynamic .symbol {
    color: inherit;
    opacity: 0.8;
  }

  tr.active {
    background: color-mix(in srgb, currentColor 8%, transparent);
  }

  /* Değer ile birimi arasındaki kırılma yeri yalnızca en dar telefonda açılır (aşağıda). */
  td wbr {
    display: none;
  }

  td.invalid {
    text-decoration: line-through;
  }

  td.doubtful {
    text-decoration: underline wavy var(--warn);
    text-underline-offset: 0.2em;
  }

  .row-total th,
  .row-total td {
    border-bottom: 0;
    font-weight: 700;
  }

  .readout p {
    margin: 0.5rem 0 0;
  }

  @media (max-width: 34rem) {
    table {
      font-size: 0.82rem;
    }

    th,
    td {
      padding: 0.4rem 0.3rem;
    }

    /* Satır başlıkları iki satıra kırılabilsin ki üç kesit de ekrana sığsın. */
    tbody th {
      white-space: normal;
      line-height: 1.25;
    }

    thead .no {
      display: none;
    }
  }

  /* Dar telefon: "−11,18 MPa" gibi değerlerle dört sütun yan yana sığmaz ve çıkış sütunu kutunun
     dışında kalırdı. Birim sayının altına inebilir. Satır başlığı sütunu en dar hâline çekilir
     (zaten iki satırdır): boşalan yer değer sütunlarına kalır ve değerler ancak gerçekten
     sığmadıklarında bölünür. Bu olmadan tablo, eksiği bütün sütunlara dağıtıp her hücreyi bölerdi. */
  @media (max-width: 24rem) {
    tbody th {
      width: 1%;
    }

    td wbr {
      display: revert;
    }
  }

  /* Zorlanmış renkler (Windows kontrast temaları): tuvalin renkleri koyu zemine göre seçilmiştir
     ve tema onlara dokunamaz. Zemin temanın açık rengine dönerse toplam basınç çizgisi ve
     etiketler beyaz üstünde beyaz kalır; sahne kendi renklerini korur. Açıklamadaki renk
     anahtarları yalnızca arka plandır ve tema onları siler: renklerini korurlar, çerçeve de
     boyanmayan bir anahtarın yerini belli eder. */
  @media (forced-colors: active) {
    .stage {
      forced-color-adjust: none;
    }

    .swatch {
      forced-color-adjust: none;
      border: 1px solid CanvasText;
    }
  }
</style>
