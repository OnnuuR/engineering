import { expect, test, type Page } from './support/test';
import { activate } from './support/concept';

/**
 * Tekrar oturumu: not düğmelerindeki süreler, "Tekrar" denen kartın kendiliğinden geri
 * gelmesi, bitiş cümlesi, odak yönetimi ve saat geri alınsa da artan kayıt damgaları.
 * Saat Playwright ile yönetilir; beklemeler gerçek zamanda değil sahte saatte geçer.
 */
const START = new Date('2026-11-28T10:00:00Z');
const MINUTE = 60_000;

interface LoggedReview {
  cardKey: string;
  grade: number;
  ts: number;
}

const counter = (page: Page) => page.locator('.counter');
const front = (page: Page) => page.locator('.front');
const back = (page: Page) => page.locator('.back');
const showAnswer = (page: Page) => page.getByRole('button', { name: 'Cevabı göster' });
const gradeButton = (page: Page, label: string) => page.getByRole('button', { name: new RegExp(`^${label}`) });
const doneHeading = (page: Page) => page.getByRole('heading', { name: 'Şimdilik bu kadar' });

/**
 * Saati kurar ve kuyruğa `count` kart ekler. Kartlar quiz yerine doğrudan depoya yazılır:
 * bu testlerin konusu kayıt akışı değil, oturumun kendisidir. Kartlar bir gün önce eklenmiş
 * sayılır: yeni kartın ilk tekrarı kayıttan yaklaşık 20 saat sonradır.
 */
async function openWithCards(page: Page, count: number): Promise<void> {
  await page.clock.install({ time: START });
  await page.goto('/tekrar/');
  // Boş kuyruk ekranı: veritabanı ve şeması artık kurulu.
  await expect(page.getByRole('heading', { name: 'Henüz kart eklemedin' })).toBeVisible();
  const cards = (await (await page.request.get('/veri/kartlar.json')).json()) as Record<string, unknown>;
  await page.evaluate(async (cardKeys) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('atlas');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction('enrollments', 'readwrite');
    for (const cardKey of cardKeys) {
      transaction
        .objectStore('enrollments')
        .put({ cardKey, conceptId: cardKey.split('#')[0], enrolledAt: Date.now() - 24 * 60 * 60_000 });
    }
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }, Object.keys(cards).slice(0, count));
  await page.reload();
  await expect(counter(page)).toContainText(`Sırada ${count} kart var`);
}

async function answer(page: Page, label: string): Promise<void> {
  await showAnswer(page).click();
  await gradeButton(page, label).click();
}

const reviewLog = (page: Page) =>
  page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('atlas');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<LoggedReview[]>((resolve, reject) => {
      const request = database.transaction('reviewLog').objectStore('reviewLog').getAll();
      request.onsuccess = () => resolve(request.result as LoggedReview[]);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return rows;
  });

test('not düğmeleri sürenin ne olduğunu söyler; süre cevabın gösterildiği andan ölçülür, düşünme süresi eklenmez', async ({ page }) => {
  await openWithCards(page, 1);
  // Öğrenci soruya beş dakika bakar.
  await page.clock.fastForward(5 * MINUTE);
  await showAnswer(page).click();
  await expect(gradeButton(page, 'Tekrar').locator('.grade-interval')).toHaveText('1 dk sonra');
  await expect(gradeButton(page, 'İyi').locator('.grade-interval')).toHaveText(/^\d+ gün sonra$/);

  // Düğmeler sürenin ne olduğunu söyler: açıklama cümlesi ve "… sonra".
  await expect(page.getByText('Her düğmedeki süre, kartın ne zaman yeniden sorulacağını gösterir.')).toBeVisible();
  await expect(gradeButton(page, 'Tekrar')).toHaveAccessibleName('Tekrar Hatırlayamadım 1 dk sonra');
  await expect(gradeButton(page, 'Zor')).toHaveAccessibleName(/^Zor Zorlanarak hatırladım \d+ saat sonra$/);
  await expect(gradeButton(page, 'İyi')).toHaveAccessibleName(/^İyi Hatırladım \d+ gün sonra$/);
  await expect(gradeButton(page, 'Kolay')).toHaveAccessibleName(/^Kolay Anında hatırladım \d+ ay sonra$/);
});

test('"Tekrar" denen son karttan sonra cümle düzgündür; kart vadesi gelince kendiliğinden gelir', async ({ page }) => {
  await openWithCards(page, 2);
  await answer(page, 'Tekrar');
  await expect(counter(page)).toContainText('Sırada 1 kart var');
  await answer(page, 'Tekrar');

  await expect(doneHeading(page)).toBeVisible();
  const message = page.locator('.empty p');
  await expect(message).toHaveText('Bu oturumda 2 kart çalıştın. Sıradaki kart bir dakika içinde hazır olacak.');

  // Bir dakikalık yeniden öğrenme adımı dolar; "Yeniden kontrol et"e basmak gerekmez.
  await page.clock.fastForward(2 * MINUTE);
  await expect(counter(page)).toContainText('Sırada 2 kart var; bu oturumda 2 kart çalıştın.');
  await expect(doneHeading(page)).toHaveCount(0);
});

test('uzak vadeli kartta bitiş cümlesi süreyi "yaklaşık … sonra" diye verir; sekmeye dönünce yeniden bakılır', async ({
  page,
}) => {
  await openWithCards(page, 1);
  await answer(page, 'Zor');
  const message = page.locator('.empty p');
  await expect(message).toHaveText(
    /^Bu oturumda 1 kart çalıştın\. Sıradaki kart yaklaşık \d+ saat sonra hazır olacak\.$/,
  );

  // Cihaz uyudu: saat bir gün ilerler ama zamanlayıcılar çalışmaz. Sekmeye dönülünce kart gelir.
  await page.clock.setSystemTime(new Date(START.getTime() + 24 * 60 * MINUTE));
  await expect(doneHeading(page)).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(counter(page)).toContainText('Sırada 1 kart var');
});

test('odak her adımda yeni içeriğe geçer: cevap, sıradaki kart, bitiş başlığı', async ({ page }) => {
  await openWithCards(page, 2);
  const firstQuestion = await front(page).innerText();

  await activate(page, showAnswer(page));
  await expect(back(page)).toBeFocused();

  await activate(page, gradeButton(page, 'İyi'));
  await expect(counter(page)).toContainText('Sırada 1 kart var');
  await expect(front(page)).toBeFocused();
  await expect(front(page)).not.toHaveText(firstQuestion);

  await activate(page, showAnswer(page));
  await activate(page, gradeButton(page, 'Tekrar'));
  await expect(doneHeading(page)).toBeFocused();

  // Kart kendiliğinden gelince odak kaybolan başlıktan kartın sorusuna taşınır.
  await page.clock.fastForward(2 * MINUTE);
  await expect(front(page)).toBeFocused();
});

test('kart ekrandayken saat geri alınsa da kayıt damgası kartın son kaydından ileridedir', async ({ page }) => {
  await openWithCards(page, 1);
  await answer(page, 'Tekrar');
  // Not depoya yazılana dek beklenir. Saat ondan önce oynatılırsa sayaç notlanmamış kartı sayan
  // eski ekranda zaten "1 kart" der; test ilerler, kuyruk geri alınmış saatle kurulur ve kart gelmez.
  await expect(doneHeading(page)).toBeVisible();
  await page.clock.fastForward(2 * MINUTE);
  await expect(counter(page)).toContainText('Sırada 1 kart var');

  // Kart ekranda; cihazın saati on dakika geriye çekilir (ilk kayıttan da öncesine).
  await page.clock.setSystemTime(new Date(START.getTime() - 10 * MINUTE));
  await showAnswer(page).click();
  const interval = gradeButton(page, 'İyi').locator('.grade-interval');
  await expect(interval).toHaveText(/\d/);
  const promised = await interval.innerText();
  await gradeButton(page, 'İyi').click();
  await expect(doneHeading(page)).toBeVisible();

  const log = await reviewLog(page);
  expect(log.map((row) => row.grade)).toEqual([1, 3]);
  expect(log[1]?.ts).toBe((log[0]?.ts ?? 0) + 1);

  // Düğmenin söz verdiği süre tutulur: son cevap "İyi"dir, önceki "Tekrar"ın arkasına düşmez.
  await expect(page.locator('.empty p')).toContainText(`yaklaşık ${promised}`);
});

test('boş kuyruk ve sayfa açıklaması unutanın kim olduğunu söyler', async ({ page }) => {
  await page.goto('/tekrar/');
  await expect(page.getByText('Kartlar, sen tam unutmak üzereyken yeniden sorulur')).toBeVisible();
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    'Aralıklı tekrar kuyruğun: kartlar, sen tam unutmak üzereyken yeniden sorulur.',
  );
});
