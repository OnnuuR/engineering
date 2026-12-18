import { expect, test, type Page } from './support/test';
import { BERNOULLI, FIXTURES } from './support/concepts';
import { openDoors } from './support/doors';

/**
 * Kavram sayfası şablonunun, sayfa betiğiyle arasındaki sözleşme. Betik
 * (`src/scripts/concept-page.ts`) modelin geçerlilik durumunu kök öğedeki iki
 * öznitelikle bildirir; işaretlemeyi şablonun stili yapar. Burada öznitelikler
 * elle konur: sınanan, simülasyon değil şablondur. Formül terimlerinin vurgu
 * düğmeleri de aynı ayrımdadır: şablon yazar, betik açar ve bağlar.
 */

const setRootAttributes = (page: Page, attributes: string[]) =>
  page.locator('[data-concept-root]').evaluate((root, names) => {
    for (const name of ['data-model-invalid', 'data-model-doubtful']) root.toggleAttribute(name, names.includes(name));
  }, attributes);

const decorationOf = (page: Page, id: string) =>
  page.locator(`#ornek [data-live="${id}"]`).first().evaluate((node) => getComputedStyle(node).textDecorationLine);

test('model geçersizken boğaz basıncına bağlı değerler çizilir ve çözümlü örnek uyarır', async ({ page }) => {
  await page.goto(BERNOULLI.url);
  // Çözümlü örnek Derinleş'in kapısındadır; kapalı kapının içi erişilebilirlik ağacında yoktur.
  await openDoors(page);
  const note = page.locator('#ornek .model-note');

  const worked = page.locator('#ornek .worked');

  // Olağan durumda ne not ne çizgi vardır.
  await expect(note).toBeHidden();
  expect(await decorationOf(page, 'p2')).toBe('none');
  expect(await worked.ariaSnapshot()).not.toContain('model geçersiz');

  // Kavitasyon ya da mutlak sıfırın altı: sayı gerçek bir okuma değildir.
  await setRootAttributes(page, ['data-model-invalid', 'data-model-doubtful']);
  await expect(note).toBeVisible();
  await expect(note).toContainText('model geçerli değil');
  for (const id of ['p2', 'deltaP', 'headDrop']) expect(await decorationOf(page, id), id).toBe('line-through');
  // Metin gövdesindeki aynı büyüklük de işaretlenir; modelin hâlâ doğru verdiği değerler işaretlenmez.
  await expect(page.locator('#aciklama [data-live="p2"]')).toHaveCSS('text-decoration-line', 'line-through');
  expect(await decorationOf(page, 'v2')).toBe('none');
  // Üstü çizili değer soluklaştırılmaz: okunabilir kalmalı.
  await expect(page.locator('#ornek [data-live="p2"]').first()).toHaveCSS('opacity', '1');
  // Çizgi yalnızca görseldir; aynı bilgi erişilebilirlik ağacında söz olarak durur.
  expect(await worked.ariaSnapshot()).toContain('(model geçersiz)');

  // Yalnızca şüpheli (Ma > 0,3): not görünür, değerler çizilmez.
  await setRootAttributes(page, ['data-model-doubtful']);
  await expect(note).toBeVisible();
  expect(await decorationOf(page, 'p2')).toBe('none');

  await setRootAttributes(page, []);
  await expect(note).toBeHidden();
});

// Terimlerin düğmelerle bire bir eşleşmesi, grubun adı ve düğmelerin öznitelikleri derlenmiş HTML'de,
// her sayfada sınanır (tests/build/dist.test.ts). Rengi ise tarayıcı hesaplar: burada fikstürlerde.
test('formüldeki her vurgu düğmesi, vurguladığı terimle aynı renktedir', async ({ page }) => {
  for (const concept of FIXTURES) {
    await page.goto(concept.url);
    const group = page.locator('#formul .hl-toggles');
    expect(await group.locator('button').count(), concept.key).toBeGreaterThan(0);
    for (const toggle of await group.locator('button').all()) {
      // Düğme, vurguladığı terimle aynı renktedir.
      const kind = await toggle.getAttribute('data-hl-toggle');
      const colors = await page.evaluate(
        (name) =>
          [`button[data-hl-toggle="${name}"]`, `.katex [data-hl="${name}"]`].map(
            (selector) => getComputedStyle(document.querySelector(selector) as Element).color,
          ),
        kind,
      );
      expect(colors[0], `${concept.key}: ${String(kind)}`).toBe(colors[1]);
    }
  }
});

test('formül kartları arasında boşluk vardır', async ({ page }) => {
  await page.goto(BERNOULLI.url);
  const boxes = await page.locator('#formul .formula').evaluateAll((cards) =>
    cards.map((card) => ({ top: card.getBoundingClientRect().top, bottom: card.getBoundingClientRect().bottom })),
  );
  expect(boxes.length).toBeGreaterThan(1);
  for (const [index, box] of boxes.entries()) {
    const previous = boxes[index - 1];
    if (previous) expect(box.top - previous.bottom, `kart ${index + 1}`).toBeGreaterThanOrEqual(8);
  }
});
