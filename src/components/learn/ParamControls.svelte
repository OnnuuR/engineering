<script lang="ts">
  import { symbols } from '@/components/ui/symbols.svelte';
  import { formatNumber, joinValue } from '@/lib/format';
  import { formatQuantity } from '@/lib/sim/display';
  import { onDestroy } from 'svelte';
  import { resetParams, setParam, setParams, simParams, simUserAction, startParams } from '@/lib/sim/store';
  import type { ParamMeta, SimDefinition } from '@/lib/sim/types';
  import { symbolText } from '@/lib/symbols';
  import type { PresetConfig } from './types';

  /**
   * Simülasyon parametreleri. Birincil parametreler her zaman görünür (en fazla 3:
   * çalışma belleği sınırı); diğerleri "Gelişmiş" altındadır. Klavye ve ekran
   * okuyucu kullanıcıları için tek kontrol yolu burasıdır; tuval üzerindeki
   * sürükleme tutamacı bunun dokunmatik kısayoludur.
   */
  interface Props {
    sim: SimDefinition;
    primary: string[];
    secondary: string[];
    presets: PresetConfig[];
    disabled?: boolean;
    /** Açılış gösterisi sürüyor: kaydırıcı kendiliğinden hareket ediyor. */
    demoRunning?: boolean;
    /**
     * Kullanıcı bir kontrolü kullandığında (gösteriyi durdurmak için). `manual`: değeri kendisi
     * ayarladı; `given`: durumu hazır aldı (hazır ayar, sıfırlama). Görevler yalnızca ilkini sayar.
     */
    oninteract: (kind: 'manual' | 'given') => void;
  }

  let { sim, primary, secondary, presets, disabled = false, demoRunning = false, oninteract }: Props = $props();

  const uid = $props.id();
  const metaOf = (id: string): ParamMeta | undefined => sim.params.find((p) => p.id === id);
  const primaryParams = $derived(primary.map(metaOf).filter((p): p is ParamMeta => p !== undefined));
  const secondaryParams = $derived(secondary.map(metaOf).filter((p): p is ParamMeta => p !== undefined));

  function display(param: ParamMeta): string {
    const value = $simParams[param.id];
    if (typeof value !== 'number') return '';
    const quantity = sim.quantities[param.id];
    if (quantity) return formatQuantity(quantity, value);
    return param.kind === 'number' ? joinValue({ value: formatNumber(value, param.digits), unit: param.unit }) : '';
  }

  /**
   * Kaydırıcının ekran okuyucuya söylenen değeri. Gösteri sürerken son kararlı metinde kalır,
   * gösteri bitince son değer bir kez yazılır: ekran okuyucular odaktaki kaydırıcının her değer
   * değişimini okur; klavyeyle kaydırıcıya gelen kullanıcı, yapmadığı bir değişikliğin yüzden
   * fazla ara değerini dinlerdi. Görünen değer (aria-hidden) animasyonu izlemeyi sürdürür.
   */
  const settledText = new Map<string, string>();
  function valueText(param: ParamMeta): string {
    const value = $simParams[param.id];
    const text = param.kind === 'number' && param.valueText && typeof value === 'number' ? param.valueText(value) : display(param);
    if (demoRunning) return settledText.get(param.id) ?? text;
    settledText.set(param.id, text);
    return text;
  }

  function change(id: string, value: number | string | boolean): void {
    oninteract('manual');
    setParam(id, value);
  }

  /**
   * Dokunmayla başlayan hareketin, başladığı andaki değeri. Yerel kaydırıcı, parmak izine
   * değdiği anda değerini oraya taşır; hareket sayfayı kaydırmaya dönerse (tarayıcı bunu
   * `pointercancel` ile bildirir) değer değişmiş olarak kalırdı. O durumda eski değer geri
   * yüklenir. Dokunup bırakmak ve yatay sürüklemek etkilenmez.
   */
  let touchStart: { id: string; value: number } | null = null;

  function onRangePointerDown(event: PointerEvent & { currentTarget: HTMLInputElement }, id: string): void {
    touchStart = event.pointerType === 'touch' ? { id, value: event.currentTarget.valueAsNumber } : null;
  }

  function onRangePointerCancel(): void {
    if (touchStart) setParam(touchStart.id, touchStart.value);
    touchStart = null;
  }

  /** "Gelişmiş" bölümü açık mı? Öğrenci açıp kapatabilir; hazır verilen durum gerekirse açar. */
  let advancedOpen = $state(false);

  /**
   * Hazır verilen durum (hazır ayar, karttaki "Simülasyonda göster") "Gelişmiş" altındaki bir
   * parametreyi açılış değerinden ayırdıysa bölüm açılır. Kapalı kalsaydı değişiklik görünmezdi:
   * öğrenci örneğin benzinle çalıştığını bilmeden, suya bağlı bir görevde takılırdı.
   */
  function revealChangedSecondary(): void {
    const start = startParams();
    if (secondary.some((id) => $simParams[id] !== start[id])) advancedOpen = true;
  }

  function applyPreset(preset: PresetConfig): void {
    oninteract('given');
    setParams(preset.values);
    revealChangedSecondary();
  }

  // Ada dışındaki düğme, eylemi değişiklikten önce bildirir (bkz. `userSetParams`); değişiklik aynı
  // görevde yazılır, bakmak için o görevin bitmesi beklenir.
  const offUserAction = simUserAction.listen(() => queueMicrotask(revealChangedSecondary));
  onDestroy(offUserAction);

  function reset(): void {
    oninteract('given');
    resetParams();
  }
</script>

{#snippet hintOf({ id, hint }: ParamMeta)}
  {#if hint}<p id="{uid}-{id}-hint" class="hint small muted">{@render symbols(hint)}</p>{/if}
{/snippet}

{#snippet control(param: ParamMeta)}
  {@const describedBy = param.hint && `${uid}-${param.id}-hint`}
  {#if param.kind === 'number'}
    {@const range = sim.range(param.id, $simParams)}
    {@const value = Number($simParams[param.id])}
    <div class="field">
      <label for="{uid}-{param.id}">
        <!-- Boşluk adın içindedir; dışında dursaydı kaydırıcının adı ekran okuyucuda "Kütlem" olurdu (symbols.svelte.ts). -->
        <span>{@render symbols(`${param.label} `)}<span class="symbol">{@render symbols(param.symbol)}</span></span>
        <!-- <output> değil: o bir canlı bölgedir ve her adımda okunur; değeri ekran okuyucuya
             zaten aria-valuetext söyler. -->
        <span class="value" aria-hidden="true">{display(param)}</span>
      </label>
      <input
        id="{uid}-{param.id}"
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        {value}
        {disabled}
        aria-valuetext={valueText(param)}
        aria-describedby={describedBy}
        oninput={(event) => change(param.id, event.currentTarget.valueAsNumber)}
        onpointerdown={(event) => onRangePointerDown(event, param.id)}
        onpointerup={() => (touchStart = null)}
        onpointercancel={onRangePointerCancel}
      />
      {@render hintOf(param)}
    </div>
  {:else if param.kind === 'choice'}
    <!-- Yerel radyo düğmeleri: ok tuşlarıyla gezinme ve ekran okuyucu desteği tarayıcıdan gelir. -->
    <fieldset class="field choice" aria-describedby={describedBy}>
      <legend>{@render symbols(param.label)}</legend>
      <div class="segmented">
        {#each param.options as option (option.value)}
          {@const selected = $simParams[param.id] === option.value}
          <label class="segment" class:selected>
            <input
              type="radio"
              name="{uid}-{param.id}"
              value={option.value}
              checked={selected}
              {disabled}
              onchange={() => change(param.id, option.value)}
            />
            {@render symbols(option.label)}
          </label>
        {/each}
      </div>
      {@render hintOf(param)}
    </fieldset>
  {:else}
    <div class="field">
      <label class="toggle">
        <input
          type="checkbox"
          checked={$simParams[param.id] === true}
          {disabled}
          aria-describedby={describedBy}
          onchange={(event) => change(param.id, event.currentTarget.checked)}
        />
        {@render symbols(param.label)}
      </label>
      {@render hintOf(param)}
    </div>
  {/if}
{/snippet}

<div class="controls" data-sim-controls>
  <!-- Önce ana kaydırıcılar, sonra hazır ayarlar: telefonda çizim ile kaydırıcılar aynı ekranda kalır.
       Hazır ayar sayısı ya da yazı tipinin genişliği (düğmeler kaç satıra bölünürse bölünsün) bunu bozamaz. -->
  <div class="fields">
    {#each primaryParams as param (param.id)}
      {@render control(param)}
    {/each}
  </div>

  {#if presets.length > 0}
    <div class="presets" role="group" aria-label="Hazır ayarlar">
      {#each presets as preset (preset.id)}
        <!-- `title` yalnızca farede görünür; açıklama klavye ve ekran okuyucu için ayrıca bağlanır.
             Bağlanan metin gizlidir: açıklama olarak okunur, akışta ikinci kez karşılaşılmaz. -->
        <button
          type="button"
          class="chip"
          title={preset.tooltip ?? preset.description}
          aria-describedby={preset.description ? `${uid}-preset-${preset.id}` : undefined}
          {disabled}
          onclick={() => applyPreset(preset)}
        >
          {@render symbols(preset.label)}
        </button>
        {#if preset.description}<span id="{uid}-preset-{preset.id}" hidden>{symbolText(preset.description)}</span>{/if}
      {/each}
      <button type="button" class="chip chip--ghost" {disabled} onclick={reset}>Sıfırla</button>
    </div>
  {/if}

  {#if secondaryParams.length > 0}
    <details bind:open={advancedOpen}>
      <summary>Gelişmiş</summary>
      <div class="fields">
        {#each secondaryParams as param (param.id)}
          {@render control(param)}
        {/each}
      </div>
    </details>
  {/if}
</div>

<style>
  .controls {
    display: grid;
    /* `minmax(0, …)`: tek sütun, içeriğinin en dar hâli kadar genişlemez; büyütülmüş yazıda sayfa yana taşmaz. */
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
  }

  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  /* Etkileşimli öğelerin tümü en az 2.75rem (44 px): telefonda parmakla rahat tutulur. */
  .chip {
    /* Satırda tek başına kalan düğme satırdan genişse (iki kat yazıda "Venturimetre") daralır ve sözcük bölünür. */
    min-width: 0;
    min-height: 2.75rem;
    padding: 0.35rem 0.9rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface-2);
    font-size: 0.92rem;
    font-weight: 600;
    cursor: pointer;
  }

  .chip:hover:not(:disabled) {
    border-color: var(--accent);
  }

  /*
   * Büyütülmüş yazıda tek bir sözcük ("Venturimetre") satır kadar geniştir. Düğmenin payı küçülür ki
   * sözcük bölünmeden sığsın; iki satıra inen düğmenin yuvarlak uçları yazının köşesini kesmesin
   * diye köşeler de küçülür. Eşik: global.css, `body`.
   */
  @container page (max-width: 16em) {
    .chip {
      padding-inline: 0.25rem;
      border-radius: var(--radius-sm);
    }
  }

  .chip--ghost {
    background: transparent;
    color: var(--muted);
  }

  /* Satır aralığı dar: 44 px'lik kaydırıcı kutusunun kendi iç boşluğu aralığın kalanını verir.
     Böylece telefonda tuval ile iki ana kaydırıcı aynı ekrana sığmayı sürdürür. */
  .fields {
    display: grid;
    gap: 0.625rem 1.5rem;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  }

  .field {
    min-width: 0;
  }

  label {
    display: flex;
    /* Büyütülmüş yazıda bölünmeyen değer ("50,0 kPa") adın yanına sığmazsa alt satıra iner. */
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 0.35rem;
    font-size: 0.95rem;
    font-weight: 600;
  }

  .symbol {
    color: var(--muted);
    font-weight: 500;
  }

  .value {
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    white-space: nowrap;
  }

  input[type='range'] {
    width: 100%;
    height: 2.75rem;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
  }

  .choice {
    margin: 0;
    padding: 0;
    border: 0;
  }

  .choice legend {
    padding: 0;
    margin-bottom: 0.35rem;
    font-size: 0.95rem;
    font-weight: 600;
  }

  /* Seçenekler yan yana sığmazsa alt satıra iner: büyütülmüş yazıda son seçenek ("Yağ") kutunun dışına taşıyordu. */
  .segmented {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    padding: 0.25rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .segment {
    flex: 1;
    display: grid;
    place-items: center;
    /* Genel `label` kuralındaki space-between ızgara sütununu sola yaslar; etiket ortalanmalı. */
    justify-content: center;
    /* Dar düğmede iki satıra bölünen etiket de ortalanır. */
    text-align: center;
    min-height: 2.75rem;
    margin: 0;
    border-radius: 6px;
    font-weight: 600;
    cursor: pointer;
  }

  .segment input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .segment.selected {
    background: var(--accent);
    color: var(--accent-ink);
  }

  /* Zorunlu renklerde (Windows karşıtlık temaları) dolgu silinir; yerel radyo düğmesi de görünmez
     olduğu için seçili akışkan ayırt edilemezdi. Seçim sistemin vurgu renkleriyle gösterilir. */
  @media (forced-colors: active) {
    .segment.selected {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }
  }

  .segment:has(input:focus-visible) {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }

  .segment:has(input:disabled) {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .toggle {
    /* Onay kutusu ile metni ayrılmaz: uzun metin kutunun yanında kendi içinde satır kırar. */
    flex-wrap: nowrap;
    justify-content: flex-start;
    align-items: center;
    min-height: 2.75rem;
    cursor: pointer;
  }

  .toggle input {
    width: 1.25rem;
    height: 1.25rem;
    accent-color: var(--accent);
  }

  .hint {
    margin: 0;
  }

  .choice .hint {
    margin-top: 0.35rem;
  }

  details {
    padding-top: 0.25rem;
    border-top: 1px solid var(--border);
  }

  summary {
    padding-block: 0.6rem;
    color: var(--muted);
    font-size: 0.95rem;
    font-weight: 600;
  }

  button:disabled,
  input:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
</style>
