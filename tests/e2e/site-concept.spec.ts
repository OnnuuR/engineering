import { DEVICE_INDEPENDENT, expect, test, type Page } from './support/test';
import { getSim } from '@/lib/sim/registry';
import { BERNOULLI, CONCEPTS } from './support/concepts';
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

for (const concept of CONCEPTS) {
  test(`${concept.key}: metindeki canlı değerlerden yalnızca modelin geçersizken veremedikleri işaretlidir`, { tag: DEVICE_INDEPENDENT }, async ({ page }) => {
    // İşareti derleme anında `liveSpan` koyar; hangi büyüklüklerin etkilendiğini simülasyon bildirir.
    // Bildirimi olmayan simülasyonun sayfasında işaretli değer yoktur.
    await page.goto(concept.url);
    // Canlı değerlerin bir kısmı çözümlü örnektedir (Derinleş).
    await openDoors(page);
    const simKey = await page.locator('[data-concept-root]').getAttribute('data-sim');
    const affected = getSim(simKey ?? '').validity?.affected ?? [];
    const spans = await page
      .locator('[data-live]')
      .evaluateAll((nodes) => nodes.map((node) => ({ id: node.getAttribute('data-live') ?? '', guarded: node.hasAttribute('data-live-guarded') })));
    expect(spans.length).toBeGreaterThan(0);
    for (const { id, guarded } of spans) expect(guarded, id).toBe(affected.includes(id));
  });

  test(`${concept.key}: formüldeki her renkli terimin klavyeyle basılabilen bir vurgu düğmesi vardır`, { tag: DEVICE_INDEPENDENT }, async ({ page }) => {
    // Terimler KaTeX'in ekran okuyucudan gizlenen çıktısındadır ve odaklanamaz. Düğmeleri şablon
    // yazar, sayfa betiği açar ve bağlar; burada sınanan, şablonun terimlerle bire bir eşleşmesidir.
    await page.goto(concept.url);
    const kinds = (selector: string, attribute: string) =>
      page
        .locator(selector)
        .evaluateAll((nodes, name) => [...new Set(nodes.map((node) => node.getAttribute(name)))].sort(), attribute);

    const terms = await kinds('#formul .katex [data-hl]', 'data-hl');
    expect(terms.length).toBeGreaterThan(0);
    expect(await kinds('#formul button[data-hl-toggle]', 'data-hl-toggle')).toEqual(terms);

    const group = page.locator('#formul .hl-toggles');
    await expect(group).toHaveAttribute('role', 'group');
    const labelId = await group.getAttribute('aria-labelledby');
    await expect(page.locator(`[id="${labelId}"]`)).toHaveText('Simülasyonda vurgula:');
    for (const toggle of await group.locator('button').all()) {
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await expect(toggle).toHaveAttribute('type', 'button');
      expect((await toggle.textContent())?.trim()).toBeTruthy();
      // Düğme, vurguladığı terimle aynı renktedir.
      const kind = await toggle.getAttribute('data-hl-toggle');
      const colors = await page.evaluate(
        (name) =>
          [`button[data-hl-toggle="${name}"]`, `.katex [data-hl="${name}"]`].map(
            (selector) => getComputedStyle(document.querySelector(selector) as Element).color,
          ),
        kind,
      );
      expect(colors[0], String(kind)).toBe(colors[1]);
    }
  });
}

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
