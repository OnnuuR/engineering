/**
 * Derinleş kapılarının (`details[data-door]`, `Door.astro`) sayfa davranışı:
 *
 * - Açık kapılar geçmiş kaydına yazılır (`history.state.doors`, her açılıp kapanmada
 *   `replaceState`; kayıttaki başka anahtarlar korunur). Yenilemede ve geri/ileri gezinmede
 *   kapıları bu modül değil, kavram sayfasında son kapının ardındaki satır içi betik açar:
 *   ayrıştırma sırasında, yani ilk boyamadan ve tarayıcı eski kaydırma konumunu geri yüklemeden
 *   önce; kayıtta açık kapı varsa başlıktaki betik boyamayı ayrıştırma bitene dek (en çok
 *   bir saniye) bekletir. Ayrıştırma bir saniye içinde biterse ilk kare kapıyı açık ve öğrenciyi
 *   eski konumunun yakınında gösterir, sayfanın başını göstermez; bir saniye aşılırsa (yavaş HTML
 *   ya da yavaş ayrıştırma) sayfanın başı kapı kapalıyken boyanır, ayrıştırma bitince görünüm bir
 *   kez eski konuma atlar ve kapı açık olur. Anahtar (`doors`) ve seçici o betikte de yazılıdır;
 *   yenileme testi ikisini birlikte sınar. Yeni bir ziyaret kaydı okumaz, bütün kapılar kapalı
 *   başlar; ziyaretler arasında hiçbir şey saklanmaz.
 * - Kapalı bir kapının içindeki hedefe giden bağlantı, hedefi saran kapıları açar; kapının
 *   kendisine giden bağlantı o kapıyı açar. İçerideki hedef için Chromium bunu kendisi yapar,
 *   kapının kendisi için yapmaz; burası ikisini de yapar ve yalnızca açar, kaydırmaz: kaydırma
 *   tarayıcının kendi çapa kaydırmasıdır. Tıklamada yakalama aşamasında, yani tarayıcı
 *   kaydırmadan önce çalışır (aynı bağlantıya ikinci tıklamada da). Yüklemede yalnızca yeni
 *   gezinmede açar; yenilemede ve geri/ileri gezinmede geçmiş kaydından başka bir şey yapmaz.
 *   Yüklemedeki betik kaydırmaları laboratuvarın `keepHashTarget` düzeltmesi ile ada yuvasının
 *   bırakılmasıdır (`lib/layout/hold.ts`, yalnızca yuva okurun üstündeyse). Tıklama
 *   dışındaki parça gezinmesinde (`hashchange`) kapı geç açılır; o zaman kaydırma bir kez
 *   yeniden yapılır.
 * - Yazdırırken bütün kapılar açılır, sonra eski hâllerine döner.
 *
 * Sayfa betiği bunu olabildiğince erken çağırır (modül betiği: ayrıştırma bitince, `load`
 * olayından önce; ilk boyamadan sonra olabilir, bu yüzden yeniden açma burada değildir).
 */

const DOOR = 'details[data-door]';

function doors(root: ParentNode): HTMLDetailsElement[] {
  return [...root.querySelectorAll<HTMLDetailsElement>(DOOR)];
}

/**
 * Hedefi saran bütün `<details>` öğelerini açar. Hedef kapının kendisiyse (`#ornek`) o kapı da
 * açılır: bağlantı bölümü göstermek ister. Chromium kapının kendisini açmaz; kapalı kapı sayfanın
 * sonuna yakınsa altında hedefi ekranın üstüne getirecek kadar sayfa kalmaz. Bir şey açtıysa `true`.
 */
function openAround(target: Element): boolean {
  const closed: HTMLDetailsElement[] = [];
  if (target.matches(DOOR) && !(target as HTMLDetailsElement).open) closed.push(target as HTMLDetailsElement);
  for (let details = target.parentElement?.closest('details'); details; details = details.parentElement?.closest('details')) {
    if (!details.open) closed.push(details);
  }
  for (const details of closed) details.open = true;
  return closed.length > 0;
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

function openTo(hash: string): Element | null {
  const target = targetOf(hash);
  return target && openAround(target) ? target : null;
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

  // Yenilemede ve geri/ileri gezinmede kapıları sayfadaki satır içi betik zaten açtı (kayıttan).
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const returning = navigation?.type === 'reload' || navigation?.type === 'back_forward';
  if (!returning && location.hash) openTo(location.hash);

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
  // Tıklama dışındaki parça gezinmesi (adres çubuğu, `location.hash`, parçalar arasında geri/ileri)
  // yakalama aşamasından geçmez: tarayıcı kaydırmaya kapı kapalıyken başlar ve kısa sayfada kırpar.
  // Kapı burada açıldıysa çapa kaydırması bir kez yeniden yapılır (`scroll-margin` ve CSS'in
  // `scroll-behavior` ayarı geçerli); tıklamadaki konumun aynısı. Yüklemede çalışmaz.
  addEventListener('hashchange', () => {
    openTo(location.hash)?.scrollIntoView();
  });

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
