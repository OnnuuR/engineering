<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { matchesExpected } from '@/lib/format';
  import type { FadedField } from './types';

  /**
   * İpuçları kaldırılmış ikinci örnek. Çözümlü örneği izlemek yetmez; öğrenci
   * aynı adımları kendisi atmalıdır. İpucu istenirse açılır, iki yanlış denemeden
   * sonra çözüm gösterilebilir.
   */
  interface Props {
    /** Bağlantı hedefi (`#sira-sende`): adanın kökü taşır. */
    id?: string;
    title: string;
    prompt: string;
    fields: FadedField[];
  }

  let { id, title, prompt, fields }: Props = $props();

  type Status = 'idle' | 'correct' | 'wrong' | 'invalid' | 'revealed';
  interface FieldState {
    raw: string;
    status: Status;
    attempts: number;
    hintOpen: boolean;
  }

  const uid = $props.id();
  const REVEAL_AFTER = 2;

  /**
   * Bu ada sunucuda çizilir ve tarayıcı boşta kalınca canlanır. O ana kadar girdiler
   * kapalıdır: canlanmadan önce Enter'a basılırsa form yerel olarak gönderilir
   * ve sayfa yenilenirdi.
   */
  let ready = $state(false);
  onMount(() => {
    ready = true;
  });

  // İçerikten gelen prop'lar adanın ömrü boyunca sabittir; ilk değeri yakalamak bilinçlidir.
  // svelte-ignore state_referenced_locally
  let entries = $state<Record<string, FieldState>>(
    Object.fromEntries(fields.map((f) => [f.id, { raw: '', status: 'idle', attempts: 0, hintOpen: false }])),
  );

  let hintToggles = $state<Record<string, HTMLButtonElement>>({});

  const solved = $derived(fields.filter((f) => entries[f.id]?.status === 'correct').length);

  function check(field: FadedField): void {
    const current = entries[field.id];
    if (!current || current.status === 'correct' || current.status === 'revealed') return;
    const right = matchesExpected(current.raw, field.answer, field.tolerance);
    if (right === null) {
      current.status = 'invalid';
      return;
    }
    current.attempts += 1;
    current.status = right ? 'correct' : 'wrong';
  }

  async function reveal(field: FadedField): Promise<void> {
    const current = entries[field.id];
    if (!current) return;
    current.status = 'revealed';
    // "Cevabı göster" düğmesi kalkar ve odak <body>'ye düşerdi; yanındaki ipucu düğmesine geçer.
    // Cevabı canlı bölge okur, metnin önerdiği sıradaki adım ("ipucuna bak") da elin altındadır.
    await tick();
    hintToggles[field.id]?.focus();
  }

  /** Alanın açıklaması: birim (varsa) ve geri bildirim. */
  function describedBy(field: FadedField): string {
    const feedback = `${uid}-${field.id}-fb`;
    return field.unit ? `${uid}-${field.id}-unit ${feedback}` : feedback;
  }

  function onSubmit(event: SubmitEvent, field: FadedField): void {
    event.preventDefault();
    check(field);
  }
</script>

<div class="faded" {id}>
  <header>
    <h3>{@render symbols(title)}</h3>
    <span class="tag" class:tag--ok={solved === fields.length}>{solved} / {fields.length}</span>
  </header>
  <p>{@render symbols(prompt)}</p>

  <ol>
    {#each fields as field (field.id)}
      {@const s = entries[field.id]}
      {#if s}
        {@const locked = s.status === 'correct' || s.status === 'revealed'}
        <li>
          <form onsubmit={(event) => onSubmit(event, field)} novalidate>
            <label for="{uid}-{field.id}">{@render symbols(field.label)}</label>
            <div class="row">
              <div class="input" class:ok={s.status === 'correct'} class:bad={s.status === 'wrong' || s.status === 'invalid'}>
                <!-- Çözülünce alan `disabled` değil `readonly`, düğme `aria-disabled` olur: kapanan
                     kontrol odağı <body>'ye düşürürdü. Kilitli alanda gönderimi `check` yok sayar. -->
                <input
                  id="{uid}-{field.id}"
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  enterkeyhint="done"
                  bind:value={s.raw}
                  disabled={!ready}
                  readonly={locked}
                  aria-describedby={describedBy(field)}
                  aria-invalid={s.status === 'wrong' || s.status === 'invalid'}
                />
                {#if field.unit}<span class="unit" id="{uid}-{field.id}-unit">{field.unit}</span>{/if}
              </div>
              <button type="submit" class="button" disabled={!ready || s.raw.trim() === ''} aria-disabled={locked}>
                Kontrol et
              </button>
            </div>
          </form>

          <div class="feedback small" id="{uid}-{field.id}-fb" aria-live="polite">
            {#if s.status === 'correct'}
              <p class="ok-text"><strong>Doğru.</strong> {field.answerText}.</p>
            {:else if s.status === 'revealed'}
              <p><strong>Cevap:</strong> {field.answerText}. Hangi adımda takıldığını bulmak için ipucuna bak.</p>
            {:else if s.status === 'invalid'}
              <p class="bad-text">Bir sayı yaz (ör. 12,5).</p>
            {:else if s.status === 'wrong'}
              <p class="bad-text">Tutmadı. Birimi ve işlem sırasını kontrol et.</p>
            {/if}
          </div>

          {#if s.status !== 'correct'}
            <div class="helpers">
              <button
                type="button"
                class="link"
                aria-expanded={s.hintOpen}
                bind:this={hintToggles[field.id]}
                onclick={() => (s.hintOpen = !s.hintOpen)}
              >
                {s.hintOpen ? 'İpucunu gizle' : 'İpucu'}
              </button>
              {#if s.attempts >= REVEAL_AFTER && s.status !== 'revealed'}
                <button type="button" class="link" onclick={() => reveal(field)}>Cevabı göster</button>
              {/if}
            </div>
            {#if s.hintOpen}<p class="small muted hint">{@render symbols(field.hint)}</p>{/if}
          {/if}
        </li>
      {/if}
    {/each}
  </ol>
</div>

<style>
  .faded {
    padding: 1.1rem 1.2rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  h3 {
    margin: 0 0 0.4rem;
  }

  ol {
    display: grid;
    /* `minmax(0, …)`: tek sütun, içeriğinin en dar hâli kadar genişlemez; büyütülmüş yazıda sayfa yana taşmaz. */
    grid-template-columns: minmax(0, 1fr);
    gap: 1.1rem;
    margin: 1rem 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    margin: 0;
  }

  label {
    display: block;
    margin-bottom: 0.35rem;
    font-weight: 600;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .input {
    display: flex;
    align-items: center;
    flex: 1 1 10rem;
    /* Metin girdisinin doğal genişliği kutunun alt sınırı olmasın (büyütülmüş yazıda sütundan geniştir). */
    min-width: 0;
    max-width: 16rem;
    /* Girdi alanını zeminden ayıran tek şey kenarlığıdır; --border ile kontrast 1,5:1'de kalır.
       Belirteç tanımlı değilse bildirim geçersiz sayılıp kenarlık tümden kaybolmasın diye yedek var. */
    border: 2px solid var(--field-border, var(--muted));
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  /* Odak, öteki denetimlerle aynı çerçeveyi alır; çerçeve görünen kutudadır (sarmalayıcı). */
  .input:focus-within {
    border-color: var(--accent);
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }

  .input.ok {
    border-color: var(--ok);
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
    white-space: nowrap;
  }

  /* `aria-disabled` düğme tarayıcıdan kapalı görünüm almaz; genel `.button:disabled` kuralı da ona uymaz. */
  .button[aria-disabled='true'] {
    opacity: 0.5;
    pointer-events: none;
  }

  .feedback p,
  .hint {
    margin: 0.4rem 0 0;
  }

  .ok-text {
    color: var(--ok);
  }

  .bad-text {
    color: var(--bad);
  }

  .helpers {
    display: flex;
    gap: 1rem;
    margin-top: 0.3rem;
  }

  .link {
    min-width: 2.75rem;
    min-height: 2.75rem;
    padding: 0.25rem 0;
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
</style>
