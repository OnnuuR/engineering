import type { SimDefinition } from '@/lib/sim/types';
import { expect, test, type Page } from './support/test';
import {
  BERNOULLI,
  cardKeysOf,
  finishQuizOf,
  HIDROSTATIK,
  islandsSettled,
  PAGES,
  predictOn,
  quizOf,
  SIMS,
  START,
} from './support/concepts';
import { nextInTopic } from './support/taxonomy';

/**
 * İki kavram sayfası yan yana: birinin kaydı (tahmin, kartlar) ötekine sızmaz, ön koşul ve
 * "sıradaki kavram" bağlantıları öğrenme sırasını izler, sitenin başlangıç noktası seçilmiş
 * kavramdır (`START_CONCEPT`). Kart dosyasının önekleri tests/build/dist.test.ts içinde sınanır.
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

// Kartların "Simülasyonda göster" düğmelerinin adı ve kart dosyasının önekleri derlenmiş HTML'de, her
// kavram sayfasında sınanır (tests/build/dist.test.ts).

/** Simülasyonun tanımındaki kaydırıcılar ve ipuçları; kayıt defteri Vite'ındır, tanım kendi dosyasından okunur. */
async function sliderHints(key: string | undefined): Promise<{ label: string; hint?: string }[]> {
  const definitions = Object.values((await import(`../../src/lib/sim/${key}.sim.ts`)) as Record<string, unknown>);
  const sim = definitions.find((value): value is SimDefinition => typeof value === 'object' && value !== null && 'params' in value);
  return (sim?.params ?? []).filter((param) => param.kind === 'number');
}

/** Adı kapıdan etkilenmeyen çizimler: kilitliyken de aynı sahneyi anlatırlar, saklanan bir değeri anmazlar. */
const SAME_NAME: ReadonlySet<string> = new Set(['HydrostaticView', 'VenturiView', 'ContinuityView', 'SiphonView', 'FreebodyView']);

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
    // Çizimin ekran okuyucudaki adı kapı açılınca değişir: çizim güncellenip adı kilitli metinde kalırsa bunu gören
    // öğrenci fark etmez, dinleyen öğrenci ise değerleri hiç duymaz.
    const drawing = view.locator('[data-sim-stage] [role="img"], [data-sim-stage] canvas[aria-label]').first();
    const lockedName = (await drawing.getAttribute('aria-label')) ?? '';
    expect(lockedName).toMatch(/\S/);
    await predictOn(page, concept);
    if (!SAME_NAME.has(sim)) await expect(drawing).not.toHaveAttribute('aria-label', lockedName);
    await expect(drawing).toHaveAttribute('aria-label', /\S/);
    await expect(drawing).not.toHaveAttribute('aria-label', /tahmin/iu);
    // `children`: kontroller görünümün içinde, çizimin hemen altında çizilir (yedek konumda değil).
    for (const name of concept.sliders) await expect(view.getByRole('slider', { name })).toHaveCount(1);
    // Tanımdaki ipucu (`hint`) öğrenciye ulaşır: kaydırıcının altında yazar ve onu açıklar.
    const described = await view.locator('input[type="range"]').evaluateAll((inputs) =>
      inputs.map((input) => ({
        label: (input as HTMLInputElement).labels?.[0]?.querySelector('span')?.textContent ?? '',
        hint: document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent ?? '',
      })),
    );
    for (const { label, hint } of described) expect(hint, label).toBe((await sliderHints(concept.sim)).find((param) => label.startsWith(param.label))?.hint ?? '');
  });
}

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
  const waiting = PAGES.map((concept) => ({ concept, next: nextInTopic(concept.id) })).find(({ next }) => next && !next.written);
  if (!waiting?.next) throw new Error('PAGES içinde konusunun sıradaki kavramı yazılmamış sayfa kalmadı: "yakında" dalı sınanamıyor');
  await page.goto(waiting.concept.url);
  const next = page.locator('article > footer .next');
  await expect(next).toHaveText(new RegExp(`Sıradaki kavram\\s*${waiting.next.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(yakında\\)`));
  await expect(next.getByRole('link')).toHaveCount(0);
});

test('ana sayfa ve boş tekrar kuyruğu başlangıç kavramına götürür', async ({ page }) => {
  await page.goto('/');
  const start = page.getByRole('link', { name: `${START.title} ile başla`, exact: true });
  await expect(start).toHaveAttribute('href', START.url);
  // Ana sayfanın adımları tek bir simülasyonu değil, her kavram sayfasını anlatır.
  await expect(page.locator('.steps')).toContainText('Kaydırıcıyı oynat ya da örnekleri ayır, sonucu kendin gör.');
  await start.click();
  await expect(page.locator('main h1')).toHaveText(START.title);

  await page.goto('/tekrar/');
  await expect(page.getByRole('heading', { name: 'Henüz kart eklemedin' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'İlk kavrama git' })).toHaveAttribute('href', START.url);
  // Boş kuyruğun cümlesi unutanın kim olduğunu söyler. Cümleyi ada istemcide yazar; sayfanın açıklaması
  // (meta) derlenmiş HTML'de sınanır (tests/build/dist.test.ts).
  await expect(page.getByText('Kartlar, sen tam unutmak üzereyken yeniden sorulur')).toBeVisible();

  // Konu sayfası kavramları sırasıyla listeler; yazılmış olan bağlantıdır.
  await page.goto(START.topicUrl);
  await expect(page.locator('.concepts li').first().getByRole('link')).toHaveAttribute('href', START.url);
});
