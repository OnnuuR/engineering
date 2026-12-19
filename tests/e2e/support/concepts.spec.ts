import { expect, test } from './test';
import { cardKeysOf, CONCEPTS, islandsSettled, quizOf } from './concepts';
import { openDoors } from './doors';

/**
 * Fikstürlerin kendi güvencesi. Her kavram sayfasında geçerli olması gereken testler `CONCEPTS`
 * üzerinde döner: liste boşalırsa ya da bir fikstür sayfasından koparsa o testler neyi kaçırdığını
 * göstermeden geçer. Burada her fikstürün, derlenmiş sayfasını gerçekten tarif ettiği sınanır.
 */
test('fikstür listesi boş değildir ve her kavramı bir kez içerir', () => {
  expect(CONCEPTS.length).toBeGreaterThan(0);
  for (const field of ['key', 'url', 'id'] as const) {
    const values = CONCEPTS.map((concept) => concept[field]);
    expect(new Set(values).size, field).toBe(values.length);
  }
});

for (const concept of CONCEPTS) {
  test(`${concept.key}: fikstür derlenmiş sayfayı tarif eder`, async ({ page }) => {
    await page.goto(concept.url);
    await expect(page.locator('main h1')).toHaveText(concept.title);
    await expect(page.locator(`.crumbs a[href="${concept.topicUrl}"]`)).toHaveCount(1);

    // Kapının iki cevabı da düğme olarak durur; biri doğru, öteki yanlıştır.
    const gate = page.locator('.gate');
    await expect(gate.getByRole('button', { name: concept.gate.correct, exact: true })).toBeVisible();
    await expect(gate.getByRole('button', { name: concept.gate.wrong, exact: true })).toBeVisible();

    // Kilitli simülasyon erişilebilirlik ağacında yoktur; kaydırıcılar etiketlerinden okunur.
    await islandsSettled(page);
    const labels = await page.locator('.controls .field:has(input[type="range"]) label').allInnerTexts();
    for (const name of concept.sliders) expect(labels.some((label) => name.test(label)), String(name)).toBe(true);

    // Lejant çizimin hangi yoldan geçtiğini gösterir (sayfa düzeyindeki seçenek görünüme ulaştı mı).
    const legend = (await page.locator('.lab [data-sim-key] > li').allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim());
    expect(legend).toHaveLength(concept.legend.length);
    concept.legend.forEach((item, i) => expect(legend[i], String(item)).toMatch(item));
    // Tablonun son satırının adı da seçeneğe bağlıdır (üç basınç sayfasında durma basıncı).
    await expect(page.locator('.lab table').first().locator('tr').last().locator('th').first()).toHaveText(concept.tableEnd);

    await expect(page.locator(`[data-live="${concept.liveProbe}"]`).first()).toBeVisible();
    await expect(quizOf(page).locator('.items > li')).toHaveCount(concept.quiz.total);
    await openDoors(page);
    await expect(page.locator('.faded ol > li')).toHaveCount(concept.fadedFields);
    expect(await cardKeysOf(page, concept.id)).toHaveLength(concept.flashcards);
  });
}
