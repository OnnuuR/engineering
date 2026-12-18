import { expect, MOBIL, test, type Page } from './support/test';
import { CONCEPTS, islandsSettled, quizOf, seedStorage, stickyBottom, TEMPLATE_FIXTURE, type ConceptFixture } from './support/concepts';
import { DOOR } from './support/doors';
import { conceptTime } from './support/reading-time';

/**
 * Kavram sayfasının iki katmanı: her zaman açık çekirdek ve kapalı başlayan Derinleş kapıları.
 * Kapıların davranışı şablondan ve sayfa betiğinden (`src/scripts/doors.ts`) gelir; şablon
 * fikstüründe (TEMPLATE_FIXTURE) sınanır. Sayfaya özgü süreler her kavram sayfasında sınanır.
 * Kapı içeriğinin kendisi (kartlar, "Sıra sende"…) kendi testlerinde, kapılar açıkken sınanır.
 */

/** Açık kapıların kimlikleri, sayfadaki sırayla. */
const openDoorIds = (page: Page): Promise<string[]> =>
  page.locator(`${DOOR}[open]`).evaluateAll((doors) => doors.map((door) => door.id));

/**
 * Hedef ekrandadır ve üstü yapışkan çubukların altında kalmaz. Kaydırmayı tarayıcı yapar;
 * laboratuvar canlanıp büyürken hedef yerinden kayabilir, bu yüzden yerleşene dek beklenir.
 */
async function expectLandedOn(page: Page, id: string): Promise<void> {
  await expect
    .poll(async () => {
      const [bars, top] = await Promise.all([
        stickyBottom(page),
        page.evaluate((target) => document.getElementById(target)?.getBoundingClientRect().top ?? Number.NaN, id),
      ]);
      const screen = page.viewportSize()?.height ?? 0;
      if (Number.isNaN(top)) return `#${id} yok`;
      if (top < bars - 1) return `#${id} çubukların altında (${Math.round(top)} px, çubuklar ${bars} px)`;
      return top < screen / 2 ? 'hedefte' : `#${id} ekranın üst yarısında değil (${Math.round(top)} px)`;
    })
    .toBe('hedefte');
}

/** Kapının özetinin erişilebilirlik ağacındaki açık/kapalı durumu (Chromium'un kendi ağacından). */
async function expandedState(page: Page, door: string): Promise<boolean | undefined> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `#${door} > summary` });
    const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
    const expanded = nodes[0]?.properties?.find((property) => property.name === 'expanded');
    return expanded?.value.value as boolean | undefined;
  } finally {
    await cdp.detach();
  }
}

/**
 * Sayfa yerleşti: adalar canlandı, yazı tipleri yüklendi; sayfanın yüksekliği ve kaydırma konumu
 * art arda birkaç karede değişmiyor. Sayfa canlanırken uzar ve tarayıcı görünümü kaydırır; konum
 * ölçen ya da çapaya giden adım bunu bekler, sabit bir süre beklemez.
 */
async function settled(page: Page): Promise<void> {
  await islandsSettled(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const sample = () => `${document.documentElement.scrollHeight} ${scrollY} ${document.fonts.status}`;
            const first = sample();
            let frames = 0;
            const next = () => {
              if (sample() !== first) resolve(false);
              else if (++frames === 5) resolve(document.fonts.status === 'loaded');
              else requestAnimationFrame(next);
            };
            requestAnimationFrame(next);
          }),
      ),
    )
    .toBe(true);
}

/**
 * Kavram sayfasını yeni bir ziyaretle açar: önce konu sayfasına gidilir, geçmiş kaydı ve adresteki
 * parça önceki ziyaretten kalmaz.
 */
async function freshVisit(page: Page, concept: ConceptFixture, hash = ''): Promise<void> {
  await page.goto(concept.topicUrl);
  await page.goto(`${concept.url}${hash}`);
}

/** Başlık, "Derinleş" başlığı ve JSON-LD, modülün içerikten hesapladığı dakikaları yazar. */
async function expectReadingTimes(page: Page, concept: ConceptFixture): Promise<void> {
  const time = conceptTime(concept.id);
  await expect(page.locator('header .meta > .tag').first(), concept.key).toHaveText(`${time.core.minutes} dk`);
  const depthLink = page.locator('header .meta a[href="#derinles"]');
  await expect(depthLink, concept.key).toHaveText(`derinleş +${time.depth.minutes} dk`);
  await expect(page.locator('#derinles-baslik .depth-time'), concept.key).toHaveText(`+${time.depth.minutes} dk`);
  const jsonLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? '{}') as {
    timeRequired?: string;
  };
  expect(jsonLd.timeRequired, concept.key).toBe(`PT${time.core.minutes}M`);
}

// Süreler her sayfanın kendi içeriğinden hesaplanır: her kavram sayfasında, betik çalışmadan sınanır.
// Kapıların davranışı şablondandır; aşağıda tek fikstürde sınanır.
test.describe('JavaScript kapalıyken', () => {
  test.use({ javaScriptEnabled: false });

  test('her kavram sayfası içerikten hesaplanan süreleri yazar', async ({ page }) => {
    for (const concept of CONCEPTS) {
      await page.goto(concept.url);
      await expectReadingTimes(page, concept);
    }
  });
});

{
  const concept = TEMPLATE_FIXTURE;
  test(
    `${concept.key}: Derinleş kapıları kapalı başlar; bağlantı, klavye ve yenileme onları açık tutar`,
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      // Kapı cevaplanmış ve kart açan görev tamamlanmış gelir: görevin "Gerçek dünyada gör" bağlantısı sayfadadır.
      await seedStorage(
        page,
        JSON.stringify({ [concept.id]: { prediction: concept.gate.correctId, challenges: [concept.unlock.task], asks: {} } }),
      );
      await page.goto(concept.url);

      // Süreler canlanan sayfada da aynıdır.
      await expectReadingTimes(page, concept);

      // İlk ziyaret: beş kapı da kapalıdır; özetleri görünür, içleri görünmez.
      const doors = page.locator(DOOR);
      await expect(doors).toHaveCount(5);
      expect(await doors.evaluateAll((nodes) => nodes.map((node) => node.id))).toEqual([
        'yanilgilar',
        'uygulamalar',
        'ornek',
        'turetim',
        'kaynaklar',
      ]);
      await expect.poll(() => openDoorIds(page)).toEqual([]);
      for (const door of await doors.all()) {
        await expect(door.locator('> summary')).toBeVisible();
        await expect(door.locator('> .body')).toBeHidden();
      }

      // Klavye: özet sekme sırasındadır, odak çerçevesi görünür, başlığını ve açık/kapalı durumunu bildirir; Enter açar.
      await page.locator('#yanilgilar > summary').focus();
      await page.keyboard.press('Tab');
      const summary = page.locator('#uygulamalar > summary');
      await expect(summary).toBeFocused();
      expect(await summary.evaluate((node) => getComputedStyle(node).outlineStyle)).not.toBe('none');
      await expect(summary.getByRole('heading', { level: 2, name: 'Gerçek dünyada' })).toBeVisible();
      expect(await expandedState(page, 'uygulamalar')).toBe(false);
      await page.keyboard.press('Enter');
      await expect(page.locator('#uygulamalar > .body')).toBeVisible();
      expect(await expandedState(page, 'uygulamalar')).toBe(true);
      await expect.poll(() => openDoorIds(page)).toEqual(['uygulamalar']);

      // Yenileme: açık kapı açık kalır ve öğrenci kaldığı içeriğe döner. Chromium eski kaydırma
      // konumunu belge ayrıştırılır ayrıştırılmaz geri yükler (`DOMContentLoaded` geldiğinde konum
      // yerindedir); kapı ondan önce açılmış olmalıdır, yoksa konum kapalı kapıyla kısalmış sayfaya
      // uygulanır. Hedef ortadaki kapının son kartıdır: geç açılan kapıda başka bir yere düşerdi.
      const lastCard = page.locator('#uygulamalar .application').last();
      await lastCard.evaluate((card) => card.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          const doors = [...document.querySelectorAll<HTMLDetailsElement>('details[data-door][open]')].map((door) => door.id);
          (window as { doorsAtParse?: string[] }).doorsAtParse = doors;
        });
      });
      await page.reload();
      expect(await page.evaluate(() => (window as { doorsAtParse?: string[] }).doorsAtParse)).toEqual(['uygulamalar']);
      await expect.poll(() => openDoorIds(page)).toEqual(['uygulamalar']);
      await expect(lastCard).toBeInViewport();

      // Yeni ziyaret kapalı başlar (ziyaretler arasında hiçbir şey saklanmaz). Adresteki parça bir
      // kapının içini gösteriyorsa yalnızca o kapı açılır ve hedef ekrana gelir.
      const firstMisconception = await page.locator('#yanilgilar .misconception').first().getAttribute('id');
      expect(firstMisconception).toMatch(/^yanilgi-/);
      await freshVisit(page, concept, `#${firstMisconception}`);
      await expect.poll(() => openDoorIds(page)).toEqual(['yanilgilar']);
      await expectLandedOn(page, firstMisconception ?? '');

      // Quiz: yanlış cevabın altındaki yanılgı etiketi o yanılgının kartına götürür.
      await freshVisit(page, concept);
      await expect.poll(() => openDoorIds(page)).toEqual([]);
      const [wrong] = concept.quiz.wrong;
      if (wrong === undefined) throw new Error(`${concept.key}: yanılgıya bağlı yanlış seçenek yok`);
      await quizOf(page).getByRole('button', { name: wrong }).click();
      const misconceptionLink = quizOf(page).locator('.feedback a.misconception-link');
      await expect(misconceptionLink).toHaveText(/^Yaygın yanılgı: /);
      const misconception = ((await misconceptionLink.getAttribute('href')) ?? '').slice(1);
      expect(misconception).toMatch(/^yanilgi-/);
      await misconceptionLink.click();
      await expect.poll(() => openDoorIds(page)).toEqual(['yanilgilar']);
      await expectLandedOn(page, misconception);

      // Görev: tamamlanan görevin açtığı kart "Gerçek dünyada gör" ile açılır.
      await freshVisit(page, concept);
      const unlockLink = page.locator('.challenges a.unlocked-link');
      await expect(unlockLink).toHaveText('Gerçek dünyada gör');
      await expect(unlockLink).toHaveAttribute('href', `#uygulama-${concept.unlock.card}`);
      await unlockLink.click();
      await expect.poll(() => openDoorIds(page)).toEqual(['uygulamalar']);
      await expectLandedOn(page, `uygulama-${concept.unlock.card}`);
      await expect(page.locator(`#uygulama-${concept.unlock.card}`)).toHaveClass(/is-unlocked/);
    },
  );
}

/**
 * Yenilemenin kareleri. Her karede (`requestAnimationFrame`) kaydırma konumu ve açık kapılar
 * kaydedilir. Tarayıcı bir kareyi ekrana getirmeden önce o karenin `requestAnimationFrame` geri
 * çağrısını çalıştırır; boyama bekletilirken hiçbirini çalıştırmaz. Bu yüzden ilk kayıtlı kare,
 * öğrencinin gördüğü ilk kareden önce ya da onunla aynıdır. Kapıları sayfa betiği (modül) açsaydı
 * ilk kareler kapıyı kapalı ve sayfanın başını gösterirdi.
 *
 * Test yalnızca düzeltmenin güvencesini sınar: her karede kapı açıktır, hiçbir kare sayfanın
 * başında değildir, ilk kare yerleşmiş konumdan en çok bir ekran uzaktadır ve sayfa yerleşince
 * öğrencinin kaldığı kart ekrandadır. Sayfa yerleşirken tarayıcı görünümü birkaç yüz piksele
 * kadar daha kaydırabilir; bu kapılar kapalıyken de görülür, kapıdan gelmez ve burada sınanmaz.
 */
interface ReloadFrame {
  y: number;
  open: string[];
}

{
  const concept = TEMPLATE_FIXTURE;
  test(`${concept.key}: yenilemede ilk kare kapıyı açık ve öğrencinin kaldığı yerin yakınını gösterir`, { tag: MOBIL }, async ({ page }) => {
    await page.goto(concept.url);
    await settled(page);
    await page.locator('#uygulamalar > summary').click();
    const lastCard = page.locator('#uygulamalar .application').last();
    await lastCard.evaluate((card) => card.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => (history.state as { doors?: string[] } | null)?.doors)).toEqual(['uygulamalar']);
    await settled(page);

    await page.addInitScript(() => {
      const frames: ReloadFrame[] = [];
      (window as { reloadFrames?: ReloadFrame[] }).reloadFrames = frames;
      const frame = () => {
        const open = [...document.querySelectorAll<HTMLDetailsElement>('details[data-door][open]')].map((door) => door.id);
        frames.push({ y: scrollY, open });
        if (frames.length < 30) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    await page.reload();
    await expect.poll(() => page.evaluate(() => (window as { reloadFrames?: ReloadFrame[] }).reloadFrames?.length ?? 0)).toBe(30);
    const frames = (await page.evaluate(() => (window as { reloadFrames?: ReloadFrame[] }).reloadFrames)) ?? [];
    const shown = `kareler: ${JSON.stringify(frames.slice(0, 5))}`;
    // Hiçbir kare kapıyı kapalı ya da sayfanın başını göstermez; ilki de.
    expect(frames.filter((frame) => frame.open.join() !== 'uygulamalar'), shown).toEqual([]);
    expect(frames.filter((frame) => frame.y === 0), shown).toEqual([]);

    // İlk kare yerleşmiş konumdan en çok bir ekran uzaktadır; yerleşince öğrenci kaldığı kartı görür.
    await settled(page);
    const [settledY, screen] = await page.evaluate(() => [scrollY, innerHeight]);
    expect(Math.abs((frames[0]?.y ?? 0) - settledY), `${shown}, yerleşik konum ${settledY}`).toBeLessThanOrEqual(screen);
    await expect(lastCard).toBeInViewport();
  });

  test(
    `${concept.key}: geri/ileri kapıları geri açar, kayıttaki başka anahtarlar korunur; parça gezinmesi ve yazdırma`,
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await freshVisit(page, concept);

      // Kayıtta başka bir anahtar varsa kapı durumu onun yanına yazılır, onu silmez.
      await page.evaluate(() => history.replaceState({ baska: 1 }, ''));
      await page.locator('#ornek > summary').click();
      await expect.poll(() => page.evaluate(() => history.state as unknown)).toEqual({ baska: 1, doors: ['ornek'] });

      // Geri/ileri: başka sayfaya gidip dönünce kapı yeniden açılır (önbellekten değil, yeni yüklemeyle).
      await page.goto(concept.topicUrl);
      await page.goBack();
      expect(await page.evaluate(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).type)).toBe(
        'back_forward',
      );
      await expect.poll(() => openDoorIds(page)).toEqual(['ornek']);
      expect(await page.evaluate(() => history.state as unknown)).toEqual({ baska: 1, doors: ['ornek'] });

      // Yazdırma: bütün `<details>` açılır (kapılar ve türetimin adımları), sonra eski hâllerine döner.
      const openStates = () => page.locator('[data-concept-root] details').evaluateAll((all) => all.map((d) => (d as HTMLDetailsElement).open));
      const beforePrint = await openStates();
      expect(beforePrint).toContain(false);
      await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
      expect(await openStates()).not.toContain(false);
      await page.evaluate(() => dispatchEvent(new Event('afterprint')));
      expect(await openStates()).toEqual(beforePrint);

      // Tıklama dışındaki parça gezinmesi (`location.hash`): kapı açılır ve özeti, bağlantıya
      // tıklanınca indiği yere iner. Hedef son kapıdır: kapalıyken altında ekranı dolduracak kadar
      // sayfa yoktur, kapı açılmadan başlayan kaydırma sayfa sonunda kırpılır.
      const last = (await page.locator(DOOR).last().getAttribute('id')) ?? '';
      const lastTop = () => page.evaluate((id) => Math.round(document.getElementById(id)?.getBoundingClientRect().top ?? Number.NaN), last);
      await freshVisit(page, concept);
      await settled(page);
      await page.evaluate((id) => {
        const link = document.createElement('a');
        link.href = `#${id}`;
        link.id = 'deneme-baglanti';
        link.textContent = 'Kaynaklara git';
        document.querySelector('main')?.prepend(link);
      }, last);
      await page.locator('#deneme-baglanti').click();
      await expect.poll(() => openDoorIds(page)).toEqual([last]);
      await settled(page);
      const clicked = await lastTop();

      await freshVisit(page, concept);
      await settled(page);
      // Konum aynı görevde okunur: tarayıcı kendi çapa kaydırmasını o an, kapı kapalıyken yapar ve
      // sayfa sonunda kırpar. Okunmazsa kaydırma çoğu zaman sonraki kareye kalır; `hashchange` kapıyı
      // o arada açar ve tarayıcı betiğin yeniden kaydırması olmadan da doğru yere iner.
      const browserScroll = await page.evaluate((id) => {
        location.hash = `#${id}`;
        const door = document.getElementById(id) as HTMLDetailsElement | null;
        return { y: Math.round(scrollY), doorOpen: door?.open };
      }, last);
      expect(browserScroll.y, 'tarayıcı çapaya kaydırdı').toBeGreaterThan(0);
      // hashchange eşzamansız gelir; bu satır yalnızca ön koşulu doğrular, asıl güvence aşağıdaki iniş denetimi.
      expect(browserScroll.doorOpen, 'ön koşul: kapı bu görevde henüz kapalı').toBe(false);
      await expect.poll(() => openDoorIds(page)).toEqual([last]);
      await settled(page);
      // Kaydırma konumu kesirli olabilir; yuvarlama 1 px oynatır.
      await expect.poll(async () => Math.abs((await lastTop()) - clicked)).toBeLessThanOrEqual(2);
    },
  );
}
