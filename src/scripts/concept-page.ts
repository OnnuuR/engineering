import { releaseHoldsLater, skipLateRestore } from '@/lib/layout/hold';
import { formatById } from '@/lib/sim/display';
import { loadPageSim } from '@/lib/sim/page-sim';
import {
  initSim,
  simDefinition,
  simDemoPending,
  simGateOpen,
  simHighlight,
  simPinned,
  simQuantities,
  simUnlocked,
  togglePin,
  userSetParams,
} from '@/lib/sim/store';
import type { SimParams } from '@/lib/sim/types';
import { modelState } from '@/lib/sim/validity';
import { initDoors } from './doors';
import { initExplain } from './explain';

/**
 * Kavram sayfasının ada dışı (statik HTML) kısımlarını simülasyona bağlar:
 * - metindeki canlı değerler (`[data-live]`) ve modelin geçerlilik durumu
 * - gerçek dünya kartlarındaki "simülasyonda göster" düğmeleri (`[data-preset]`)
 * - formül terimleri (`[data-hl]`) ve vurgu düğmeleri (`[data-hl-toggle]`):
 *   seçilince çizimde aynı renkli öğe vurgulanır; "Simülasyonda gör" (`[data-hl-show]`)
 *   öğrenciyi çizime götürür
 * - görevlerle açılan kartlar (`[data-application]`)
 * - içindekiler şeridinin taşan kenarları (`.toc ul`)
 * - derinleş kapıları (`details[data-door]`, bkz. `doors.ts`)
 * - adaların yuvaları (`[data-hold]`): ada hazır olmasa da en geç 5 s sonra bırakılır (`hold.ts`)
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

/** Kenarda kesilen bağlantının üstündeki solmanın en dar hâli [px]: bağlantının ancak bir ucu görünse de kenar belli olsun. */
const FADE_MIN_PX = 40;
/** Solan kenar şeridin bu kesrinden geniş olmaz; iki yan birden solarken ortası okunur kalır. */
const FADE_MAX_SHARE = 0.4;

/** Bir bağlantının şeridin bir kenarına göre yeri [px]: yakın ve uzak ucunun kenardan uzaklığı (kenarın dışında eksi). */
interface EdgeSpan {
  near: number;
  far: number;
}

/**
 * Bir kenardaki solmanın genişliği [px]. Kenarda kesilen bağlantı devamın işaretidir: solma onun
 * görünen kısmını örter (en az `FADE_MIN_PX`) ve kenara yakın tam görünen bağlantıya geçmez.
 * Kenar iki bağlantının arasındaki boşluğa düşüyorsa solma en yakın tam görünen bağlantıya
 * uzanır, ama onun en çok yarısını örter: okunabilen bir bağlantı silinmez.
 */
function fadeWidth(spans: readonly EdgeSpan[], limit: number): number {
  const clipped = spans.find((span) => span.near < 0 && span.far > 0);
  if (clipped) return Math.min(Math.max(clipped.far, FADE_MIN_PX), limit);
  const next = spans.filter((span) => span.near >= 0).sort((a, b) => a.near - b.near)[0];
  return next ? Math.min(next.near + (next.far - next.near) / 2, limit) : 0;
}

/**
 * Yana kayan şeridin hangi yönde devamı olduğunu işaretler; stil o kenarı soldurur (bkz.
 * `fadeWidth`). Yalnızca kenarın son iki harfini soldurmak (2,5rem) şeridi bitmiş gösteriyordu.
 * Kaydırınca ve şeridin boyu değişince (pencere, döndürme) yeniden hesaplanır; sığan şeritte işaret
 * kalmaz.
 */
function markOverflowEdges(strip: HTMLElement): void {
  const update = (): void => {
    const hidden = strip.scrollWidth - strip.clientWidth;
    const moreStart = strip.scrollLeft > 1;
    const moreEnd = hidden - strip.scrollLeft > 1;
    strip.toggleAttribute('data-more-start', moreStart);
    strip.toggleAttribute('data-more-end', moreEnd);

    const edge = strip.getBoundingClientRect();
    const links = Array.from(strip.querySelectorAll('a'), (link) => link.getBoundingClientRect());
    const limit = edge.width * FADE_MAX_SHARE;
    const start = links.map((link) => ({ near: link.left - edge.left, far: link.right - edge.left }));
    const end = links.map((link) => ({ near: edge.right - link.right, far: edge.right - link.left }));
    strip.style.setProperty('--fade-start', moreStart ? `${Math.round(fadeWidth(start, limit))}px` : '0px');
    strip.style.setProperty('--fade-end', moreEnd ? `${Math.round(fadeWidth(end, limit))}px` : '0px');
  };
  strip.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(strip);
}

function start(root: HTMLElement): void {
  const toc = root.querySelector<HTMLElement>('.toc ul');
  if (toc) markOverflowEdges(toc);

  if (!root.dataset.sim) return;
  const view = root.dataset.simView ? parseJson<Record<string, boolean>>(root.dataset.simView, {}) : undefined;
  // Tanımı şablonun ayrı betiği çoktan istedi (`[concept].astro`); burada ve adalarda aynı istek beklenir. Tanım
  // inemezse metin derleme anındaki hâliyle kalır; inemediğini adaların yuvaları söyler (`hold.ts`).
  void loadPageSim().then(
    (definition) => definition && initSim(definition, parseJson<SimParams>(root.dataset.simDefaults, {}), view),
    () => {},
  );

  // --- canlı değerler
  const liveNodes = [...document.querySelectorAll<HTMLElement>('[data-live]')];
  /**
   * Tahmin kapısı kapalıyken derleme anında yazılan metne dokunulmaz: o metin, öğrencinin
   * henüz görmediği kilitli simülasyonu değil anlatımın örnek durumunu gösterir. Kapı açıldıktan
   * sonra da gösteri oynayana dek öyle kalır: gösteri çizim ekrana girince başlar; tahminini
   * yapıp çizimi görmeden aşağı inen öğrenci yoksa düz borunun sayılarını (Δp = 0) okurdu.
   * Önceki ziyarette cevaplanan kapıda simülasyon zaten örnek durumda açılır; metin onu hemen izler.
   */
  const renderLive = (): void => {
    const sim = simDefinition.get();
    if (!sim || !simGateOpen.get() || simDemoPending.get()) return;
    const quantities = simQuantities.get();
    for (const node of liveNodes) {
      const id = node.dataset.live;
      if (!id || !Object.hasOwn(sim.quantities, id)) continue;
      const text = formatById(sim, quantities, id);
      if (node.textContent !== text) node.textContent = text;
    }
    // Model geçerliliğini yitirdiğinde metindeki sayılar gerçek değildir; sayfa stili bu
    // nitelikleri okuyup ilgili değerleri işaretler ve uyarı notunu gösterir. Hangi durumun
    // geçersiz, hangisinin şüpheli olduğunu simülasyon bildirir (`validity`).
    const state = modelState(sim, quantities);
    root.toggleAttribute('data-model-invalid', state === 'invalid');
    root.toggleAttribute('data-model-doubtful', state !== 'ok');
  };
  simQuantities.subscribe(renderLive);
  simGateOpen.listen(renderLive);
  simDemoPending.listen(renderLive);

  // --- hazır ayar düğmeleri
  const stage = document.getElementById('simulasyon');
  const stageHeading = document.getElementById('simulasyon-baslik');
  // Başlık yalnızca betikle odaklanır; sekme sırasına girmez.
  stageHeading?.setAttribute('tabindex', '-1');
  /**
   * Görünümü ve odağı simülasyona taşır. Kapı açıksa hedef tezgâhtır (çizim ve kontroller):
   * bölümün başında cevaplanmış tahmin kapısı durur ve telefonda tek başına bir ekranı doldurur;
   * oraya inen öğrenci "simülasyonda göster" deyip eski tahminine bakardı. Kapı kapalıysa
   * öğrenci bölümün başına, yani tahmin sorusuna iner.
   */
  const showStage = (): void => {
    const bench = simGateOpen.get() ? document.querySelector<HTMLElement>('[data-sim-bench]') : null;
    // Odak görünümle birlikte taşınır; yoksa ekranın çok altında kalan düğmede kalırdı. Kapı açıkken
    // başlığa değil tezgâha: başlık kapının üstündedir, sonraki Tab sayfayı kapıya geri çekerdi.
    (bench ?? stageHeading)?.focus({ preventScroll: true });
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    (bench ?? stage)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };
  // Düğmeler sayfada yerlerinde ve kapalı durur (şablon); ancak bağlandıklarında açılırlar.
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-preset]')) {
    button.disabled = false;
    button.addEventListener('click', () => {
      // Kapı kapalıysa ayar uygulanmaz; öğrenci yine simülasyon bölümüne, yani tahmin kapısına iner.
      userSetParams(parseJson<SimParams>(button.dataset.preset, {}));
      showStage();
    });
  }

  // --- formül terimleri <-> çizim vurgusu
  // Sabitlenen terim depodadır: simülasyondaki tablo satırları da geçici vurgudan ona döner.
  /**
   * Terimi sabitler ya da bırakır; dokunulan öğe ekrandaki yerinde kalır. Çizimin yanında
   * vurgu düğmesi belirince (ya da kalkınca) yukarıdaki laboratuvarın boyu bir satır değişebilir.
   * Kaydırma sabitlemesi olan tarayıcı bunu kendisi dengeler; olmayanda formül parmağın altından
   * kayardı. Ölçüm iki kare sonra yapılır: ada DOM'u güncellemiş, tarayıcı (yapıyorsa) kendi
   * düzeltmesini uygulamıştır; kalan fark kadar kaydırılır.
   */
  const pinFrom = (source: HTMLElement, kind: string | null): void => {
    const top = source.getBoundingClientRect().top;
    togglePin(kind);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const shift = source.getBoundingClientRect().top - top;
        if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: 'instant' });
      }),
    );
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
    term.addEventListener('click', () => pinFrom(term, kind));
  }
  simHighlight.subscribe((active) => {
    for (const term of terms) term.classList.toggle('is-active', active !== null && term.dataset.hl === active);
  });

  // Terimler KaTeX'in ekran okuyucudan gizlenen çıktısındadır ve odaklanamaz; aynı
  // sabitlemeyi klavye ve ekran okuyucu için gerçek düğmeler yapar.
  const toggles = [...document.querySelectorAll<HTMLButtonElement>('button[data-hl-toggle]')];
  for (const toggle of toggles) {
    toggle.disabled = false;
    toggle.addEventListener('click', () => pinFrom(toggle, toggle.dataset.hlToggle ?? null));
  }
  simPinned.subscribe((pinned) => {
    for (const toggle of toggles) {
      toggle.setAttribute('aria-pressed', String(pinned !== null && toggle.dataset.hlToggle === pinned));
    }
  });

  // Formül ile çizim hiçbir ekranda birlikte görünmez; sabitlenen vurguyu görmenin yolu bu
  // düğmedir. Biri formül bölümünde, biri (derinleş formülünde renkli terim varsa) türetim
  // kapısındadır; hepsi aynı kuralla görünür. Yalnızca bir terim sabitken ve gösterecek açık bir
  // simülasyon (açık tahmin kapısı) varken görünür. Satır her zaman yer tutar (`is-idle`: görünmez ama
  // yerinde; şablon da öyle çizer): terime dokunulunca ya da kapı açılınca araya girseydi formül
  // parmağın altından aşağı kayardı.
  const showPinned = [...document.querySelectorAll<HTMLElement>('[data-hl-show]')];
  for (const row of showPinned) {
    const button = row.querySelector('button');
    if (!button) continue;
    button.disabled = false;
    button.addEventListener('click', showStage);
  }
  const syncShowPinned = (): void => {
    for (const row of showPinned) row.classList.toggle('is-idle', !simGateOpen.get() || simPinned.get() === null);
  };
  simPinned.subscribe(syncShowPinned);
  simGateOpen.listen(syncShowPinned);

  // --- görevlerle açılan gerçek dünya kartları
  simUnlocked.subscribe((ids) => {
    for (const id of ids) {
      document.querySelector<HTMLElement>(`[data-application="${CSS.escape(id)}"]`)?.classList.add('is-unlocked');
    }
  });
}

const root = document.querySelector<HTMLElement>('[data-concept-root]');
if (root) {
  // Önce kapılar (kayıt, bağlantılar, yazdırma); yenilemede kapıları sayfadaki satır içi betik zaten açtı.
  initDoors(root);
  initExplain();
  // Önce: başlatma bir hatayla yarıda kalsa da yuvalar kırpılı kalmaz.
  releaseHoldsLater(root);
  skipLateRestore();
  start(root);
}
