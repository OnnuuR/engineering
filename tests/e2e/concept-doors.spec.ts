import { DEVICE_INDEPENDENT, expect, test, type Page } from './support/test';
import { CONCEPTS, quizOf, seedStorage, stickyBottom, type ConceptFixture } from './support/concepts';
import { DOOR } from './support/doors';
import { conceptTime } from './support/reading-time';

/**
 * Kavram sayfasının iki katmanı: her zaman açık çekirdek ve kapalı başlayan Derinleş kapıları.
 * Kapıların davranışı şablondan ve sayfa betiğinden (`src/scripts/doors.ts`) gelir; her kavram
 * sayfasında aynı sırayla sınanır. Kapı içeriğinin kendisi (kartlar, "Sıra sende"…) kendi
 * testlerinde, kapılar açıkken sınanır.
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
 * Kavram sayfasını yeni bir ziyaretle açar: önce konu sayfasına gidilir, geçmiş kaydı ve adresteki
 * parça önceki ziyaretten kalmaz.
 */
async function freshVisit(page: Page, concept: ConceptFixture, hash = ''): Promise<void> {
  await page.goto(concept.topicUrl);
  await page.goto(`${concept.url}${hash}`);
}

for (const concept of CONCEPTS) {
  test(
    `${concept.key}: Derinleş kapıları kapalı başlar; bağlantı, klavye ve yenileme onları açık tutar`,
    { tag: DEVICE_INDEPENDENT },
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      // Kapı cevaplanmış ve kart açan görev tamamlanmış gelir: görevin "Gerçek dünyada gör" bağlantısı sayfadadır.
      await seedStorage(
        page,
        JSON.stringify({ [concept.id]: { prediction: concept.gate.correctId, challenges: [concept.unlock.task], asks: {} } }),
      );
      await page.goto(concept.url);

      // Süreler: başlık, "Derinleş" başlığı ve JSON-LD modülün içerikten hesapladığı dakikaları yazar.
      const time = conceptTime(concept.id);
      await expect(page.locator('header .meta > .tag').first()).toHaveText(`${time.core.minutes} dk`);
      const depthLink = page.locator('header .meta a[href="#derinles"]');
      await expect(depthLink).toHaveText(`derinleş +${time.depth.minutes} dk`);
      await expect(page.locator('#derinles-baslik .depth-time')).toHaveText(`+${time.depth.minutes} dk`);
      const jsonLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? '{}') as {
        timeRequired?: string;
      };
      expect(jsonLd.timeRequired).toBe(`PT${time.core.minutes}M`);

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
