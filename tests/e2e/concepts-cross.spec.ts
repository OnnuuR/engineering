import { expect, test, type Page } from './support/test';
import {
  BERNOULLI,
  cardKeysOf,
  CONCEPTS,
  finishQuizOf,
  HIDROSTATIK,
  islandsSettled,
  predictOn,
  quizOf,
  SIMS,
  TEMPLATE_FIXTURE,
} from './support/concepts';
import { nextInTopic } from './support/taxonomy';
import { openDoors } from './support/doors';

/**
 * İki kavram sayfası yan yana: birinin kaydı (tahmin, kartlar) ötekine sızmaz, kart dosyası
 * ikisinin kartlarını ayrı öneklerle taşır, ön koşul ve "sıradaki kavram" bağlantıları öğrenme
 * sırasını izler, sitenin başlangıç noktası sıranın ilk kavramıdır.
 */
const DAY = 24 * 60 * 60_000;

const lockedBench = (page: Page) => page.locator('.bench-inner[inert]');

/** Kuyruğa kayıtlı kartların anahtarları. */
const enrolledKeys = (page: Page) =>
  page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('atlas');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const keys = await new Promise<string[]>((resolve, reject) => {
      const request = database.transaction('enrollments').objectStore('enrollments').getAllKeys();
      request.onsuccess = () => resolve(request.result.map(String));
      request.onerror = () => reject(request.error);
    });
    database.close();
    return keys;
  });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('bir sayfada cevaplanan tahmin kapısı öteki sayfanın kapısını açmaz', async ({ page }) => {
  await page.goto(HIDROSTATIK.url);
  await predictOn(page, HIDROSTATIK);
  await expect(lockedBench(page)).toHaveCount(0);

  await page.goto(BERNOULLI.url);
  await islandsSettled(page);
  await expect(page.locator('.gate')).not.toHaveClass(/answered/);
  await expect(lockedBench(page)).toHaveAttribute('aria-hidden', 'true');

  // Öteki yönde de: Bernoulli'nin cevabı ilk sayfanın kaydını ezmez.
  await predictOn(page, BERNOULLI);
  await page.goto(HIDROSTATIK.url);
  await expect(page.locator('.gate.answered')).toBeVisible();
  await expect(page.locator('.gate .option.correct')).toHaveAttribute('aria-pressed', 'true');
});

// Düğmenin adı şablondan gelir: tek fikstürde sınanır.
{
  const concept = TEMPLATE_FIXTURE;
  test(`${concept.key}: kartların "Simülasyonda göster" düğmeleri adlarında kartın başlığını taşır`, async ({ page }) => {
    await page.goto(concept.url);
    await predictOn(page, concept);
    // Kartlar Derinleş'in "Gerçek dünyada" kapısındadır; kapalı kapının düğmesinin erişilebilir adı yoktur.
    await openDoors(page);
    const cards = page.locator('[data-application]').filter({ has: page.locator('button') });
    expect(await cards.count()).toBeGreaterThan(1);
    for (const card of await cards.all()) {
      const title = ((await card.locator('h3').textContent()) ?? '').trim();
      // Görünür metin adın başındadır (görünen ad, söylenen ad); başlık listede düğmeleri ayırır.
      await expect(card.getByRole('button')).toHaveAccessibleName(`Simülasyonda göster: ${title}`);
    }
  });
}

for (const { view: sim, concept } of SIMS) {
  // Görünüm sözleşmesi (`SimViewProps`): yeni bir görünümün ödeyeceği ve sessizce unutulacak borçlar.
  // Çizim alanı tuval olmak zorunda değildir; sözleşme yalnızca `data-sim-stage`i ister.
  // Sözleşme görünümündür, sayfanın değil: her simülasyon onu taşıyan bir sayfada bir kez sınanır.
  test(`${sim}: görünüm çizim alanını ve kontrolleri kendi kökünde taşır; kapı kapalıyken tutamacı göstermez`, async ({
    page,
  }) => {
    await page.goto(concept.url);
    await islandsSettled(page);
    const view = page.locator('.lab .view').filter({ has: page.locator('[data-sim-stage]') });
    await expect(view).toHaveCount(1);
    // `locked`: kapı cevaplanana dek sürükleme tutamacı yoktur.
    await expect(view.locator('.handle')).toHaveCount(0);
    await predictOn(page, concept);
    // `children`: kontroller görünümün içinde, çizimin hemen altında çizilir (yedek konumda değil).
    for (const name of concept.sliders) await expect(view.getByRole('slider', { name })).toHaveCount(1);
  });
}

test('kart dosyası iki kavramın kartlarını ayrı öneklerle taşır', async ({ page }) => {
  const cards = (await (await page.request.get('/veri/kartlar.json')).json()) as Record<string, unknown>;
  const own = await Promise.all(CONCEPTS.map((concept) => cardKeysOf(page, concept.id)));
  for (const [index, concept] of CONCEPTS.entries()) expect(own[index], concept.key).toHaveLength(concept.flashcards);
  // Dosyada sahipsiz kart yoktur; hiçbir kart iki kavrama birden sayılmaz.
  expect(own.flat().sort()).toEqual(Object.keys(cards).sort());
});

test('bir kavramın quizinden eklenen kartlar yalnızca o kavramın kartlarıdır; her kart kendi sayfasına bağlanır', async ({
  page,
}) => {
  await page.goto(HIDROSTATIK.url);
  await finishQuizOf(page, HIDROSTATIK);
  await quizOf(page).getByRole('button', { name: 'Tekrar kuyruğuna ekle' }).click();
  await expect(quizOf(page).getByText('Kartlar tekrar kuyruğunda.')).toBeVisible();

  const keys = await enrolledKeys(page);
  expect(keys.sort()).toEqual((await cardKeysOf(page, HIDROSTATIK.id)).sort());
  expect(keys).toHaveLength(HIDROSTATIK.flashcards);

  // Ertesi gün: sıradaki kartlar bu kavramındır ve kavramın sayfasına götürür.
  await page.clock.install({ time: Date.now() + DAY });
  await page.goto('/tekrar/');
  await expect(page.locator('.counter')).toContainText(`Sırada ${HIDROSTATIK.flashcards} kart var`);
  const link = page.locator('.card-face a.eyebrow');
  await expect(link).toHaveText(HIDROSTATIK.title);
  await expect(link).toHaveAttribute('href', HIDROSTATIK.url);

  // Öteki kavramın quizinde kartlar henüz eklenmemiş görünür.
  await page.goto(BERNOULLI.url);
  await finishQuizOf(page, BERNOULLI);
  await expect(quizOf(page).getByRole('button', { name: 'Tekrar kuyruğuna ekle' })).toBeEnabled();
});

test('ön koşul ve sıradaki kavram: yazılmış sayfa bağlantıdır, yazılmamış olan "yakında" diye anılır', async ({ page }) => {
  // Bernoulli sayfası bu kavramı ön koşul sayar; sayfa artık var, adı bağlantıdır.
  await page.goto(BERNOULLI.url);
  const prerequisite = page.locator('.requires').getByRole('link', { name: HIDROSTATIK.title, exact: true });
  await expect(prerequisite).toHaveAttribute('href', HIDROSTATIK.url);
  await prerequisite.click();
  await expect(page.locator('main h1')).toHaveText(HIDROSTATIK.title);

  // Bu sayfanın ön koşulu yoktur.
  await expect(page.locator('.requires')).toHaveCount(0);

  // Konusunda sıradaki kavramı henüz yazılmamış bir sayfa: kavram taksonomiden bulunur, adı elle yazılmaz.
  const waiting = CONCEPTS.map((concept) => ({ concept, next: nextInTopic(concept.id) })).find(({ next }) => next && !next.written);
  if (!waiting?.next) throw new Error('CONCEPTS içinde konusunun sıradaki kavramı yazılmamış sayfa kalmadı: "yakında" dalı sınanamıyor');
  await page.goto(waiting.concept.url);
  const next = page.locator('article > footer .next');
  await expect(next).toHaveText(new RegExp(`Sıradaki kavram\\s*${waiting.next.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(yakında\\)`));
  await expect(next.getByRole('link')).toHaveCount(0);
});

test('ana sayfa ve boş tekrar kuyruğu öğrenme sırasının ilk kavramına götürür', async ({ page }) => {
  const [first] = CONCEPTS;
  await page.goto('/');
  const start = page.getByRole('link', { name: `${first.title} ile başla`, exact: true });
  await expect(start).toHaveAttribute('href', first.url);
  // Ana sayfanın adımları tek bir simülasyonu değil, her kavram sayfasını anlatır.
  await expect(page.locator('.steps')).toContainText('Kaydırıcıyı oynat, çizimi sürükle, sonucu kendin gör.');
  await start.click();
  await expect(page.locator('main h1')).toHaveText(first.title);

  await page.goto('/tekrar/');
  await expect(page.getByRole('heading', { name: 'Henüz kart eklemedin' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'İlk kavrama git' })).toHaveAttribute('href', first.url);

  // Konu sayfası kavramları sırasıyla listeler; yazılmış olan bağlantıdır.
  await page.goto(first.topicUrl);
  await expect(page.locator('.concepts li').first().getByRole('link')).toHaveAttribute('href', first.url);
});
