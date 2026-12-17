/**
 * Derinleş kapılarının (`details[data-door]`, `Door.astro`) sayfa davranışı:
 *
 * - Açık kapılar geçmiş kaydına yazılır (`history.state.doors`, her açılıp kapanmada
 *   `replaceState`). Yenilemede ve geri/ileri gezinmede kapılar, tarayıcı eski kaydırma
 *   konumunu geri yüklemeden önce yeniden açılır: öğrenci kaldığı yere döner. Yeni bir ziyaret
 *   kaydı okumaz, bütün kapılar kapalı başlar; ziyaretler arasında hiçbir şey saklanmaz.
 * - Kapalı bir kapının içindeki hedefe giden bağlantı, hedefi saran kapıları açar; kapının
 *   kendisine giden bağlantı o kapıyı açar. İçerideki hedef için Chromium bunu kendisi yapar,
 *   kapının kendisi için yapmaz; burası ikisini de yapar ve yalnızca açar, kaydırmaz: kaydırma
 *   tarayıcının kendi çapa kaydırmasıdır. Tıklamada yakalama aşamasında, yani tarayıcı
 *   kaydırmadan önce çalışır (aynı bağlantıya ikinci tıklamada da). Yüklemede yalnızca yeni
 *   gezinmede açar; yenilemede ve geri/ileri gezinmede geçmiş kaydından başka bir şey yapmaz.
 *   Yüklemedeki tek betik kaydırması laboratuvarın `keepHashTarget` düzeltmesidir.
 * - Yazdırırken bütün kapılar açılır, sonra eski hâllerine döner.
 *
 * Sayfa betiği bunu olabildiğince erken çağırır (modül betiği: ayrıştırma bitince, `load`
 * olayından ve tarayıcının kaydırma konumunu geri yüklemesinden önce).
 */

const DOOR = 'details[data-door]';

interface DoorHistory {
  doors?: unknown;
}

function doors(root: ParentNode): HTMLDetailsElement[] {
  return [...root.querySelectorAll<HTMLDetailsElement>(DOOR)];
}

/**
 * Hedefi saran bütün `<details>` öğelerini açar. Hedef kapının kendisiyse (`#ornek`) o kapı da
 * açılır: bağlantı bölümü göstermek ister. Chromium kapının kendisini açmaz; kapalı kapı sayfanın
 * sonuna yakınsa altında hedefi ekranın üstüne getirecek kadar sayfa kalmaz.
 */
function openAround(target: Element): void {
  if (target.matches(DOOR)) (target as HTMLDetailsElement).open = true;
  for (let details = target.parentElement?.closest('details'); details; details = details.parentElement?.closest('details')) {
    details.open = true;
  }
}

/** `#…` parçasının gösterdiği öğe; bulunamazsa `null`. */
function targetOf(hash: string): Element | null {
  if (hash.length < 2) return null;
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)));
  } catch {
    return null;
  }
}

function openTo(hash: string): void {
  const target = targetOf(hash);
  if (target) openAround(target);
}

/** Bağlantı bu sayfanın içinde bir parçaya mı gidiyor? */
function samePageHash(link: HTMLAnchorElement): string | null {
  if (!link.hash || link.origin !== location.origin) return null;
  if (link.pathname !== location.pathname || link.search !== location.search) return null;
  return link.hash;
}

export function initDoors(root: HTMLElement): void {
  const record = (): void => {
    const state: unknown = history.state;
    const base = state !== null && typeof state === 'object' ? state : {};
    const open = doors(root)
      .filter((door) => door.open)
      .map((door) => door.id);
    history.replaceState({ ...base, doors: open }, '');
  };

  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const returning = navigation?.type === 'reload' || navigation?.type === 'back_forward';
  if (returning) {
    const saved = (history.state as DoorHistory | null)?.doors;
    if (Array.isArray(saved)) {
      for (const door of doors(root)) if (saved.includes(door.id)) door.open = true;
    }
  } else if (location.hash) {
    openTo(location.hash);
  }

  // `toggle` kabarmaz; yakalama aşamasında kökten bütün kapılar için dinlenir.
  root.addEventListener('toggle', record, true);

  document.addEventListener(
    'click',
    (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const hash = samePageHash(link);
      if (hash) openTo(hash);
    },
    true,
  );
  addEventListener('hashchange', () => openTo(location.hash));

  // Yazdırma: kapılar ve türetimin adımları açılır, yazdırma bitince yalnızca bu yüzden açılanlar kapanır.
  let openedForPrint: HTMLDetailsElement[] = [];
  addEventListener('beforeprint', () => {
    openedForPrint = [...root.querySelectorAll('details')].filter((details) => !details.open);
    for (const details of openedForPrint) details.open = true;
  });
  addEventListener('afterprint', () => {
    for (const details of openedForPrint) details.open = false;
    openedForPrint = [];
  });
}
