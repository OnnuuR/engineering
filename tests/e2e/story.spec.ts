import { expect, test, YALNIZ_MOBIL, type Page } from './support/test';
import { CONCEPT } from './support/concept';

/**
 * "Önce izle": canlı anlatımın oynatıcısı ve dokununca çıkan açıklamalar. Sahnelerin kendisi değil, ortak davranış sınanır;
 * her sayfanın sahnesi, altyazıları ve cümleleri tests/build/story.test.ts içindedir.
 */
const current = (page: Page) => page.locator('.story [aria-current="step"]');
const balloon = (page: Page) => page.locator('#aciklama-balonu');

test('anlatım ekrana gelince kendiliğinden oynar; durur, atlar ve sonunda formüle götürür', { tag: YALNIZ_MOBIL }, async ({ page }) => {
  await page.clock.install();
  await page.goto(CONCEPT);
  await expect(page.getByRole('button', { name: 'Durdur' })).toBeVisible();
  await expect(current(page)).toHaveAccessibleName('Adım 1');
  // İlk altyazı okunacak kadar durur, sonra ikinci adım kendisi gelir.
  await page.clock.runFor(12_000);
  await expect(current(page)).toHaveAccessibleName('Adım 2');
  await page.getByRole('button', { name: 'Durdur' }).tap();
  await page.clock.runFor(30_000);
  await expect(current(page)).toHaveAccessibleName('Adım 2');
  // Durmuşken seçilen adım yarıda donmaz: sonuna kadar oynar ve orada bekler.
  await page.getByRole('button', { name: 'Devam' }).tap();
  await expect(current(page)).toHaveAccessibleName('Adım 3');
  await expect(page.getByRole('button', { name: 'Durdur' })).toBeVisible();
  await page.clock.runFor(30_000);
  await expect(page.getByRole('button', { name: 'Oynat' })).toBeVisible();
  await expect(current(page)).toHaveAccessibleName('Adım 3');
  await page.locator('.story-bars button').last().tap();
  await expect(page.locator('.story .next')).toHaveAttribute('href', '#formul');
});

test('hareket azaltılmışsa anlatım kendiliğinden oynamaz; adım son hâliyle, durağan görünür', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(CONCEPT);
  await expect(page.getByRole('button', { name: 'Oynat' })).toBeVisible();
  await page.getByRole('button', { name: 'Devam' }).click();
  await expect(current(page)).toHaveAccessibleName('Adım 2');
  const drawn = () => page.locator('.story-scene svg').innerHTML();
  const first = await drawn();
  await page.waitForTimeout(400);
  expect(await drawn()).toBe(first);
});

test('sembole ya da altı noktalı terime dokununca açıklaması çıkar; klavyeyle de açılır, Escape kapatır', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(CONCEPT);
  await page.locator('#formul .formula--main .katex [data-sym]').first().click();
  await expect(balloon(page)).toBeVisible();
  await expect(balloon(page).locator('strong')).toHaveText('Basınç');
  await expect(balloon(page).locator('.unit')).toHaveText('Pa');
  await page.keyboard.press('Escape');
  await expect(balloon(page)).toBeHidden();
  const term = page.locator('#aciklama .term').first();
  const name = (await term.innerText()).toLocaleLowerCase('tr').slice(0, 4);
  await term.focus();
  await page.keyboard.press('Enter');
  await expect(balloon(page)).toBeVisible();
  expect((await balloon(page).innerText()).toLocaleLowerCase('tr')).toContain(name);
});
