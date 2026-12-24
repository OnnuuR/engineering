<script lang="ts" module>
  import { afterPageSim } from '@/lib/sim/page-sim';
  import Quiz from './Quiz.svelte';

  /** Ada, sayfanın simülasyon tanımı inmeden kurulmaz (canlı maddeler onu ilk çizimde ister). */
  export const then = afterPageSim(() => Quiz);
</script>

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { releaseHoldAfterFrames } from '@/lib/layout/hold';
  import { joinValue, matchesExpected } from '@/lib/format';
  import { getProgress, updateProgress } from '@/lib/progress';
  import { formatById, formatQuantity, liveTokens, tokenize } from '@/lib/sim/display';
  import { loadedSim } from '@/lib/sim/page-sim';
  import { initSim, simDemoPending, simGateOpen, simQuantities } from '@/lib/sim/store';
  import type { SimParams } from '@/lib/sim/types';
  import AnswerMark from './AnswerMark.svelte';
  import type { QuizItemView, SimViewOptions } from './types';

  /**
   * Geri çağırma (retrieval) ve tekrar kuyruğuna kayıt. Kalıcı öğrenmeyi izlemek
   * değil hatırlamaya çalışmak üretir; quiz bu yüzden sayfanın sonu değil,
   * öğrenmenin kendisidir. Her madde tek tek kontrol edilir ve açıklaması hemen gelir.
   */
  interface Props {
    conceptId: string;
    items: QuizItemView[];
    /** Tekrar kuyruğuna eklenecek kartların anahtarları */
    cardKeys: string[];
    selfExplainPrompt: string;
    /** Canlı (simülasyon durumuna bağlı) maddeler için */
    simKey?: string;
    simDefaults?: SimParams;
    /** Öğrenci simülasyonu görene dek sayfa metninin gösterdiği örnek durum */
    simShown?: SimParams;
    /** Sayfanın çizim seçenekleri: simülasyonu hangi ada önce başlatırsa başlatsın aralıklar aynı olsun */
    simView?: SimViewOptions;
  }

  let { conceptId, items, cardKeys, selfExplainPrompt, simKey, simDefaults, simShown, simView }: Props = $props();

  type Verdict = 'correct' | 'wrong';
  interface Answer {
    raw: string;
    verdict?: Verdict;
    invalid: boolean;
    /** Sayısal maddede kontrol anındaki doğru değer */
    expected?: number;
    /** Cevap anında sorudaki canlı değerlerin metni (büyüklük kimliği -> metin) */
    frozen?: Record<string, string>;
  }

  const uid = $props.id();
  // İçerikten gelen prop'lar adanın ömrü boyunca sabittir; ilk değeri yakalamak bilinçlidir.
  // svelte-ignore state_referenced_locally
  const sim = simKey ? initSim(loadedSim(simKey), simDefaults, simView) : null;

  // svelte-ignore state_referenced_locally
  let answers = $state<Record<string, Answer>>(
    Object.fromEntries(items.map((item) => [item.id, { raw: '', invalid: false }])),
  );
  // svelte-ignore state_referenced_locally
  const stored = getProgress(conceptId);
  let selfExplain = $state(stored.selfExplain ?? '');
  /** Önceki ziyarette bitirilen quizin sonucu. Cevaplar saklanmaz: yeniden hatırlamak işin kendisidir. */
  const lastQuiz = stored.quiz;
  /** Kavramın kartlarından tekrar kuyruğunda olmayanların sayısı; `null`: henüz sorulmadı. */
  let missing = $state<number | null>(null);
  /**
   * Kayıt neden olmadı? `load`: kayıt kodu inmedi (bağlantı yok ya da site güncellendi ve bu
   * sekmenin istediği dosya artık yayında değil); `storage`: cihaz deposu yazmadı. Çareleri
   * farklıdır; ilkinde gizli pencereyi suçlamak öğrenciyi yanlış yere gönderir.
   */
  let enrollError = $state<'load' | 'storage' | null>(null);
  /** Bu ziyarette eklenen kart sayısı: ilk tekrarın ne zaman olduğu yalnızca yeni eklenene söylenir. */
  let enrolledNow = $state(0);
  let enrolling = $state(false);

  let root = $state<HTMLElement>();
  let reviewLink = $state<HTMLAnchorElement>();
  /** Quiz ekrana yaklaştı mı? Ada sayfa açılır açılmaz canlanır; bu ise öğrencinin buraya indiğini söyler. */
  let near = $state(false);

  const answered = $derived(items.filter((item) => answers[item.id]?.verdict !== undefined).length);
  const correct = $derived(items.filter((item) => answers[item.id]?.verdict === 'correct').length);
  const finished = $derived(answered === items.length);
  /** Kendi cümlen ve kart kaydı: quiz bitince, daha önce bitirildiyse baştan görünür. */
  const showAfter = $derived(finished || lastQuiz !== undefined);

  // Canlı madde, sayfa metniyle aynı kuralı izler: tahmin kapısı kapalıyken ya da gösteri henüz
  // oynamamışken simülasyon açılış durumundadır (düz boru) ve öğrenci onu görmemiştir. Madde o
  // durumu okusaydı, iki bölüm yukarıdaki çözümlü örnek 2,50 derken "A₁/A₂ = 1,00" diye sorar,
  // cevap olarak da 1'i kabul ederdi. O ana dek metnin gösterdiği örnek durum okunur.
  // svelte-ignore state_referenced_locally
  const shownQuantities = sim && simShown ? sim.solve(simShown) : null;
  const quantities = $derived(shownQuantities && (!$simGateOpen || $simDemoPending) ? shownQuantities : $simQuantities);

  function liveText(id: string): string {
    return sim ? formatById(sim, quantities, id) : '—';
  }

  function expectedOf(item: Extract<QuizItemView, { type: 'numeric' }>): number | null {
    if ('value' in item.answer) return item.answer.value;
    const value = quantities[item.answer.live];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  function settle(): void {
    if (!finished) return;
    updateProgress(conceptId, { quiz: { correct, total: items.length, at: new Date().toISOString() } });
  }

  /**
   * Hükmü yazar ve sorudaki canlı değerleri o anki halleriyle dondurur. Hüküm ve "doğru
   * cevap" cevap anına aittir; soru simülasyonu izlemeyi sürdürseydi, öğrenci kaydırıcıyı
   * oynatıp geri döndüğünde başka bir soruya verilmiş cevaba bakıyor olurdu.
   */
  function grade(item: QuizItemView, answer: Answer, verdict: Verdict): void {
    if (sim) {
      const shown = quantities;
      answer.frozen = Object.fromEntries(liveTokens(item.prompt).map((id) => [id, formatById(sim, shown, id)]));
    }
    answer.verdict = verdict;
    settle();
  }

  function chooseOption(item: Extract<QuizItemView, { type: 'choice' }>, optionId: string): void {
    const answer = answers[item.id];
    if (!answer || answer.verdict) return;
    answer.raw = optionId;
    grade(item, answer, optionId === item.correct ? 'correct' : 'wrong');
  }

  function checkNumeric(event: SubmitEvent, item: Extract<QuizItemView, { type: 'numeric' }>): void {
    event.preventDefault();
    const answer = answers[item.id];
    if (!answer || answer.verdict) return;
    const expected = expectedOf(item);
    const right = expected === null ? null : matchesExpected(answer.raw, expected, item.tolerance);
    if (expected === null || right === null) {
      answer.invalid = true;
      return;
    }
    answer.invalid = false;
    answer.expected = expected;
    grade(item, answer, right ? 'correct' : 'wrong');
  }

  function expectedText(item: Extract<QuizItemView, { type: 'numeric' }>, answer: Answer): string {
    if (answer.expected === undefined) return '';
    const meta = 'live' in item.answer ? sim?.quantities[item.answer.live] : undefined;
    // Canlı cevap büyüklüğün kendi biçimiyle yazılır. Kendi birimi olan büyüklüğe (kPa, m/s)
    // maddenin birimi ikinci kez eklenmez; birimsiz orana eklenir ("25,0 kat").
    const text = meta
      ? formatQuantity(meta, answer.expected)
      : String(Number(answer.expected.toFixed(3))).replace('.', ',');
    const ownUnit = meta !== undefined && (meta.kind !== 'number' || meta.unit !== undefined);
    return joinValue({ value: text, unit: ownUnit ? '' : (item.unit ?? '') });
  }

  /**
   * Hükmün ardındaki açıklama; yanlış sayısal cevapta doğru değerle başlar. Tek metindir: araya `{#if}` girseydi hükümle
   * açıklamanın arasındaki boşluk ekran okuyucuya ulaşmaz, "Doğru.Kütle" okunurdu (symbols.svelte.ts).
   */
  function explanationOf(item: QuizItemView, answer: Answer): string {
    if (item.type !== 'numeric' || answer.verdict !== 'wrong') return item.explanation;
    return `Doğru cevap: ${expectedText(item, answer)}. ${item.explanation}`;
  }

  /** Sayısal alanın açıklaması: birim (varsa) ve geri bildirim. Ekran okuyucu ikisini de alanla birlikte okur. */
  function describedBy(item: Extract<QuizItemView, { type: 'numeric' }>): string {
    const feedback = `${uid}-${item.id}-fb`;
    return item.unit ? `${uid}-${item.id}-unit ${feedback}` : feedback;
  }

  /**
   * Her değişiklikte yazılır. Yalnızca odaktan çıkınca yazılsaydı, alan odaktayken sayfa
   * yenilenir ya da sekme kapanırsa cümle kaybolurdu.
   */
  function saveSelfExplain(text: string): void {
    selfExplain = text;
    updateProgress(conceptId, { selfExplain: text.trim() || undefined });
  }

  // Quiz yerleşti: sayfadaki yuvası bırakılır (`releaseHold`); o ana dek ayrılan yükseklikte durur.
  onMount(() => releaseHoldAfterFrames(root));

  $effect(() => {
    if (!root || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) near = true;
      },
      { rootMargin: '50%' },
    );
    observer.observe(root);
    return () => observer.disconnect();
  });

  // Dexie ve IndexedDB yalnızca gerektiğinde yüklenir: kart kaydı görünür olacaksa ve öğrenci
  // quize inmişse. Sayfaya girip quize hiç inmeyen ziyaretçi sayfanın en büyük betiğini indirmez.
  let checking = false;
  $effect(() => {
    if (!showAfter || !near || missing !== null || checking) return;
    checking = true;
    import('@/lib/srs/db')
      .then(({ countMissing }) => countMissing(conceptId, cardKeys))
      .then(
        (count) => (missing = count),
        // Depolama açılamıyorsa düğme yine de açılır; asıl hata eklerken gösterilir.
        () => (missing = cardKeys.length),
      );
  });

  async function enroll(): Promise<void> {
    if (enrolling || missing === null) return;
    enrolling = true;
    enrollError = null;
    try {
      const db = await import('@/lib/srs/db').catch(() => null);
      if (!db) {
        enrollError = 'load';
        return;
      }
      enrolledNow = await db.enrollCards(conceptId, cardKeys, Date.now());
      missing = 0;
      void db.requestPersistence();
      // Düğme yerini onay metnine bırakır ve odak <body>'ye düşer; sıradaki adıma, Tekrar
      // bağlantısına taşınır. Öğrenci bu arada başka bir yere geçtiyse odağı çalınmaz.
      await tick();
      if (document.activeElement === document.body) reviewLink?.focus();
    } catch {
      enrollError = 'storage';
    } finally {
      enrolling = false;
    }
  }
</script>

<div class="quiz" bind:this={root}>
  <ol class="items">
    {#each items as item, index (item.id)}
      {@const answer = answers[item.id]}
      {#if answer}
        {@const graded = answer.verdict !== undefined}
        <li class:correct={answer.verdict === 'correct'} class:wrong={answer.verdict === 'wrong'}>
          <p class="prompt" id="{uid}-{item.id}-prompt">
            <span class="no" aria-hidden="true">{index + 1}</span>
            <span>
              {#each tokenize(item.prompt) as part}
                {#if 'live' in part}
                  <!-- Dondurulan değer artık simülasyonu izlemez; canlı değer görünümünü de taşımaz. -->
                  <span class:live={!answer.frozen}>{answer.frozen?.[part.live] ?? liveText(part.live)}</span>
                {:else}{@render symbols(part.text)}{/if}
              {/each}
            </span>
          </p>

          {#if item.type === 'choice'}
            <div class="options" role="group" aria-labelledby="{uid}-{item.id}-prompt">
              {#each item.options as option (option.id)}
                {@const chosen = answer.raw === option.id}
                {@const isCorrect = graded && option.id === item.correct}
                {@const isWrong = chosen && answer.verdict === 'wrong'}
                <!-- `disabled` değil `aria-disabled`: odak cevaplanan düğmede kalır (bkz. PredictGate).
                     Cevaplanmış maddede tıklamayı `chooseOption` yok sayar. -->
                <button
                  type="button"
                  class="option"
                  class:is-correct={isCorrect}
                  class:is-wrong={isWrong}
                  aria-pressed={chosen}
                  aria-disabled={graded}
                  onclick={() => chooseOption(item, option.id)}
                >
                  <span>{@render symbols(option.label)}</span>
                  {#if isCorrect}
                    <AnswerMark correct />
                  {:else if isWrong}
                    <AnswerMark correct={false} />
                  {/if}
                </button>
              {/each}
            </div>
          {:else}
            <form class="numeric" onsubmit={(event) => checkNumeric(event, item)} novalidate>
              <div class="input" class:bad={answer.invalid}>
                <!-- Cevaplanınca alan `disabled` değil `readonly`, düğme `aria-disabled` olur: kapanan
                     kontrol odağı <body>'ye düşürürdü. İkinci gönderimi `checkNumeric` yok sayar. -->
                <input
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  enterkeyhint="done"
                  aria-labelledby="{uid}-{item.id}-prompt"
                  aria-describedby={describedBy(item)}
                  aria-invalid={answer.invalid}
                  bind:value={answer.raw}
                  readonly={graded}
                />
                {#if item.unit}<span class="unit" id="{uid}-{item.id}-unit">{item.unit}</span>{/if}
              </div>
              <button type="submit" class="button" disabled={answer.raw.trim() === ''} aria-disabled={graded}>
                Kontrol et
              </button>
            </form>
          {/if}

          <div class="feedback" id="{uid}-{item.id}-fb" aria-live="polite">
            {#if answer.invalid}
              <p class="small bad-text">Bir sayı yaz (ör. 12,5).</p>
            {:else if answer.verdict}
              <p>
                <strong class={answer.verdict === 'correct' ? 'ok-text' : 'bad-text'}>
                  {answer.verdict === 'correct' ? 'Doğru.' : 'Yanlış.'}
                </strong>
                {@render symbols(explanationOf(item, answer))}
              </p>
              {#if answer.verdict === 'wrong' && item.misconceptionId && item.misconceptionTitle}
                <!-- Yanılgının kartına gider; kart derinleş katmanındaki kapalı kapıdadır, bağlantı kapıyı açar. -->
                <p class="small">
                  <a class="tag tag--warn misconception-link" href="#yanilgi-{item.misconceptionId}">
                    {@render symbols(`Yaygın yanılgı: ${item.misconceptionTitle}`)}
                  </a>
                </p>
              {/if}
            {/if}
          </div>
        </li>
      {/if}
    {/each}
  </ol>

  <div class="result" aria-live="polite">
    {#if finished}
      <h3>{correct} / {items.length} doğru</h3>
      <p class="muted">
        {#if correct === items.length}
          Hepsi doğru. Asıl sınav bundan sonra: bugün bildiğini yarın da hatırlayacak mısın?
        {:else}
          Yanlışlar şimdi öğrendiklerin. Kalıcı olması için yarın ve sonraki günlerde yeniden hatırlaman gerekiyor.
        {/if}
      </p>
    {:else}
      <p class="muted small">
        {answered} / {items.length} soru cevaplandı.
        <!-- Ayrı düğüm: sayaç her cevapta canlı bölgede okunur, değişmeyen bu cümle yinelenmez. -->
        {#if lastQuiz}<span class="last">Son denemen: <span class="score">{lastQuiz.correct} / {lastQuiz.total}</span> doğru.</span>{/if}
      </p>
    {/if}
  </div>

  {#if showAfter}
    <div class="after">
      <label for="{uid}-explain">{@render symbols(selfExplainPrompt)}</label>
      <textarea
        id="{uid}-explain"
        rows="2"
        maxlength="400"
        placeholder="Kendi cümlen. Yalnızca bu cihazda saklanır."
        bind:value={() => selfExplain, saveSelfExplain}
      ></textarea>

      <!-- role="status": "Kartlar tekrar kuyruğunda" onayı ve kayıt hatası ekran okuyucuya da söylenir. -->
      <div class="enroll" role="status">
        {#if missing === 0}
          <p>
            <strong class="ok-text">Kartlar tekrar kuyruğunda.</strong>
            <!-- Süre `FIRST_REVIEW_DELAY_MS` ile aynıdır; zamanlayıcı buraya alınmaz, sayfaya FSRS'i indirirdi. -->
            {#if enrolledNow === cardKeys.length}
              İlk tekrar yaklaşık 20 saat sonra.
            {:else if enrolledNow > 0}
              Yeni kartların ilk tekrarı yaklaşık 20 saat sonra.
            {/if}
            Zamanı gelince <a href="/tekrar/" bind:this={reviewLink}>Tekrar</a> sayfasında karşına çıkacaklar.
          </p>
        {:else}
          <!-- Kavrama sonradan kart eklendiyse eski kayıt sahibine yalnızca yeni kartlar önerilir. -->
          {@const partial = missing !== null && missing < cardKeys.length}
          <p>
            {#if partial}
              Bu kavrama {missing} yeni kart eklendi; onlar henüz tekrar kuyruğunda değil.
            {:else}
              Bu kavramın {cardKeys.length} kartını tekrar kuyruğuna ekle. Kartlar, sen tam unutmak üzereyken yeniden
              sorulur.
            {/if}
          </p>
          <!-- Eklerken `aria-disabled`: `disabled` odağı düşürür, kayıt başarısız olursa öğrenci düğmeyi arardı. -->
          <button
            type="button"
            class="button button--primary"
            disabled={missing === null}
            aria-disabled={enrolling}
            onclick={enroll}
          >
            {partial ? 'Yeni kartları ekle' : 'Tekrar kuyruğuna ekle'}
          </button>
          {#if enrollError === 'load'}
            <!-- "Yeniden dene" denmez: kimi tarayıcı başarısız olan dinamik import'u sayfa kapanana dek
                 hatırlar, düğmeye yeniden basmak orada hiçbir şey indirmez. Yenilemek her tarayıcıda
                 çalışır; quiz sonucu saklı olduğu için bu bölüm yenilenen sayfada yine açıktır. -->
            <p class="small bad-text">
              Kart kaydı yüklenemedi. Bağlantını kontrol edip sayfayı yenile; quiz sonucun saklı kalır.
            </p>
          {:else if enrollError === 'storage'}
            <p class="small bad-text">Kartlar kaydedilemedi. Tarayıcın gizli modda olabilir ya da depolama dolu.</p>
          {/if}
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .quiz {
    display: grid;
    /* `minmax(0, …)`: tek sütun, içeriğinin en dar hâli kadar genişlemez; büyütülmüş yazıda sayfa yana taşmaz. */
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
  }

  .items {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .items > li {
    margin: 0;
    padding: 1.1rem 1.2rem;
    border: 1px solid var(--border);
    border-left-width: 4px;
    border-radius: var(--radius);
    background: var(--surface);
  }

  li.correct {
    border-left-color: var(--ok);
  }

  li.wrong {
    border-left-color: var(--bad);
  }

  .prompt {
    display: flex;
    gap: 0.75rem;
    margin: 0 0 0.9rem;
    font-weight: 600;
    line-height: 1.5;
  }

  /* Esnek kutunun çocuğu en uzun sözcüğünden dar olamaz; `min-width: 0` ile sözcük içinden bölünebilir. */
  .prompt > span:last-child,
  .option > span:first-child {
    min-width: 0;
  }

  .no {
    flex: none;
    display: grid;
    place-items: center;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 800;
  }

  .options {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.5rem;
  }

  .option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-height: 3rem;
    padding: 0.65rem 1rem;
    border: 2px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    text-align: left;
    line-height: 1.4;
    cursor: pointer;
  }

  .option:hover:not([aria-disabled='true']) {
    border-color: var(--accent);
  }

  .option[aria-disabled='true'] {
    cursor: default;
    opacity: 0.6;
  }

  .option.is-correct {
    border-color: var(--ok);
    opacity: 1;
  }

  .option.is-wrong {
    border-color: var(--bad);
    opacity: 1;
  }

  /*
   * Büyütülmüş yazıda seçeneğin bir sözcüğü ("Sıkıştırılamaz", "19,62 kPa'dan") neredeyse sütun
   * kadar geniştir. Kartın ve seçeneğin yan payları küçülür ki sözcük bölünmeden sığsın; kartın sol
   * şeridi (doğru, yanlış) yerinde kalır. Eşik: global.css, `body`.
   */
  @container page (max-width: 16em) {
    .items > li,
    .option {
      padding-inline: 0.25rem;
    }

    /* Cevaplanınca çıkan işaret (✓, ✗) yazının yanından yer çalmaz, son satırın altına iner. */
    .option {
      flex-wrap: wrap;
    }
  }

  .numeric {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .input {
    display: flex;
    align-items: center;
    flex: 1 1 10rem;
    /* Metin girdisinin doğal genişliği (yaklaşık 20 karakter) kutunun alt sınırı olmasın:
       büyütülmüş yazıda 16rem telefon sütunundan geniştir ve kartı sayfanın dışına iterdi. */
    min-width: 0;
    max-width: 16rem;
    /* Girdi alanını zeminden ayıran tek şey kenarlığıdır; --border ile kontrast 1,5:1'de kalır.
       Belirteç tanımlı değilse bildirim geçersiz sayılıp kenarlık tümden kaybolmasın diye yedek var. */
    border: 2px solid var(--field-border, var(--muted));
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  /* Odak, öteki denetimlerle aynı çerçeveyi alır; yalnızca kenarlık rengi değişseydi fark 2,2:1'de kalırdı.
     Çerçeve görünen kutudadır (sarmalayıcı); içteki girdinin kendi çerçevesi bu yüzden kapalıdır. */
  .input:focus-within {
    border-color: var(--accent);
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }

  .input.bad {
    border-color: var(--bad);
  }

  input {
    flex: 1;
    min-width: 0;
    min-height: 2.75rem;
    padding: 0 0.75rem;
    border: 0;
    background: transparent;
    font-variant-numeric: tabular-nums;
    outline: none;
  }

  input[readonly] {
    cursor: default;
  }

  .unit {
    padding-right: 0.75rem;
    color: var(--muted);
    font-size: 0.9rem;
  }

  /* `aria-disabled` düğme tarayıcıdan kapalı görünüm almaz; genel `.button:disabled` kuralı da ona uymaz. */
  .button[aria-disabled='true'] {
    opacity: 0.5;
    pointer-events: none;
  }

  .feedback p {
    margin: 0.8rem 0 0;
  }

  /* Yanılgı başlığı serbest uzunluktadır: tek satıra zorlanırsa kartı ve sayfayı yana taşırır. */
  .feedback .tag {
    border-radius: var(--radius-sm);
    white-space: normal;
  }

  /* Bağlantı olduğu belli olsun: altı çizilir; dokunma hedefi en az 24 px yüksektir. */
  .misconception-link {
    min-height: 1.5rem;
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }

  .ok-text {
    color: var(--ok);
  }

  .bad-text {
    color: var(--bad);
  }

  .result h3 {
    margin: 0 0 0.25rem;
    font-size: 1.5rem;
  }

  .result p {
    margin: 0;
  }

  /* Cümle bütün olarak alt satıra geçer; satıra sığmayacak kadar genişse (büyük yazı) kendi içinde
     sarılır. "6 / 6" ise ortasından bölünmez. */
  .last {
    display: inline-block;
    max-width: 100%;
  }

  .last .score {
    white-space: nowrap;
  }

  .after {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.6rem;
    padding: 1.1rem 1.2rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .after label {
    font-weight: 650;
  }

  textarea {
    width: 100%;
    padding: 0.65rem 0.8rem;
    border: 2px solid var(--field-border, var(--muted));
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    resize: vertical;
  }

  /* Yer tutucu bilgi taşıyor ("yalnızca bu cihazda saklanır"); tarayıcının soluk grisi okunmuyor. */
  textarea::placeholder {
    color: var(--muted);
    opacity: 1;
  }

  textarea:focus {
    border-color: var(--accent);
  }

  .enroll {
    margin-top: 0.5rem;
    padding-top: 1rem;
    border-top: 1px solid var(--border);
  }

  .enroll p {
    margin: 0 0 0.75rem;
  }

  .enroll p:last-child {
    margin-bottom: 0;
  }
</style>
