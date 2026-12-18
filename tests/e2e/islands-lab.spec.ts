import { expect, MOBIL, test, type Page } from './support/test';
import {
  CONCEPT,
  CONCEPT_ID,
  live,
  markBuildTimeValues,
  predict,
  pressHandle,
  seedStorage,
  speedSlider,
  STORAGE_KEY,
  throatSlider,
} from './support/concept';
import { openDoors } from './support/doors';

/**
 * Kavram laboratuvarının akışı: tahmin kapısı, gösteri, kartlardaki "Simülasyonda
 * göster" düğmeleri, görevler, kayıtlı ilerleme, sayfa içi bağlantılar ve ada
 * dışındaki canlı metin.
 */

const stage = (page: Page) => page.locator('.stage');
const counter = (page: Page) => page.locator('.challenges header .tag');
const cardButton = (page: Page, id: string) => page.locator(`[data-application="${id}"] button`);
const option = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Kilitliyken simülasyon erişilebilirlik ağacında yoktur; bu yüzden rol ile değil CSS ile bulunur. */
const lockedBench = (page: Page) => page.locator('.bench-inner[inert]');
const root = (page: Page) => page.locator('[data-concept-root]');
const a2 = async (page: Page) => Number(await throatSlider(page).inputValue());

/** Gösteri sürerken boğaz alanı bu değerin altına inene dek bekler. */
async function demoBelow(page: Page, value: number): Promise<void> {
  await expect.poll(() => a2(page), { intervals: [40] }).toBeLessThan(value);
}

/**
 * Laboratuvar canlanıp görünümü (tembel yüklenen parça) yerleşene dek bekler; soğuk yüklemedeki
 * yeniden hizalama yapılacaksa bu sürede yapılmış olur.
 */
async function settleView(page: Page): Promise<void> {
  await expect(stage(page)).toBeAttached();
  await page.waitForTimeout(500);
}

test.describe('hareket azaltılmış', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('kapı kapalıyken karttaki düğme ayarı uygulamaz; öğrenciyi tahmin kapısına indirir', async ({ page }) => {
    await page.goto(CONCEPT);
    await expect(page.getByText('Simülasyonu açmak için')).toBeVisible();
    await openDoors(page);
    await cardButton(page, 'karburator').click();
    await expect(option(page, 'Azalır')).toBeInViewport();
    await expect(lockedBench(page)).toHaveCount(1);

    // Kilitli simülasyon arkadan değişmedi: tahminden sonra varsayılan akışkanla (su) açılır
    // ve gösteri oradan oynar. Ayar uygulanmış olsaydı hava ve 10 m/s görünürdü.
    await predict(page);
    await stage(page).scrollIntoViewIfNeeded();
    await expect(live(page, 'v2')).toHaveText('5,00 m/s');
    await expect(live(page, 'p2')).toHaveText('39,5 kPa');
  });

  test('tahminden hemen sonra karttan yüklenen ayar, bekleyen gösteriyle ezilmez', async ({ page }) => {
    await page.goto(CONCEPT);
    await predict(page);
    await openDoors(page);
    await cardButton(page, 'karburator').click();
    await expect(live(page, 'v2')).toHaveText('40,00 m/s');

    // Çizim ekranda ve gösteri gecikmesi doldu: gösteri hâlâ bekliyor olsaydı boğazı 20 cm²'ye çekerdi.
    await stage(page).scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);
    await expect(throatSlider(page)).toHaveValue('5');
    await expect(live(page, 'v2')).toHaveText('40,00 m/s');
    await expect(live(page, 'p2')).toHaveText('−950 Pa');
  });

  test('içerikle eşleşmeyen kayıt: kapı cevaplanmamış açılır, yalnızca bilinen görev sayılır', async ({ page }) => {
    await seedStorage(
      page,
      JSON.stringify({
        [CONCEPT_ID]: {
          prediction: 'eski-secenek',
          challenges: ['cap-yari', 'kaldirilan-gorev'],
        },
      }),
    );
    await page.goto(CONCEPT);

    // Kapı ile simülasyon aynı şeyi söyler: tahmin yok, simülasyon kilitli.
    await expect(page.locator('.gate .eyebrow')).toHaveText('Önce tahmin et');
    await expect(page.locator('.gate.answered')).toHaveCount(0);
    await expect(lockedBench(page)).toHaveCount(1);

    // Kayıttaki bilinen görev tamamlanmış gelir; kaldırılan görev sayılmaz ("2 / 1" olmaz).
    await predict(page);
    await expect(page.locator('.gate.answered')).toBeVisible();
    await expect(counter(page)).toHaveText('1 / 1');
    await expect(page.locator('.challenges li.done')).toHaveCount(1);
  });

  test('içerikle eşleşmeyen kayıt: tanınmayan cevap görevin sorusunu kilitlemez', async ({ page }) => {
    await seedStorage(
      page,
      JSON.stringify({
        [CONCEPT_ID]: {
          prediction: 'azalir',
          challenges: ['kaldirilan-gorev'],
          asks: { 'cap-yari': 'eski-cevap' },
        },
      }),
    );
    await page.goto(CONCEPT);
    await expect(page.locator('.gate.answered')).toBeVisible();
    await expect(counter(page)).toHaveText('0 / 1');

    // Seçenekler açık, geri bildirim yok; cevap verilebilir.
    const ask = page.locator('.ask');
    await expect(ask.locator('[aria-pressed="true"]')).toHaveCount(0);
    await expect(ask.locator('.ask-feedback')).toBeEmpty();
    await ask.getByRole('button', { name: '4 katına' }).click();
    await expect(ask.getByText('Doğru.')).toBeVisible();
  });

  test('bozuk kayıt ilerlemeyi kalıcı olarak kapatmaz: ilk yazma üzerine yazar', async ({ page }) => {
    await seedStorage(page, '{bozuk');
    await page.goto(CONCEPT);
    await predict(page);

    const stored = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    expect(JSON.parse(stored ?? '')).toMatchObject({ [CONCEPT_ID]: { prediction: 'azalir' } });

    await page.reload();
    await expect(page.locator('.gate.answered')).toBeVisible();
  });

  test('kapı kapalıyken derleme anındaki metne dokunulmaz; açılınca metin simülasyonu izler', async ({ page }) => {
    await markBuildTimeValues(page);
    await page.goto(CONCEPT);
    await expect(page.getByText('Simülasyonu açmak için')).toBeVisible();
    for (const node of await page.locator('[data-live="v2"]').all()) await expect(node).toHaveText('DERLEME');

    await predict(page);
    await throatSlider(page).fill('10');
    for (const node of await page.locator('[data-live="v2"]').all()) await expect(node).toHaveText('10,00 m/s');
  });

  test('önceki ziyarette cevaplanan kapıda simülasyon gösterinin bittiği durumda açılır; metin onu hemen izler', async ({ page }) => {
    await seedStorage(page, JSON.stringify({ [CONCEPT_ID]: { prediction: 'azalir', challenges: [], asks: {} } }));
    await markBuildTimeValues(page);
    await page.goto(CONCEPT);
    await expect(page.locator('.gate.answered')).toBeVisible();
    // Gösteri yeniden oynamaz; simülasyon onun bittiği durumda (boğaz 20 cm²) açılır, metin de onu gösterir.
    await expect(throatSlider(page)).toHaveValue('20');
    for (const node of await page.locator('[data-live="v2"]').all()) await expect(node).toHaveText('5,00 m/s');
  });

  test('model geçerliliğini yitirince sayfa kökü işaretlenir', async ({ page }) => {
    await page.goto(CONCEPT);
    await predict(page);
    await expect(root(page)).not.toHaveAttribute('data-model-invalid');
    await expect(root(page)).not.toHaveAttribute('data-model-doubtful');

    // Su, 6 m/s, 2 cm²: kavitasyon. Sayı gerçek değildir; şüpheli durum geçersizi de kapsar.
    await speedSlider(page).fill('6');
    await throatSlider(page).fill('2');
    await expect(root(page)).toHaveAttribute('data-model-invalid');
    await expect(root(page)).toHaveAttribute('data-model-doubtful');

    // Hava, aynı ayar: Ma > 0,3. Basınç imkânsız değil ama güvenilir de değil.
    await page.locator('label.segment', { hasText: 'Hava' }).click();
    await expect(root(page)).not.toHaveAttribute('data-model-invalid');
    await expect(root(page)).toHaveAttribute('data-model-doubtful');

    await page.getByRole('button', { name: 'Sıfırla', exact: true }).click();
    await expect(root(page)).not.toHaveAttribute('data-model-invalid');
    await expect(root(page)).not.toHaveAttribute('data-model-doubtful');
  });
});

test.describe('animasyonlu', () => {
  test('gösteri, çizim ekrana girene dek başlamaz; girince oynar', async ({ page }) => {
    await page.goto(CONCEPT);
    // Tahmin düğmeleri ekranın altında, çizim ekranın dışında: dizüstü ekranlarda ilk görünüm budur.
    await option(page, 'Azalır').evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await expect(stage(page)).not.toBeInViewport();
    await predict(page);

    // Eski sabit gecikme (500 ms) ve animasyonun yarısı geçti; kimse bakmıyorken hiçbir şey oynamadı.
    await page.waitForTimeout(1500);
    await expect(stage(page)).not.toBeInViewport();
    expect(await a2(page)).toBe(50);

    await stage(page).scrollIntoViewIfNeeded();
    await demoBelow(page, 48);
    expect(await a2(page)).toBeGreaterThan(20);
    await expect(stage(page)).toBeInViewport({ ratio: 0.6 });
    await expect(throatSlider(page)).toHaveValue('20');
  });

  test('yarıda kesilen gösteri parametreyi kaydırıcı adımında bırakır', async ({ page }) => {
    await page.goto(CONCEPT);
    await predict(page);
    await stage(page).scrollIntoViewIfNeeded();
    await demoBelow(page, 45);
    await pressHandle(page);

    // Kaydırıcı, erişilebilir değeri ve metindeki okuma aynı sayıyı gösterir.
    const value = await a2(page);
    expect(value).toBeGreaterThan(20);
    const shown = value.toLocaleString('tr-TR', { minimumFractionDigits: 1 });
    // Değer ile birim arasındaki boşluk dar bölünemez boşluktur; \s onu da karşılar.
    await expect(throatSlider(page)).toHaveAttribute('aria-valuetext', new RegExp(`^${shown}\\scm²$`));
    await expect(live(page, 'a2')).toHaveText(`${shown} cm²`);

    // Gösteri durdu: değer artık kendiliğinden değişmez.
    await page.waitForTimeout(400);
    expect(await a2(page)).toBe(value);
  });

  test('gösteri sürerken karttan yüklenen hazır ayar ezilmez', async ({ page }) => {
    await page.goto(CONCEPT);
    await predict(page);
    await stage(page).scrollIntoViewIfNeeded();
    await demoBelow(page, 48);

    await openDoors(page);
    await cardButton(page, 'karburator').click();
    await expect(live(page, 'v2')).toHaveText('40,00 m/s');
    await page.waitForTimeout(600);
    await expect(throatSlider(page)).toHaveValue('5');
    await expect(live(page, 'v2')).toHaveText('40,00 m/s');
    await expect(live(page, 'p2')).toHaveText('−950 Pa');
  });

  test('gösterinin bıraktığı durum görev saydırmaz; öğrenci hedefe kendisi ulaşmalı', async ({ page }) => {
    await page.goto(CONCEPT);
    await predict(page);
    await stage(page).scrollIntoViewIfNeeded();
    await expect(throatSlider(page)).toHaveValue('20', { timeout: 10_000 }); // gösteri bitti
    await expect(counter(page)).toHaveText('0 / 1');

    // Tutamaca sürüklemeden basmak, soruyu cevaplamak ve başka bir kontrolü oynatmak görevleri
    // etkinleştirir; ama boğaz hâlâ gösterinin bıraktığı yerdedir ve hiçbir hedefi sağlamaz.
    await pressHandle(page);
    await page.getByRole('button', { name: '4 katına' }).click();
    await speedSlider(page).fill('3');
    await page.waitForTimeout(1500); // görevin bekleme süresi 700 ms
    await expect(counter(page)).toHaveText('0 / 1');
    await expect(page.locator('.challenges li.done')).toHaveCount(0);

    // Öğrenci boğazı hedefe kendisi getirince sayılır.
    await throatSlider(page).fill('12.5');
    await expect(counter(page)).toHaveText('1 / 1');
  });

  test('soğuk yüklemede #bölüm bağlantısı, laboratuvar büyüdükten sonra da hedefte durur', { tag: MOBIL }, async ({ page }) => {
    await page.goto(`${CONCEPT}#ornek`);
    await settleView(page);

    // Hedefin üst kenarı, kaydırma payları kadar aşağıda durmalı.
    const offset = () =>
      page.evaluate(() => {
        const target = document.querySelector(':target');
        if (!target) return Number.NaN;
        const expected =
          parseFloat(getComputedStyle(target).scrollMarginTop) +
          parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
        return Math.abs(target.getBoundingClientRect().top - expected);
      });
    await expect.poll(offset, { timeout: 3000 }).toBeLessThanOrEqual(2);
    await expect(page.locator('#ornek-baslik')).toBeInViewport();
  });

  test('yenilemede adresteki #bölüm dayatılmaz; kaydırma konumu tarayıcıya bırakılır', async ({ page }) => {
    // Sayfanın kendi yaptığı hizalamaları sayar. Tarayıcının önceki konumu geri yüklemesi bu sayıya
    // girmez; geri yüklenen konumun kendisi ise adaların canlanma anına bağlıdır, sınanmaz.
    await page.addInitScript(() => {
      const state = window as unknown as { __aligned: number };
      state.__aligned = 0;
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (this: Element, ...args: Parameters<typeof original>) {
        state.__aligned += 1;
        original.apply(this, args);
      };
    });
    const aligned = () => page.evaluate(() => (window as unknown as { __aligned: number }).__aligned);

    await page.goto(`${CONCEPT}#ornek`);
    await settleView(page);
    expect(await aligned()).toBe(1);

    await page.reload();
    await settleView(page);
    expect(await aligned()).toBe(0);
  });
});
