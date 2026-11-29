import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Erişilebilirlik taraması (axe-core): adlar, roller, iç içe etkileşimli öğeler, etiketler,
 * ARIA kullanımı ve hesaplanabilen kontrast. Elle yazılmış testler tek tek davranışları
 * sınar; bu dosya, öğrencinin ulaşabildiği durumların her birinde motorun bütün kurallarını
 * koşturur. Kural kapatılmaz: gerçek bir ihlal kodda düzeltilir.
 *
 * Durumlara olabildiğince içerik metnine değil yapıya bakan seçicilerle ulaşılır ve her durumun
 * gerçekten oluştuğu taramadan önce doğrulanır; yoksa metni değişen bir sayfada tarama sessizce
 * yanlış durumu ölçerdi.
 */
const CONCEPT = '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/';
const REVIEW = '/tekrar/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const DAY = 24 * 60 * 60 * 1000;

/**
 * Derlenen sayfalar, adresleriyle. Liste elle tutulmaz: `dist/` altından okunur ki yeni
 * eklenen bir sayfa taramanın dışında kalmasın.
 */
function builtPages(): { path: string; interactive: boolean }[] {
  const dist = fileURLToPath(new URL('../../dist', import.meta.url));
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter(
    (file) => path.basename(file) === 'index.html',
  );
  return files
    .map((file) => ({
      path: `/${path.dirname(file).split(path.sep).join('/')}/`.replace('/./', '/'),
      // Adası olan sayfanın görünümü etkileşimle değişir; açılış hali tek başına yetmez.
      interactive: readFileSync(path.join(dist, file), 'utf8').includes('<astro-island'),
    }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

const PAGES = builtPages();
/** Durumları aşağıda tek tek taranan etkileşimli sayfalar. */
const SCANNED_BY_STATE = [CONCEPT, REVIEW];

const throatSlider = (page: Page) => page.getByRole('slider', { name: /Boğaz kesit alanı/ });
const speedSlider = (page: Page) => page.getByRole('slider', { name: /Giriş hızı/ });
const quizItems = (page: Page) => page.locator('.quiz .items > li');
const fadedFields = (page: Page) => page.locator('.faded ol > li');

/** İhlaller, kural adı ve düğümleriyle; boş dizi sayfanın temiz olduğunu gösterir. */
async function violations(page: Page): Promise<string[]> {
  await page.addStyleTag({
    content: `
      /* Gövdenin arka planı renk geçişlidir; axe geçişin üstündeki metnin kontrastını hesaplayamaz
         ve "karar verilemedi" der. Geçişin taban rengiyle kontrast ölçülebilir olur. */
      body { background: var(--bg) !important; }
      /* Az önceki tıklamanın renk geçişi sürerken ölçülen kontrast ara bir renge aittir. */
      *, *::before, *::after { transition: none !important; }
    `,
  });
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  // "incomplete" (karar verilemeyen) düğümler sayılmaz: yapışkan çubuğun altında kalan ya da
  // KaTeX'in üst üste bindirdiği parçalar motorun ölçemediği, ama ihlal de olmayan yerlerdir.
  return results.violations.map(
    (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
  );
}

/**
 * Kavram sayfasının bütün adaları canlanana dek bekler. "Sıra sende" ekrana girince canlanır;
 * taranmadan önce canlandırılmazsa alanlarının kapalı mı açık mı tarandığı görünüm alanının
 * yüksekliğine kalırdı.
 */
async function conceptReady(page: Page): Promise<void> {
  await expect(page.locator('.lab canvas')).toBeAttached();
  await expect(page.locator('.quiz')).toBeVisible();
  await page.locator('.faded').scrollIntoViewIfNeeded();
  await expect(page.locator('.faded input').first()).toBeEnabled();
}

/** Tahmin kapısını geçer ve gösterinin bittiği durumu bekler. */
async function openGate(page: Page, prediction = 'Azalır'): Promise<void> {
  await page.goto(CONCEPT);
  await conceptReady(page);
  // Kilitliyken simülasyon erişilebilirlik ağacında yoktur; kaydırıcı CSS ile okunur.
  const initial = await page.locator('.controls input[type="range"]').first().inputValue();
  await page.locator('.gate').getByRole('button', { name: prediction, exact: true }).click();
  await expect(page.locator('.gate.answered')).toBeVisible();
  // Gösteri, çizim alanı ekrana girince oynar; hareket azaltılmışken tek adımda biter.
  await page.locator('[data-sim-stage]').scrollIntoViewIfNeeded();
  await expect(throatSlider(page)).toBeEnabled();
  await expect(throatSlider(page)).not.toHaveValue(initial);
}

async function submit(input: Locator, value: string): Promise<void> {
  await input.fill(value);
  await input.press('Enter');
}

/**
 * Quizde bir seçenek yanlış işaretlenene dek seçmeli maddeleri sırayla cevaplar, sonra ilk
 * sayısal maddeye sayı olmayan bir cevap yazar. Hangi seçeneğin yanlış olduğu içerikten
 * okunmaz; işaretlenen sonuçtan anlaşılır.
 */
async function answerSomeWrong(page: Page): Promise<void> {
  const items = quizItems(page);
  const wrong = page.locator('.quiz .option.is-wrong');
  const count = await items.count();
  for (let index = 0; index < count && (await wrong.count()) === 0; index++) {
    const options = items.nth(index).locator('.option');
    if ((await options.count()) === 0) continue;
    await options.first().click();
    await expect(options.first()).toHaveAttribute('aria-disabled', 'true');
  }
  await expect(wrong).toHaveCount(1);

  await submit(page.locator('.quiz .numeric input').first(), 'abc');
  await expect(page.locator('.quiz input[aria-invalid="true"]')).toHaveCount(1);
}

/** Kalan bütün maddeleri cevaplar; sonuç ve "kendi cümlenle açıkla" bölümü görünür. */
async function finishQuiz(page: Page): Promise<void> {
  await answerSomeWrong(page);
  const items = quizItems(page);
  const count = await items.count();
  for (let index = 0; index < count; index++) {
    const item = items.nth(index);
    const options = item.locator('.option');
    if ((await options.count()) > 0) {
      if ((await options.first().getAttribute('aria-disabled')) !== 'true') await options.first().click();
      await expect(options.first()).toHaveAttribute('aria-disabled', 'true');
    } else {
      // Yanlış sayısal cevap "Doğru cevap: …" satırını ve yanılgı etiketini de tarar.
      await submit(item.locator('input'), '1');
      await expect(item.locator('input')).toHaveAttribute('readonly', '');
    }
  }
  await expect(page.locator('.quiz .result h3')).toBeVisible();
  await expect(page.locator('.quiz .after textarea')).toBeVisible();
}

/** Kavramın kartlarını quiz üzerinden tekrar kuyruğuna ekler. */
async function enroll(page: Page): Promise<void> {
  await openGate(page);
  await finishQuiz(page);
  const button = page.locator('.quiz .enroll button');
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.locator('.quiz .enroll .ok-text')).toBeVisible();
}

/**
 * Kartları kuyruğa ekler ve tekrar sayfasını iki gün sonrasında açar: kartın ilk vadesi
 * eklendiği anda da, ertesi güne ertelenmiş olsa da gelmiştir.
 */
async function openDueCard(page: Page): Promise<void> {
  await enroll(page);
  await page.clock.setFixedTime(Date.now() + 2 * DAY);
  await page.goto(REVIEW);
  await expect(page.locator('.review .front')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // Tarama bir animasyonun ortasına denk gelmesin: gösteri tek adımda biter, geçişler anlıktır.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test.describe('statik sayfalar', () => {
  // Bilinmeyen adres 404 sayfasını getirir; o sayfa `dist/` içinde bir klasör değil, tek dosyadır.
  const STATIC = [...PAGES.filter((page) => !page.interactive).map((page) => page.path), '/boyle-bir-sayfa-yok/'];

  for (const url of STATIC) {
    test(`${url} ihlalsizdir`, async ({ page }) => {
      await page.goto(url);
      await expect(page.locator('main h1')).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });
  }

  test('etkileşimli her sayfanın durumları ayrıca taranır', () => {
    // Burada kırılıyorsa yeni bir etkileşimli sayfa eklenmiştir: durumlarını bu dosyada tara
    // ve adresini SCANNED_BY_STATE listesine yaz.
    expect(PAGES.length).toBeGreaterThan(0);
    expect(PAGES.filter((page) => page.interactive).map((page) => page.path)).toEqual([...SCANNED_BY_STATE].sort());
  });
});

test.describe('kavram sayfası', () => {
  test('tahmin kapısı kapalıyken ihlalsizdir', async ({ page }) => {
    await page.goto(CONCEPT);
    await conceptReady(page);
    await expect(page.locator('.gate')).not.toHaveClass(/answered/);
    expect(await violations(page)).toEqual([]);
  });

  test('yanlış tahminden sonra ihlalsizdir', async ({ page }) => {
    await openGate(page, 'Artar');
    await expect(page.locator('.gate .option.wrong')).toHaveCount(1);
    await expect(page.locator('.gate .option.correct')).toHaveCount(1);
    expect(await violations(page)).toEqual([]);
  });

  test('kavitasyon ve kalıcı kayıp uyarıları açıkken ihlalsizdir', async ({ page }) => {
    await openGate(page);
    await speedSlider(page).fill('6');
    await throatSlider(page).fill('2');
    await page.locator('.controls summary').click();
    await page.getByRole('checkbox', { name: /Gerçek akışkan/ }).check();
    // Geçersiz model uyarısı ile kayıp uyarısı birlikte: tablodaki üstü çizili hücreler de taranır.
    await expect(page.locator('.alerts .alert--bad')).toBeVisible();
    await expect(page.locator('.alerts .alert')).toHaveCount(2);
    expect(await violations(page)).toEqual([]);
  });

  test('sıkıştırılabilirlik uyarısı açıkken ihlalsizdir', async ({ page }) => {
    await openGate(page);
    await page.locator('.controls').getByRole('button', { name: 'Hızlı hava', exact: true }).click();
    await expect(page.locator('.alerts .alert--warn')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });

  test('görev sorusu cevaplanmış ve ipucu açıkken ihlalsizdir', async ({ page }) => {
    await openGate(page);
    const ask = page.locator('.challenges .ask').first();
    await ask.locator('.chip').first().click();
    await expect(ask.locator('.chip').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(ask.locator('.ask-feedback')).not.toBeEmpty();
    const hint = page.locator('.challenges .hint-toggle').first();
    await hint.click();
    await expect(hint).toHaveAttribute('aria-expanded', 'true');
    expect(await violations(page)).toEqual([]);
  });

  test('formülde bir terim vurgulanmışken ihlalsizdir', async ({ page }) => {
    await openGate(page);
    const toggle = page.locator('[data-hl-toggle]').first();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(await violations(page)).toEqual([]);
  });

  test('"Sıra sende": yanlış, geçersiz ve gösterilmiş cevaplarla ihlalsizdir', async ({ page }) => {
    await page.goto(CONCEPT);
    await conceptReady(page);
    const fields = fadedFields(page);

    // Birinci alan: iki yanlış denemeden sonra cevap gösterilir.
    const first = fields.nth(0);
    await submit(first.locator('input'), '0');
    await expect(first.locator('input')).toHaveAttribute('aria-invalid', 'true');
    await first.locator('input').press('Enter');
    await first.locator('.helpers .link').last().click();
    await expect(first.locator('input')).toHaveAttribute('readonly', '');

    // İkinci alan: sayı olmayan cevap. Üçüncü alan: yanlış cevap, ipucu açık.
    await submit(fields.nth(1).locator('input'), 'abc');
    await submit(fields.nth(2).locator('input'), '0');
    await fields.nth(2).locator('.helpers .link').first().click();
    await expect(fields.nth(2).locator('.hint')).toBeVisible();
    await expect(page.locator('.faded input[aria-invalid="true"]')).toHaveCount(2);
    expect(await violations(page)).toEqual([]);
  });

  test('quiz: bir yanlış seçenek ve geçersiz bir sayıyla ihlalsizdir', async ({ page }) => {
    await openGate(page);
    await answerSomeWrong(page);
    expect(await violations(page)).toEqual([]);
  });

  test('quiz bitince ihlalsizdir', async ({ page }) => {
    await openGate(page);
    await finishQuiz(page);
    expect(await violations(page)).toEqual([]);
  });

  test('kartlar tekrar kuyruğuna eklenince ihlalsizdir', async ({ page }) => {
    await enroll(page);
    expect(await violations(page)).toEqual([]);
  });
});

test.describe('tekrar sayfası', () => {
  test('kuyruk boşken ihlalsizdir', async ({ page }) => {
    await page.goto(REVIEW);
    await expect(page.locator('.review .empty h2')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });

  test('kartın ön yüzünde ihlalsizdir', async ({ page }) => {
    await openDueCard(page);
    expect(await violations(page)).toEqual([]);
  });

  test('kartın arka yüzünde ihlalsizdir', async ({ page }) => {
    await openDueCard(page);
    await page.getByRole('button', { name: 'Cevabı göster' }).click();
    await expect(page.locator('.review .back')).toBeVisible();
    await expect(page.locator('.review .grades .grade')).not.toHaveCount(0);
    expect(await violations(page)).toEqual([]);
  });
});
