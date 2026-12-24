import { symbolText } from '@/lib/symbols';
import { expect, test } from './test';
import { activate, cardKeysOf, CASE_STATUS, caseOf, finishCases, islandsSettled, PAGES, predictOn, quizOf, STORAGE_KEY } from './concepts';
import { openDoors } from './doors';

/**
 * Fikstürlerin kendi güvencesi. Her kavram sayfasında geçerli olması gereken testler `PAGES` ve
 * `CONCEPTS` üzerinde döner: liste boşalırsa ya da bir fikstür sayfasından koparsa o testler neyi kaçırdığını
 * göstermeden geçer. Burada her fikstürün, derlenmiş sayfasını gerçekten tarif ettiği sınanır.
 */
test('fikstür listesi boş değildir ve her kavramı bir kez içerir', () => {
  expect(PAGES.length).toBeGreaterThan(0);
  for (const field of ['key', 'url', 'id'] as const) {
    const values = PAGES.map((concept) => concept[field]);
    expect(new Set(values).size, field).toBe(values.length);
  }
});

for (const concept of PAGES) {
  test(`${concept.key}: fikstür derlenmiş sayfayı tarif eder`, async ({ page }) => {
    await page.goto(concept.url);
    await expect(page.locator('main h1')).toHaveText(symbolText(concept.title));
    await expect(page.locator(`.crumbs a[href="${concept.topicUrl}"]`)).toHaveCount(1);

    // Kapının iki cevabı da düğme olarak durur; biri doğru, öteki yanlıştır.
    const gate = page.locator('.gate');
    await expect(gate.getByRole('button', { name: concept.gate.correct, exact: true })).toBeVisible();
    await expect(gate.getByRole('button', { name: concept.gate.wrong, exact: true })).toBeVisible();

    await islandsSettled(page);
    if ('classify' in concept) {
      // Kilitli alıştırma erişilebilirlik ağacında yoktur; kapı cevaplanınca baştan sona klavyeyle biter.
      await expect(caseOf(page).getByRole('group')).toHaveCount(0);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await predictOn(page, concept);
      await finishCases(page, concept, [0], [1]);
      const rows = page.getByRole('list', { name: 'Biten örnekler' }).getByRole('listitem');
      const outcomes = concept.classify.map((_, index) => (['missed', 'second'] as const)[index] ?? 'first');
      await expect(rows).toHaveCount(concept.classify.length);
      await expect(rows.locator('.status')).toHaveText(outcomes.map((outcome) => CASE_STATUS[outcome]));
      // Görev olarak yalnızca ilk seçimde bilinenler tamamlanır.
      const known = concept.classify.filter((_, index) => outcomes[index] === 'first').map((example) => example.id);
      const stored = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
      expect((JSON.parse(stored ?? '{}') as Record<string, { challenges?: string[] }>)[concept.id]?.challenges).toEqual(known);
      // Biten örneğin satırı o örneği açar.
      for (const index of [1, 3]) {
        await activate(page, rows.nth(index).getByRole('button'));
        await expect(caseOf(page).getByRole('heading')).toHaveText(concept.classify[index]!.title);
      }
      // Yenilemede kayıt geri okunur: cevaplar, sayaç ve açık kapı yerindedir.
      const finished = await rows.allInnerTexts();
      await page.reload();
      await expect(rows).toHaveCount(concept.classify.length);
      expect(await rows.allInnerTexts()).toEqual(finished);
    } else {
      // Kilitli simülasyon erişilebilirlik ağacında yoktur; kaydırıcılar etiketlerinden okunur.
      const labels = await page.locator('.controls .field:has(input[type="range"]) label').allInnerTexts();
      for (const name of concept.sliders) expect(labels.some((label) => name.test(label)), String(name)).toBe(true);

      // Lejant çizimin hangi yoldan geçtiğini gösterir (sayfa düzeyindeki seçenek görünüme ulaştı mı). Fikstür alt
      // simgeyi kaynaktaki gibi yazar; ekranda işaretleme de olsa Unicode da olsa görünen metin karşılaştırılır.
      const shown = (text: string | null) => symbolText((text ?? '').replace(/\s+/g, ' ').trim());
      const legend = (await page.locator('.lab [data-sim-key] > li').allTextContents()).map(shown);
      expect(legend).toHaveLength(concept.legend.length);
      concept.legend.forEach((item, i) => expect(legend[i], String(item)).toMatch(new RegExp(symbolText(item.source), item.flags)));
      // Tablonun son satırının adı da seçeneğe bağlıdır (üç basınç sayfasında durma basıncı).
      const end = page.locator('.lab table').first().locator('tr').last().locator('th').first();
      await expect.poll(async () => shown(await end.textContent())).toBe(symbolText(concept.tableEnd));

      await expect(page.locator(`[data-live="${concept.liveProbe}"]`).first()).toBeVisible();
    }

    await expect(quizOf(page).locator('.items > li')).toHaveCount(concept.quiz.total);
    await openDoors(page);
    await expect(page.locator('.faded ol > li')).toHaveCount(concept.fadedFields);
    expect(await cardKeysOf(page, concept.id)).toHaveLength(concept.flashcards);
  });
}
