import { expect, test, type Page } from '@playwright/test';

/**
 * Kavram sayfası şablonunun, sayfa betiğiyle arasındaki sözleşme. Betik
 * (`src/scripts/concept-page.ts`) modelin geçerlilik durumunu kök öğedeki iki
 * öznitelikle bildirir; işaretlemeyi şablonun stili yapar. Burada öznitelikler
 * elle konur: sınanan, simülasyon değil şablondur.
 */
const CONCEPT = '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/';

const setRootAttributes = (page: Page, attributes: string[]) =>
  page.locator('[data-concept-root]').evaluate((root, names) => {
    for (const name of ['data-model-invalid', 'data-model-doubtful']) root.toggleAttribute(name, names.includes(name));
  }, attributes);

const decorationOf = (page: Page, id: string) =>
  page.locator(`#ornek [data-live="${id}"]`).first().evaluate((node) => getComputedStyle(node).textDecorationLine);

test('model geçersizken boğaz basıncına bağlı değerler çizilir ve çözümlü örnek uyarır', async ({ page }) => {
  await page.goto(CONCEPT);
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
