<script lang="ts">
  import { onMount } from 'svelte';
  import { isWithinTolerance, parseUserNumber } from '@/lib/format';
  import { getProgress, updateProgress } from '@/lib/progress';
  import { formatById } from '@/lib/sim/display';
  import { initSim, simQuantities } from '@/lib/sim/store';
  import type { SimParams } from '@/lib/sim/types';
  import type { QuizItemView } from './types';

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
  }

  let { conceptId, items, cardKeys, selfExplainPrompt, simKey, simDefaults }: Props = $props();

  type Verdict = 'correct' | 'wrong';
  interface Answer {
    raw: string;
    verdict?: Verdict;
    invalid: boolean;
    /** Sayısal maddede kontrol anındaki doğru değer */
    expected?: number;
  }

  const uid = $props.id();
  // İçerikten gelen prop'lar adanın ömrü boyunca sabittir; ilk değeri yakalamak bilinçlidir.
  // svelte-ignore state_referenced_locally
  const sim = simKey ? initSim(simKey, simDefaults) : null;
  const TOKEN = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/g;

  // svelte-ignore state_referenced_locally
  let answers = $state<Record<string, Answer>>(
    Object.fromEntries(items.map((item) => [item.id, { raw: '', invalid: false }])),
  );
  // svelte-ignore state_referenced_locally
  let selfExplain = $state(getProgress(conceptId).selfExplain ?? '');
  let enrolled = $state<'unknown' | 'no' | 'yes'>('unknown');
  let enrollError = $state(false);
  let enrolling = $state(false);

  const answered = $derived(items.filter((item) => answers[item.id]?.verdict !== undefined).length);
  const correct = $derived(items.filter((item) => answers[item.id]?.verdict === 'correct').length);
  const finished = $derived(answered === items.length);

  /** Soru metnini düz metin ve canlı değer parçalarına ayırır ({{id}} belirteçleri). */
  function segments(text: string): Array<{ text: string } | { live: string }> {
    const parts: Array<{ text: string } | { live: string }> = [];
    let cursor = 0;
    for (const match of text.matchAll(TOKEN)) {
      const index = match.index ?? 0;
      if (index > cursor) parts.push({ text: text.slice(cursor, index) });
      parts.push({ live: match[1] as string });
      cursor = index + match[0].length;
    }
    if (cursor < text.length) parts.push({ text: text.slice(cursor) });
    return parts;
  }

  function liveText(id: string): string {
    return sim ? formatById(sim, $simQuantities, id) : '—';
  }

  function expectedOf(item: Extract<QuizItemView, { type: 'numeric' }>): number | null {
    if ('value' in item.answer) return item.answer.value;
    const value = simQuantities.get()[item.answer.live];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  function settle(): void {
    if (!finished) return;
    updateProgress(conceptId, { quiz: { correct, total: items.length, at: new Date().toISOString() } });
  }

  function chooseOption(item: Extract<QuizItemView, { type: 'choice' }>, optionId: string): void {
    const answer = answers[item.id];
    if (!answer || answer.verdict) return;
    answer.raw = optionId;
    answer.verdict = optionId === item.correct ? 'correct' : 'wrong';
    settle();
  }

  function checkNumeric(event: SubmitEvent, item: Extract<QuizItemView, { type: 'numeric' }>): void {
    event.preventDefault();
    const answer = answers[item.id];
    if (!answer || answer.verdict) return;
    const given = parseUserNumber(answer.raw);
    const expected = expectedOf(item);
    if (given === null || expected === null) {
      answer.invalid = true;
      return;
    }
    answer.invalid = false;
    answer.expected = expected;
    answer.verdict = isWithinTolerance(given, expected, item.tolerance) ? 'correct' : 'wrong';
    settle();
  }

  function expectedText(item: Extract<QuizItemView, { type: 'numeric' }>, answer: Answer): string {
    if (answer.expected === undefined) return '';
    if ('live' in item.answer && sim && sim.quantities[item.answer.live]) {
      return formatById(sim, { [item.answer.live]: answer.expected }, item.answer.live);
    }
    const text = String(Number(answer.expected.toFixed(3))).replace('.', ',');
    return item.unit ? `${text} ${item.unit}` : text;
  }

  function saveSelfExplain(): void {
    updateProgress(conceptId, { selfExplain: selfExplain.trim() || undefined });
  }

  // Dexie yalnızca gerektiğinde indirilir (quiz bitince ya da kayıt durumu sorulunca).
  onMount(async () => {
    try {
      const { countEnrolled } = await import('@/lib/srs/db');
      enrolled = (await countEnrolled(conceptId)) > 0 ? 'yes' : 'no';
    } catch {
      enrolled = 'no';
    }
  });

  async function enroll(): Promise<void> {
    enrolling = true;
    enrollError = false;
    try {
      const { enrollCards } = await import('@/lib/srs/db');
      await enrollCards(conceptId, cardKeys, Date.now());
      enrolled = 'yes';
    } catch {
      enrollError = true;
    } finally {
      enrolling = false;
    }
  }
</script>

<div class="quiz">
  <ol class="items">
    {#each items as item, index (item.id)}
      {@const answer = answers[item.id]}
      {#if answer}
        <li class:correct={answer.verdict === 'correct'} class:wrong={answer.verdict === 'wrong'}>
          <p class="prompt" id="{uid}-{item.id}-prompt">
            <span class="no" aria-hidden="true">{index + 1}</span>
            <span>
              {#each segments(item.prompt) as part}
                {#if 'live' in part}<span class="live">{liveText(part.live)}</span>{:else}{part.text}{/if}
              {/each}
            </span>
          </p>

          {#if item.type === 'choice'}
            <div class="options" role="group" aria-labelledby="{uid}-{item.id}-prompt">
              {#each item.options as option (option.id)}
                {@const chosen = answer.raw === option.id}
                <button
                  type="button"
                  class="option"
                  class:is-correct={answer.verdict !== undefined && option.id === item.correct}
                  class:is-wrong={chosen && answer.verdict === 'wrong'}
                  aria-pressed={chosen}
                  disabled={answer.verdict !== undefined}
                  onclick={() => chooseOption(item, option.id)}
                >
                  {option.label}
                </button>
              {/each}
            </div>
          {:else}
            <form class="numeric" onsubmit={(event) => checkNumeric(event, item)} novalidate>
              <div class="input" class:bad={answer.invalid}>
                <input
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  enterkeyhint="done"
                  aria-labelledby="{uid}-{item.id}-prompt"
                  aria-invalid={answer.invalid}
                  bind:value={answer.raw}
                  disabled={answer.verdict !== undefined}
                />
                {#if item.unit}<span class="unit">{item.unit}</span>{/if}
              </div>
              <button type="submit" class="button" disabled={answer.verdict !== undefined || answer.raw.trim() === ''}>
                Kontrol et
              </button>
            </form>
            {#if answer.invalid}<p class="small bad-text">Bir sayı yaz (ör. 12,5).</p>{/if}
          {/if}

          <div class="feedback" aria-live="polite">
            {#if answer.verdict}
              <p>
                <strong class={answer.verdict === 'correct' ? 'ok-text' : 'bad-text'}>
                  {answer.verdict === 'correct' ? 'Doğru.' : 'Yanlış.'}
                </strong>
                {#if item.type === 'numeric' && answer.verdict === 'wrong'}
                  Doğru cevap: {expectedText(item, answer)}.
                {/if}
                {item.explanation}
              </p>
              {#if answer.verdict === 'wrong' && item.misconceptionTitle}
                <p class="small"><span class="tag tag--warn">Yaygın yanılgı: {item.misconceptionTitle}</span></p>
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
          Hepsi doğru. Asıl sınav birkaç gün sonra: bugün bildiğini o gün de hatırlayacak mısın?
        {:else}
          Yanlışlar şimdi öğrendiklerin. Kalıcı olması için birkaç gün sonra yeniden hatırlaman gerekiyor.
        {/if}
      </p>
    {:else}
      <p class="muted small">{answered} / {items.length} soru cevaplandı.</p>
    {/if}
  </div>

  {#if finished}
    <div class="after">
      <label for="{uid}-explain">{selfExplainPrompt}</label>
      <textarea
        id="{uid}-explain"
        rows="2"
        maxlength="400"
        placeholder="Kendi cümlen. Yalnızca bu cihazda saklanır."
        bind:value={selfExplain}
        onblur={saveSelfExplain}
      ></textarea>

      <div class="enroll">
        {#if enrolled === 'yes'}
          <p>
            <strong class="ok-text">Kartlar tekrar kuyruğunda.</strong>
            Zamanı gelince <a href="/tekrar/">Tekrar</a> sayfasında karşına çıkacaklar.
          </p>
        {:else}
          <p>
            Bu kavramın {cardKeys.length} kartını tekrar kuyruğuna ekle. Kartlar, tam unutmak üzereyken yeniden sorulur.
          </p>
          <button type="button" class="button button--primary" disabled={enrolling || enrolled === 'unknown'} onclick={enroll}>
            Tekrar kuyruğuna ekle
          </button>
          {#if enrollError}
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
    gap: 1.25rem;
  }

  .items {
    display: grid;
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
    gap: 0.5rem;
  }

  .option {
    min-height: 3rem;
    padding: 0.65rem 1rem;
    border: 2px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    text-align: left;
    line-height: 1.4;
    cursor: pointer;
  }

  .option:hover:not(:disabled) {
    border-color: var(--accent);
  }

  .option:disabled {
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

  .numeric {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .input {
    display: flex;
    align-items: center;
    flex: 1 1 10rem;
    max-width: 16rem;
    /* Girdi alanını zeminden ayıran tek şey kenarlığıdır; --border ile kontrast 1,5:1'de kalır.
       Belirteç tanımlı değilse bildirim geçersiz sayılıp kenarlık tümden kaybolmasın diye yedek var. */
    border: 2px solid var(--field-border, var(--muted));
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .input:focus-within {
    border-color: var(--accent);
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

  .unit {
    padding-right: 0.75rem;
    color: var(--muted);
    font-size: 0.9rem;
  }

  .feedback p {
    margin: 0.8rem 0 0;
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

  .after {
    display: grid;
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
    outline: none;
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
