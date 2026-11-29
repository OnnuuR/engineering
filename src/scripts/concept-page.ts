import { formatById } from '@/lib/sim/display';
import { initSim, simGateOpen, simHighlight, simPinned, simQuantities, simUnlocked, userSetParams } from '@/lib/sim/store';
import type { SimParams } from '@/lib/sim/types';

/**
 * Kavram sayfasının ada dışı (statik HTML) kısımlarını simülasyona bağlar:
 * - metindeki canlı değerler (`[data-live]`) ve modelin geçerlilik durumu
 * - gerçek dünya kartlarındaki "simülasyonda göster" düğmeleri (`[data-preset]`)
 * - formül terimleri (`[data-hl]`) ve vurgu düğmeleri (`[data-hl-toggle]`):
 *   seçilince çizimde aynı renkli öğe vurgulanır
 * - görevlerle açılan kartlar (`[data-application]`)
 *
 * Sayfa JavaScript'siz de okunur: değerler derleme anında yazılmıştır.
 */
function parseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function start(root: HTMLElement): void {
  const simKey = root.dataset.sim;
  if (!simKey) return;
  const sim = initSim(simKey, parseJson<SimParams>(root.dataset.simDefaults, {}));

  // --- canlı değerler
  const liveNodes = [...document.querySelectorAll<HTMLElement>('[data-live]')];
  /**
   * Tahmin kapısı kapalıyken derleme anında yazılan metne dokunulmaz: o metin, öğrencinin
   * henüz görmediği kilitli simülasyonu değil anlatımın örnek durumunu gösterir. Kapı açılınca
   * (önceki ziyarette cevaplandıysa hemen) değerler simülasyonu izler.
   */
  const renderLive = (): void => {
    if (!simGateOpen.get()) return;
    const quantities = simQuantities.get();
    for (const node of liveNodes) {
      const id = node.dataset.live;
      if (!id || !Object.hasOwn(sim.quantities, id)) continue;
      const text = formatById(sim, quantities, id);
      if (node.textContent !== text) node.textContent = text;
    }
    // Model geçerliliğini yitirdiğinde metindeki sayılar gerçek değildir; sayfa stili bu
    // nitelikleri okuyup ilgili değerleri işaretler ve uyarı notunu gösterir.
    const invalid = quantities.cavitating === true || quantities.unphysical === true;
    root.toggleAttribute('data-model-invalid', invalid);
    root.toggleAttribute('data-model-doubtful', invalid || quantities.compressibilityWarning === true);
  };
  simQuantities.subscribe(renderLive);
  simGateOpen.listen(renderLive);

  // --- hazır ayar düğmeleri
  const stage = document.getElementById('simulasyon');
  const stageHeading = document.getElementById('simulasyon-baslik');
  // Başlık yalnızca betikle odaklanır; sekme sırasına girmez.
  stageHeading?.setAttribute('tabindex', '-1');
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-preset]')) {
    button.hidden = false;
    button.addEventListener('click', () => {
      // Kapı kapalıysa ayar uygulanmaz; öğrenci yine simülasyon bölümüne, yani tahmin kapısına iner.
      userSetParams(parseJson<SimParams>(button.dataset.preset, {}));
      // Odak görünümle birlikte taşınır; yoksa ekranın çok altında kalan düğmede kalırdı.
      stageHeading?.focus({ preventScroll: true });
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      stage?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    });
  }

  // --- formül terimleri <-> çizim vurgusu
  // Sabitlenen terim depodadır: simülasyondaki tablo satırları da geçici vurgudan ona döner.
  const togglePin = (kind: string | null): void => {
    simPinned.set(simPinned.get() === kind ? null : kind);
    simHighlight.set(simPinned.get());
  };

  const terms = [...document.querySelectorAll<HTMLElement>('[data-hl]')];
  for (const term of terms) {
    const kind = term.dataset.hl ?? null;
    // Üzerine gelme yalnızca farede; dokunmatikte terime dokunmak vurguyu sabitler/kaldırır.
    term.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') simHighlight.set(kind);
    });
    term.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse') simHighlight.set(simPinned.get());
    });
    term.addEventListener('click', () => togglePin(kind));
  }
  simHighlight.subscribe((active) => {
    for (const term of terms) term.classList.toggle('is-active', active !== null && term.dataset.hl === active);
  });

  // Terimler KaTeX'in ekran okuyucudan gizlenen çıktısındadır ve odaklanamaz; aynı
  // sabitlemeyi klavye ve ekran okuyucu için gerçek düğmeler yapar.
  const toggles = [...document.querySelectorAll<HTMLButtonElement>('button[data-hl-toggle]')];
  for (const toggle of toggles) {
    toggle.hidden = false;
    toggle.addEventListener('click', () => togglePin(toggle.dataset.hlToggle ?? null));
  }
  simPinned.subscribe((pinned) => {
    for (const toggle of toggles) {
      toggle.setAttribute('aria-pressed', String(pinned !== null && toggle.dataset.hlToggle === pinned));
    }
  });

  // --- görevlerle açılan gerçek dünya kartları
  simUnlocked.subscribe((ids) => {
    for (const id of ids) {
      document.querySelector<HTMLElement>(`[data-application="${CSS.escape(id)}"]`)?.classList.add('is-unlocked');
    }
  });
}

const root = document.querySelector<HTMLElement>('[data-concept-root]');
if (root) start(root);
