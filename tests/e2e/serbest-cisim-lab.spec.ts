import { expect, test, type Page } from './support/test';
import { predictOn, slider } from './support/concepts';
import { chooseForce, dropArm, SERBEST } from './support/pages/serbest-cisim-diyagrami';
import { applyWideText } from './support/wide-text';

/**
 * Serbest cisim diyagramının yalnızca tarayıcıda görülen yanları. Seçimlerin sonucu, tepkiler ve yazıların
 * bütün seçimlerde çakışmaması birim testlerindedir (`arm.test.ts`, `freebody-view.test.ts`); burada gerçek yazı
 * tipiyle yazılar ve tablo, iki görevin klavyeyle ve hazır ayardan sonra tamamlanması, kilitli kapı ile gösteri
 * sonunun durağan karesi ve telefonda kurma panelinin çizimle birlikte ekrana sığması sınanır.
 */
const svg = (page: Page) => page.locator('[data-sim-stage] svg');
const verdict = (page: Page) => page.locator('.build .verdict');
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const cells = async (page: Page) => (await page.locator('.readout tbody td').allTextContents()).map(squash);
const labels = async (page: Page) => (await svg(page).locator('[data-label]').allTextContents()).map(squash);

/** Çizimin yazı kutuları (tuval eksenine göre): birbirine binen, çizimden taşan ya da halesi arkasında durmayan yazılar */
const textProblems = (page: Page) =>
  svg(page).evaluate((el) => {
    const frame = el.getBoundingClientRect();
    const boxes = [...el.querySelectorAll<SVGTextElement>('[data-label]')].map((node) => {
      const b = node.getBoundingClientRect();
      // Satır kutusunun üstündeki ve altındaki boşluk yazı değildir.
      const pad = b.height * 0.2;
      return { text: node.textContent ?? '', size: parseFloat(getComputedStyle(node).fontSize), left: b.left, right: b.right, top: b.top + pad, bottom: b.bottom - pad };
    });
    const found: string[] = [];
    // Hale, yazıdan önce çizilen kopyasıdır: yazının kendi çizgisi olsaydı alt simgeninki tabanın kenarını örterdi.
    for (const node of el.querySelectorAll('[data-label]:not(.cap)')) {
      if (getComputedStyle(node).stroke !== 'none' || !el.querySelector(`use[href="#${node.id}"] ~ [id="${node.id}"]`)) found.push(`${node.textContent}: halesi`);
    }
    boxes.forEach((a, i) => {
      if (a.size < 12) found.push(`${a.text}: ${a.size} px`);
      if (a.left < frame.left || a.right > frame.right || a.top < frame.top || a.bottom > frame.bottom) found.push(`${a.text} taşıyor`);
      for (const b of boxes.slice(i + 1)) {
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) found.push(`${a.text} ile ${b.text}`);
      }
    });
    return found;
  });

/** Kapıyı açar ve gösterinin sonunu bekler (ortak yardımcı tuval arar; burada çizim SVG'dir). */
async function openAfterDemo(page: Page): Promise<void> {
  await page.goto(SERBEST.url);
  await predictOn(page, SERBEST);
  await svg(page).scrollIntoViewIfNeeded();
  await expect(slider(page, SERBEST)).toHaveValue(SERBEST.demo.value);
}

async function build(page: Page): Promise<void> {
  await chooseForce(page, 'Mafsal', 'İki bileşen: yatay ve düşey');
  await chooseForce(page, 'Halat', 'Halat boyunca çeken');
  await chooseForce(page, 'Askı', 'Aşağı bir kuvvet');
  await chooseForce(page, 'Başka', 'Kolun ağırlığı');
}

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz ve taşmaz; çizimdeki değerler tablodakidir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAfterDemo(page);
  await build(page);
  await expect.poll(() => textProblems(page)).toEqual([]);
  await dropArm(page);
  await expect(verdict(page)).toContainText('Kol duruyor: diyagram tamam.');
  // T = 100 + 200d, A_x = 80 + 160d, A_y = 300 − 120d
  const expected = { '0.4': [180, 144, 252], '1': [300, 240, 180], '1.2': [340, 272, 156], '1.8': [460, 368, 84] };
  for (const wide of [false, true]) {
    if (wide) await applyWideText(page);
    for (const [d, [t, ax, ay]] of Object.entries(expected)) {
      await slider(page, SERBEST, 1).fill(d);
      await expect.poll(async () => (await cells(page)).slice(0, 3), { message: d }).toEqual([`${t} N`, `${ax} N`, `${ay} N`]);
      await expect.poll(() => labels(page)).toEqual(expect.arrayContaining([`T ${t} N`, `Ax ${ax} N`, `Ay ${ay} N`, 'P 240 N', 'G 120 N']));
      await expect.poll(() => textProblems(page), { message: `${d}${wide ? ' geniş aralık' : ''}` }).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
  }
});

test('hazır ayardan sonra tek ok yetmez; kusur önce türüyle, sonra yeriyle söylenir; iki görev klavyeyle tamamlanır', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAfterDemo(page);
  await page.getByRole('button', { name: 'Halat kopmuş', exact: true }).click();
  await expect(verdict(page)).toContainText('Kol yerinde durmuyor.');
  await expect(page.locator('.build .site.wrong')).toHaveCount(0);

  const press = async (name: string | RegExp) => {
    await page.locator('.build').getByRole('button', { name }).focus();
    await page.keyboard.press('Enter');
  };
  await press(/Halat/);
  await press('Halat boyunca çeken kuvvet');
  await press('Kolu bırak');
  await expect(verdict(page)).toContainText('Kol yerinde durmuyor.');
  await expect(page.locator('.build .site.wrong')).toHaveCount(0);
  await press('Kolu yeniden tut');
  await press('Kolu bırak');
  await expect(verdict(page)).toContainText('Kol duvara doğru kayıyor.');
  await expect(page.locator('.build .site.wrong')).toHaveText(/Mafsal/);
  await press(/Mafsal/);
  await press('İki bileşen: yatay ve düşey');
  await press('Kolu bırak');
  // Unutulan ağırlık: kol durur, ama sayı yanlıştır ve görev tamamlanmaz.
  await expect(verdict(page)).toContainText(/halat 240\sN çıkar, gerçekte 340\sN/);
  expect(await cells(page)).toEqual(['—', '—', '—', '—', '—', '—']);
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await press(/Başka/);
  await press('Kolun ağırlığı');
  await press('Kolu bırak');
  await expect(verdict(page)).toContainText('Kol duruyor: diyagram tamam.');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await expect(page.locator('.view > [role="status"]')).toContainText(/Halat 340\sN, mafsal yatay 272\sN, düşey 156\sN\./);

  // Görev 2: 1,3 m'de çekme tam 360 N'dur, sayılmaz; 1,4 m'de tamamlanır.
  await slider(page, SERBEST, 1).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await cells(page))[0]).toBe('360 N');
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await cells(page))[0]).toBe('380 N');
  await expect(taskState(page, 1)).toHaveText('✓');
});

test('kilitli kapıda kuvvet adı ve sınır yok; gösteri sonu ayrılmış kol ve üç kesimdir; telefonda çizim, seçim ve karar birlikte görünür', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(SERBEST.url);
  await expect(svg(page)).toBeAttached();
  expect(await labels(page)).toEqual(['gerçek sahne']);
  await expect(svg(page).locator('.border, .cut')).toHaveCount(0);
  await expect(page.locator('.build .pick')).toHaveText(['Seçenek', 'Seçenek', 'Seçenek']);
  await expect(svg(page)).toHaveAttribute('aria-label', /Kol yerinde\.$/);

  await predictOn(page, SERBEST);
  await svg(page).scrollIntoViewIfNeeded();
  await expect(slider(page, SERBEST)).toHaveValue(SERBEST.demo.value);
  await expect(svg(page).locator('.border')).toHaveCount(1);
  // Üç kesim hem gerçek sahnede hem diyagramda; kuvvet yok.
  await expect(svg(page).locator('.cut-no')).toHaveText(['1', '2', '3', '1', '2', '3']);
  expect(await labels(page)).toEqual(['gerçek sahne', 'diyagram']);
  const still = await svg(page).innerHTML();
  await page.waitForTimeout(400);
  expect(await svg(page).innerHTML()).toBe(still);

  // Çizimin üstü ekranın üstündeyken bırakış düğmesi ve karar da ekrandadır.
  await chooseForce(page, 'Mafsal', 'Tek kuvvet: düz yukarı');
  await dropArm(page);
  await page.locator('[data-sim-stage]').evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - 8, behavior: 'instant' }));
  for (const part of ['[data-sim-stage]', '.build .sites', '.build .options', '.build .button', '.build .verdict']) {
    await expect(page.locator(part), part).toBeInViewport({ ratio: 0.99 });
  }
});
