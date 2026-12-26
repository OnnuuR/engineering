import { expect, MOBIL, test, YALNIZ_MOBIL, type Page } from './support/test';
import {
  activate,
  CONCEPT,
  CONCEPT_ID,
  demoFinished,
  expectBenchOnOneScreen,
  expectTaskShown,
  live,
  markBuildTimeValues,
  openGate,
  predict,
  pressHandle as pressHandleInView,
  quizItem,
  seedStorage,
  speedSlider,
  STORAGE_KEY,
  throatSlider,
} from './support/concept';
import { BERNOULLI } from './support/concepts';
import { openDoors } from './support/doors';
import { applyWideText } from './support/wide-text';

/**
 * Öğrencinin laboratuvardaki yolu: dönüş ziyareti, bekleyen gösteri, hazır ayar ile
 * öğrencinin kendi vardığı durumun ayrımı, çizimin yanındaki görev satırı, formül vurgusunun
 * çizime taşınması, iki sekme ve dokunmatik kaydırma.
 */

/** Görevin bekleme süresi 700 ms'dir; bu kadar beklenince tamamlanacak görev tamamlanmıştır. */
const PAST_DWELL_MS = 1300;

/**
 * Görev iletisi ile görevlere işaret 6 s sonra kalkar. Bunu bekleyen testler gerçek süre beklemez:
 * sayfanın saati (`page.clock.install()` ile kurulmuş olmalı) ileri sarılır, kalkış zamanlayıcıları çalışır.
 */
const PAST_NOTICE_MS = 6500;
const letNoticeExpire = (page: Page) => page.clock.runFor(PAST_NOTICE_MS);

const stage = (page: Page) => page.locator('[data-sim-stage]');
const bench = (page: Page) => page.locator('[data-sim-bench]');
const counter = (page: Page) => page.locator('.challenges header .tag');
const task = (page: Page, no: number) => page.locator('.challenges ol > li').nth(no - 1);
const givenNote = (page: Page) => page.locator('.challenges .given');
const taskLine = (page: Page) => page.locator('.toolbar .status');
const chip = (page: Page, name: string) => page.locator('.presets').getByRole('button', { name, exact: true });
const cardButton = (page: Page, id: string) => page.locator(`[data-application="${id}"] button`);
const option = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const pinToggle = (page: Page, kind: string) => page.locator(`#formul button[data-hl-toggle="${kind}"]`);
const showInSim = (page: Page) => page.getByRole('button', { name: 'Simülasyonda gör', exact: true });
const unpinChip = (page: Page) => page.getByRole('button', { name: /^Vurgu: / });
/** Kilitliyken simülasyon erişilebilirlik ağacında yoktur; bu yüzden rol ile değil CSS ile bulunur. */
const lockedBench = (page: Page) => page.locator('.bench-inner[inert]');

/** Tutamaca sürüklemeden basıp bırakır; önce çizimi ekrana getirir. */
async function pressHandle(page: Page): Promise<void> {
  await stage(page).scrollIntoViewIfNeeded();
  await pressHandleInView(page);
}

/** Kayıtlı ilerlemeyi sayfa betiklerinden önce yazar; sayfa yenilenince yeniden yazmaz. */
async function seedProgress(page: Page, progress: Record<string, unknown>): Promise<void> {
  await seedStorage(page, JSON.stringify({ [CONCEPT_ID]: { challenges: [], asks: {}, ...progress } }));
}

const storedProgress = (page: Page) =>
  page.evaluate(
    ([key, id]) => (JSON.parse(localStorage.getItem(key as string) ?? '{}') as Record<string, unknown>)[id as string],
    [STORAGE_KEY, CONCEPT_ID],
  );

async function expectAllLive(page: Page, id: string, text: string | RegExp): Promise<void> {
  const nodes = await page.locator(`[data-live="${id}"]`).all();
  expect(nodes.length).toBeGreaterThan(1);
  for (const node of nodes) await expect(node).toHaveText(text);
}

test.describe('hareket azaltılmış', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  // ------------------------------------------------------------ dönüş ziyareti

  test('dönüş ziyareti gösterinin bittiği durumda açılır: metin, quiz ve çizim daralmış boruyu gösterir', async ({ page }) => {
    await seedProgress(page, { prediction: 'degismez' });
    await markBuildTimeValues(page);
    await page.goto(CONCEPT);
    await expect(page.locator('.gate.answered')).toBeVisible();

    // Düz boruda açılsaydı "boğazda basınç düşer" diyen kapının altında her kesit aynı sayıyı gösterirdi.
    await expect(throatSlider(page)).toHaveValue('20');
    await expectAllLive(page, 'v2', /^5,00\sm\/s$/);
    await expect(live(page, 'deltaP')).toHaveText(/^10,5\skPa$/);
    await expect(page.getByRole('img', { name: /^Venturi borusu:/ })).toBeAttached();
    await expect(quizItem(page, 2).locator('.prompt')).toContainText('A1/A2 = 2,50');

    // Hazır gelen bu durum görev saydırmaz; küçük bir oynama da.
    await expect(counter(page)).toHaveText('0 / 1');
    await speedSlider(page).fill('2.1');
    await page.waitForTimeout(PAST_DWELL_MS);
    await expect(counter(page)).toHaveText('0 / 1');

    // "Sıfırla" açılış durumuna (düz boru) döner.
    await chip(page, 'Sıfırla').click();
    await expect(throatSlider(page)).toHaveValue('50');
    await expectAllLive(page, 'v2', /^2,00\sm\/s$/);
  });

  // ------------------------------------------------------------ canlı quiz maddesi

  test('kapı kapalıyken canlı quiz maddesi kilitli simülasyonu değil metindeki örnek durumu sorar', async ({ page }) => {
    await page.goto(CONCEPT);
    await expect(page.getByText('Simülasyonu açmak için')).toBeVisible();
    const item = quizItem(page, 2);
    // Çözümlü örnek (Derinleş kapısında) ile quiz aynı oranı gösterir.
    await openDoors(page);
    await expect(page.locator('#ornek [data-live="areaRatio"]').first()).toHaveText('2,50');
    await expect(item.locator('.prompt')).toContainText('A1/A2 = 2,50');

    // Düz borunun cevabı (1) artık doğru sayılmaz.
    await item.getByRole('textbox').fill('1');
    await item.getByRole('textbox').press('Enter');
    await expect(item.locator('.feedback')).toContainText('Yanlış.');

    await page.reload();
    await expect(quizItem(page, 2).locator('.prompt')).toContainText('A1/A2 = 2,50');
    await quizItem(page, 2).getByRole('textbox').fill('6,25');
    await quizItem(page, 2).getByRole('textbox').press('Enter');
    await expect(quizItem(page, 2).locator('.feedback')).toContainText('Doğru.');
  });

  test('kapı açıldıktan ve gösteri oynadıktan sonra canlı quiz maddesi simülasyonu izler', async ({ page }) => {
    await openGate(page);
    await throatSlider(page).fill('10');
    await expect(quizItem(page, 2).locator('.prompt')).toContainText('A1/A2 = 5,00');
  });

  // ------------------------------------------------------------ görevler: hazır gelen durum

  test('hazır ayarın getirdiği hedef durum görev saydırmaz; öğrenci çıkıp kendisi dönünce sayılır', async ({ page }) => {
    await openGate(page);
    // Sorusu cevaplanmış görev: sayılmamasının tek nedeni hedefin hazır gelmesidir.
    await task(page, 1).getByRole('button', { name: '4 katına' }).click();
    await chip(page, 'Venturimetre').click();
    await expect(page.locator('.readout')).toContainText('d2/d1 = 0,50');
    await page.waitForTimeout(PAST_DWELL_MS);
    await expect(counter(page)).toHaveText('0 / 1');
    await expect(givenNote(page)).toHaveCount(1);
    await expect(task(page, 1).locator('.given')).toHaveText(
      'Bu durum hazır ayarla geldi. Sayılması için değeri değiştir, sonra hedefe kendin ulaş.',
    );

    // Hazır gelen durumun içinde oynamak ve tutamaca basmak da yetmez: hedefe öğrenci varmadı.
    await speedSlider(page).fill('4.1');
    await pressHandle(page);
    await page.waitForTimeout(PAST_DWELL_MS);
    await expect(counter(page)).toHaveText('0 / 1');
    await expect(task(page, 1).locator('.given')).toBeVisible();
    // Çizimin yanındaki satır, sağlanmış görünen hedefi yinelemez; neden sayılmadığını söyler.
    await expect(taskLine(page)).toHaveText('Görev 1/1: hedefe kendin ulaş');

    // Hedeften çıkınca uyarı kalkar; kendi kaydırıcısıyla dönünce görev tamamlanır.
    await throatSlider(page).fill('50');
    await expect(givenNote(page)).toHaveCount(0);
    await expect(taskLine(page)).toHaveText('Görev 1/1: d2/d1 = 0,50');
    await throatSlider(page).fill('12.5');
    await expect(counter(page)).toHaveText('1 / 1');
    await expect(task(page, 1)).toHaveClass(/done/);
    await openDoors(page);
    await expect(page.locator('[data-application="venturimetre"]')).toHaveClass(/is-unlocked/);
  });

  test('karttaki "Simülasyonda göster" görev saydırmaz', async ({ page }) => {
    await openGate(page);
    await task(page, 1).getByRole('button', { name: '4 katına' }).click();
    await openDoors(page);
    await cardButton(page, 'venturimetre').click();
    await expect(page.locator('.readout')).toContainText('d2/d1 = 0,50');
    await page.waitForTimeout(PAST_DWELL_MS);
    await expect(counter(page)).toHaveText('0 / 1');
    await expect(page.locator('[data-application="venturimetre"]')).not.toHaveClass(/is-unlocked/);
    await expect(task(page, 1).locator('.given')).toBeVisible();
  });

  test('hazır ayarla gelen hedefte soruyu cevaplamak görevi tamamlamaz; açıklama okunur kalır', async ({ page }) => {
    await openGate(page);
    await chip(page, 'Venturimetre').click();
    await task(page, 1).getByRole('button', { name: '2 katına' }).click();
    await page.waitForTimeout(PAST_DWELL_MS);
    await expect(counter(page)).toHaveText('0 / 1');
    await expect(task(page, 1)).not.toHaveClass(/done/);
    await expect(task(page, 1).locator('.ask-feedback')).toContainText('Yanlış. Kesit alanı çapın karesiyle değişir');
    await expect(task(page, 1).locator('.given')).toBeVisible();

    await throatSlider(page).fill('20');
    await throatSlider(page).fill('12.5');
    await expect(counter(page)).toHaveText('1 / 1');
  });

  test('hedefi elle kurup soruyu sonra cevaplayan öğrenci engellenmez; cevabın sonucu görevle birlikte kaybolmaz', async ({
    page,
  }) => {
    await openGate(page);
    await throatSlider(page).fill('12.5');
    await page.waitForTimeout(PAST_DWELL_MS);
    await expect(counter(page)).toHaveText('0 / 1'); // soru cevaplanmadan görev sayılmaz
    await expect(givenNote(page)).toHaveCount(0);

    await task(page, 1).getByRole('button', { name: '8 katına' }).click();
    await expect(counter(page)).toHaveText('1 / 1');
    await expect(task(page, 1)).toHaveClass(/done/);
    // Görev cevaptan 0,7 s sonra tamamlanır; sonuç ve açıklama o an silinseydi okunamazdı.
    await page.waitForTimeout(1500);
    await expect(task(page, 1)).toContainText('Tahminin: 8 katına. Yanlış. Kesit alanı çapın karesiyle değişir');
    await expect(task(page, 1).locator('.success')).toBeVisible();
    await expect(task(page, 1).getByRole('button')).toHaveCount(0);

    // Sonraki ziyarette de durur.
    await page.reload();
    await expect(task(page, 1)).toContainText('Tahminin: 8 katına. Yanlış.');
  });

  test('kaydırıcı hedefin üzerinden geçerken görev tamamlanmaz; hedefte kalınca tamamlanır', async ({ page }) => {
    await openGate(page);
    await task(page, 1).getByRole('button', { name: '4 katına' }).click();
    await speedSlider(page).fill('3'); // öğrenci dokundu: görevler değerlendirilir
    await expect(counter(page)).toHaveText('0 / 1');
    // 12,5 cm² görevin hedefidir (d₂/d₁ = 0,50); değer orada 150 ms kalır, sonra çıkar.
    await throatSlider(page).evaluate(async (element) => {
      const input = element as HTMLInputElement;
      const set = (value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      set('12.5');
      await new Promise((resolve) => setTimeout(resolve, 150));
      set('50');
    });
    await page.waitForTimeout(PAST_DWELL_MS);
    await expect(counter(page)).toHaveText('0 / 1');

    await throatSlider(page).fill('12.5');
    await expect(counter(page)).toHaveText('1 / 1');
  });

  test('iki sekme: bir sekmede tamamlanan görev, öbür sekmenin kaydıyla ezilmez', async ({ page, context }) => {
    await openGate(page);
    const other = await context.newPage();
    await other.emulateMedia({ reducedMotion: 'reduce' });
    await other.goto(CONCEPT);
    await expect(other.locator('.gate.answered')).toBeVisible();
    await expect(counter(other)).toHaveText('0 / 1');

    await page.getByRole('button', { name: '4 katına' }).click();
    await throatSlider(page).fill('12.5');
    await expect(counter(page)).toHaveText('1 / 1');

    // Öbür sekme ilk sekmenin yazdıklarını bilmeden görevin sorusunu cevaplar; kaydı tamamlanan
    // görevi silmez.
    await other.getByRole('button', { name: '2 katına' }).click();
    await expect(counter(other)).toHaveText('0 / 1');

    expect(await storedProgress(other)).toMatchObject({ challenges: ['cap-yari'], asks: { 'cap-yari': 'iki' } });
    await page.reload();
    await expect(counter(page)).toHaveText('1 / 1');
  });

  // ------------------------------------------------------------ çizimin yanındaki görev satırı

  // Geniş metinde görev satırının yazısını "telefonda görev satırı ve vurgu düğmesi, duraklatma
  // düğmesinin yanında da …" testi en kalabalık durumda sınar.
  test('telefonda o anki görev ve tamamlanma iletisi çizimin yanında görünür', { tag: YALNIZ_MOBIL }, async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 360, height: 740 });
    await openGate(page);
    // Öğrenci simülasyona dokunana dek kullanım ipucu durur.
    await expect(taskLine(page)).toHaveCount(0);
    await expect(page.locator('.toolbar')).toContainText('tutamacı sürükle');

    await task(page, 1).getByRole('button', { name: '4 katına' }).click();
    await speedSlider(page).fill('2.1');
    await expect(taskLine(page)).toHaveText('Görev 1/1: d2/d1 = 0,50');
    // Satır göreve götüren bir düğmedir; adı görünen metinle başlar ve eylemi söyler (ok yalnızca görünür).
    await expect(taskLine(page)).toHaveRole('button');
    await expect(taskLine(page)).toHaveAccessibleName('Görev 1/1: d2/d1 = 0,50, göreve git');
    await expectBenchOnOneScreen(page, taskLine(page));
    // Görev listesinin kendisi bu sırada ekranın dışındadır.
    await expect(task(page, 1)).not.toBeInViewport();

    await throatSlider(page).fill('12.5');
    await expect(taskLine(page)).toHaveText('✓ Görev 1 tamamlandı');
    await expectBenchOnOneScreen(page, taskLine(page));
    // Ekran okuyucuya giden cümlenin tamamı: alt simge orada da "alt çizgi" ya da minik rakam değildir.
    await expect(page.locator('.challenges [role="status"]')).toHaveText('Görev tamamlandı: Boğaz çapını giriş çapının yarısına indir (d2/d1 = 0,50).');

    // İleti birkaç saniye sonra kalkar; bütün görevler bittiği için satır kullanım ipucuna döner.
    await letNoticeExpire(page);
    await expect(taskLine(page)).toHaveCount(0);
    await expect(page.locator('.toolbar')).toContainText('tutamacı sürükle');
    await expectBenchOnOneScreen(page);
  });

  test('sorusu cevaplanmamış görevde satır hedefi değil soruyu söyler; cevaptan sonra hedefi', async ({ page }) => {
    await seedProgress(page, { prediction: 'azalir' });
    await page.goto(CONCEPT);
    await expect(counter(page)).toHaveText('0 / 1');
    await speedSlider(page).fill('2.1');
    await expect(taskLine(page)).toHaveText('Görev 1/1: önce soruyu cevapla');

    // Hedefe varmak görevi saydırmaz; satır hedefi gösterseydi öğrenci nedenini göremezdi.
    await throatSlider(page).fill('12.5');
    await expect(page.locator('.readout')).toContainText('d2/d1 = 0,50');
    await page.waitForTimeout(PAST_DWELL_MS);
    await expect(counter(page)).toHaveText('0 / 1');
    await expect(taskLine(page)).toHaveText('Görev 1/1: önce soruyu cevapla');

    await task(page, 1).getByRole('button', { name: '4 katına' }).click();
    await expect(taskLine(page)).toHaveText('✓ Görev 1 tamamlandı');
    await expect(counter(page)).toHaveText('1 / 1');
  });

  test('görev satırı göreve götürür: soruyu bekleyen görevde odağı sorusuna taşır, hedefi de ekranda bırakır', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await seedProgress(page, { prediction: 'azalir' });
    await page.goto(CONCEPT);
    await speedSlider(page).fill('2.1');
    await expect(taskLine(page)).toHaveText('Görev 1/1: önce soruyu cevapla');
    const question = task(page, 1).locator('.ask');
    await expect(question).not.toBeInViewport();

    // Klavyeyle de çalışır: odak doğrudan sorunun kutusuna geçer, seçenekleri hemen ardındadır.
    await expect(taskLine(page)).toHaveAccessibleName('Görev 1/1: önce soruyu cevapla, soruya git');
    await taskLine(page).focus();
    await page.keyboard.press('Enter');
    await expect(question).toBeFocused();
    // Soru hedefi sorar: sayfa sorunun değil görevin başına kaydırılır, hedef de soruyla birlikte görünür.
    await expectTaskShown(page, task(page, 1));
    await expect(question).toBeInViewport();
    await expect(question).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Tab');
    await expect(task(page, 1).getByRole('button', { name: '2 katına' })).toBeFocused();
  });

  test('cevaplanmış görevin satırı görevin kendisine götürür', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await seedProgress(page, { prediction: 'azalir', asks: { 'cap-yari': 'dort' } });
    await page.goto(CONCEPT);
    await speedSlider(page).fill('2.1');
    await expect(taskLine(page)).toHaveText('Görev 1/1: d2/d1 = 0,50');
    // Dokunuş ya da tıklama: tarayıcı böyle gelen odağa çerçeve çizmez; görev yine de nereye
    // gelindiğini gösterir. Odak görevden ayrılınca çerçeve kalkar.
    await taskLine(page).click();
    await expect(task(page, 1)).toBeFocused();
    await expect(task(page, 1)).toBeInViewport();
    await expect(task(page, 1)).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Tab');
    await expect(task(page, 1)).not.toBeFocused();
    await expect(task(page, 1)).toHaveCSS('outline-style', 'none');
  });

  test('gösteri kendiliğinden bitince satır bir kez görevlere işaret eder, işaret görev listesinin başına götürür; sonra kullanım ipucu gelir', async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 360, height: 740 });
    await openGate(page);
    // Gösteri çizim ekrana girince oynar; o ana dek satır yoktur.
    await expect(taskLine(page)).toHaveCount(0);
    await stage(page).scrollIntoViewIfNeeded();
    await demoFinished(page);
    await expect(taskLine(page)).toHaveText('1 görev seni bekliyor');
    await expectBenchOnOneScreen(page, taskLine(page));
    await expect(task(page, 1)).not.toBeInViewport();
    // İşaret görev listesinin başına götürür. Tıklamak işaretin süresini değiştirmez: kalkış
    // zamanlayıcısı aşağıda yine çalışır.
    await expect(taskLine(page)).toHaveAccessibleName('1 görev seni bekliyor, görevlere git');
    await taskLine(page).click();
    await expect(task(page, 1)).toBeFocused();
    await expect(task(page, 1)).toBeInViewport();
    // Görevin hedefi ve sorusu birlikte ekrandadır.
    await expectTaskShown(page, task(page, 1));
    // İşaret birkaç saniye sonra kalkar; kullanım ipucu geri gelir ve işaret bir daha çıkmaz.
    await letNoticeExpire(page);
    await expect(taskLine(page)).toHaveCount(0);
    await expect(page.locator('.toolbar')).toContainText('tutamacı sürükle');
  });

  test('görevi tamamlanmış öğrenciye işaret çıkmaz', async ({ page }) => {
    await seedProgress(page, { challenges: ['cap-yari'] });
    await page.goto(CONCEPT);
    await predict(page);
    await stage(page).scrollIntoViewIfNeeded();
    await demoFinished(page);
    await expect(page.locator('.toolbar')).toContainText('tutamacı sürükle');
    await expect(taskLine(page)).toHaveCount(0);
  });

  // ------------------------------------------------------------ "Simülasyonda göster"

  // Yanlış tahmin: kapının altında açıklaması daha uzun olan cevap durur. Düğme klavyeyle basılır.
  {
    const answer = 'Artar';
    test(`"Simülasyonda göster" cevaplanmış kapıya değil çizime götürür (tahmin: ${answer})`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(CONCEPT);
      await predict(page, answer);
      await openDoors(page);
      await activate(page, cardButton(page, 'karburator'));

      await expect(stage(page)).toBeInViewport({ ratio: 1 });
      await expect(throatSlider(page)).toBeInViewport({ ratio: 1 });
      await expect(live(page, 'p2')).toHaveText(/^−950\sPa$/);
      // Odak tezgâhtadır; sıradaki Tab simülasyonun içinde kalır, sayfayı kapıya geri çekmez.
      await expect(bench(page)).toBeFocused();
      await expect(bench(page)).toHaveAccessibleName('Simülasyon');
      // Tezgâh ve başlık yalnızca betikle odaklanır; sekme sırasına girmez.
      await expect(bench(page)).toHaveAttribute('tabindex', '-1');
      await expect(page.locator('#simulasyon-baslik')).toHaveAttribute('tabindex', '-1');
      await page.keyboard.press('Tab');
      await expect(throatSlider(page)).toBeFocused();
      await expect(stage(page)).toBeInViewport({ ratio: 1 });
    });
  }

  test('kapı kapalıyken "Simülasyonda göster" ayarı uygulamaz; odağı bölüm başlığına, öğrenciyi tahmin kapısına taşır', async ({ page }) => {
    await page.goto(CONCEPT);
    await expect(page.getByText('Simülasyonu açmak için')).toBeVisible();
    await openDoors(page);
    await cardButton(page, 'karburator').click();
    await expect(page.locator('#simulasyon-baslik')).toBeFocused();
    await expect(option(page, 'Azalır')).toBeInViewport();
    await expect(lockedBench(page)).toHaveCount(1);
    // Kilitli tezgâhın kontrolleri açılış durumunda kalır (boğaz 50 cm², giriş hızı 2 m/s, giriş
    // basıncı 50 kPa). Ayar uygulanmış olsaydı karbüratörün değerlerine (5, 4, 0) geçerlerdi.
    // Kilitliyken erişilebilirlik ağacında olmadıkları için rol ile değil CSS ile bulunurlar.
    const ranges = lockedBench(page).locator('input[type="range"]');
    await expect(ranges).toHaveCount(3);
    await expect(ranges.nth(0)).toHaveValue('50');
    await expect(ranges.nth(1)).toHaveValue('2');
    await expect(ranges.nth(2)).toHaveValue('50000');

    // Kilitli simülasyon arkadan değişmedi: tahminden sonra varsayılan akışkanla (su) açılır
    // ve gösteri oradan oynar. Ayar uygulanmış olsaydı hava ve 10 m/s görünürdü. Gösteri bitmeden
    // metin derleme anındaki örnek durumu gösterir; değerler ancak gösteri bitince bir şey söyler.
    await predict(page);
    await page.locator('.stage').scrollIntoViewIfNeeded();
    await demoFinished(page);
    await expect(live(page, 'v2')).toHaveText('5,00 m/s');
    await expect(live(page, 'p2')).toHaveText('39,5 kPa');
  });

  // ------------------------------------------------------------ formül vurgusu

  // Telefonda da koşar: dar ekranda vurgu düğmelerinin satırı alta kayabilir ve formülü parmağın altından itebilir.
  test('sabitlenen terim: "Simülasyonda gör" çizime götürür, çizimin yanındaki düğme vurguyu kaldırır', { tag: MOBIL }, async ({ page }) => {
    await openGate(page);
    await expect(showInSim(page)).toBeHidden();
    await expect(unpinChip(page)).toHaveCount(0);

    // Düğme belirirken formül yerinden oynamaz (terime dokunan parmağın altından kaymaz): ne
    // vurgu düğmelerine göre ne de, yukarıdaki laboratuvarın boyu değişmediği için, sayfaya göre.
    const formulaTop = () =>
      page.evaluate(() => {
        const top = (selector: string) => (document.querySelector(selector) as HTMLElement).getBoundingClientRect().top;
        const formula = top('#formul .formula');
        return { inSection: formula - top('#formul .hl-toggles'), inPage: formula + window.scrollY };
      });
    const before = await formulaTop();
    await pinToggle(page, 'static').click();
    await expect(pinToggle(page, 'static')).toHaveAttribute('aria-pressed', 'true');
    await expect(showInSim(page)).toBeVisible();
    await expect(unpinChip(page)).toBeAttached();
    expect(await formulaTop()).toEqual(before);

    await showInSim(page).click();
    await expect(stage(page)).toBeInViewport({ ratio: 1 });
    await expect(bench(page)).toBeFocused();
    // Vurgu yolda kaybolmaz; çizimin yanında neyin vurgulandığı yazar.
    await expect(page.locator('tr.row-static')).toHaveClass(/active/);
    await expect(unpinChip(page)).toHaveAccessibleName('Vurgu: statik basınç (vurguyu kaldır)');
    await expect(unpinChip(page)).toBeInViewport({ ratio: 1 });

    await unpinChip(page).click();
    await expect(unpinChip(page)).toHaveCount(0);
    await expect(page.locator('tr.row-static')).not.toHaveClass(/active/);
    await expect(pinToggle(page, 'static')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-hl].is-active')).toHaveCount(0);
    await expect(showInSim(page)).toBeHidden();
    // Düğme kendini kaldırdı; odak sayfanın başına düşmez.
    await expect(bench(page)).toBeFocused();
    // Çizim ekrana gelince gösteri bitmiş ve "görev seni bekliyor" işareti çıkmış olabilir: ipucu ancak
    // işaretin 6 saniyesi dolunca döner, varsayılan 5 saniyelik bekleyiş ona yetmez.
    await expect(page.locator('.toolbar')).toContainText('tutamacı sürükle', { timeout: PAST_NOTICE_MS + 5000 });
  });

  test('formüldeki terime dokunmak da aynı düğmeleri açar; "Sıfırla" vurguyu kaldırmaz, çizimin yanındaki düğme kaldırır', async ({
    page,
  }) => {
    await openGate(page);
    const term = page.locator('#formul [data-hl="dynamic"]').first();
    await term.click();
    await expect(showInSim(page)).toBeVisible();
    await showInSim(page).click();
    await expect(unpinChip(page)).toContainText('Vurgu: dinamik basınç');
    await chip(page, 'Sıfırla').click();
    await expect(unpinChip(page)).toBeVisible();
    await unpinChip(page).click();
    await expect(term).not.toHaveClass(/is-active/);
  });

  for (const anchoring of [true, false]) {
    test(`görev satırı varken terime dokunmak formülü yerinden oynatmaz${anchoring ? '' : ' (kaydırma sabitlemesi olmayan tarayıcı)'}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await openGate(page);
      await speedSlider(page).fill('2.1');
      await expect(taskLine(page)).toBeVisible();
      // Sabitleme kapatılınca Chromium, onu hiç uygulamayan tarayıcılar gibi davranır.
      if (!anchoring) await page.addStyleTag({ content: '* { overflow-anchor: none !important; }' });

      const toggle = pinToggle(page, 'static');
      const top = () => toggle.evaluate((el) => el.getBoundingClientRect().top);
      const labHeight = () => page.locator('.lab').evaluate((el) => el.getBoundingClientRect().height);
      await toggle.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const before = { top: await top(), lab: await labHeight() };

      // Vurgu düğmesi görev satırını alt satıra iter: yukarıdaki laboratuvar uzar.
      await toggle.click();
      await expect(unpinChip(page)).toBeAttached();
      await expect.poll(labHeight).toBeGreaterThan(before.lab + 16);
      await expect.poll(async () => Math.abs((await top()) - before.top)).toBeLessThan(1.5);

      // Bırakınca da: laboratuvar kısalır, düğme yine parmağın altındadır.
      await toggle.click();
      await expect(unpinChip(page)).toHaveCount(0);
      await expect.poll(labHeight).toBeLessThan(before.lab + 1);
      await expect.poll(async () => Math.abs((await top()) - before.top)).toBeLessThan(1.5);
    });
  }

  test('çizimin yanındaki vurgu düğmesi, terimi formüldeki düğmenin adıyla anar', async ({ page }) => {
    await openGate(page);
    const toggles = page.locator('#formul button[data-hl-toggle]');
    await expect(toggles).toHaveCount(3);
    // Adlar iki ayrı yerde yazılıdır; biri değişip öbürü kalırsa aynı terim iki adla anılırdı.
    for (const toggle of await toggles.all()) {
      await toggle.click();
      const label = (await toggle.innerText()).trim();
      await expect(unpinChip(page)).toHaveAccessibleName(`Vurgu: ${label} (vurguyu kaldır)`);
    }
  });

  test('kapı kapalıyken "Simülasyonda gör" çıkmaz; kapı açılınca sabit terim için belirir', async ({ page }) => {
    await page.goto(CONCEPT);
    await expect(page.getByText('Simülasyonu açmak için')).toBeVisible();
    await pinToggle(page, 'static').click();
    await expect(pinToggle(page, 'static')).toHaveAttribute('aria-pressed', 'true');
    // Düğme belirecek olsaydı sayfa betiği sabitlemeyi işledikten sonra, bir sonraki karelerde belirirdi.
    // "Görünmüyor" demeden önce o kareler beklenir.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(showInSim(page)).toBeHidden();
    // Kilitli tezgâh erişilebilirlik ağacında yoktur; düğmenin hiç çizilmediği CSS ile sınanır.
    await expect(page.locator('.pin-chip')).toHaveCount(0);

    await predict(page);
    await expect(showInSim(page)).toBeVisible();
    await expect(unpinChip(page)).toBeVisible();
  });

  // ------------------------------------------------------------ tahmin kapısının adı

  test('tahmin kapısının erişilebilir adında üst başlık ile soru birbirine yapışmaz', async ({ page }) => {
    await page.goto(CONCEPT);
    await expect(page.getByRole('group', { name: /^Önce tahmin et\s?: Boru yatay, ortası dar/ })).toBeVisible();
    await option(page, 'Artar').click();
    await expect(page.getByRole('group', { name: /^Tahminin\s?: Boru yatay, ortası dar/ })).toBeVisible();
  });

  // ------------------------------------------------------------ çizim inemezse

  test('çizim inemezse uyarı çıkar; kontroller ve metin birbirini tutar', async ({ page }) => {
    await page.route(BERNOULLI.viewChunk, (route) => route.abort());
    await page.goto(CONCEPT);
    await predict(page);
    await expect(page.getByText('Simülasyon yüklenemedi.')).toBeVisible();
    // Gösterinin oynayacağı çizim yok: simülasyon doğrudan gösterinin bittiği duruma geçer,
    // metin de kaydırıcının gösterdiği durumu yazar.
    await expect(throatSlider(page)).toHaveValue('20');
    await expect(live(page, 'a2')).toHaveText(/^20,0\scm²$/);
    await throatSlider(page).fill('10');
    await expect(live(page, 'v2')).toHaveText(/^10,00\sm\/s$/);
  });

  test('çizim yarım saniye dolmadan ekrandan çıkarsa gösteri oynamaz; ekranda kalınca oynar', async ({ page }) => {
    // Zamanlayıcılar sahte saatle, elle ilerletilir; kesişim gözlemcisi ise gerçek karelerde bildirir.
    await page.clock.install();
    await page.goto(CONCEPT);
    await option(page, 'Azalır').evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await predict(page);
    await expect(stage(page)).toBeAttached();
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.waitForTimeout(300); // görünüm yerleşsin (gerçek süre; sahte saat durur)

    /** Çizimi ekrana getirir ya da çıkarır ve laboratuvarın gözlemcisi bunu öğrenene dek bekler. */
    const scrollStage = async (visible: boolean) => {
      if (visible) await stage(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      else await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      // Gözlemciler aynı karede, kuruluş sırasıyla bildirilir: sonradan kurulan bu gözlemci
      // haber aldığında laboratuvarınki de almıştır.
      await stage(page).evaluate(
        (el, wanted) =>
          new Promise<void>((resolve) => {
            new IntersectionObserver(
              (entries, observer) => {
                if (((entries.at(-1)?.intersectionRatio ?? 0) >= 0.6) !== wanted) return;
                observer.disconnect();
                resolve();
              },
              { threshold: 0.6 },
            ).observe(el);
          }),
        visible,
      );
    };

    // Tahmin düğmeleri ekranın altında, çizim ekranın dışında: dizüstü ekranlarda ilk görünüm budur.
    // Eski sabit gecikme (500 ms) ve animasyonun yarısı geçti; kimse bakmıyorken hiçbir şey oynamadı.
    await page.clock.runFor(1500);
    await expect(stage(page)).not.toBeInViewport();
    await expect(throatSlider(page)).toHaveValue('50');

    await scrollStage(true);
    await page.clock.runFor(300);
    await scrollStage(false);
    await page.clock.runFor(2000);
    await expect(throatSlider(page)).toHaveValue('50');

    await scrollStage(true);
    await page.clock.runFor(600);
    await expect(throatSlider(page)).toHaveValue('20');
    await expect(stage(page)).toBeInViewport({ ratio: 0.6 });
  });
});

test.describe('animasyonlu', () => {
  test('tahminden sonra çizimi görmeden aşağı inen öğrenci düz borunun sayılarını okumaz', async ({ page }) => {
    await markBuildTimeValues(page);
    await page.goto(CONCEPT);
    // Tahmin düğmeleri ekranın altında, çizim ekranın dışında.
    await option(page, 'Azalır').evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await expect(stage(page)).not.toBeInViewport();
    await predict(page);

    // Kapı açık ama gösteri bekliyor: metin derleme anındaki örnek durumda, quiz de onu soruyor.
    await openDoors(page);
    await page.locator('#ornek-baslik').evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await page.waitForTimeout(1200);
    await expectAllLive(page, 'v2', 'DERLEME');
    await expect(page.locator('#ornek [data-live="deltaP"]').first()).toHaveText(/^10,5\skPa$/);
    await expect(quizItem(page, 2).locator('.prompt')).toContainText('A1/A2 = 2,50');
    await expect(throatSlider(page)).toHaveValue('50');

    // Çizime dönünce gösteri oynar; metin artık simülasyonu izler.
    await stage(page).scrollIntoViewIfNeeded();
    await demoFinished(page);
    await expectAllLive(page, 'v2', /^5,00\sm\/s$/);
    await throatSlider(page).fill('10');
    await expectAllLive(page, 'v2', /^10,00\sm\/s$/);
  });

  test('gösteri sürerken odaktaki kaydırıcının söylenen değeri akmaz; bitince bir kez yazılır', async ({ page }) => {
    await page.goto(CONCEPT);
    await option(page, 'Azalır').evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await predict(page);
    await throatSlider(page).evaluate((element) => {
      const state = window as unknown as { __spoken: string[]; __shown: Set<string> };
      state.__spoken = [];
      state.__shown = new Set();
      new MutationObserver(() => state.__spoken.push(element.getAttribute('aria-valuetext') ?? '')).observe(element, {
        attributes: true,
        attributeFilter: ['aria-valuetext'],
      });
      const shown = element.closest('.field')?.querySelector('.value');
      if (shown) {
        new MutationObserver(() => state.__shown.add(shown.textContent ?? '')).observe(shown, {
          characterData: true,
          childList: true,
          subtree: true,
        });
      }
    });

    // Klavyeyle kaydırıcıya gelmek çizimi ekrana getirir; gösteri o anda başlar.
    await throatSlider(page).focus();
    await stage(page).scrollIntoViewIfNeeded();
    await demoFinished(page);
    await expect(throatSlider(page)).toHaveValue('20');
    await expect(throatSlider(page)).toBeFocused();

    const seen = await page.evaluate(() => {
      const state = window as unknown as { __spoken: string[]; __shown: Set<string> };
      return { spoken: state.__spoken, shown: state.__shown.size };
    });
    expect(seen.spoken.map((text) => text.replace(/\s/g, ' '))).toEqual(['20,0 cm²']);
    // Görünen değer animasyonu izlemeyi sürdürür.
    expect(seen.shown).toBeGreaterThan(10);
  });

  test('telefonda görev satırı ve vurgu düğmesi, duraklatma düğmesinin yanında da kaydırıcıları ekrandan itmez', { tag: YALNIZ_MOBIL }, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openGate(page);
    await task(page, 1).getByRole('button', { name: '4 katına' }).click();
    await stage(page).scrollIntoViewIfNeeded(); // gösteri, çizim ekrana girince oynar
    await demoFinished(page);
    await expect(page.getByRole('button', { name: 'Akışı duraklat' })).toBeVisible();

    await speedSlider(page).fill('2.1');
    await expect(taskLine(page)).toHaveText('Görev 1/1: d2/d1 = 0,50');
    await expectBenchOnOneScreen(page, taskLine(page));

    await page.locator('#formul [data-hl="static"]').first().click();
    await showInSim(page).click();
    await expect(unpinChip(page)).toBeVisible();
    await expect(stage(page)).toBeInViewport({ ratio: 1 });
    await expectBenchOnOneScreen(page, unpinChip(page));
    // En kalabalık durum: vurgu düğmesi, duraklatma düğmesi ve altlarında görev satırı.
    await expect(taskLine(page)).toHaveText('Görev 1/1: d2/d1 = 0,50');
    await expect(taskLine(page)).toBeInViewport({ ratio: 1 });

    // Geniş yazı tipinde düğmenin ve görev satırının yazısı kendi içinde kırılır; kaydırıcılar yine ekrandadır.
    await applyWideText(page);
    await expectBenchOnOneScreen(page, unpinChip(page));
    await expect(taskLine(page)).toBeInViewport({ ratio: 1 });

    // Vurgu açıkken tamamlanan görev de çizimin yanında söylenir.
    await throatSlider(page).fill('12.5');
    await expect(taskLine(page)).toHaveText('✓ Görev 1 tamamlandı');
    await expectBenchOnOneScreen(page, taskLine(page));
    await expect(unpinChip(page)).toBeInViewport({ ratio: 1 });

    await unpinChip(page).click();
    await expect(unpinChip(page)).toHaveCount(0);
    await expect(taskLine(page)).toBeVisible();
    await expectBenchOnOneScreen(page, taskLine(page));
  });

  test('dokunmatik: kaydırıcının üzerinden başlayan sayfa kaydırması değeri değiştirmez', { tag: YALNIZ_MOBIL }, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGate(page);
    await throatSlider(page).fill('20');
    await throatSlider(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(300);
    const box = await throatSlider(page).boundingBox();
    if (!box) throw new Error('kaydırıcı görünmüyor');
    const cdp = await page.context().newCDPSession(page);
    const x = Math.round(box.x + box.width * 0.7);
    const y = Math.round(box.y + box.height / 2);
    const gesture = async (dx: number, dy: number) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 12; step += 1) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: Math.round(x + (dx * step) / 12), y: Math.round(y + (dy * step) / 12) }],
        });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };

    // Yukarı doğru kaydırma: sayfa kayar, parmağın değdiği yere sıçrayan değer geri alınır.
    const scrolledFrom = await page.evaluate(() => window.scrollY);
    await gesture(0, -140);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrolledFrom + 50);
    await expect(throatSlider(page)).toHaveValue('20');
    await expect(live(page, 'a2')).toHaveText(/^20,0\scm²$/);

    // Dokunup bırakmak değeri yine oraya taşır: sürüklemeden kullanmanın yolu budur.
    await throatSlider(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(300);
    const again = await throatSlider(page).boundingBox();
    if (!again) throw new Error('kaydırıcı görünmüyor');
    await page.touchscreen.tap(Math.round(again.x + again.width * 0.7), Math.round(again.y + again.height / 2));
    await expect.poll(async () => Number(await throatSlider(page).inputValue())).toBeGreaterThan(30);
  });
});
