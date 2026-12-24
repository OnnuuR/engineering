<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { listNumbers } from '@/lib/format';
  import { addAskAnswer, addCompletedChallenge, getProgress } from '@/lib/progress';
  import { evaluateConditions } from '@/lib/sim/conditions';
  import { simContext, unlock } from '@/lib/sim/store';
  import { symbolText } from '@/lib/symbols';
  import AnswerMark from './AnswerMark.svelte';
  import type { ChallengeConfig, StatusLine } from './types';

  /**
   * Hedefli görevler. Serbest keşif tek başına zayıf öğretir; her görev
   * simülasyonda ulaşılacak somut bir durum tanımlar. Koşul bir süre kesintisiz
   * sağlanınca görev tamamlanır (kaydırıcıyı hedefin üzerinden geçirmek yetmez).
   */
  interface Props {
    conceptId: string;
    challenges: ChallengeConfig[];
    /** Görevler yalnızca öğrenci simülasyonu kendisi oynatırken değerlendirilir. */
    active: boolean;
    /** Simülasyonun o anki durumunu öğrenci kendi kontrolleriyle mi üretti (hazır ayar değil)? */
    learnerDriven: boolean;
    /**
     * Gösteri az önce kendiliğinden bitti. Hiçbir görev tamamlanmamışsa çizimin yanındaki satır bir
     * kez, kısa bir süre görevlere işaret eder: liste telefonda çizimden ekranlarca aşağıdadır.
     */
    invite: boolean;
    /**
     * İşaret başladı. Laboratuvar `invite`'ı indirir: liste geniş ekran eşiğinde yeniden kurulunca
     * işaret baştan oynamaz.
     */
    oninvited?: () => void;
    /**
     * Çizimin yanında gösterilecek kısa satır değişti: o anki hedef, "tamamlandı" iletisi ya da
     * görevlere işaret. Görev listesi tezgâhın altındadır; kaydırıcıyı oynatan öğrenci onu göremez.
     */
    onstatus?: (line: StatusLine | undefined) => void;
    /**
     * Açık ipuçları (görev kimliği -> açık mı). Laboratuvar tutar: geniş ekranda liste tezgâhın
     * sağ sütunundadır, telefonda tezgâhın altında; pencere eşiği geçince liste yeniden kurulur ve
     * açık ipuçları kapanmasın. Tamamlanan görevler ve cevaplar zaten kayıttan okunur.
     */
    hintsOpen?: Record<string, boolean>;
  }

  let {
    conceptId,
    challenges,
    active,
    learnerDriven,
    invite,
    oninvited,
    onstatus,
    hintsOpen = $bindable({}),
  }: Props = $props();

  const DWELL_MS = 700;
  /** "Tamamlandı" iletisinin çizimin yanında kaldığı süre; sonra sıradaki hedef görünür. */
  const DONE_NOTICE_MS = 6000;
  // İçerikten gelen prop'lar adanın ömrü boyunca sabittir; ilk değeri yakalamak bilinçlidir.
  // svelte-ignore state_referenced_locally
  const stored = getProgress(conceptId);

  // Kayıt içerikle eşleşmeyebilir (görev ya da seçenek kimliği sonradan değişmiş olabilir).
  // Bilinmeyen kimlikler sayılmaz: yoksa sayaç "4 / 3" gösterir, tanınmayan bir cevap da
  // soruyu hiçbir seçenek işaretli olmadan kilitlerdi.
  const storedCompleted: string[] = [];
  const storedAsks: Record<string, string> = {};
  // svelte-ignore state_referenced_locally
  for (const challenge of challenges) {
    if (stored.challenges.includes(challenge.id)) {
      storedCompleted.push(challenge.id);
      // Önceki ziyarette tamamlanan görevlerin açtığı kartlar yine açık gelsin.
      if (challenge.unlocks) unlock(challenge.unlocks);
    }
    const answer = stored.asks[challenge.id];
    if (answer !== undefined && challenge.ask?.options.some((o) => o.id === answer)) storedAsks[challenge.id] = answer;
  }

  let completed = $state(storedCompleted);
  let asks = $state(storedAsks);
  let announcement = $state('');
  /** Az önce tamamlanan görevlerin sıra numaraları; süre dolunca boşalır. */
  let justDone = $state<number[]>([]);
  let justDoneTimer: ReturnType<typeof setTimeout> | undefined;
  /** Gösteriden sonra satır görevlere işaret ediyor; süre dolunca kullanım ipucu geri gelir. */
  let inviting = $state(false);
  let inviteTimer: ReturnType<typeof setTimeout> | undefined;
  let section = $state<HTMLElement>();
  /**
   * Hedef durumuna öğrencinin kendisi varmadığı görevler: durumu bir hazır ayar, karttaki düğme
   * ya da sıfırlama getirmiştir. Öğrenci hedeften çıkıp kendi kontrolleriyle dönene dek sayılmaz:
   * görev, hedefe öğrencinin kendi eliyle varmasını ister, bir düğmeye dokunmasını değil. Küme
   * yalnızca hazır gelen durumla dolar: hedefi elle kurup görevin sorusunu sonra cevaplayan
   * öğrenci engellenmez.
   */
  let given = $state.raw<ReadonlySet<string>>(new Set());

  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function isReady(challenge: ChallengeConfig): boolean {
    return !challenge.ask || asks[challenge.id] !== undefined;
  }

  function clearTimer(id: string): void {
    const timer = timers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(id);
    }
  }

  function complete(challenge: ChallengeConfig): void {
    timers.delete(challenge.id);
    if (completed.includes(challenge.id)) return;
    completed = [...completed, challenge.id];
    addCompletedChallenge(conceptId, challenge.id);
    if (challenge.unlocks) unlock(challenge.unlocks);
    announcement = `Görev tamamlandı: ${symbolText(challenge.goal)}`;
    justDone = [...justDone, challenges.indexOf(challenge) + 1].sort((a, b) => a - b);
    clearTimeout(justDoneTimer);
    justDoneTimer = setTimeout(() => (justDone = []), DONE_NOTICE_MS);
  }

  $effect(() => {
    if (!invite || untrack(() => completed.length) > 0) return;
    inviting = true;
    untrack(() => oninvited?.());
    inviteTimer = setTimeout(() => (inviting = false), DONE_NOTICE_MS);
  });

  /**
   * Görev satırının odağı taşıdığı yer (görev ya da sorusu); odak oradan ayrılınca boşalır.
   * Tarayıcı, dokunuşla ya da fareyle başlayan odağa çerçeve çizmez; öğrenci nereye geldiğini
   * görsün diye bu yer kendi çerçevesini alır.
   */
  let landed = $state<{ index: number; question: boolean } | null>(null);

  /**
   * Görevi listede gösterir ve odağı ona taşır; sorusu bekleyen görevde sorusuna. Sayfa sorusu
   * olsa da görevin başına kaydırılır: soru hedefi sorar, hedef ekranın dışında kalırsa öğrenci
   * neyi tahmin ettiğini göremez. Görev ekrana sığıyorsa bütünü görünür, sığmıyorsa başı görünür.
   * Kaydırma sayfanın kaydırma payına uyar (geniş ekranda yapışkan çubukların altında kalmaz).
   */
  function reveal(index: number, question: boolean): void {
    const item = section?.querySelectorAll<HTMLElement>(':scope > ol > li')[index];
    if (!item) return;
    const ask = (question && item.querySelector<HTMLElement>('.ask')) || null;
    item.scrollIntoView({ block: 'start' });
    (ask ?? item).focus({ preventScroll: true });
    landed = { index, question: ask !== null };
  }

  // Kısa satır öğrenci simülasyonu oynatırken görünür; o ana dek görünümün kendi kullanım ipucu
  // durur (gösteri bitince birkaç saniyelik işaret dışında). Kısa hali yazılmamış görev için satır
  // boş kalır (hedefin tamamı çizimin yanına sığmaz).
  // Görev şu an sayılamıyorsa satır hedefi değil engeli söyler: sorusu cevaplanmamıştır (önce
  // tahmin, sonra deneme) ya da hedef durum hazır gelmiştir. Hedefi yinelemek, ona varmış ama
  // hiçbir karşılık görmeyen öğrenciyi nedensiz bırakırdı; açıklama ekranlarca aşağıdaki listededir.
  // Satır her zaman bir görevi anar ve o göreve götürür.
  const statusLine = $derived.by((): (Omit<StatusLine, 'show'> & { index: number; question: boolean }) | undefined => {
    if (!active) {
      return inviting && completed.length === 0
        ? { text: `${challenges.length} görev seni bekliyor`, action: 'görevlere git', index: 0, question: false }
        : undefined;
    }
    if (justDone.length > 0) {
      return { text: `✓ Görev ${listNumbers(justDone)} tamamlandı`, action: 'göreve git', index: justDone[0]! - 1, question: false };
    }
    const index = challenges.findIndex((challenge) => !completed.includes(challenge.id));
    const challenge = challenges[index];
    if (!challenge) return undefined;
    const prefix = `Görev ${index + 1}/${challenges.length}: `;
    if (!isReady(challenge)) return { text: `${prefix}önce soruyu cevapla`, action: 'soruya git', index, question: true };
    const action = 'göreve git';
    if (given.has(challenge.id)) return { text: `${prefix}hedefe kendin ulaş`, action, index, question: false };
    return challenge.short ? { text: prefix + challenge.short, action, index, question: false } : undefined;
  });

  $effect(() => {
    const line = statusLine;
    onstatus?.(line && { text: line.text, action: line.action, show: () => reveal(line.index, line.question) });
  });

  $effect(() => {
    const context = $simContext;
    const own = learnerDriven;
    // Küme bu etkinin içinde hem okunur hem yazılır; izlenseydi etki kendini yeniden tetiklerdi.
    const held = untrack(() => given);
    const next = new Set(held);
    for (const challenge of challenges) {
      const met = evaluateConditions(challenge.conditions, context);
      if (!met || completed.includes(challenge.id)) next.delete(challenge.id);
      else if (!own) next.add(challenge.id);
      const eligible = active && !next.has(challenge.id) && !completed.includes(challenge.id) && isReady(challenge);
      if (eligible && met) {
        if (!timers.has(challenge.id)) {
          timers.set(
            challenge.id,
            setTimeout(() => complete(challenge), DWELL_MS),
          );
        }
      } else {
        clearTimer(challenge.id);
      }
    }
    if (next.size !== held.size || [...next].some((id) => !held.has(id))) given = next;
  });

  onDestroy(() => {
    for (const id of [...timers.keys()]) clearTimer(id);
    clearTimeout(justDoneTimer);
    clearTimeout(inviteTimer);
  });

  function answerAsk(challenge: ChallengeConfig, optionId: string): void {
    if (asks[challenge.id] !== undefined) return;
    asks = { ...asks, [challenge.id]: optionId };
    addAskAnswer(conceptId, challenge.id, optionId);
  }
</script>

<!-- Görev sorusunun hükmü ve açıklaması: cevap verilince sorunun altında, görev tamamlanınca onun yerinde. -->
{#snippet verdictOf(ask: NonNullable<ChallengeConfig['ask']>, answer: string)}
  <strong>{answer === ask.correct ? 'Doğru.' : 'Yanlış.'}</strong>
  {@render symbols(ask.explanation)}
{/snippet}

<section class="challenges" aria-labelledby="gorevler-baslik" bind:this={section}>
  <header>
    <h3 id="gorevler-baslik">Görevler</h3>
    <span class="tag" class:tag--ok={completed.length === challenges.length}>
      {completed.length} / {challenges.length}
    </span>
  </header>

  <ol>
    {#each challenges as challenge, index (challenge.id)}
      {@const done = completed.includes(challenge.id)}
      {@const answer = asks[challenge.id]}
      <!-- `tabindex="-1"`: çizimin yanındaki görev satırı odağı buraya (ya da sorusuna) taşır. -->
      <li
        class:done
        class:landed={landed?.index === index && !landed.question}
        tabindex="-1"
        onfocusout={() => (landed = null)}
      >
        <span class="state" aria-hidden="true">{done ? '✓' : index + 1}</span>
        <div class="body">
          <p class="goal">
            {@render symbols(challenge.goal)}
            {#if done}<span class="sr-only">(tamamlandı)</span>{/if}
          </p>

          {#if challenge.ask && !done}
            {@const ask = challenge.ask}
            <div class="ask" class:landed={landed?.index === index && landed.question} tabindex="-1">
              <p class="small">{@render symbols(ask.prompt)}</p>
              <div class="ask-options">
                {#each ask.options as option (option.id)}
                  <!-- `disabled` değil `aria-disabled`: odak cevaplanan düğmede kalır (bkz. PredictGate). -->
                  <button
                    type="button"
                    class="chip"
                    class:correct={answer !== undefined && option.id === ask.correct}
                    class:wrong={answer === option.id && option.id !== ask.correct}
                    aria-pressed={answer === option.id}
                    aria-disabled={answer !== undefined}
                    onclick={() => answerAsk(challenge, option.id)}
                  >
                    {@render symbols(option.label)}
                    {#if answer !== undefined && option.id === ask.correct}
                      <AnswerMark correct />
                    {:else if answer === option.id}
                      <AnswerMark correct={false} />
                    {/if}
                  </button>
                {/each}
              </div>
              <!-- Canlı bölge baştan DOM'dadır: içeriğiyle birlikte eklenen bölgeyi ekran okuyucular atlayabilir. -->
              <div class="ask-feedback" aria-live="polite">
                {#if answer !== undefined}
                  <p class="small">
                    {@render verdictOf(ask, answer)} Şimdi simülasyonda dene.
                  </p>
                {/if}
              </div>
            </div>
          {/if}

          {#if !done && given.has(challenge.id)}
            <p class="given small">Bu durum hazır ayarla geldi. Sayılması için değeri değiştir, sonra hedefe kendin ulaş.</p>
          {/if}

          {#if done}
            <!-- Sorunun sonucu görevle birlikte kaybolmaz: hedef önceden kurulmuşsa görev, cevaptan
                 bir saniye geçmeden tamamlanır ve öğrenci cevabının neden yanlış olduğunu okuyamazdı. -->
            {#if challenge.ask && answer !== undefined}
              {@const ask = challenge.ask}
              <p class="ask-result small">
                Tahminin: {@render symbols(ask.options.find((option) => option.id === answer)?.label ?? '')}.
                {@render verdictOf(ask, answer)}
              </p>
            {/if}
            <p class="success small">{@render symbols(challenge.success)}</p>
            {#if challenge.unlocks}
              <!-- Görevin açtığı gerçek dünya kartı derinleş katmanındaki kapalı kapıdadır; bağlantı kapıyı açar. -->
              <a class="unlocked-link small" href="#uygulama-{challenge.unlocks}">Gerçek dünyada gör</a>
            {/if}
          {:else if isReady(challenge)}
            <button
              type="button"
              class="hint-toggle"
              aria-expanded={hintsOpen[challenge.id] === true}
              onclick={() => (hintsOpen = { ...hintsOpen, [challenge.id]: !hintsOpen[challenge.id] })}
            >
              {hintsOpen[challenge.id] ? 'İpucunu gizle' : 'İpucu'}
            </button>
            {#if hintsOpen[challenge.id]}
              <p class="hint small muted">{@render symbols(challenge.hint)}</p>
            {/if}
          {/if}
        </div>
      </li>
    {/each}
  </ol>

  <p class="sr-only" role="status">{announcement}</p>
</section>

<style>
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.75rem;
  }

  h3 {
    margin: 0;
  }

  ol {
    display: grid;
    /* `minmax(0, …)`: görev kutusu en uzun sözcüğü kadar genişlemez; büyütülmüş yazıda sözcük içinden bölünür. */
    grid-template-columns: minmax(0, 1fr);
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    /* Sorgu kabı: dar görev kutusunda soru, numaranın altına da yayılır (aşağıda). */
    container: task / inline-size;
    display: flex;
    gap: 0.8rem;
    margin: 0;
    padding: 0.85rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  /* Büyütülmüş yazıda kutunun yan payı seçeneklere kalır: uzun sözcük ("ağırlığının") bölünmez. Eşik: global.css, `body`. */
  @container page (max-width: 16em) {
    li {
      padding-inline: 0.25rem;
    }
  }

  /* Görev satırının götürdüğü yer, odak oradayken (dokunuşla gelindiyse de) çerçevelenir. */
  .landed:focus {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }

  li.done {
    border-color: color-mix(in srgb, var(--ok) 55%, transparent);
    background: color-mix(in srgb, var(--ok) 7%, var(--surface-2));
  }

  .state {
    flex: none;
    display: grid;
    place-items: center;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: 50%;
    background: var(--surface);
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 800;
  }

  .done .state {
    background: var(--ok);
    color: var(--accent-ink);
  }

  .body {
    flex: 1;
    min-width: 0;
  }

  p {
    margin: 0;
  }

  .goal {
    font-weight: 650;
  }

  .ask {
    margin-top: 0.6rem;
  }

  /* Aralıklar ızgara boşluğuyla değil kenar boşluğuyla verilir: boş canlı bölge yer tutmamalı. */
  .ask-options {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.5rem;
  }

  .ask-feedback p,
  .ask-result {
    margin-top: 0.5rem;
  }

  .chip {
    /* Esnek kutunun çocuğu en uzun sözcüğünden dar olamaz; cümle uzunluğundaki seçenek iki kat
       yazıda ("ağırlığının") sütunu, onunla birlikte sayfayı yana taşırır. `min-width: 0` sayfayı
       korur; sözcüğün bölünmemesi için seçeneklere yer aşağıdaki kuralla açılır. */
    min-width: 0;
    min-height: 2.75rem;
    padding: 0.3rem 0.85rem;
    border: 1.5px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    font-size: 0.92rem;
    font-weight: 600;
    cursor: pointer;
  }

  /*
   * Büyütülmüş yazıda görev kutusunun metin sütunu, numara dairesi ve aralığıyla birlikte, en uzun
   * seçenek sözcüğünden ("katına", "ağırlığının") dar kalıyordu: seçenekler sözcük içinden üç dört
   * satıra bölünüyordu. Kutu dar olunca metin numaranın altından başlar ve kutunun bütün genişliğini
   * kullanır; seçenekler tam genişlikte alt alta dizilir, iç payları küçülür. Eşik `em` iledir:
   * varsayılan yazıda en dar telefonda (320 px) da kutu eşikten geniştir ve görünüm değişmez.
   */
  @container task (max-width: 12em) {
    .body {
      margin-inline-start: calc(-1.75rem - 0.8rem);
      padding-top: calc(1.75rem + 0.5rem);
    }

    /* Birkaç satıra inen düğmenin yuvarlak uçları yazının köşesini kesmesin. */
    .chip {
      flex: 1 1 100%;
      padding-inline: 0.6rem;
      border-radius: var(--radius-sm);
    }
  }

  .chip:hover:not([aria-disabled='true']) {
    border-color: var(--accent);
  }

  .chip[aria-disabled='true'] {
    cursor: default;
    opacity: 0.6;
  }

  .chip.correct {
    border-color: var(--ok);
    opacity: 1;
  }

  .chip.wrong {
    border-color: var(--bad);
    opacity: 1;
  }

  .success {
    margin-top: 0.4rem;
  }

  .unlocked-link {
    display: inline-flex;
    align-items: center;
    min-height: 2.75rem;
    font-weight: 600;
  }

  .hint-toggle {
    margin-top: 0.4rem;
    padding: 0.35rem 0;
    min-width: 2.75rem;
    min-height: 2.75rem;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 0.9rem;
    font-weight: 600;
    text-align: start;
    text-decoration: underline;
    text-underline-offset: 0.2em;
    cursor: pointer;
  }

  .hint {
    margin-top: 0.2rem;
  }

  .given {
    margin-top: 0.4rem;
    color: var(--warn);
  }
</style>
