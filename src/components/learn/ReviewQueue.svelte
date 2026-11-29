<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { loadAll, logReview } from '@/lib/srs/db';
  import { buildQueue, type Enrollment, type QueueSnapshot } from '@/lib/srs/queue';
  import {
    GRADES,
    formatDueIn,
    formatInterval,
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
   * Kendiliğinden yenilemenin en uzun bekleyişi. setTimeout 2^31 ms'yi (yaklaşık 25 gün)
   * aşan gecikmeyi hemen ateşler; "Kolay" notu kartı aylar sonraya atar. Saatte bir
   * yenilemek "… sonra hazır olacak" metnini de güncel tutar.
   */
  const AUTO_REFRESH_MAX_MS = 60 * 60_000;

  let phase = $state<Phase>('loading');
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

  /** İçeriği hâlâ yayında olan, sırası gelmiş ilk kart */
  const current = $derived(queue.due.find((card) => content[card.cardKey] !== undefined));
  /** Ekrandaki kartın önceki tekrarları */
  const history = $derived(current ? events.filter((event) => event.cardKey === current.cardKey) : []);
  const currentContent = $derived(current ? content[current.cardKey] : undefined);
  const remaining = $derived(queue.due.filter((card) => content[card.cardKey] !== undefined).length);
  const nextUp = $derived(queue.upcoming.find((card) => content[card.cardKey] !== undefined));

  async function refresh(): Promise<void> {
    now = Date.now();
    queue = await buildQueue(enrollments, events, now);
    revealed = false;
    previews = {};
  }

  onMount(async () => {
    try {
      const [response, stored] = await Promise.all([fetch(cardsUrl), loadAll()]);
      if (!response.ok) throw new Error(`Kartlar alınamadı: ${response.status}`);
      content = (await response.json()) as Record<string, CardContent>;
      enrollments = stored.enrollments;
      events = stored.events;
      await refresh();
      phase = 'ready';
    } catch (error) {
      console.error(error);
      phase = 'error';
    }
  });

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
      const event: ReviewEvent = { cardKey: current.cardKey, grade: value, ts: nextReviewTs(history, Date.now()) };
      await logReview(event.cardKey, event.grade, event.ts);
      events = [...events, event];
      reviewedThisSession += 1;
      await refresh();
      await tick();
      // Sıradaki kartın sorusu; kart kalmadıysa bitiş başlığı (ikisinden yalnızca biri DOM'dadır).
      (frontEl ?? doneEl)?.focus();
    } catch (error) {
      console.error(error);
      phase = 'error';
    } finally {
      saving = false;
    }
  }

  /** Sırası gelen kart var mı diye yeniden bakar (düğmeyle ya da kendiliğinden). */
  async function recheck(): Promise<void> {
    // Kendiliğinden yenilemede odak başka yerdeyse (ör. üst menüde) çalınmaz.
    const hadFocus = root?.contains(document.activeElement) ?? false;
    try {
      await refresh();
    } catch (error) {
      console.error(error);
      phase = 'error';
      return;
    }
    await tick();
    // Kart geldiyse "Yeniden kontrol et" düğmesi kalkmıştır.
    if (hadFocus) frontEl?.focus();
  }

  // Sırada kart yokken en yakın kartın vadesi beklenir: "Tekrar" denen kart bir dakika sonra
  // kendiliğinden gelir, ekran "hazır olacak" demeye devam etmez.
  $effect(() => {
    if (phase !== 'ready' || current || !nextUp) return;
    const wait = Math.min(Math.max(nextUp.dueAt - Date.now(), 0), AUTO_REFRESH_MAX_MS);
    const timer = setTimeout(() => void recheck(), wait + 250);
    // Uyuyan cihazda zamanlayıcı da uyur; sekmeye dönülünce beklemeden bakılır.
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') void recheck();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  });

  function intervalLabel(value: Grade): string {
    const dueAt = previews[value];
    return dueAt === undefined ? '' : formatInterval(dueAt - previewAt);
  }
</script>

<div class="review" bind:this={root}>
  {#if phase === 'loading'}
    <p class="muted">Kartlar yükleniyor…</p>
  {:else if phase === 'error'}
    <div class="notice" role="alert">
      <p>
        <strong>Tekrar kuyruğu açılamadı.</strong> Tarayıcın gizli modda olabilir ya da cihaz depolaması kapalı. Normal bir
        pencerede yeniden dene.
      </p>
    </div>
  {:else if queue.total === 0}
    <div class="empty">
      <h2>Henüz kart eklemedin</h2>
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
      <a class="eyebrow" href={currentContent.url}>{currentContent.concept}</a>
      <p class="front" tabindex="-1" bind:this={frontEl}>{currentContent.front}</p>

      {#if revealed}
        <hr />
        <p class="back" tabindex="-1" bind:this={backEl}>{currentContent.back}</p>
      {/if}
    </article>

    {#if !revealed}
      <p class="muted small">Cevabı önce aklından söyle, sonra kartı çevir.</p>
      <button type="button" class="button button--primary wide" onclick={reveal}>Cevabı göster</button>
    {:else}
      <p class="muted small">Ne kadar zorlandın?</p>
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
      <h2 tabindex="-1" bind:this={doneEl}>Şimdilik bu kadar</h2>
      <p class="muted">
        {#if reviewedThisSession > 0}Bu oturumda {reviewedThisSession} kart çalıştın.{/if}
        {#if nextUp}Sıradaki kart {formatDueIn(nextUp.dueAt - now)} hazır olacak.{/if}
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

  .empty {
    display: grid;
    gap: 0.9rem;
    justify-items: start;
  }

  .empty h2 {
    margin: 0;
  }
</style>
