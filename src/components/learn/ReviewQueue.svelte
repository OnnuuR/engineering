<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { loadAll, logReview } from '@/lib/srs/db';
  import { autoRefreshDelay, buildQueue, type Enrollment, type QueueSnapshot } from '@/lib/srs/queue';
  import {
    GRADES,
    formatAfter,
    formatDueIn,
    nextReviewTs,
    previewGrades,
    type Grade,
    type ReviewEvent,
  } from '@/lib/srs/scheduler';

  /**
   * Aralıklı tekrar oturumu. Kart önce yalnızca soru yüzüyle gösterilir: öğrenci
   * cevabı zihninden çağırmayı dener, sonra çevirir ve ne kadar zorlandığını
   * işaretler. Zamanlamayı FSRS yapar; kart tam unutulmak üzereyken geri gelir.
   */
  interface CardContent {
    front: string;
    back: string;
    concept: string;
    url: string;
  }

  interface Props {
    /** Tüm kartların içeriğini veren statik JSON adresi */
    cardsUrl: string;
    startUrl: string | null;
  }

  let { cardsUrl, startUrl }: Props = $props();

  type Phase = 'loading' | 'error' | 'ready';

  /**
   * Hatanın kaynağı çareyi belirler: kart dosyası inmediyse yeniden denemek yeter, cihaz
   * deposu açılmadıysa yeniden denemek işe yaramaz ve öğrenciye başka pencere önerilir.
   */
  type Failure = 'network' | 'storage';

  let phase = $state<Phase>('loading');
  let failure = $state<Failure>('storage');
  let retrying = $state(false);
  let content = $state<Record<string, CardContent>>({});
  let enrollments = $state<Enrollment[]>([]);
  let events = $state<ReviewEvent[]>([]);
  let queue = $state<QueueSnapshot>({ due: [], upcoming: [], total: 0 });
  let revealed = $state(false);
  let previews = $state<Partial<Record<Grade, number>>>({});
  let reviewedThisSession = $state(0);
  let saving = $state(false);
  let now = $state(Date.now());
  /** Not önizlemelerinin hesaplandığı an: düğmelerdeki süreler kartın gösterildiği andan değil buradan ölçülür. */
  let previewAt = $state(0);

  let root = $state<HTMLElement>();
  let frontEl = $state<HTMLElement>();
  let backEl = $state<HTMLElement>();
  let doneEl = $state<HTMLElement>();
  let emptyEl = $state<HTMLElement>();

  /** İçeriği hâlâ yayında olan, sırası gelmiş ilk kart */
  const current = $derived(queue.due.find((card) => content[card.cardKey] !== undefined));
  /** Ekrandaki kartın önceki tekrarları */
  const history = $derived(current ? events.filter((event) => event.cardKey === current.cardKey) : []);
  const currentContent = $derived(current ? content[current.cardKey] : undefined);
  const remaining = $derived(queue.due.filter((card) => content[card.cardKey] !== undefined).length);
  const nextUp = $derived(queue.upcoming.find((card) => content[card.cardKey] !== undefined));
  /**
   * Kartlar eklendi ama hiçbiri henüz sorulmadı. İlk tekrar yaklaşık 20 saat sonra olduğu için
   * yeni öğrencinin bu sayfada ilk gördüğü ekran budur; oturum sonu başlığı ("Şimdilik bu kadar")
   * hiçbir şey çalışmamış birine yanlış şeyi söylerdi.
   */
  const awaitingFirst = $derived(reviewedThisSession === 0 && events.length === 0);
  /** Oturum bitince yazılanlar. Tek metindir: `{/if}` ile `{#if}` arasında kalan boşluk ekran okuyucuya ulaşmaz (symbols.svelte.ts). */
  const closing = $derived(
    [
      reviewedThisSession > 0 && `Bu oturumda ${reviewedThisSession} kart çalıştın.`,
      nextUp && `Sıradaki kart ${formatDueIn(nextUp.dueAt - now)} hazır olacak.`,
    ]
      .filter(Boolean)
      .join(' '),
  );

  /** Kuyruğu depodan yeniden kurar. `afterGrade`: az önce not verildi, kart her durumda soru yüzüne döner. */
  async function refresh(afterGrade = false): Promise<void> {
    const before = current?.cardKey;
    // Her seferinde depodan okunur: başka bir sekme (ya da kurulu uygulama) bu arada kart
    // eklemiş ya da not vermiş olabilir. Bellekteki kopya o sekmenin yazdıklarını görmezdi.
    const stored = await loadAll();
    enrollments = stored.enrollments;
    events = stored.events;
    now = Date.now();
    queue = await buildQueue(enrollments, events, now);
    // Ekrandaki kart aynıysa çevrilmiş cevap yerinde kalır: sekmeye dönüşte başlayan okuma,
    // öğrenci o arada "Cevabı göster"e bastıktan sonra biterse cevabı geri kapatmamalı.
    if (afterGrade || current?.cardKey !== before) {
      revealed = false;
      previews = {};
    }
  }

  function fail(kind: Failure, error: unknown): void {
    console.error(error);
    failure = kind;
    phase = 'error';
  }

  async function fetchCards(): Promise<Record<string, CardContent>> {
    const response = await fetch(cardsUrl);
    if (!response.ok) throw new Error(`Kartlar alınamadı: ${response.status}`);
    return (await response.json()) as Record<string, CardContent>;
  }

  /** Kart metinlerini ve kuyruğu yükler. İkisi ayrı sonuçlanır ki hangisinin düştüğü bilinsin. */
  async function load(): Promise<void> {
    const [cards, stored] = await Promise.allSettled([fetchCards(), refresh()]);
    // Depo açılmıyorsa kart metinleri inse de oturum yürümez; önce o söylenir.
    if (stored.status === 'rejected') fail('storage', stored.reason);
    else if (cards.status === 'rejected') fail('network', cards.reason);
    else {
      content = cards.value;
      phase = 'ready';
    }
  }

  onMount(() => void load());

  async function retry(): Promise<void> {
    if (retrying) return;
    retrying = true;
    await load();
    retrying = false;
    await tick();
    // Başarılıysa hata kutusu düğmesiyle birlikte kalkar; odak gelen içeriğe taşınır.
    if (phase === 'ready') (frontEl ?? doneEl ?? emptyEl)?.focus();
  }

  /*
   * Odak yönetimi: "Cevabı göster" ve not düğmeleri basılınca DOM'dan kalkar, odak <body>'ye
   * düşer. Odak her adımda yeni içeriğe taşınır; böylece ekran okuyucu cevabı ve sıradaki
   * kartı okur, klavye kullanıcısı da kartı yeniden aramak zorunda kalmaz.
   */
  async function reveal(): Promise<void> {
    if (!current) return;
    revealed = true;
    await tick();
    backEl?.focus();
    const enrollment = enrollments.find((e) => e.cardKey === current.cardKey);
    if (!enrollment) return;
    const at = Date.now();
    previews = await previewGrades(current.cardKey, enrollment.enrolledAt, history, at);
    previewAt = at;
  }

  async function grade(value: Grade): Promise<void> {
    if (!current || saving) return;
    saving = true;
    try {
      const ts = nextReviewTs(history, Date.now());
      // Kart bu ekrandayken başka bir sekmede notlandıysa kayıt eklenmez; kuyruk yenilenince sıradaki kart gelir.
      if (await logReview(current.cardKey, value, ts, history.length)) reviewedThisSession += 1;
      await refresh(true);
      await tick();
      // Sıradaki kartın sorusu; kart kalmadıysa bitiş başlığı (ikisinden yalnızca biri DOM'dadır).
      (frontEl ?? doneEl)?.focus();
    } catch (error) {
      fail('storage', error);
    } finally {
      saving = false;
    }
  }

  /** Sırası gelen kart var mı diye yeniden bakar (düğmeyle ya da kendiliğinden). */
  async function recheck(): Promise<void> {
    // Kendiliğinden yenilemede odak başka yerdeyse (ör. üst menüde) çalınmaz.
    const hadFocus = root?.contains(document.activeElement) ?? false;
    const before = current?.cardKey;
    try {
      await refresh();
    } catch (error) {
      fail('storage', error);
      return;
    }
    await tick();
    // Kart geldiyse "Yeniden kontrol et" düğmesi, kart gittiyse "Cevabı göster" kalkmıştır.
    // Ekrandaki kart aynıysa odak yerinde kalır: sekmeye her dönüş onu düğmeden almamalı.
    if (hadFocus && current?.cardKey !== before) (frontEl ?? doneEl)?.focus();
  }

  // Sırada kart yokken en yakın kartın vadesi beklenir: "Tekrar" denen kart bir dakika sonra
  // kendiliğinden gelir, ekran "hazır olacak" demeye devam etmez.
  $effect(() => {
    if (phase !== 'ready' || current || !nextUp) return;
    const timer = setTimeout(() => void recheck(), autoRefreshDelay(nextUp.dueAt, Date.now()) + 250);
    return () => clearTimeout(timer);
  });

  // Sekmeye her dönüşte yeniden bakılır: uyuyan cihazda zamanlayıcı da uyur, başka bir sekmede
  // kart eklenmiş ya da çalışılmış olabilir. Çevrilmiş kart öğrencinin önünden alınmaz; o
  // durumda bayat not `logReview` içinde elenir.
  $effect(() => {
    if (phase !== 'ready') return;
    const onVisible = (): void => {
      if (document.visibilityState === 'visible' && !revealed && !saving) void recheck();
    };
    // Geri/ileri önbelleğinden dönen sayfa görünürlük olayı almayabilir.
    const onPageShow = (event: PageTransitionEvent): void => {
      if (event.persisted) onVisible();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onPageShow);
    };
  });

  function intervalLabel(value: Grade): string {
    const dueAt = previews[value];
    return dueAt === undefined ? '' : formatAfter(dueAt - previewAt);
  }
</script>

<div class="review" bind:this={root}>
  {#if phase === 'loading'}
    <p class="muted">Kartlar yükleniyor…</p>
  {:else if phase === 'error'}
    <div class="notice" role="alert">
      {#if failure === 'network'}
        <p><strong>Kartlar yüklenemedi.</strong> Bağlantını kontrol edip yeniden dene.</p>
        <!-- Denerken `aria-disabled`: `disabled` odağı düşürürdü. İkinci tıklamayı `retry` yok sayar. -->
        <button type="button" class="button" aria-disabled={retrying} onclick={retry}>
          {retrying ? 'Deneniyor…' : 'Yeniden dene'}
        </button>
      {:else}
        <p>
          <strong>Tekrar kuyruğu açılamadı.</strong> Tarayıcın gizli modda olabilir ya da cihaz depolaması kapalı. Normal
          bir pencerede yeniden dene.
        </p>
      {/if}
    </div>
  {:else if queue.total === 0}
    <div class="empty">
      <h2 tabindex="-1" bind:this={emptyEl}>Henüz kart eklemedin</h2>
      <p class="muted">
        Bir kavramın quizini bitirdiğinde kartlarını buraya ekleyebilirsin. Kartlar, sen tam unutmak üzereyken yeniden
        sorulur; kalıcı öğrenme buradan gelir.
      </p>
      {#if startUrl}<a class="button button--primary" href={startUrl}>İlk kavrama git</a>{/if}
    </div>
  {:else if current && currentContent}
    <p class="muted small counter" aria-live="polite">
      Sırada {remaining} kart var{reviewedThisSession > 0 ? `; bu oturumda ${reviewedThisSession} kart çalıştın` : ''}.
    </p>

    <article class="card-face">
      <a class="eyebrow" href={currentContent.url}>{@render symbols(currentContent.concept)}</a>
      <p class="front" tabindex="-1" bind:this={frontEl}>{@render symbols(currentContent.front)}</p>

      {#if revealed}
        <hr />
        <p class="back" tabindex="-1" bind:this={backEl}>{@render symbols(currentContent.back)}</p>
      {/if}
    </article>

    {#if !revealed}
      <p class="muted small">Cevabı önce aklından söyle, sonra kartı çevir.</p>
      <button type="button" class="button button--primary wide" onclick={reveal}>Cevabı göster</button>
    {:else}
      <p class="muted small">
        Ne kadar zorlandın? Her düğmedeki süre, kartın ne zaman yeniden sorulacağını gösterir.
      </p>
      <div class="grades">
        {#each GRADES as option (option.grade)}
          <!-- Kaydederken `aria-disabled`: `disabled` odağı düşürürdü. İkinci tıklamayı `grade` yok sayar. -->
          <button
            type="button"
            class="grade grade--{option.grade}"
            aria-disabled={saving}
            onclick={() => grade(option.grade)}
          >
            <span class="grade-label">{option.label}</span>
            <span class="grade-hint">{option.hint}</span>
            <span class="grade-interval">{intervalLabel(option.grade)}</span>
          </button>
        {/each}
      </div>
    {/if}
  {:else}
    <div class="empty">
      <h2 tabindex="-1" bind:this={doneEl}>{awaitingFirst ? 'Kartların sırada bekliyor' : 'Şimdilik bu kadar'}</h2>
      <p class="muted">
        {#if awaitingFirst}
          {#if nextUp}İlk tekrar {formatDueIn(nextUp.dueAt - now)}; o zaman burada sorulacaklar.{/if}
        {:else}
          {closing}
        {/if}
      </p>
      <button type="button" class="button" onclick={recheck}>Yeniden kontrol et</button>
    </div>
  {/if}
</div>

<style>
  .review {
    display: grid;
    /* `minmax(0, …)`: tek sütun, içeriğinin en dar hâli kadar genişlemez; büyütülmüş yazıda sayfa yana taşmaz. */
    grid-template-columns: minmax(0, 1fr);
    gap: 0.9rem;
    max-width: 38rem;
    /* Not düğmelerinin sütun sayısı ekranın değil bu kutunun genişliğine bakar (aşağıda `.grades`). */
    container-type: inline-size;
  }

  p {
    margin: 0;
  }

  .card-face {
    padding: 1.4rem 1.4rem 1.6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow);
  }

  /*
   * Kavram bağlantısı dokunma hedefidir; yazı yüksekliğinde kalırsa parmakla tutturmak zorlaşır.
   * Eksi kenar boşlukları büyüyen hedefi kartın iç boşluğuna taşırır: yazı eski yerinde durur.
   */
  .eyebrow {
    display: flex;
    align-items: center;
    width: fit-content;
    min-height: 2.75rem;
    margin: -0.7rem 0 -0.3rem;
  }

  .front {
    font-size: 1.25rem;
    font-weight: 650;
    line-height: 1.45;
  }

  hr {
    margin: 1.1rem 0;
    border: 0;
    border-top: 1px dashed var(--border);
  }

  .back {
    font-size: 1.1rem;
  }

  .wide {
    width: 100%;
  }

  .grades {
    display: grid;
    gap: 0.5rem;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  /*
   * Dört, iki ya da tek sütun; üç sütun olmaz (dördüncü düğme tek başına alt satırda kalırdı).
   * Eşikler kutunun rem cinsinden genişliğidir: yazı büyüdükçe aynı ekranda daha az düğme yan
   * yana sığar ve "Zorlanarak hatırladım" gibi bir açıklama sütununu taşırmaz.
   */
  @container (min-width: 30rem) {
    .grades {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  @container (max-width: 15rem) {
    .grades {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .grade {
    display: grid;
    gap: 0.15rem;
    min-height: 4.5rem;
    padding: 0.6rem 0.4rem;
    border: 2px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    cursor: pointer;
  }

  .grade:hover:not([aria-disabled='true']) {
    border-color: var(--accent);
  }

  .grade[aria-disabled='true'] {
    opacity: 0.5;
    cursor: wait;
  }

  .grade-label {
    font-weight: 750;
  }

  .grade-hint {
    color: var(--muted);
    font-size: 0.75rem;
    line-height: 1.25;
  }

  .grade-interval {
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }

  .grade--1 .grade-label {
    color: var(--bad);
  }

  .grade--2 .grade-label {
    color: var(--warn);
  }

  .grade--3 .grade-label {
    color: var(--ok);
  }

  .grade--4 .grade-label {
    color: var(--accent);
  }

  .notice {
    display: grid;
    gap: 0.75rem;
    justify-items: start;
  }

  .empty {
    display: grid;
    gap: 0.9rem;
    justify-items: start;
  }

  .empty h2 {
    margin: 0;
  }
</style>
