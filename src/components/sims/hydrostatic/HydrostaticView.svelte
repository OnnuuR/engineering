<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { formatNumber, joinValue } from '@/lib/format';
  import { P_ATM } from '@/lib/physics/constants';
  import { solveSteppedVessel } from '@/lib/physics/hydrostatic';
  import { formatById } from '@/lib/sim/display';
  import { hydrostaticSim, liquidLabel, parseHydrostaticParams, toVesselInput } from '@/lib/sim/hydrostatic.sim';
  import { setParam, simHighlight, simParams, simPinned } from '@/lib/sim/store';
  import { isTermKind } from '@/lib/sim/terms';
  import { DIM_ALPHA, readTheme, type Theme } from '../shared/canvas';
  import DragHandle from '../shared/DragHandle.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, draggedLevel, handlePosition, type Layout } from './geometry';
  import {
    SCENE_QUANTITIES,
    drawScene,
    type Highlight,
    type SceneLabel,
    type SceneQuantity,
    type WallSide,
  } from './renderer';

  /**
   * Hidrostatik depo görünümü: tuval + serbest yüzeydeki sürükleme tutamacı + sayısal okumalar.
   * Durumu paylaşılan depodan okur; parametreyi yalnızca `setParam` ile değiştirir.
   *
   * Sahne durağandır: sürekli hareket, çizim döngüsü ve duraklatma düğmesi yoktur. Tuval, onu
   * etkileyen bir şey (parametre, boyut, vurgu, piksel oranı) değişince bir kez yeniden çizilir;
   * açılış gösterisinde parametreyi kare kare laboratuvar yazar, animasyon odur.
   */
  let { locked = false, oninteract, status, children }: SimViewProps = $props();

  const MAX_DPR = 2;
  /** Tuvalin erişilebilir adı. Sahnenin düzeni durumla değişmez; sayılar tablodadır. */
  const STAGE_LABEL =
    `Terazi üstünde, tabanı ${formatById(hydrostaticSim, hydrostaticSim.solve({}), 'a1')} olan ve üst bölümünün kesiti ` +
    'ayarlanabilen bir depo. Yanında derinlikle artan basıncın grafiği ve tabandaki kuvvet ile sıvının ağırlığını ' +
    'karşılaştıran iki sütun. Güncel değerler tabloda.';
  const LEVEL_RANGE = hydrostaticSim.range('h', hydrostaticSim.defaults());
  /** Serbest yüzeydeki mutlak basınç. Üç ondalıkla yazılır: tablonun satırları yazılan basamağa kadar toplanır. */
  const SURFACE_ABSOLUTE = joinValue({ value: formatNumber(P_ATM / 1000, 3), unit: 'kPa' });
  const SURFACE_DEPTH = joinValue({ value: formatNumber(0, 0), unit: 'm' });
  const SURFACE_GAUGE = joinValue({ value: formatNumber(0, 0), unit: 'kPa' });
  /** Derinlik tablosunun sütun birimleri: dar telefonda hücrelerden sütun başlığına taşınırlar. */
  const DEPTH_UNIT = hydrostaticSim.quantities.h?.unit ?? '';
  const PRESSURE_UNIT = hydrostaticSim.quantities.pBottom?.unit ?? '';

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);
  /** Süren sürükleme: tutamacın yakalandığı an (işaretçi konumu ve o andaki sıvı yüksekliği). */
  let grab = $state.raw<{ y: number; level: number } | null>(null);
  let announcement = $state('');

  const params = $derived(parseHydrostaticParams($simParams));
  const input = $derived(toVesselInput(params));
  const result = $derived(solveSteppedVessel(input));
  const quantities = $derived(hydrostaticSim.solve($simParams));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const handle = $derived(layout ? handlePosition(layout, params.h) : null);
  /** Depodaki vurgu, bu çizimin gösterebildiği bir terimse; değilse vurgu yok sayılır. */
  const highlight = $derived<Highlight>(
    isTermKind($simHighlight) && hydrostaticSim.highlights.some((term) => term.kind === $simHighlight) ? $simHighlight : null,
  );

  /** Büyüklüğün birimiyle yazımı; tuval, tablo, uyarı ve özet aynı metni kullanır. */
  const text = (id: string): string => formatById(hydrostaticSim, quantities, id);

  const labels = $derived(
    Object.fromEntries(
      SCENE_QUANTITIES.map((id): [SceneQuantity, SceneLabel] => [
        id,
        { symbol: hydrostaticSim.quantities[id]?.symbol ?? '', value: text(id) },
      ]),
    ) as Record<SceneQuantity, SceneLabel>,
  );

  /**
   * Farkı karşılayan yatay çeper. Model bayraklarından okunur: uyarı, tablonun son satırı ve
   * çizimdeki ad aynı kararı kullanır; F/W "1,00" yazılırken hiçbiri bir çeperden söz etmez.
   */
  const wall = $derived<WallSide | null>(
    quantities.forceAboveWeight === true ? 'roof' : quantities.forceBelowWeight === true ? 'ledge' : null,
  );

  const alert = $derived(
    wall === 'roof'
      ? {
          title: 'Paradoks.',
          body:
            `Sıvı tabanı ${text('force')} ile itiyor, ağırlığı ise ${text('weight')}. Aradaki ${text('stepForce')} ` +
            `gövdenin tavanındadır: sıvı tavanı yukarı iter, tavan sıvıyı aşağı bastırır. Terazi yine ${text('weight')} gösterir.`,
        }
      : wall === 'ledge'
        ? {
            title: 'Basamak taşıyor.',
            body:
              `Sıvının ağırlığı ${text('weight')}, tabandaki kuvvet ${text('force')}. Aradaki ${text('stepForce')} ` +
              `geniş bölümün tabanına, basamağa biner. Terazi yine ${text('weight')} gösterir: taban ve basamak ` +
              'birlikte sıvının bütün ağırlığını taşır.',
          }
        : null,
  );

  const differenceLabel = $derived(wall === 'roof' ? 'Tavanın karşıladığı' : wall === 'ledge' ? 'Basamağın taşıdığı' : 'Fark');

  const liquid = $derived(liquidLabel(params.fluid));

  /**
   * Durulan her değişiklikten sonra okunan tek kısa cümle: sıvı, iki kaydırıcı ve görevlerin
   * dili olan F, W, F/W birer kez. Uyarı kutusunun metni tekrarlanmaz; uzun cümle her ok tuşu
   * adımında yeniden okunur ve F ile W'yi üçer kez söylerdi. Oran, uyarının söylediğini sayıyla verir.
   */
  const summary = $derived(
    `${liquid}, sıvı yüksekliği ${text('h')}, üst bölüm kesiti ${text('a2')}: tabandaki kuvvet ${text('force')}, ` +
      `ağırlık ${text('weight')}, F/W ${text('forceRatio')}.`,
  );

  // Ekran okuyucuya her kare değil, değerler durulunca tek bir özet okunur. Uyarı kutusu bu
  // yüzden canlı bölge değildir: içindeki sayı her adımda değiştiği için bütün cümle her adımda
  // yeniden okunurdu.
  //
  // Sayfa açılışındaki durum duyurulmaz: canlı bölgenin ilk içeriği de okunur ve geri gelen
  // ziyaretçi (kapı açık) hiçbir şeye dokunmadan bir simülasyon özeti dinlerdi. İlk çalışma
  // yalnızca başlangıç metnini kaydeder; duyuru, o metnin değişmesini bekler.
  let settled: string | null = null;
  $effect(() => {
    const current = summary;
    if (settled === null) {
      settled = current;
      return;
    }
    const timer = setTimeout(() => {
      if (current !== settled) announcement = current;
      settled = current;
    }, 900);
    return () => clearTimeout(timer);
  });

  // Tek çizim yolu: bağımlılıklardan biri değişince kare eşzamanlı olarak yeniden çizilir.
  // Tuval hiçbir zaman eski bir durumu göstermez; bekleyen kare ya da uyuyan döngü yoktur.
  $effect(() => {
    if (!canvas || !layout || !theme) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = Math.round(layout.width * pixelRatio);
    const height = Math.round(layout.height * pixelRatio);
    // Boyutu yazmak tuvali siler; yalnızca gerçekten değiştiğinde yazılır.
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawScene(ctx, { layout, input, result, wall, labels, liquid, theme, highlight });
  });

  onMount(() => {
    const root = container;
    if (!root) return;
    theme = readTheme(document.documentElement);

    // Kutunun boyunu CSS verir (`STAGES`, views.ts); tuval ölçülen kutuyu tam piksele aşağı
    // yuvarlayarak doldurur: kesirli bir kutuda da piksel boyutu CSS boyutunun tam katıdır.
    const resize = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      if (width !== size.width || height !== size.height) size = { width, height };
    });
    resize.observe(root);

    // Piksel oranı değişince (pencere başka ekrana taşındı, tarayıcı yakınlaştırması) tuvalin
    // piksel boyutu da değişmeli. Sorgu o anki orana bağlıdır; her değişimde yeniden kurulur.
    const listeners = new AbortController();
    const watchPixelRatio = () => {
      pixelRatio = Math.min(MAX_DPR, window.devicePixelRatio || 1);
      window
        .matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
        .addEventListener('change', watchPixelRatio, { once: true, signal: listeners.signal });
    };
    watchPixelRatio();

    return () => {
      resize.disconnect();
      listeners.abort();
    };
  });

  // ------------------------------------------------------------ sürükleme
  function onPointerDown(event: PointerEvent): void {
    if (locked) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    grab = { y: event.clientY, level: params.h };
    // Değer yazılmadan önce: laboratuvar süren gösteriyi durdurur, yoksa gösteri yazılanı ezerdi.
    oninteract?.();
  }

  function onPointerMove(event: PointerEvent): void {
    if (!grab || !layout) return;
    const level = draggedLevel(layout, grab.level, event.clientY - grab.y, LEVEL_RANGE);
    // Adıma oturan değer değişmediyse depoya yazılmaz: her yazım bütün dinleyicileri ve tuvali
    // yeniden çalıştırır, yatay ya da bir adımdan kısa hareketler ise hiçbir şeyi değiştirmez.
    if (level !== params.h) setParam('h', level);
  }

  function onPointerUp(event: PointerEvent): void {
    grab = null;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  }

  /**
   * Hücrenin üzerine gelince çizimde ilgili katman vurgulanır; ayrılınca vurgu, formülde
   * sabitlenmiş terime (varsa) döner. Yalnızca fare: dokunmatikte "ayrılma" olayı gelmez.
   */
  function hover(event: PointerEvent, kind: Highlight): void {
    if (event.pointerType === 'mouse') simHighlight.set(kind ?? simPinned.get());
  }
</script>

<!-- Yerleşim sözleşmesinin öznitelikleri (`data-sim-*`): `SimViewProps` belgesinde. -->
<div class="view" data-sim-view>
  <div data-sim-pane>
    <!-- `data-sim-stage`: laboratuvar, gösteriyi bu alan ekrana girince başlatır (ConceptLab). -->
    <div class="stage" data-sim-stage bind:this={container}>
      <!-- Resim rolü kapsayıcıda değil tuvaldedir: resmin içinde düğme (tutamaç) olamaz.
           Tuval etkileşimli değildir; Svelte'in uyarısı burada yanlış alarmdır. -->
      <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
      <canvas
        bind:this={canvas}
        role="img"
        aria-label={STAGE_LABEL}
        style:width={size.width > 0 ? `${size.width}px` : undefined}
        style:height={size.height > 0 ? `${size.height}px` : undefined}
      ></canvas>
      {#if handle && !locked}
        <!-- Tutamaç sıvı sütununun parçasıdır: basınç vurgulanırken çizimin geri kalanıyla solar. -->
        <DragHandle
          x={handle.x}
          y={handle.y}
          dragging={grab !== null}
          opacity={highlight === 'static' ? DIM_ALPHA : undefined}
          onpointerdown={onPointerDown}
          onpointermove={onPointerMove}
          onpointerup={onPointerUp}
        />
      {/if}
    </div>

    <!-- İpucu: tutamaç ekran okuyucuya kapalıdır; ona yalnızca tutamacı anlatmak, olmayan bir kontrolü
         aratır. Kaydırıcı görenler için zaten hemen yanındadır (telefonda altında, geniş ekranda sağında); ek cümle
         yönü söylemez, iki yerleşimde de doğrudur. Cümle yalnızca okunur. -->
    <SimToolbar sim={hydrostaticSim} {locked} {status}>
      {#snippet hint()}
        Sıvı yüksekliğini değiştirmek için tutamacı sürükle<span class="sr-only"
          >{' '}ya da kaydırıcıyı kullan</span
        >.
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. Her girdi görsel anahtarıyla başlar. -->
    <ul class="legend small muted" data-sim-key>
      <li><i class="swatch swatch--static"></i>mavi: basınç (koyu: yüksek, açık: düşük)</li>
      <li><i class="swatch swatch--column"></i>yeşil: derinlik h ve taban üstündeki kesikli sütun</li>
      <li><i class="swatch swatch--force"></i>F: sıvının tabana uyguladığı kuvvet</li>
      <li><i class="swatch swatch--weight"></i>W: sıvının ağırlığı (terazinin gösterdiği)</li>
      <li><i class="swatch swatch--difference"></i>taralı: tavanın ya da basamağın karşıladığı fark</li>
    </ul>

    {#if alert}
      <div class="alerts" data-sim-key="alerts">
        <p class="alert"><strong>{alert.title}</strong> {alert.body}</p>
      </div>
    {/if}
  </div>

  {@render children?.()}

  <!-- Değer ile birimi bölünmez. Birim ayrı bir öğededir: derinlik tablosu dar telefonda onu
       görünmez yapar (ekran okuyucu yine okur) ve sütun başlığında bir kez gösterir. Hücrenin
       metni değişmez; tuvaldeki etiketle aynıdır. -->
  {#snippet quantity(value: string)}
    {@const cut = value.lastIndexOf('\u202f')}{#if cut < 0}{value}{:else}{value.slice(0, cut)}<span class="unit"
        >{value.slice(cut)}</span
      >{/if}
  {/snippet}
  <!-- Satır adı dar telefonda kısalır; erişilebilir ad her genişlikte tam addır. -->
  {#snippet place(full: string, short: string)}
    <span class="full-name">{full}</span><span class="short-name" aria-hidden="true">{short}</span
    >
  {/snippet}
  {#snippet columnUnit(unit: string)}
    <span class="column-unit" aria-hidden="true">({unit})</span>
  {/snippet}
  {#snippet cell(value: string, kind: Highlight)}
    <td
      class:cell-static={kind === 'static'}
      class:cell-elevation={kind === 'elevation'}
      class:active={kind !== null && highlight === kind}
      onpointerenter={(event) => hover(event, kind)}
      onpointerleave={(event) => hover(event, null)}>{@render quantity(value)}</td
    >
  {/snippet}

  <div class="readout" data-sim-readout>
    <table class="by-depth">
      <caption>Derinliğe göre basınç</caption>
      <thead>
        <tr>
          <th scope="col"><span class="sr-only">Yer</span></th>
          <th scope="col">Derinlik{@render columnUnit(DEPTH_UNIT)}</th>
          <th scope="col">Gösterge basıncı{@render columnUnit(PRESSURE_UNIT)}</th>
          <th scope="col">Mutlak basınç{@render columnUnit(PRESSURE_UNIT)}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">{@render place('Serbest yüzey', 'Yüzey')}</th>
          {@render cell(SURFACE_DEPTH, 'elevation')}
          {@render cell(SURFACE_GAUGE, 'static')}
          {@render cell(SURFACE_ABSOLUTE, 'static')}
        </tr>
        <tr>
          <th scope="row">{@render place('Gövde tavanı hizası', 'Gövde üstü')}</th>
          {@render cell(text('hUpper'), 'elevation')}
          {@render cell(text('pStep'), 'static')}
          {@render cell(text('pStepAbs'), 'static')}
        </tr>
        <tr>
          <th scope="row">Taban</th>
          {@render cell(text('h'), 'elevation')}
          {@render cell(text('pBottom'), 'static')}
          {@render cell(text('pBottomAbs'), 'static')}
        </tr>
      </tbody>
    </table>
  </div>

  <div class="readout" data-sim-readout>
    <table>
      <caption>Tabandaki kuvvet ve sıvının ağırlığı</caption>
      <tbody>
        <tr>
          <th scope="row">Hacim <span class="symbol">V</span></th>
          {@render cell(text('volume'), null)}
        </tr>
        <tr>
          <th scope="row">Kütle <span class="symbol">m</span></th>
          {@render cell(text('mass'), null)}
        </tr>
        <tr>
          <th scope="row">Ağırlık <span class="symbol">W</span> (terazi)</th>
          {@render cell(text('weight'), null)}
        </tr>
        <tr class="row-static">
          <th scope="row">Tabandaki kuvvet <span class="symbol">F</span></th>
          {@render cell(text('force'), 'static')}
        </tr>
        <tr>
          <th scope="row"><span class="symbol">F/W</span></th>
          {@render cell(text('forceRatio'), null)}
        </tr>
        <tr>
          <th scope="row">{differenceLabel}</th>
          {@render cell(text('stepForce'), null)}
        </tr>
      </tbody>
    </table>
  </div>

  <p class="sr-only" role="status">{announcement}</p>
</div>

<style>
  /* Kökün ızgarası ve çizim alanının boyu laboratuvarın yerleşimindedir (ConceptLab.svelte). */
  .stage {
    position: relative;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: linear-gradient(180deg, #0d1426, #0a0f1d);
    overflow: hidden;
  }

  /* Boyutu ölçülen kutudan gelir (satır içi); ölçülene dek kutuyu doldurur. */
  canvas {
    display: block;
    width: 100%;
    height: 100%;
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
    background: linear-gradient(180deg, var(--c-static-pale), var(--c-static-deep));
  }

  .swatch--column {
    border: 1px dashed var(--c-elevation);
  }

  .swatch--force {
    background: var(--c-static);
  }

  .swatch--weight {
    background: var(--c-loss);
  }

  /* Tuvaldeki taramayla aynı: gri zemin üstünde gri çizgiler. */
  .swatch--difference {
    background: repeating-linear-gradient(
      135deg,
      color-mix(in srgb, var(--c-loss) 30%, transparent) 0 3px,
      var(--c-loss) 3px 4.5px
    );
  }

  .alerts {
    display: grid;
    /* `minmax(0, …)`: uyarı kutusu en uzun sözcüğü kadar genişlemez; büyütülmüş yazıda sözcük içinden bölünür. */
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

  .readout {
    /* Dar düzen kuralları ekrana değil tablonun kutusuna bakar: geniş ekranda tablo dar sağ sütundadır. */
    container-type: inline-size;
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

  caption {
    padding-bottom: 0.3rem;
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 600;
    text-align: left;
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

  tbody tr:last-child th,
  tbody tr:last-child td {
    border-bottom: 0;
  }

  .symbol {
    color: var(--muted);
    font-weight: 500;
  }

  .cell-static,
  .row-static th {
    color: var(--c-static);
  }

  .cell-elevation {
    color: var(--c-elevation);
  }

  .row-static .symbol {
    color: inherit;
    opacity: 0.8;
  }

  td.active {
    background: color-mix(in srgb, currentColor 8%, transparent);
  }

  .short-name,
  .column-unit {
    display: none;
  }

  /* Eşikler eski ekran eşiklerinin (34rem ve 24rem) telefonda tablo kutusuna düşen karşılığıdır:
     kutu, ekrandan sayfa payı, tezgâhın kenarlığı ve iç payı kadar dardır (34rem ekranda 478 px,
     24rem ekranda 326 px). Telefonda kurallar aynı genişliklerde devreye girer. */
  @container (max-width: 29.875rem) {
    table {
      font-size: 0.82rem;
    }

    th,
    td {
      padding: 0.4rem 0.3rem;
    }

    /* Başlıklar iki satıra kırılabilsin ki üç sütun da ekrana sığsın. */
    thead th,
    tbody th {
      white-space: normal;
      line-height: 1.25;
    }
  }

  /* Dar telefon (320 px'te 262 px'lik kutu): dört sütun birimleriyle yan yana sığmaz, değer ile
     birimi de ayrı satıra düşmemeli. Derinlik tablosunda birim hücreden sütun başlığına çıkar,
     satır adları kısalır ve satır başlığı sütunu en dar hâline çekilir. Gizlenen metin ekran
     okuyucuda kalır (`.sr-only` ile aynı kırpma). Kenardaki hücrelerin dış boşluğu kalkar. */
  @container (max-width: 20.375rem) {
    thead + tbody th {
      width: 1%;
    }

    .by-depth .unit,
    .full-name {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }

    .short-name {
      display: inline;
    }

    /* Kendi satırında: "basıncı(kPa)" tek sözcük gibi bölünmeden sütunu genişletirdi. */
    .column-unit {
      display: block;
    }

    th:first-child {
      padding-left: 0;
    }

    th:last-child,
    td:last-child {
      padding-right: 0;
    }
  }

  /* Zorlanmış renkler (Windows kontrast temaları): tuvalin renkleri koyu zemine göre seçilmiştir
     ve tema onlara dokunamaz. Zemin temanın açık rengine dönerse etiketler beyaz üstünde beyaz
     kalır; sahne kendi renklerini korur. Açıklamadaki renk anahtarları yalnızca arka plandır ve
     tema onları siler: renklerini korurlar, çerçeve de boyanmayan bir anahtarın yerini belli eder. */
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
