import { DEVICE_INDEPENDENT, expect, test, type Page } from './support/test';
import { RESERVE_TOLERANCE, RESERVE_WIDTHS } from '@/lib/layout/reserve-ladder';
import {
  answerQuizWrongOf,
  BERNOULLI,
  CONCEPTS,
  islandsSettled,
  openAdvanced,
  predictOn,
  seedStorage,
  slider,
  stickyBottom,
  type ConceptFixture,
} from './support/concepts';
import { openDoors } from './support/doors';
import { applyWideText, enlargeText } from './support/wide-text';

/**
 * Yerleşimin dayanıklılığı: büyütülmüş yazı, geniş sistem yazı tipi, klavye, zorunlu
 * renkler ve parmakla dokunma. Buradaki her test, tek bir makinenin yazı tipinde ve
 * varsayılan yazı boyutunda görünmeyen bir kusuru yakalar.
 */
const COURSE = '/makine/akiskanlar-mekanigi/';

/** Ölçümden önce geçişler kapatılır: yarım kalmış bir geçişin ortasındaki yerleşim ölçülmesin. */
const NO_TRANSITIONS = '*, *::before, *::after { transition: none !important; }';

/** Sayfa yana kaymıyor: belgenin genişliği görünüm alanını aşmaz. */
async function expectNoSidewaysScroll(page: Page, where: string): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
      message: `${where}: sayfa yana taşıyor (px)`,
    })
    .toBe(0);
}

/**
 * Elle yazılmış, sayı ve birim taşıyan kısa metinler: özet kartları, varsayımlar, "Nerede bozulur?".
 * Son ikisi Derinleş'in türetim kapısındadır; kapılar önce açılır.
 */
async function authoredText(page: Page): Promise<string> {
  await openDoors(page);
  return page
    .locator('#akilda-kalsin .card p, #turetim .assumptions li, #turetim .breaks div')
    .evaluateAll((nodes) => nodes.map((node) => node.textContent ?? '').join('\n'));
}

/**
 * Tekrar kuyruğuna vadesi gelmiş kartlar koyar ve ilk kartın arka yüzünü açar. Kartlar quiz
 * yerine doğrudan depoya yazılır; kayıt iki gün öncesine tarihlenir ki ilk tekrarın ne zaman
 * istendiğinden bağımsız olarak vadesi gelmiş olsun.
 */
async function openReviewCardBack(page: Page): Promise<void> {
  await page.goto('/tekrar/');
  await expect(page.getByRole('heading', { name: 'Henüz kart eklemedin' })).toBeVisible();
  const cards = (await (await page.request.get('/veri/kartlar.json')).json()) as Record<string, unknown>;
  await page.evaluate(async (cardKeys) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('atlas');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction('enrollments', 'readwrite');
    for (const cardKey of cardKeys) {
      transaction
        .objectStore('enrollments')
        .put({ cardKey, conceptId: cardKey.split('#')[0], enrolledAt: Date.now() - 2 * 24 * 60 * 60_000 });
    }
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }, Object.keys(cards).slice(0, 2));
  await page.reload();
  await page.getByRole('button', { name: 'Cevabı göster' }).click();
  await expect(page.locator('.grades')).toBeVisible();
}

/**
 * Klavyeyle sondan başa (Shift+Tab) dolaşır ve üstü yapışkan bir çubukla örtülen durakları
 * döndürür. Odak çerçevesi de sayılır: öğenin 5 px üstü (3 px çerçeve + 2 px boşluk) çubuğun
 * altında kalıyorsa çerçevenin üst kenarı görünmez.
 */
async function stopsUnderStickyBars(page: Page): Promise<{ stops: number; covered: string[] }> {
  await page.locator('main a[href], main button').last().focus();
  const covered: string[] = [];
  let stops = 0;
  for (; stops < 200; stops++) {
    await page.keyboard.press('Shift+Tab');
    const stop = await page.evaluate(async () => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      // Bir kare beklenir: odakla değişen konum (atlama bağlantısı) bir sonraki karede yerine oturur.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      // Yerel girdisi görünmez tutulan denetimlerde (bölmeli seçim gibi) görünen kutu, girdiyi saran etikettir.
      const target = element.closest('label') ?? element;
      const box = target.getBoundingClientRect();
      // Atlama bağlantısı sayılmaz: odaklanınca çubukların üstünde çizilir.
      if (element.matches('.skip-link')) return { label: 'atlama bağlantısı', under: false };
      const bars = Array.from(document.querySelectorAll('.site-header, .toc')).filter(
        (bar) => getComputedStyle(bar).position === 'sticky' && !bar.contains(element),
      );
      const under = bars.some((bar) => {
        const rect = bar.getBoundingClientRect();
        return rect.bottom > box.top - 5 && rect.top < box.bottom;
      });
      return { label: `<${element.tagName.toLowerCase()}> ${(target.textContent?.trim() || element.id).slice(0, 40)}`, under };
    });
    if (!stop) break;
    if (stop.under) covered.push(stop.label);
  }
  return { stops, covered };
}

test.describe('yapışkan çubuklar', () => {
  test.beforeEach(async ({ page }) => {
    // Kaydırma anında bitsin; ölçüm yumuşak kaydırmanın ortasına denk gelmesin.
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  for (const concept of CONCEPTS) {
    // Telefonda başlık yapışkan değildir: büyütülmüş yazıda menü alt satıra iner ve yapışkan bir
    // başlık ekranın üçte birini, yarısını kaplayıp gidilen başlığı ve odaklanan denetimi örterdi.
    for (const percent of [130, 200]) {
      test(`${concept.key}: telefonda yazı %${percent} büyükken hiçbir çubuk içeriği örtmez`, async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 740 });
        await page.goto(concept.url);
        await islandsSettled(page);
        await predictOn(page, concept);
        await openDoors(page);
        await enlargeText(page, percent);

        const { stops, covered } = await stopsUnderStickyBars(page);
        expect(stops).toBeGreaterThan(30);
        expect(covered).toEqual([]);

        await page.locator('.toc a[href="#formul"]').click();
        await expect(page).toHaveURL(/#formul$/);
        const heading = page.locator('#formul h2');
        await expect(heading).toBeInViewport({ ratio: 1 });
        // Başlığın ortasındaki noktada gerçekten başlık var; üstünü bir çubuk örtmüyor.
        const onTop = await heading.evaluate((h2) => {
          const box = h2.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return hit !== null && (h2.contains(hit) || hit.contains(h2)) && !hit.closest('.site-header, .toc');
        });
        expect(onTop).toBe(true);

        // Sayfa kaydırılmışken ekranın üstünde yapışmış bir şey kalmaz.
        expect(await stickyBottom(page)).toBe(0);
      });
    }

    test(`${concept.key}: geniş ekranda kaydırma payı iki çubuğun gerçek yüksekliğini karşılar; odak çerçevesi de örtülmez`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(concept.url);
      await islandsSettled(page);
      await page.locator('#quiz').scrollIntoViewIfNeeded();
      const bars = await stickyBottom(page);
      // Başlık ile içindekiler çubuğu yapışıktır.
      expect(bars).toBeGreaterThan(100);
      const padding = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop));
      // Pay, çubukların alt kenarından odak çerçevesi kadar (3 px + 2 px) fazladır.
      expect(padding).toBeGreaterThanOrEqual(bars + 5);

      await predictOn(page, concept);
      await openDoors(page);
      const { stops, covered } = await stopsUnderStickyBars(page);
      expect(stops).toBeGreaterThan(30);
      expect(covered).toEqual([]);
    });
  }

  // Tarayıcı klavyeyle odaklanan kontrolü ortalar; çizim o sırada çubukların altına kayıyordu
  // (1280x800'de yarısı). Öğrenci değiştirdiği değerin sonucunu görmeli. Tezgâhtaki her kontrol
  // ("Gelişmiş" altındakiler, görev satırı dahil) iki yönden, ekranın öbür ucundan gelinerek sınanır.
  // Kontrol ile çizim ekrana birlikte sığıyorsa çizimin hiçbir satırı örtülmez; sığmıyorsa kontrol
  // ekranın altına oturur ve çizimin yalnızca sığmayan kısmı ekran dışında kalır.
  for (const { width, height } of [
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
  ]) {
    for (const concept of CONCEPTS) {
      test(`${concept.key}: ${width}x${height}: klavyeyle tezgâhtaki her kontrole geçince çizim gereğinden fazla örtülmez`, async ({
        page,
      }) => {
        // Saat durur: gösterinin sonunda kendiliğinden çıkan görev satırı (bir düğme, ipucunun yerini
        // alır, tezgâhın boyu değişmez) dolaşma boyunca kalkmaz.
        await page.clock.install();
        await page.setViewportSize({ width, height });
        await page.goto(concept.url);
        await islandsSettled(page);
        await predictOn(page, concept);
        await openAdvanced(page);
        await page.locator('[data-sim-stage]').scrollIntoViewIfNeeded();
        await page.clock.runFor(2000);
        await expect(page.locator('.toolbar .status')).toHaveText(/görev seni bekliyor/);

        /** Sekme sırasındaki kontroller; bir radyo grubundan yalnızca seçili olan. */
        const order = 'a[href], button, input, select, summary, textarea';
        const controls = await page.locator(`[data-sim-bench] :is(${order})`).evaluateAll((elements) =>
          elements
            .filter((element) => {
              const control = element as HTMLInputElement;
              return control.getClientRects().length > 0 && control.tabIndex >= 0 && !(control.type === 'radio' && !control.checked);
            })
            .map((element) => {
              element.setAttribute('data-test-stop', '');
              return (element.textContent?.trim() || (element as HTMLInputElement).type).slice(0, 30);
            }),
        );
        expect(controls.length).toBeGreaterThan(concept.sliders.length + 4);
        const stops = page.locator('[data-test-stop]');

        for (let index = 0; index < controls.length; index++) {
          for (const backwards of [false, true]) {
            const where = `${controls[index]} (${backwards ? 'Shift+Tab' : 'Tab'})`;
            // Ekranın öbür ucundan, sekme sırasında bir önceki (ya da sonraki) durağa odaklanılır.
            await stops.nth(index).evaluate(
              (target, { back, selector }) => {
                const all = [...document.querySelectorAll<HTMLInputElement>(selector)].filter(
                  (element) =>
                    element.getClientRects().length > 0 &&
                    element.tabIndex >= 0 &&
                    !element.disabled &&
                    !(element.type === 'radio' && !element.checked),
                );
                window.scrollTo({ top: back ? document.documentElement.scrollHeight : 0, behavior: 'instant' });
                all[all.indexOf(target as HTMLInputElement) + (back ? 1 : -1)]?.focus({ preventScroll: true });
              },
              { back: backwards, selector: order },
            );
            await page.keyboard.press(backwards ? 'Shift+Tab' : 'Tab');
            await expect(stops.nth(index), where).toBeFocused();
            const seen = await stops.nth(index).evaluate((control) => {
              const stage = (document.querySelector('[data-sim-stage]') as Element).getBoundingClientRect();
              const box = (control.closest('label') ?? control).getBoundingClientRect();
              const bars = Math.max(
                0,
                ...Array.from(document.querySelectorAll('.site-header, .toc'))
                  .filter((bar) => getComputedStyle(bar).position === 'sticky')
                  .map((bar) => bar.getBoundingClientRect().bottom),
              );
              const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
              return {
                // Kontrolün alt kenarı, kaydırma payının altında ekranın alt kenarına 16 px kalana dek sığar mı?
                fits: box.bottom - stage.top <= window.innerHeight - padding - 16,
                covered: Math.max(0, bars - stage.top),
                // Kontrolün üstü çubukların altında kalmaz; odak çerçevesi (3 px + 2 px) da sayılır.
                top: box.top - 5 - bars,
                below: window.innerHeight - box.bottom,
              };
            });
            expect(seen.top, `${where}: kontrolün üstü çubukların altında`).toBeGreaterThanOrEqual(0);
            expect(seen.below, `${where}: kontrol ekranın altında`).toBeGreaterThanOrEqual(0);
            if (seen.fits) expect(seen.covered, `${where}: çizimin örtülen kısmı (px)`).toBe(0);
            else expect(seen.below, `${where}: kontrol ekranın altına oturmadı (px)`).toBeLessThanOrEqual(20);
          }
        }
      });
    }
  }

  // Telefonda (360 px) içindekiler şeridi yana kayar; son görünen bağlantı kenarda temiz bitse devamı
  // olduğu anlaşılmazdı. Kaydırılabilen yönün kenarı solar (yalnızca son iki harfi soldurmak
  // yetmiyordu), ama okunabilen bir bağlantıyı silmez. Kenarda kesilen bağlantı devamın işaretidir:
  // solma onun görünen kısmını örter (en az 40 px) ve ötesine geçmez. Kenar iki bağlantının
  // arasındaki boşluğa düşüyorsa solma en yakın bağlantıya uzanır, en çok yarısını örter.
  // Sığan şeritte kenar solmaz. Şerit çekirdeğin bölümlerini ve tek bir "Derinleş" bağlantısını
  // taşır; 768 px'te artık sığar, bu yüzden taşma telefon genişliğinde sınanır.
  for (const concept of CONCEPTS) {
    test(`${concept.key}: içindekiler şeridi sığmayınca kaydırılabilen yönün kenarı solar, okunabilen bağlantıyı silmez`, async ({
      page,
    }) => {
      const list = page.locator('.toc ul');
      /** İki kenarın solması [px], kenara düşen durum ve kuralın çiğnendiği yerler. */
      const edges = () =>
        list.evaluate((element) => {
          const style = getComputedStyle(element);
          const box = element.getBoundingClientRect();
          const links = [...element.querySelectorAll('a')].map((link) => link.getBoundingClientRect());
          const cap = 0.4 * box.width;
          const breaches: string[] = [];
          /** Bağlantıların kenara göre yakın ve uzak uçları (kenarın dışında eksi). */
          const judge = (name: string, fade: number, spans: Array<{ near: number; far: number }>) => {
            if (fade === 0) return 'yok';
            const clipped = spans.find((span) => span.near < 0 && span.far > 0);
            if (clipped) {
              const wanted = Math.min(Math.max(clipped.far, 40), cap);
              if (Math.abs(fade - wanted) > 1) breaches.push(`${name}: kesilen bağlantı ${clipped.far} px görünüyor, solma ${fade} px`);
              return 'kesik';
            }
            const next = spans.filter((span) => span.near >= 0).sort((a, b) => a.near - b.near)[0];
            if (!next) return 'boş';
            if (fade <= next.near) breaches.push(`${name}: solma ${fade} px bağlantıya (${next.near} px) varmıyor`);
            if (fade > next.near + (next.far - next.near) / 2 + 1) breaches.push(`${name}: solma ${fade} px bağlantının yarısını aşıyor`);
            return 'boşluk';
          };
          const start = parseFloat(style.getPropertyValue('--fade-start')) || 0;
          const end = parseFloat(style.getPropertyValue('--fade-end')) || 0;
          return {
            start,
            end,
            startCase: judge('baş', start, links.map((link) => ({ near: link.left - box.left, far: link.right - box.left }))),
            endCase: judge('son', end, links.map((link) => ({ near: box.right - link.right, far: box.right - link.left }))),
            breaches,
            masked: style.maskImage !== 'none',
          };
        });
      /** Şeridi kaydırır: ortaya, sona ya da bir kenarı iki bağlantının arasındaki boşluğa getirerek. */
      const scrollTo = (place: 'middle' | 'end' | 'gap-start' | 'gap-end') =>
        list.evaluate((element, where) => {
          const box = element.getBoundingClientRect();
          const links = [...element.querySelectorAll('a')].map((link) => link.getBoundingClientRect());
          const max = element.scrollWidth - element.clientWidth;
          // Kenarı bir bağlantının hemen önündeki (baş) ya da hemen ardındaki (son) 4 px'lik boşluğa
          // getiren kaydırmalar; iki yönde de devamı kalanlar.
          const inside = (lefts: number[]) => lefts.filter((left) => left > 1 && left < max - 1);
          const before = inside(links.map((link) => element.scrollLeft + link.left - box.left - 2));
          const after = inside(links.map((link) => element.scrollLeft + link.right - box.right + 2));
          const left = {
            middle: max / 2,
            end: max,
            'gap-start': before[0] ?? Number.NaN,
            'gap-end': after.at(-1) ?? Number.NaN,
          }[where];
          if (Number.isNaN(left)) throw new Error(`${where}: şeridin ortasında böyle bir boşluk yok`);
          element.scrollTo({ left, behavior: 'instant' });
        }, place);

      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(concept.url);
      expect(await list.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeGreaterThan(40);

      // Başta yalnızca sondaki kenar solar.
      await expect.poll(async () => (await edges()).end).toBeGreaterThanOrEqual(40);
      expect(await edges()).toMatchObject({ start: 0, masked: true, breaches: [] });

      // Ortada iki kenar birden; ayrıca kenarın iki bağlantı arasına düştüğü iki yer ve sonda yalnızca baştaki kenar.
      const seen = new Set<string>();
      for (const { place, start, end } of [
        { place: 'middle', start: true, end: true },
        { place: 'gap-start', start: true, end: true },
        { place: 'gap-end', start: true, end: true },
        { place: 'end', start: true, end: false },
      ] as const) {
        await scrollTo(place);
        await expect
          .poll(async () => {
            const now = await edges();
            return { start: now.start > 0, end: now.end > 0, breaches: now.breaches };
          }, { message: place })
          .toEqual({ start, end, breaches: [] });
        const now = await edges();
        expect(now.masked).toBe(true);
        seen.add(now.startCase).add(now.endCase);
        if (place === 'gap-start') expect(now.startCase, place).toBe('boşluk');
        if (place === 'gap-end') expect(now.endCase, place).toBe('boşluk');
      }
      // Kenarda kesilen bağlantının durumu da sınandı.
      expect(seen.has('kesik')).toBe(true);

      // Şerit sığınca (geniş ekran ya da döndürülen tablet) hiçbir kenar solmaz.
      await page.setViewportSize({ width: 1280, height: 800 });
      expect(await list.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
      await expect.poll(edges).toMatchObject({ start: 0, end: 0, masked: false });
    });
  }

  // Çubuklar yarı saydamdır; bulanıklık olmazsa altlarından kayan metin etiketlerine karışır.
  // Derleme, bildirimi tarayıcının tanımadığı önekli biçime indirgerse hesaplanan değer `none` olur.
  test('geniş ekranda yapışkan çubukların arkası bulanıktır', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(BERNOULLI.url);
    await islandsSettled(page);
    for (const selector of ['.site-header', '.toc']) {
      const bar = page.locator(selector);
      expect(await bar.evaluate((element) => getComputedStyle(element).position), selector).toBe('sticky');
      expect(await bar.evaluate((element) => getComputedStyle(element).backdropFilter), selector).toMatch(/blur\(/);
    }
  });
});

test.describe('kavram sayfasının düzeni', () => {
  for (const concept of CONCEPTS) {
    test(`${concept.key}: "Akılda kalsın" quizden sonra gelir; içindekiler aynı sırayı izler`, { tag: DEVICE_INDEPENDENT }, async ({ page }) => {
      await page.goto(concept.url);
      const sections = await page.locator('article > section[id]').evaluateAll((nodes) => nodes.map((node) => node.id));
      // Özet kartları quizin üstünde dursaydı sorular hatırlamayı değil, aynı ekrandaki cevabı okumayı ölçerdi.
      // Çekirdek "Akılda kalsın" ile biter; ardından Derinleş gelir.
      expect(sections.slice(-3)).toEqual(['quiz', 'akilda-kalsin', 'derinles']);
      const links = await page.locator('.toc a').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')));
      expect(links).toEqual(sections.map((id) => `#${id}`));
    });

    test(`${concept.key}: elle yazılmış değer ile birimi satır sonunda ayrılmaz`, { tag: DEVICE_INDEPENDENT }, async ({ page }) => {
      await page.goto(concept.url);
      // İçerik dosyalarında sıradan boşlukla yazılır ("≈ 0,5 kPa"); şema bağlar.
      const authored = await authoredText(page);
      expect(authored).toMatch(concept.units);
      // Sıradan boşlukla kalan hiçbir değer-birim çifti yoktur: iki sayfanın yazdığı birimlerin hepsi.
      expect(authored).not.toMatch(/\d (?:[kMG]?Pa|bar|atm|k?N|kg\/m³|m\/s²?|[ckm]?m[²³]?|ton|litre)(?!\p{L})/u);
      // Katsayı da sayısından ayrılmaz ("4 katına").
      expect(authored).not.toMatch(/\d katı(?:na|yla|ndan|dır)?(?!\p{L})/u);
    });
  }

  test('geniş ekranda dört "Akılda kalsın" kartı 2 × 2 dizilir; son kart tek başına kalmaz', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(BERNOULLI.url);
    const cards = page.locator('#akilda-kalsin .sticky > li');
    await expect(cards).toHaveCount(4);
    const boxes = await cards.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { left, top } = node.getBoundingClientRect();
        return { left: Math.round(left), top: Math.round(top) };
      }),
    );
    const [first, second, third, fourth] = boxes;
    expect(second?.top).toBe(first?.top);
    expect(second?.left).toBeGreaterThan(first?.left ?? 0);
    expect(third).toEqual({ left: first?.left, top: fourth?.top });
    expect(fourth?.left).toBe(second?.left);
    expect(third?.top).toBeGreaterThan(first?.top ?? 0);
  });

  test('alt başlık, üstündeki kart yığınına ya da adım listesine yapışmaz', async ({ page }) => {
    await page.goto(BERNOULLI.url);
    // Türetim kapısında: diğer formüllerin kartlarından sonra "Türetim", adımlardan sonra "Varsayımlar".
    await openDoors(page);
    for (const selector of ['#turetim .prose > .stack + h3', '#turetim .prose > ol.steps + h3']) {
      const gap = await page.locator(selector).evaluate((heading) => {
        const previous = heading.previousElementSibling;
        if (!previous) throw new Error('alt başlıktan önce bir öğe olmalı');
        return heading.getBoundingClientRect().top - previous.getBoundingClientRect().bottom;
      });
      expect(gap, selector).toBeGreaterThanOrEqual(24);
    }
  });

  test('etiketler ve notlar olanı söyler', { tag: DEVICE_INDEPENDENT }, async ({ page }) => {
    await page.goto(BERNOULLI.url);
    await openDoors(page);
    // Kart baştan beri açıktır; görev onu açmaz, yalnızca işaretler.
    await expect(page.locator('.unlocked-tag').first()).toHaveText('Görevde gördün');
    // "Ölçek" çizimin ölçeği, "büyüklük" de tablodaki nicelik için kullanılır; kart türleri onlarla karışmaz.
    const kinds = await page.locator('#akilda-kalsin .eyebrow').allTextContents();
    expect(kinds.length).toBeGreaterThanOrEqual(3);
    expect(kinds).toContain('Ölçekleme');
    expect(kinds).toContain('Büyüklük mertebesi');
    expect(kinds).not.toContain('Ölçek');
    expect(kinds).not.toContain('Büyüklük');
    // Hakem uyarısı yazılım jargonu ("birim testli") kullanmaz ve etiketle aynı sözcüğü ("hakem") taşır.
    // Uyarı Kaynaklar kapısındadır; başlıktaki kısa etiket ona bağlanır.
    await expect(page.locator('header .meta a[href="#hakem-notu"]')).toHaveText('Hakem bekliyor');
    const notice = page.locator('#kaynaklar #hakem-notu');
    await expect(notice).toContainText('Bu sayfa henüz hakem (alan uzmanı) incelemesinden geçmedi.');
    await expect(notice).toContainText('otomatik testlerle denetlenen fizik modelinden');
    // "Ma" ilk geçtiği yerde açılır: varsayım listesi kısaltmayı adıyla birlikte verir.
    await expect(page.locator('#turetim .assumptions')).toContainText('gazlarda Mach sayısı Ma');
    // Not üç ayrı durumda görünür; yalnızca ikisini sayan bir parantez yanlış nedeni gösterirdi.
    const note = page.locator('.model-note');
    await expect(note).toContainText('Nedeni simülasyondaki uyarıda yazıyor.');
    await expect(note).not.toContainText('kavitasyon');
  });

  test('alt bilgi, sitede olmayan bir bildirim yolunu göstermez', { tag: DEVICE_INDEPENDENT }, async ({ page }) => {
    await page.goto('/');
    const footer = page.locator('.site-footer');
    await expect(footer).toContainText('İçerikler hakem (alan uzmanı) incelemesinden geçmeden "Hakemli" etiketi almaz.');
    await expect(footer).not.toContainText('bildir');
  });

  test('ders sayfası kavram sayısını Türkçe söz dizimiyle verir', { tag: DEVICE_INDEPENDENT }, async ({ page }) => {
    await page.goto(COURSE);
    await expect(page.locator('main')).toContainText(/Planlanan \d+ kavramdan \d+ tanesi hazır\./);
  });

  test(
    'ana sayfa ve disiplin sayfasındaki özetler TDK yazımıyla ve eksiksiz tamlamayla yazılır',
    { tag: DEVICE_INDEPENDENT },
    async ({ page }) => {
      await page.goto('/');
      // "kontrole makine mühendisliğinin" diye okunmasın: "…-den …-e kadar".
      await expect(page.locator('main')).toContainText('termodinamikten kontrole kadar makine mühendisliğinin temel teorisi');
      await page.goto('/makine/');
      await expect(page.locator('main')).toContainText('Hareket hâlindeki cisimler');
      // Alt simge sayfanın geri kalanındaki gibi Unicode ile yazılır (v₁, p₂).
      await expect(page.locator('main')).toContainText('Rulman ömrü: L₁₀');
    },
  );

  test('karşılaştırma işleci iki yanındaki değerden satır sonunda ayrılmaz', { tag: DEVICE_INDEPENDENT }, async ({ page }) => {
    await page.goto(BERNOULLI.url);
    // "Ma > 0,3" sıradan boşlukla yazılır; şema bağlar.
    expect(await authoredText(page)).toMatch(/Ma [<>] 0,3/);
  });
});

test.describe('büyütülmüş yazıda yana taşma', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  // Cevap alanının doğal genişliği (16rem) büyütülmüş yazıda telefon sütunundan geniştir; tek
  // sütunlu ızgaralar içeriklerinin en dar hâli kadar genişlerse bütün sayfa yana kayar.
  // %200, her iki genişlikte aşağıdaki tek testte sınanır.
  const CASES = [
    { width: 360, height: 740, percents: [130, 150] },
    { width: 320, height: 568, percents: [130, 150] },
  ];
  for (const { width, height, percents } of CASES) {
    for (const percent of percents) {
      for (const concept of CONCEPTS) {
        test(`${concept.key}: ${width} px, yazı %${percent}: kavram sayfası yana taşmaz`, async ({ page }) => {
          await page.setViewportSize({ width, height });
          await page.goto(concept.url);
          await islandsSettled(page);
          // Kapalı kapının içi belgenin genişliğine sayılmaz: bütün sayfa Derinleş açıkken ölçülür.
          await openDoors(page);
          await enlargeText(page, percent);
          await expectNoSidewaysScroll(page, 'tahmin kapısı kapalı');

          await predictOn(page, concept);
          await expectNoSidewaysScroll(page, 'simülasyon açık');

          // Simülasyonun uç durumları: en uzun uyarılar ve tablodaki gizli metinler.
          for (const state of concept.states) {
            await state.reach(page);
            await expectNoSidewaysScroll(page, state.name);
          }
          // Sonraki adımlar sayfanın örnek durumuyla sürer.
          await page.getByRole('button', { name: 'Sıfırla', exact: true }).click();
          await slider(page, concept).fill(concept.demo.value);

          // "Sıra sende": yanlış bir alan, açık bir ipucu.
          const faded = page.locator('.faded');
          const field = faded.getByRole('textbox').first();
          await expect(field).toBeEnabled();
          await field.fill('1');
          await field.press('Enter');
          await expect(faded.getByText('Tutmadı.')).toBeVisible();
          await faded.getByRole('button', { name: 'İpucu' }).first().click();
          await expectNoSidewaysScroll(page, 'sıra sende, yanlış cevap ve ipucu');

          await answerQuizWrongOf(page, concept);
          await expectNoSidewaysScroll(page, 'quiz, yanlış cevaplar');
        });
      }

      test(`${width} px, yazı %${percent}: tekrar kartı yana taşmaz`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await openReviewCardBack(page);
        await enlargeText(page, percent);
        await expectNoSidewaysScroll(page, 'tekrar kartının arka yüzü');
        // Not düğmeleri sütunlarına sığar: açıklaması ("Zorlanarak hatırladım") düğmeden taşmaz.
        const spill = await page.locator('.grade').evaluateAll((buttons) =>
          buttons.map((button) => button.scrollWidth - button.clientWidth).filter((extra) => extra > 0),
        );
        expect(spill).toEqual([]);
      });
    }
  }

  /**
   * Düğme benzeri yazıda (kapının, hazır ayarların, görev sorularının, quizin seçenekleri, çizimin
   * altındaki satır) sözcük içinden bölünen kelimeler. Kelime, sıradan boşluklar arasındaki parçadır:
   * bağlı değer ile birim ("19,62 kPa'dan") tek parçadır. Bölünmesine yalnızca sayfanın sütunundan
   * geniş olan kelimede izin verilir; daha darsa düzen ona bir satır açmalıydı.
   */
  const wordsBrokenInButtons = (page: Page): Promise<string[]> =>
    page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.cssText = 'position: absolute; visibility: hidden; white-space: nowrap;';
      document.body.append(probe);
      const broken: string[] = [];
      for (const control of document.querySelectorAll<HTMLElement>('main :is(button, label.segment)')) {
        if (control.getClientRects().length === 0) continue;
        const column = control.closest('.container, .prose')?.clientWidth ?? document.documentElement.clientWidth;
        const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
          for (const match of node.data.matchAll(/[^ \t\n]+/g)) {
            const range = document.createRange();
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            const lines = new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)));
            if (lines.size < 2) continue;
            const style = getComputedStyle(node.parentElement as Element);
            probe.style.font = style.font;
            probe.style.letterSpacing = style.letterSpacing;
            probe.textContent = match[0];
            const width = probe.getBoundingClientRect().width;
            if (width <= column) broken.push(`"${match[0]}" (${Math.round(width)} px, sütun ${column} px): ${control.textContent?.trim().slice(0, 40)}`);
          }
        }
      }
      probe.remove();
      return broken;
    });

  // İki kat yazıda telefonda: kapının seçenekleri sayfayı yana taşırıyordu (320 px), duraklatma düğmesi
  // çizimin altındaki satırdan taşıyordu; hazır ayarlar, görev ve quiz seçenekleri sözcük içinden
  // bölünüyordu. Her durumda iki koşul birlikte sınanır; sayfa bir kez açılır.
  for (const width of [320, 360]) {
    for (const concept of CONCEPTS) {
      test(`${concept.key}: ${width} px, yazı %200: sayfa yana taşmaz, düğme yazısı sözcük içinden bölünmez`, async ({ page }) => {
        await page.setViewportSize({ width, height: 740 });
        // Dönen öğrenci: önceki ziyaretin quiz sonucu kayıtlıdır ve "Son denemen: N / N doğru." satırı
        // quizin başında görünür. Satır bölünebilir olmazsa sayfayı yana taşırırdı.
        const { total } = concept.quiz;
        await seedStorage(page, JSON.stringify({ [concept.id]: { quiz: { correct: total, total, at: '2026-12-01T10:00:00.000Z' } } }));
        await page.goto(concept.url);
        await islandsSettled(page);
        await expect(page.locator('.quiz .last')).toHaveText(`Son denemen: ${total} / ${total} doğru.`);
        await enlargeText(page, 200);
        const expectReadable = async (where: string) => {
          await expectNoSidewaysScroll(page, where);
          expect(await wordsBrokenInButtons(page), where).toEqual([]);
        };
        // İlk ziyaretteki sayfa: Derinleş kapıları kapalı, yalnızca özetleri çizilir.
        await expectReadable('tahmin kapısı ve Derinleş kapıları kapalı');
        // Kapalı kapının içi ölçülmez: kart düğmeleri ve "Sıra sende" de sınansın.
        await openDoors(page);
        await expectReadable('tahmin kapısı kapalı, Derinleş kapıları açık');

        // Kapı cevaplandı: görev soruları açık, "Gelişmiş" altındaki seçimler de görünür.
        await predictOn(page, concept);
        await openAdvanced(page);
        await expectReadable('kapı cevaplandı, görev soruları');

        // Hareket azaltılmamışken sürekli hareketi olan görünüm duraklatma düğmesini de çizer; öğrenci
        // kaydırıcıya dokununca satırda görev yazar.
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.waitForFunction(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
        await slider(page, concept).fill(concept.demo.value);
        // Satır göreve götüren bir düğmedir; adı eylemini de söyler.
        await expect(page.locator('.toolbar .status')).toHaveAccessibleName(/^Görev \d\/\d: .+, (göreve|soruya) git$/);
        await expectReadable('çizimin altındaki satır');
        await page.emulateMedia({ reducedMotion: 'reduce' });

        // Simülasyonun uç durumları: en uzun uyarılar ve tablodaki gizli metinler.
        for (const state of concept.states) {
          await state.reach(page);
          await expectNoSidewaysScroll(page, state.name);
        }
        await page.getByRole('button', { name: 'Sıfırla', exact: true }).click();
        await slider(page, concept).fill(concept.demo.value);

        // "Sıra sende": yanlış bir alan, açık bir ipucu.
        const faded = page.locator('.faded');
        const field = faded.getByRole('textbox').first();
        await expect(field).toBeEnabled();
        await field.fill('1');
        await field.press('Enter');
        await expect(faded.getByText('Tutmadı.')).toBeVisible();
        await faded.getByRole('button', { name: 'İpucu' }).first().click();
        await expectNoSidewaysScroll(page, 'sıra sende, yanlış cevap ve ipucu');

        await answerQuizWrongOf(page, concept);
        await expectReadable('quiz, yanlış cevaplar');
      });
    }
  }

  for (const path of ['/makine/', COURSE, ...CONCEPTS.map((concept) => concept.topicUrl)]) {
    test(`320 px, yazı %200: ${path} yana taşmaz`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(path);
      await enlargeText(page, 200);
      await expectNoSidewaysScroll(page, path);
    });
  }

  // "Yaygın yanılgı: …" etiketi serbest uzunlukta bir başlık taşır; tek satıra zorlanırsa soru
  // kartını, onunla birlikte bütün sayfayı yana taşırır. Varsayılan yazı boyutunda da olur.
  for (const { width, height } of [
    { width: 360, height: 740 },
    { width: 320, height: 568 },
  ]) {
    test(`${width} px: quiz yanlış cevaplanınca sayfa yana taşmaz; metin genişleyince de`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(BERNOULLI.url);
      await islandsSettled(page);
      await openDoors(page);
      // Cevaplanmamış kartlar da sütunlarından geniş değildir (sağ kenarda sayfa payı kalır).
      const column = await page.locator('.quiz').evaluate((quiz) => quiz.getBoundingClientRect().right);
      const cards = await page.locator('.quiz .items > li').evaluateAll((items) => items.map((item) => item.getBoundingClientRect().right));
      expect(cards.length).toBeGreaterThan(3);
      for (const right of cards) expect(right).toBeLessThanOrEqual(column + 0.5);

      await answerQuizWrongOf(page, BERNOULLI);
      await page.addStyleTag({ content: NO_TRANSITIONS });
      await expectNoSidewaysScroll(page, 'varsayılan metin');
      await applyWideText(page);
      await expectNoSidewaysScroll(page, 'genişletilmiş metin');
    });
  }
});

test.describe('klavye', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  // Ada ekrana girince canlansaydı, klavyeyle inen öğrenci ona ekranın çok altındayken ulaşır,
  // kapalı ilk alan atlanır ve odak henüz çalışmayan "İpucu" düğmesine düşerdi.
  for (const concept of CONCEPTS) {
    test(`${concept.key}: Tab ile inen öğrenci "Sıra sende"nin ilk cevap alanına ulaşır`, async ({ page }) => {
      await page.goto(concept.url);
      await islandsSettled(page);
      // Kapalı kapının içi erişilebilirlik ağacında yoktur; alan rolüyle değil CSS ile bulunur.
      const first = page.locator('.faded input').first();
      // Ada, ekrana girmeden ve kapısı kapalıyken canlanır: sayfa hiç kaydırılmadı, kapı açılmadı.
      await expect(first).not.toBeInViewport();
      await expect(first).toBeEnabled();

      /** Tab'a basar, odağın "Sıra sende"nin kapısının özetine ya da adanın içine varıp varmadığını söyler. */
      const tabTo = async (where: 'summary' | 'faded'): Promise<boolean> => {
        for (let presses = 0; presses < 150; presses++) {
          await page.keyboard.press('Tab');
          const at = await page.evaluate(() => {
            const active = document.activeElement;
            if (active?.closest('.faded')) return 'faded';
            return active?.matches('#ornek > summary') ? 'summary' : null;
          });
          if (at === where) return true;
        }
        return false;
      };
      // Kapalı kapının içi sekme sırasında yoktur: öğrenci önce kapının özetine iner ve Enter ile açar.
      expect(await tabTo('summary')).toBe(true);
      await page.keyboard.press('Enter');
      await expect(page.locator('#ornek')).toHaveAttribute('open', '');
      expect(await tabTo('faded')).toBe(true);
      await expect(first).toBeFocused();
    });
  }

  test('yazı alanlarında odak, öteki denetimlerle aynı çerçeveyi alır', async ({ page }) => {
    await page.goto(BERNOULLI.url);
    await islandsSettled(page);
    const ring = (selector: string) =>
      page.evaluate((query) => {
        const style = getComputedStyle(document.querySelector(query) as Element);
        return `${style.outlineStyle} ${style.outlineWidth}`;
      }, selector);

    await openDoors(page);
    const fadedField = page.locator('.faded').getByRole('textbox').first();
    await fadedField.scrollIntoViewIfNeeded();
    await expect(fadedField).toBeEnabled();
    await fadedField.focus();
    expect(await ring('.faded .input:focus-within')).toBe('solid 3px');

    const quiz = page.locator('.quiz');
    await quiz.getByRole('textbox').first().focus();
    expect(await ring('.quiz .input:focus-within')).toBe('solid 3px');

    // Kendini açıklama kutusu quiz bitince çıkar: kalan sorular da cevaplanır.
    await answerQuizWrongOf(page, BERNOULLI);
    for (const numeric of await quiz.locator('.numeric input').all()) {
      await numeric.fill('1');
      await numeric.press('Enter');
    }
    const explain = quiz.locator('textarea');
    await explain.focus();
    expect(await ring('.quiz textarea:focus')).toBe('solid 3px');
  });
});

test.describe('zorunlu renkler', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  });

  /** Kavram sayfasını açar ve simülasyonun kilidini kaldırır. */
  async function openSim(page: Page, concept: ConceptFixture): Promise<void> {
    await page.goto(concept.url);
    await islandsSettled(page);
    await predictOn(page, concept);
  }

  /** Sistem renginin (Highlight, Canvas…) bu temadaki karşılığı. */
  const systemColor = (page: Page, name: string) =>
    page.evaluate((keyword) => {
      const probe = document.createElement('div');
      probe.style.cssText = `forced-color-adjust: none; background-color: ${keyword};`;
      document.body.append(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    }, name);
  const background = (page: Page, selector: string) =>
    page.locator(selector).first().evaluate((element) => getComputedStyle(element).backgroundColor);

  // Zorunlu renklerde dolgu, çerçeve rengi ve gölge silinir: seçili durum yalnızca onlarla gösterilirse
  // seçili olan ötekilerle aynı görünür. Seçim sistemin vurgu rengiyle (Highlight) boyanır.
  test('seçili akışkan sistemin vurgu rengiyle gösterilir', async ({ page }) => {
    await openSim(page, BERNOULLI);
    const highlight = await systemColor(page, 'Highlight');
    expect(highlight).not.toBe(await systemColor(page, 'Canvas'));
    await expect(page.locator('.segment.selected')).toHaveCount(1);
    expect(await background(page, '.segment.selected')).toBe(highlight);
    expect(await background(page, '.segment:not(.selected)')).not.toBe(highlight);
  });

  for (const concept of CONCEPTS) {
    test(`${concept.key}: basılı vurgu düğmesi sistemin vurgu rengiyle gösterilir`, async ({ page }) => {
      await openSim(page, concept);
      const toggles = page.locator('.hl-toggles button');
      await toggles.first().click();
      await expect(toggles.first()).toHaveAttribute('aria-pressed', 'true');
      const highlight = await systemColor(page, 'Highlight');
      expect(await background(page, '.hl-toggles button[aria-pressed="true"]')).toBe(highlight);
      expect(await background(page, '.hl-toggles button[aria-pressed="false"]')).not.toBe(highlight);
    });
  }
});

test.describe('telefonda gezinme hedefleri', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  const heights = (page: Page, selector: string) =>
    page.locator(selector).evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));

  test('konum bağlantıları alt alta gelen satırlarda da tutulabilir', async ({ page }) => {
    await page.goto(BERNOULLI.url);
    const links = await heights(page, '.crumbs a');
    expect(links.length).toBeGreaterThanOrEqual(4);
    for (const height of links) expect(height).toBeGreaterThanOrEqual(24);
  });

  test('kavram listesinde bütün satır bağlantıdır', async ({ page }) => {
    await page.goto(COURSE);
    const rows = await page.locator('.concepts li:has(a)').evaluateAll((items) =>
      items.map((item) => {
        item.scrollIntoView({ block: 'center', behavior: 'instant' });
        const box = item.getBoundingClientRect();
        const link = item.querySelector('a');
        // Satırın başlıktan uzak iki köşesi de bağlantıya gider.
        const corners = [
          document.elementFromPoint(box.left + 6, box.bottom - 6),
          document.elementFromPoint(box.right - 6, box.top + 6),
        ];
        return { height: box.height, whole: corners.every((hit) => hit !== null && hit.closest('a') === link) };
      }),
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.whole).toBe(true);
      expect(row.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('ders kartında başlık bağlantısı ve "Öne çıkan kavramlar" en az 44 px yüksekliğindedir', async ({ page }) => {
    await page.goto('/makine/');
    const titles = await heights(page, '.courses .head h3 a');
    const summaries = await heights(page, '.courses summary');
    expect(titles.length).toBeGreaterThan(0);
    expect(summaries.length).toBeGreaterThan(5);
    for (const height of [...titles, ...summaries]) expect(height).toBeGreaterThanOrEqual(44);
    // Açılır ok yerinde kalır: başlık hâlâ bir liste öğesi gibi çizilir.
    expect(await page.locator('.courses summary').first().evaluate((summary) => getComputedStyle(summary).display)).toBe('list-item');
  });
});

test.describe('adalar için ayrılan yer', () => {
  /**
   * Her kademenin başında ve son genişliğinde (bir sonraki kademeden bir piksel önce) sınanır: değer
   * kademenin başında ölçülür, ada ise aralıkta genellikle daralır; en büyük sapma çoğunlukla aralığın sonundadır.
   * Aradaki genişlikleri ve dar yazı tipini `pnpm reserve --check` süpürür; CI'da çalışmaz.
   */
  const WIDTHS = [...RESERVE_WIDTHS, ...RESERVE_WIDTHS.slice(1).map((width) => width - 1)].sort((a, b) => a - b);
  const heightOf = (page: Page, selector: string) =>
    page.locator(selector).evaluate((element) => element.getBoundingClientRect().height);

  // Yükseklik metnin satır kırılımına, o da genişliğe bağlıdır: ayrılan yer genişliğe göre kademelidir.
  // Genişlikler şablonun okuduğu merdivenden gelir: sınanmayan bir kademe eklenemez.
  for (const concept of CONCEPTS) {
    for (const width of WIDTHS) {
      test(`${concept.key}: ${width} px: yedek içerik, canlanan adanın kaplayacağı yüksekliği ayırır`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        // Ada betikleri bekletilir: önce yedek içerik ölçülür.
        const held = Promise.withResolvers<void>();
        await page.route(/\/_astro\/(ConceptLab|Quiz)\.[^/]+\.js$/, async (route) => {
          await held.promise;
          await route.continue();
        });
        await page.goto(concept.url);
        await expect(page.locator('.lab-fallback')).toBeVisible();
        const reserved = { lab: await heightOf(page, '.lab-slot'), quiz: await heightOf(page, '.quiz-fallback') };

        held.resolve();
        await islandsSettled(page);
        const actual = { lab: await heightOf(page, '.lab'), quiz: await heightOf(page, '.quiz') };

        for (const island of ['lab', 'quiz'] as const) {
          const ratio = reserved[island] / actual[island];
          const message = `${island}: ayrılan ${reserved[island]} px, gerçek ${actual[island]} px`;
          expect(ratio, message).toBeGreaterThan(1 - RESERVE_TOLERANCE);
          expect(ratio, message).toBeLessThan(1 + RESERVE_TOLERANCE);
        }
      });
    }
  }
});

test.describe('kapı canlanırken', () => {
  /**
   * Kapının sorusu, üst satırı ve figürü: belgeye göre konumlar. Canlanan kapının yerini ada
   * alır, düğüm kaydırılmaz; CLS bu yüzden sıçramayı görmez, satırlar doğrudan karşılaştırılır.
   */
  const gateLayout = (page: Page, root: string) =>
    page.locator(root).evaluate((gate) => {
      const top = (rect: DOMRect) => Math.round(rect.top + window.scrollY);
      const box = (element: Element | null) => {
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        return [Math.round(rect.left), top(rect), Math.round(rect.width), Math.round(rect.height)];
      };
      const prompt = gate.querySelector('.prompt');
      const range = document.createRange();
      if (prompt) range.selectNodeContents(prompt);
      // Figürün en küçük yazısının ekrandaki boyu [px]: yazı boyu, figürün ölçeğiyle çarpılır.
      const labels = [...gate.querySelectorAll<SVGTextElement>('.gate-figure text')].map(
        (text) => parseFloat(getComputedStyle(text).fontSize) * (text.getScreenCTM()?.a ?? 0),
      );
      return {
        eyebrow: box(gate.querySelector('.eyebrow')),
        lines: [...new Set([...range.getClientRects()].map(top))],
        figure: box(gate.querySelector('.gate-figure')),
        smallestLabel: labels.length > 0 ? Math.round(Math.min(...labels) * 10) / 10 : null,
      };
    });

  // 320 px: figür en dar telefonda da okunur; yazılarının hiçbiri 12 px'ten küçük değildir.
  for (const width of [320, 360, 1280]) {
    for (const concept of CONCEPTS) {
      test(`${concept.key}: ${width} px: sorunun satırları ve figür JavaScript'siz hâldeki yerinde kalır`, async ({
        page,
        browser,
      }) => {
        const viewport = { width, height: 800 };
        // Canlanmadan önceki kapı: şablonun yedeği. JavaScript'siz bağlam onu kalıcı olarak gösterir.
        const still = await browser.newContext({ viewport, javaScriptEnabled: false });
        const fallbackPage = await still.newPage();
        await fallbackPage.goto(concept.url);
        const before = await gateLayout(fallbackPage, '.lab-fallback');
        await still.close();

        await page.setViewportSize(viewport);
        await page.goto(concept.url);
        await expect(page.locator('.gate')).toBeVisible();
        const after = await gateLayout(page, '.gate');

        expect(before.lines.length).toBeGreaterThan(1);
        expect(before.eyebrow).not.toBeNull();
        if (before.figure) expect(before.smallestLabel, 'figürün en küçük yazısı (px)').toBeGreaterThanOrEqual(12);
        expect(after).toEqual(before);
      });
    }
  }
});
