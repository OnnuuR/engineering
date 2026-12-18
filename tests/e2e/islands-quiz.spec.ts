import { expect, MOBIL, test, type Page } from './support/test';
import {
  activate,
  CONCEPT,
  finishQuiz,
  live,
  openGate,
  quizItem,
  quizOf,
  submit,
  throatSlider,
} from './support/concept';
import { HIDROSTATIK } from './support/concepts';
import { openDoors } from './support/doors';

/**
 * Geri çağırma adaları (quiz ve "sıra sende"): cevap anının dondurulması, renkten bağımsız
 * doğru/yanlış işareti, odağın ve açıklamaların korunması, tekrar verisinin tembel yüklenmesi
 * ve yenilemeye dayanan kayıt.
 */

const enrollButton = (page: Page) => quizOf(page).getByRole('button', { name: 'Tekrar kuyruğuna ekle' });

/** Tekrar verisi yüklendi mi? Veritabanı açıldı mı, Dexie'yi taşıyan parça sayfaya indi mi? */
const storageState = (page: Page) =>
  page.evaluate(async () => ({
    databases: (await indexedDB.databases()).map((database) => database.name),
    chunks: performance.getEntriesByType('resource').filter((entry) => /\/_astro\/db\.[^/]+\.js$/.test(entry.name))
      .length,
  }));

const enrolledKeys = (page: Page) =>
  page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('atlas');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const request = database.transaction('enrollments').objectStore('enrollments').getAllKeys();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return keys.map(String).sort();
  });

test.beforeEach(async ({ page }) => {
  // Gösteri animasyonu bu testlerin konusu değil; değerler kararlı kalsın.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('canlı soru cevaplanınca donar; doğru cevap birimiyle yazılır', async ({ page }) => {
  await openGate(page);
  const question = quizItem(page, 2).locator('.prompt');
  const feedback = quizItem(page, 2).locator('.feedback');

  // Cevaplanana dek soru simülasyonu izler.
  await throatSlider(page).fill('25');
  await expect(question).toContainText('A₁/A₂ = 2,00');
  await throatSlider(page).fill('10');
  await expect(question).toContainText('A₁/A₂ = 5,00');

  await submit(quizItem(page, 2).getByRole('textbox'), '7');
  // Birimsiz oran maddenin birimini alır.
  await expect(feedback).toContainText('Yanlış. Doğru cevap: 25 kat.');

  // Simülasyon değişir, sayfadaki canlı değer onu izler; cevaplanmış soru ise cevap anında kalır.
  await throatSlider(page).fill('25');
  await expect(live(page, 'areaRatio')).toHaveText('2,00');
  await expect(question).toContainText('A₁/A₂ = 5,00');
  await expect(feedback).toContainText('Doğru cevap: 25 kat.');
});

test('seçenekler doğruyu ve yanlışı renkten bağımsız söyler; odak cevapta kalır', async ({ page }) => {
  await page.goto(CONCEPT);
  const first = quizItem(page, 1);
  const wrong = first.getByRole('button', { name: /Artar; çünkü/ });
  const right = first.getByRole('button', { name: /Azalır; çünkü/ });
  const other = first.getByRole('button', { name: /Değişmez; çünkü/ });

  await activate(page, wrong);
  await expect(wrong).toBeFocused();
  await expect(wrong).toHaveAccessibleName('Artar; çünkü su dar yerde sıkışır (senin cevabın, yanlış)');
  await expect(wrong.locator('.mark')).toHaveText('✗');
  await expect(right).toHaveAccessibleName(/zorundadır \(doğru cevap\)$/);
  await expect(right.locator('.mark')).toHaveText('✓');
  await expect(other).toHaveAccessibleName('Değişmez; çünkü debi sabittir');
  await expect(other.locator('.mark')).toHaveCount(0);

  // Cevaplanmış maddede ikinci seçim yok sayılır.
  await activate(page, right);
  await expect(right).toHaveAttribute('aria-pressed', 'false');
  await expect(wrong).toHaveAttribute('aria-pressed', 'true');
});

test('tahmin kapısı ve görev sorusu da doğruyu ve yanlışı adıyla söyler', async ({ page }) => {
  await page.goto(CONCEPT);
  const gate = page.locator('.gate');
  await gate.getByRole('button', { name: 'Artar' }).click();
  await expect(gate.getByRole('button', { name: 'Artar' })).toHaveAccessibleName('Artar (senin tahminin, yanlış)');
  await expect(gate.getByRole('button', { name: 'Azalır' })).toHaveAccessibleName('Azalır (doğru cevap)');
  await expect(gate.getByRole('button', { name: 'Değişmez' })).toHaveAccessibleName('Değişmez');

  const ask = page.locator('.ask');
  await ask.getByRole('button', { name: '2 katına' }).click();
  await expect(ask.getByRole('button', { name: '2 katına' })).toHaveAccessibleName('2 katına (senin cevabın, yanlış)');
  await expect(ask.getByRole('button', { name: '2 katına' }).locator('.mark')).toHaveText('✗');
  await expect(ask.getByRole('button', { name: '4 katına' })).toHaveAccessibleName('4 katına (doğru cevap)');
  await expect(ask.getByRole('button', { name: '4 katına' }).locator('.mark')).toHaveText('✓');
  await expect(ask.getByRole('button', { name: '8 katına' })).toHaveAccessibleName('8 katına');
});

test('sayısal madde: birim ve hata alana bağlıdır, hata canlı bölgeye yazılır; odak korunur', async ({ page }) => {
  // Kapı kapalıyken canlı madde metindeki örnek durumu sorar: A₁/A₂ = 2,50, cevap 6,25.
  await page.goto(CONCEPT);
  const input = quizItem(page, 2).getByRole('textbox');
  const region = quizItem(page, 2).locator('[aria-live="polite"]');
  await expect(input).toHaveAccessibleDescription('kat');

  await submit(input, 'dört');
  await expect(region).toHaveText('Bir sayı yaz (ör. 12,5).');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toHaveAccessibleDescription('kat Bir sayı yaz (ör. 12,5).');

  // Enter ile gönderilince odak alanda kalır; alan kapanmaz, salt okunur olur.
  await submit(input, '6,25');
  await expect(region).toContainText('Doğru.');
  await expect(input).toBeFocused();
  await expect(input).toHaveJSProperty('readOnly', true);
  await expect(input).toHaveJSProperty('disabled', false);
  // Salt okunur alanda Enter cevabı yeniden değerlendirmez.
  await input.press('Enter');
  await expect(region).toContainText('Doğru.');

  // Düğmeyle gönderilince odak düğmede kalır. Bernoulli quizinin tek sayısal maddesi cevaplandı;
  // düğme Hidrostatik quizinin sayısal maddesinde sınanır.
  await page.goto(HIDROSTATIK.url);
  const other = quizItem(page, 2).getByRole('textbox');
  const button = quizItem(page, 2).getByRole('button', { name: 'Kontrol et' });
  await expect(button).toHaveJSProperty('disabled', true);
  await other.fill('2');
  await activate(page, button);
  await expect(quizItem(page, 2).locator('.feedback')).toContainText('Yanlış.');
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await expect(button).toHaveJSProperty('disabled', false);
});

test('sıra sende: birim alanın açıklamasıdır; çözülünce de cevap gösterilince de odak kaybolmaz', async ({ page }) => {
  await page.goto(CONCEPT);
  // "Sıra sende" Derinleş'in çözümlü örnek kapısındadır.
  await openDoors(page);
  const faded = page.locator('.faded');
  await faded.scrollIntoViewIfNeeded();
  const fields = faded.getByRole('textbox');
  const buttons = faded.getByRole('button', { name: 'Kontrol et' });
  await expect(fields.first()).toBeEnabled();
  await expect(fields.nth(0)).toHaveAccessibleDescription('m/s');
  await expect(fields.nth(1)).toHaveAccessibleDescription('Pa');

  // İpucu oranı Türkçenin kurduğu gibi kurar: alan "dörtte bire iner", hız "4 katına çıkar".
  // "Kaç kat küçüldüyse o kadar kat artar" iki ayrı büyüklüğü aynı sayıyla söyletirdi.
  const firstHint = faded.getByRole('button', { name: 'İpucu' }).first();
  await firstHint.click();
  await expect(faded.locator('.hint').first()).toHaveText(/Alan kaçta bire indiyse hız o kadar katına çıkar\.$/);
  await faded.getByRole('button', { name: 'İpucunu gizle' }).click();

  // Enter ile: odak alanda kalır, sonuç alanın açıklamasına eklenir.
  await submit(fields.nth(0), '40');
  await expect(faded.locator('header .tag')).toHaveText('1 / 2');
  await expect(fields.nth(0)).toBeFocused();
  await expect(fields.nth(0)).toHaveJSProperty('readOnly', true);
  await expect(fields.nth(0)).toHaveAccessibleDescription(/^m\/s Doğru\. 40,00 m\/s\.$/);

  // Düğmeyle: odak düğmede kalır.
  await fields.nth(1).fill('900');
  await activate(page, buttons.nth(1));
  await expect(faded.locator('header .tag')).toHaveText('2 / 2');
  await expect(buttons.nth(1)).toBeFocused();
  await expect(buttons.nth(1)).toHaveAttribute('aria-disabled', 'true');

  // İki yanlıştan sonra "Cevabı göster" çıkar; düğme kalkınca odak yanındaki ipucu düğmesine geçer.
  // Alanların ikisi de çözüldü; "Sıra sende" kaydedilmez, sayfa yenilenince yeniden boştur.
  await page.reload();
  await openDoors(page);
  await faded.scrollIntoViewIfNeeded();
  await expect(fields.first()).toBeEnabled();
  await submit(fields.nth(1), '5');
  await submit(fields.nth(1), '6');
  await activate(page, faded.getByRole('button', { name: 'Cevabı göster' }));
  await expect(faded.getByRole('button', { name: 'İpucu' }).nth(1)).toBeFocused();
  await expect(fields.nth(1)).toHaveJSProperty('readOnly', true);
  await expect(fields.nth(1)).toHaveAccessibleDescription(/^Pa Cevap: 900\b/);
});

test('Dexie ve IndexedDB quiz bitene kadar yüklenmez', async ({ page }) => {
  await page.goto(CONCEPT);
  await expect(quizItem(page, 1)).toBeVisible();
  await quizOf(page).scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  expect(await storageState(page)).toEqual({ databases: [], chunks: 0 });

  await finishQuiz(page);
  await expect(enrollButton(page)).toBeEnabled();
  expect(await storageState(page)).toEqual({ databases: ['atlas'], chunks: 1 });
});

test('kendi cümlen yazılırken kaydedilir; yenileyince son sonuç ve cümle geri gelir', async ({ page }) => {
  await page.goto(CONCEPT);
  await finishQuiz(page);
  const explain = quizOf(page).getByRole('textbox', { name: /kendi kelimelerinle/ });
  await explain.fill('Basınç farkı suyu hızlandırır.');
  // Odak hâlâ alanda: cümle yalnızca odaktan çıkınca kaydedilseydi yenileme onu silerdi.
  await expect(explain).toBeFocused();
  await page.reload();

  await expect(quizOf(page).locator('.result')).toHaveText('0 / 4 soru cevaplandı. Son denemen: 4 / 4 doğru.');
  await expect(explain).toHaveValue('Basınç farkı suyu hızlandırır.');
});

test('quizi daha önce bitirene kart kaydı baştan sunulur; tekrar verisi quize inince yüklenir', { tag: MOBIL }, async ({ page }) => {
  await page.goto(CONCEPT);
  await finishQuiz(page);

  // Yeni ziyaret: sayfa baştan açılır, quiz ekranın çok altındadır.
  await page.goto(CONCEPT);
  await expect(quizOf(page).locator('.result')).toContainText('Son denemen: 4 / 4 doğru.');
  await page.waitForLoadState('networkidle');
  expect((await storageState(page)).chunks).toBe(0);

  await quizOf(page).locator('.after').scrollIntoViewIfNeeded();
  await expect(enrollButton(page)).toBeEnabled();
  expect((await storageState(page)).chunks).toBe(1);
});

test('kart ekleme: onay duyurulur, odak Tekrar bağlantısına geçer, kalıcı depolama istenir', async ({ page }) => {
  await page.addInitScript(() => {
    const original = StorageManager.prototype.persist;
    StorageManager.prototype.persist = function persist() {
      document.documentElement.dataset.persistRequested = 'true';
      return original.call(this);
    };
  });
  await page.goto(CONCEPT);
  await finishQuiz(page);

  const status = quizOf(page).getByRole('status');
  await expect(status).toContainText('Kartlar, sen tam unutmak üzereyken yeniden sorulur.');
  await expect(page.locator('html')).not.toHaveAttribute('data-persist-requested');
  // Düğme, tekrar verisini taşıyan parça inene dek kapalıdır; kapalı düğme odak almaz ve Enter boşa gider.
  await expect(enrollButton(page)).toBeEnabled();
  await activate(page, enrollButton(page));

  await expect(status).toContainText('Kartlar tekrar kuyruğunda.');
  await expect(status.getByRole('link', { name: 'Tekrar' })).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-persist-requested', 'true');
  expect(await enrolledKeys(page)).toHaveLength(7);
});

test('kavrama sonradan eklenen kartlar: eski kayıt sahibine yalnızca yeniler önerilir; ilk tekrar süresi yalnızca yeni eklenene söylenir', async ({
  page,
}) => {
  await page.goto(CONCEPT);
  await finishQuiz(page);
  await enrollButton(page).click();
  await expect(quizOf(page).getByText('Kartlar tekrar kuyruğunda.')).toBeVisible();
  await expect(quizOf(page).getByRole('status')).toContainText('İlk tekrar yaklaşık 20 saat sonra.');
  const all = await enrolledKeys(page);
  expect(all).toHaveLength(7);

  // Sonraki ziyaret: kartlar günler önce eklenmiş olabilir; "20 saat sonra" artık doğru olmazdı.
  await page.reload();
  await quizOf(page).locator('.after').scrollIntoViewIfNeeded();
  await expect(quizOf(page).getByRole('status')).toHaveText(
    'Kartlar tekrar kuyruğunda. Zamanı gelince Tekrar sayfasında karşına çıkacaklar.',
  );

  // Kavramın yedi kartından ikisi, öğrenci ilk beşini ekledikten sonra yazılmış olsun.
  await page.evaluate(async (late) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('atlas');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction('enrollments', 'readwrite');
    for (const key of late) transaction.objectStore('enrollments').delete(key);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }, all.slice(5));

  await page.reload();
  const status = quizOf(page).getByRole('status');
  // Kart kaydı, quiz ekrana yaklaşınca denetlenir. Quiz sayfanın son bölümü değildir: yenilemeden
  // sonra tarayıcının geri getirdiği kaydırma konumu onun altında kalabilir.
  await status.scrollIntoViewIfNeeded();
  await expect(status).toContainText('Bu kavrama 2 yeni kart eklendi');
  await status.getByRole('button', { name: 'Yeni kartları ekle' }).click();
  await expect(status).toContainText('Kartlar tekrar kuyruğunda.');
  // Süre yalnızca yeni eklenen kartlar için söylenir.
  await expect(status).toHaveText(
    'Kartlar tekrar kuyruğunda. Yeni kartların ilk tekrarı yaklaşık 20 saat sonra. Zamanı gelince Tekrar sayfasında karşına çıkacaklar.',
  );
  expect(await enrolledKeys(page)).toEqual(all);
});
