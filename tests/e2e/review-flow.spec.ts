import { expect, test, YALNIZ_MOBIL, type Page } from './support/test';
import { CONCEPT, finishQuiz, quizOf } from './support/concept';
import { BERNOULLI, cardKeysOf } from './support/concepts';
import { applyWideText } from './support/wide-text';

/**
 * Kart kaydından tekrar oturumuna uzanan akış: ilk tekrarın ertesi güne kalması, kartların
 * içeriği, not düğmelerindeki süreler, ağ ve depolama hatalarının ayrı söylenmesi, iki sekmenin
 * aynı kuyruğu görmesi ve eğik çizgisiz adresin çevrim dışı açılması.
 */
const HOUR = 60 * 60_000;

interface CardContent {
  front: string;
  back: string;
}

interface LoggedReview {
  cardKey: string;
  grade: number;
  ts: number;
}

const enrollButton = (page: Page) => quizOf(page).getByRole('button', { name: 'Tekrar kuyruğuna ekle' });
const enrollStatus = (page: Page) => quizOf(page).getByRole('status');

const counter = (page: Page) => page.locator('.counter');
const front = (page: Page) => page.locator('.front');
const back = (page: Page) => page.locator('.back');
const showAnswer = (page: Page) => page.getByRole('button', { name: 'Cevabı göster' });
const gradeButton = (page: Page, label: string) => page.getByRole('button', { name: new RegExp(`^${label}`) });
const doneHeading = (page: Page) => page.getByRole('heading', { name: 'Şimdilik bu kadar' });
const waitingHeading = (page: Page) => page.getByRole('heading', { name: 'Kartların sırada bekliyor' });
const emptyHeading = (page: Page) => page.getByRole('heading', { name: 'Henüz kart eklemedin' });

const cardKeys = async (page: Page): Promise<string[]> =>
  Object.keys((await (await page.request.get('/veri/kartlar.json')).json()) as Record<string, CardContent>);

/** Kartları doğrudan depoya yazar. Veritabanı şeması kurulu olmalıdır (Tekrar sayfası açılmış olmalı). */
async function seedCards(page: Page, keys: string[], hoursAgo: number): Promise<void> {
  await page.evaluate(
    async ({ keys, enrolledAt }) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('atlas');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const transaction = database.transaction('enrollments', 'readwrite');
      for (const cardKey of keys) {
        transaction.objectStore('enrollments').put({ cardKey, conceptId: cardKey.split('#')[0], enrolledAt });
      }
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
      database.close();
    },
    { keys, enrolledAt: Date.now() - hoursAgo * HOUR },
  );
}

/**
 * Tekrar sayfasını, bir gün önce eklenmiş (ilk tekrarı gelmiş) `count` kartla açar. `conceptId`
 * verilirse kartlar o kavramdan, verilmezse kart dosyasının başından alınır.
 */
async function openWithCards(page: Page, count: number, conceptId?: string): Promise<void> {
  await page.goto('/tekrar/');
  await expect(emptyHeading(page)).toBeVisible();
  const keys = conceptId ? await cardKeysOf(page, conceptId) : await cardKeys(page);
  await seedCards(page, keys.slice(0, count), 24);
  await page.reload();
  await expect(counter(page)).toContainText(`Sırada ${count} kart var`);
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

/** Sekmeye dönüş: tarayıcı, sekme yeniden görünür olunca bu olayı gönderir. */
const returnToTab = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** IndexedDB açılamaz: gizli pencere ya da kapalı depolama. */
const breakIndexedDb = (page: Page) =>
  page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('depolama kapalı', 'SecurityError');
    };
  });

test.describe('ilk tekrar', () => {
  test('kart ekleme onayı ilk tekrarın yaklaşık 20 saat sonra olduğunu söyler; kartlar o zaman sorulur', async ({
    page,
  }) => {
    await page.goto(CONCEPT);
    await finishQuiz(page);
    await expect(enrollButton(page)).toBeEnabled();
    await enrollButton(page).click();
    await expect(enrollStatus(page)).toHaveText(
      'Kartlar tekrar kuyruğunda. İlk tekrar yaklaşık 20 saat sonra. Zamanı gelince Tekrar sayfasında karşına çıkacaklar.',
    );

    // Aynı gün Tekrar sayfası kart sormaz; onaydaki süreyi yineler. Henüz hiçbir kart
    // çalışılmadı: oturum sonu başlığı ("Şimdilik bu kadar") burada yanlış şeyi söylerdi.
    await page.clock.install({ time: Date.now() });
    await page.goto('/tekrar/');
    await expect(waitingHeading(page)).toBeVisible();
    await expect(doneHeading(page)).toHaveCount(0);
    await expect(page.locator('.empty p')).toHaveText('İlk tekrar yaklaşık 20 saat sonra; o zaman burada sorulacaklar.');
    await expect(showAnswer(page)).toHaveCount(0);

    // Süre dolunca kartlar kendiliğinden gelir.
    await page.clock.fastForward(20 * HOUR);
    await expect(counter(page)).toContainText(`Sırada ${BERNOULLI.flashcards} kart var`);
    await expect(showAnswer(page)).toBeVisible();
  });

  test('ilk tekrar süresi yalnızca yeni eklenene söylenir; sonradan eklenen kartlarda onlar için söylenir', async ({
    page,
  }) => {
    await page.goto(CONCEPT);
    await finishQuiz(page);
    await enrollButton(page).click();
    await expect(enrollStatus(page)).toContainText('İlk tekrar yaklaşık 20 saat sonra.');

    // Sonraki ziyaret: kartlar günler önce eklenmiş olabilir; "20 saat sonra" artık doğru olmazdı.
    await page.reload();
    await quizOf(page).locator('.after').scrollIntoViewIfNeeded();
    await expect(enrollStatus(page)).toHaveText(
      'Kartlar tekrar kuyruğunda. Zamanı gelince Tekrar sayfasında karşına çıkacaklar.',
    );

    // Kavrama iki kart sonradan yazılmış olsun.
    const late = (await cardKeysOf(page, BERNOULLI.id)).slice(5);
    await page.evaluate(async (keys) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('atlas');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const transaction = database.transaction('enrollments', 'readwrite');
      for (const key of keys) transaction.objectStore('enrollments').delete(key);
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
      database.close();
    }, late);
    await page.reload();
    await quizOf(page).locator('.after').scrollIntoViewIfNeeded();
    await enrollStatus(page).getByRole('button', { name: 'Yeni kartları ekle' }).click();
    await expect(enrollStatus(page)).toHaveText(
      'Kartlar tekrar kuyruğunda. Yeni kartların ilk tekrarı yaklaşık 20 saat sonra. Zamanı gelince Tekrar sayfasında karşına çıkacaklar.',
    );
  });
});

test.describe('kart içeriği', () => {
  test('her kart tek bilgi sorar; eski liste kartının kimliği başka soruya verilmez', async ({ page }) => {
    const cards = (await (await page.request.get('/veri/kartlar.json')).json()) as Record<string, CardContent>;
    const keys = await cardKeysOf(page, BERNOULLI.id);
    const fronts = keys.map((key) => cards[key]?.front);
    expect(fronts).toHaveLength(BERNOULLI.flashcards);
    // Beş maddelik "bütün varsayımlar" kartı yok; yerine tek bilgilik üç kart var.
    expect(fronts.join('\n')).not.toContain('hangi varsayımlar');
    expect(fronts).toContainEqual(expect.stringContaining('hangi Mach sayısına kadar'));
    expect(fronts).toContainEqual(expect.stringContaining('pompanın girişi ile çıkışı arasında'));
    expect(fronts).toContainEqual(expect.stringContaining('su jetinin içindeki basınç'));
    // Ölçek kartı koşulunu taşır: debi sabit değilse "çap yarıya, hız 4 katına" doğru olmaz.
    expect(fronts).toContainEqual(expect.stringMatching(/^Debi sabitken boru çapı yarıya inerse/));
    // Kart anahtarı tekrar geçmişini taşır; eski kartın geçmişi yeni bir soruya geçmemeli.
    expect(keys.filter((key) => key.endsWith('#f2'))).toEqual([]);
  });

  test('akılda kalacak veriler: ölçek cümlesi debi koşulunu, liste geçerlilik sınırını içerir', async ({ page }) => {
    await page.goto(CONCEPT);
    const facts = page.getByRole('listitem');
    await expect(facts.filter({ hasText: 'Aynı debide boğaz çapını yarıya indir' })).toHaveCount(1);
    await expect(facts.filter({ hasText: 'iki nokta aynı akım çizgisinde mi?' })).toHaveCount(1);
  });

  test('kendi cümlenle açıklama sorusu çizimde görülen büyüklüğü adıyla sorar', async ({ page }) => {
    await page.goto(CONCEPT);
    await finishQuiz(page);
    await expect(quizOf(page).getByRole('textbox', { name: /^Boğazda statik basınç neden düştü\?/ })).toBeVisible();
  });

  test('quiz sonucu tekrar için bir takvim söylemez; süreyi kart ekleme onayı verir', async ({ page }) => {
    await page.goto(CONCEPT);
    await finishQuiz(page);
    // İlk tekrar eklemeden yaklaşık 20 saat sonradır; "birkaç gün sonra" diyen sonuç cümlesi onayla çelişirdi.
    const result = quizOf(page).locator('.result');
    await expect(result).toContainText('Asıl sınav bundan sonra: bugün bildiğini yarın da hatırlayacak mısın?');
    await expect(result).not.toContainText(/birkaç gün|\d+ (saat|gün) sonra/);
  });
});

test.describe('tekrar oturumu', () => {
  test('not düğmeleri sürenin ne olduğunu söyler: açıklama cümlesi ve "… sonra"', async ({ page }) => {
    await openWithCards(page, 1);
    await showAnswer(page).click();
    await expect(
      page.getByText('Her düğmedeki süre, kartın ne zaman yeniden sorulacağını gösterir.'),
    ).toBeVisible();
    await expect(gradeButton(page, 'Tekrar')).toHaveAccessibleName('Tekrar Hatırlayamadım 1 dk sonra');
    await expect(gradeButton(page, 'Zor')).toHaveAccessibleName(/^Zor Zorlanarak hatırladım \d+ saat sonra$/);
    await expect(gradeButton(page, 'İyi')).toHaveAccessibleName(/^İyi Hatırladım \d+ gün sonra$/);
    await expect(gradeButton(page, 'Kolay')).toHaveAccessibleName(/^Kolay Anında hatırladım \d+ ay sonra$/);
  });

  test('dar ekranda ve geniş yazıda süreler tek satırda kalır, sayfa yana taşmaz', { tag: YALNIZ_MOBIL }, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openWithCards(page, 1);
    await showAnswer(page).click();
    await expect(gradeButton(page, 'Kolay').locator('.grade-interval')).toHaveText(/sonra$/);
    await applyWideText(page);

    const layout = () =>
      page.evaluate(() => ({
        lines: Array.from(document.querySelectorAll('.grade-interval'), (element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size;
        }),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
    await expect.poll(layout).toEqual({ lines: [1, 1, 1, 1], overflow: 0 });
  });

  test('karttaki kavram bağlantısı parmakla tutulacak yüksekliktedir', { tag: YALNIZ_MOBIL }, async ({ page }) => {
    await openWithCards(page, 1, BERNOULLI.id);
    const link = page.locator('.card-face a.eyebrow');
    await expect(link).toHaveText(BERNOULLI.title);
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('yükleme ve kayıt hataları', () => {
  // Servis çalışanı devraldıktan sonra istekler ön-önbellekten yanıtlanır ve hata hiç oluşmaz;
  // bu testler ilk ziyareti ve servis çalışansız tarayıcıyı konu alır.
  test.use({ serviceWorkers: 'block' });

  test('kart dosyası inemezse bağlantı söylenir; "Yeniden dene" bağlantı gelince kuyruğu açar', async ({ page }) => {
    let attempts = 0;
    let online = false;
    await page.route('**/veri/kartlar.json', (route) => {
      attempts += 1;
      if (online) return route.continue();
      // İlk deneme bağlantı hatası, sonraki sunucu hatası: ikisi de aynı çareyi ister.
      return attempts === 1 ? route.abort() : route.fulfill({ status: 500, body: 'hata' });
    });
    await page.goto('/tekrar/');

    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Kartlar yüklenemedi. Bağlantını kontrol edip yeniden dene.');
    // Depolama çalışıyor; gizli pencereyi suçlamak öğrenciyi yanlış çareye gönderirdi.
    await expect(alert).not.toContainText('gizli modda');

    const retry = alert.getByRole('button', { name: 'Yeniden dene' });
    await retry.click();
    await expect.poll(() => attempts).toBe(2);
    await expect(retry).toHaveAttribute('aria-disabled', 'false');
    await expect(alert).toContainText('Kartlar yüklenemedi.');

    online = true;
    await retry.click();
    await expect(emptyHeading(page)).toBeFocused();
    await expect(alert).toHaveCount(0);
  });

  test('depolama açılamazsa tekrar sayfası depolamayı söyler; yeniden deneme önermez', async ({ page }) => {
    await breakIndexedDb(page);
    await page.goto('/tekrar/');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Tekrar kuyruğu açılamadı. Tarayıcın gizli modda olabilir');
    await expect(alert.getByRole('button')).toHaveCount(0);

    // İkisi birden düşerse asıl engel depolamadır: kartlar inse de oturum yürümez.
    await page.route('**/veri/kartlar.json', (route) => route.abort());
    await page.reload();
    await expect(alert).toContainText('Tekrar kuyruğu açılamadı.');
  });

  test('kart ekleme: depolama yazamazsa depolama söylenir, düğme yerinde kalır', async ({ page }) => {
    await breakIndexedDb(page);
    await page.goto(CONCEPT);
    await finishQuiz(page);
    await expect(enrollButton(page)).toBeEnabled();
    await enrollButton(page).click();
    await expect(enrollStatus(page)).toContainText(
      'Kartlar kaydedilemedi. Tarayıcın gizli modda olabilir ya da depolama dolu.',
    );
    await expect(enrollButton(page)).toBeVisible();
  });

  // Yeniden basınca eklenmesi beklenmez: başarısız olan dinamik import'u Chromium'un kimi sürümü
  // (ve Safari) sayfa kapanana dek hatırlar, kimi sürümü yeniden indirir. Her tarayıcıda çalışan
  // yol sayfayı yenilemektir; ileti de onu söyler.
  test('kart ekleme: kayıt kodu inemezse bağlantı söylenir; sayfa yenilenince düğme ekler', async ({ page }) => {
    let online = false;
    await page.route(/\/_astro\/db\.[^/]+\.js$/, (route) => (online ? route.continue() : route.abort()));
    await page.goto(CONCEPT);
    await finishQuiz(page);
    await expect(enrollButton(page)).toBeEnabled();
    await enrollButton(page).click();
    await expect(enrollStatus(page)).toContainText(
      'Kart kaydı yüklenemedi. Bağlantını kontrol edip sayfayı yenile; quiz sonucun saklı kalır.',
    );
    await expect(enrollStatus(page)).not.toContainText('gizli modda');
    // Düğme yerinde ve basılabilir kalır; ikinci basış sayfayı bozmaz, depolamayı da suçlamaz.
    await enrollButton(page).click();
    await expect(enrollButton(page)).toHaveAttribute('aria-disabled', 'false');
    await expect(enrollStatus(page)).not.toContainText('gizli modda');

    online = true;
    await page.reload();
    // Quiz sonucu saklıdır: kart kaydı, quiz yeniden çözülmeden görünür. Düğme, quiz ekrana
    // yaklaşınca açılır.
    await enrollButton(page).scrollIntoViewIfNeeded();
    await expect(enrollButton(page)).toBeEnabled();
    await enrollButton(page).click();
    await expect(enrollStatus(page)).toContainText('Kartlar tekrar kuyruğunda.');
  });
});

test.describe('iki sekme', () => {
  test('başka sekmede eklenen kartlar sekmeye dönünce görünür', async ({ page, context }) => {
    await page.goto('/tekrar/');
    await expect(emptyHeading(page)).toBeVisible();

    const other = await context.newPage();
    await other.goto('/tekrar/');
    await expect(emptyHeading(other)).toBeVisible();
    await seedCards(other, (await cardKeys(other)).slice(0, 2), 24);

    await returnToTab(page);
    await expect(counter(page)).toContainText('Sırada 2 kart var');
  });

  test('başka sekmede notlanan kart yeniden sorulmaz; kart aynıysa odak yerinde kalır', async ({ page, context }) => {
    await openWithCards(page, 2);
    const first = await front(page).innerText();
    await showAnswer(page).focus();

    // Öbür sekme üçüncü bir kart ekler: sayaç değişir, ekrandaki kart değişmez.
    const other = await context.newPage();
    await other.goto('/tekrar/');
    await expect(front(other)).toHaveText(first);
    await seedCards(other, (await cardKeys(other)).slice(2, 3), 23);
    await returnToTab(page);
    await expect(counter(page)).toContainText('Sırada 3 kart var');
    await expect(front(page)).toHaveText(first);
    await expect(showAnswer(page)).toBeFocused();

    // Öbür sekme ekrandaki karta not verir: bu sekme sıradaki karta geçer ve odak ona taşınır.
    await showAnswer(other).click();
    await gradeButton(other, 'Kolay').click();
    await expect(front(other)).not.toHaveText(first);
    await returnToTab(page);
    await expect(counter(page)).toContainText('Sırada 2 kart var');
    await expect(front(page)).not.toHaveText(first);
    await expect(front(page)).toBeFocused();
  });

  test('sekmeye dönüşte başlayan yenileme, o arada çevrilen kartın cevabını kapatmaz', async ({ page, context }) => {
    await openWithCards(page, 2);
    const other = await context.newPage();
    await other.goto('/tekrar/');
    await expect(counter(other)).toContainText('Sırada 2 kart var');
    await seedCards(other, (await cardKeys(other)).slice(2, 3), 23);

    // Yenileme depodan okurken öğrenci cevabı açar: iki adım aynı görevde art arda tetiklenir.
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      document.querySelector<HTMLButtonElement>('.review button.wide')?.click();
    });
    // Sayaç yenilemenin bittiğini gösterir; cevap ve süreler yerindedir.
    await expect(counter(page)).toContainText('Sırada 3 kart var');
    await expect(back(page)).toBeVisible();
    await expect(gradeButton(page, 'İyi').locator('.grade-interval')).toHaveText(/sonra$/);
  });

  test('çevrilmiş kart başka sekmede notlandıysa bu sekmedeki bayat not günlüğe yazılmaz', async ({
    page,
    context,
  }) => {
    await openWithCards(page, 2);
    const first = await front(page).innerText();
    await showAnswer(page).click();
    await expect(gradeButton(page, 'Tekrar')).toBeVisible();

    const other = await context.newPage();
    await other.goto('/tekrar/');
    await expect(front(other)).toHaveText(first);
    await showAnswer(other).click();
    await gradeButton(other, 'Kolay').click();
    await expect(counter(other)).toContainText('Sırada 1 kart var');

    // Sekmeye dönüş çevrilmiş kartı öğrencinin önünden almaz.
    await returnToTab(page);
    await expect(back(page)).toBeVisible();
    await gradeButton(page, 'Tekrar').click();

    // "Kolay" ile aylar sonraya atılan kart sıfırlanmaz; bu sekme sıradaki karta geçer.
    await expect(front(page)).not.toHaveText(first);
    await expect(counter(page)).toHaveText('Sırada 1 kart var.');
    expect((await reviewLog(page)).map((row) => row.grade)).toEqual([4]);
  });
});

test.describe('çevrim dışı', () => {
  const heading = (page: Page) => page.getByRole('heading', { level: 1 });

  test('eğik çizgisiz adres cihazdaki sayfayı açar; cihazda olmayan adres açıklayıcı sayfada kalır', async ({
    page,
    context,
  }) => {
    // İlk ziyarette servis çalışanı kurulur ve sayfayı yenilemeden devralır (clientsClaim).
    await page.goto('/');
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);

    await page.goto('/tekrar');
    await expect(heading(page)).toHaveText('Tekrar');
    await expect(page).toHaveURL(/\/tekrar\/$/);

    await page.goto('/tekrar?kaynak=kisayol#ust');
    await expect(heading(page)).toHaveText('Tekrar');
    await expect(page).toHaveURL(/\/tekrar\/\?kaynak=kisayol#ust$/);

    await page.goto(CONCEPT.slice(0, -1));
    await expect(heading(page)).toHaveText(BERNOULLI.title);

    await page.goto('/boyle-bir-sayfa-yok');
    await expect(heading(page)).toHaveText('Çevrim dışısın');
    // Önbellek araması bitince de aynı adreste: yönlendirme döngüsü yok.
    await page.evaluate(() => caches.match('/boyle-bir-sayfa-yok/index.html', { ignoreSearch: true }));
    await expect(page).toHaveURL(/\/boyle-bir-sayfa-yok$/);
    await expect(heading(page)).toHaveText('Çevrim dışısın');
  });
});
