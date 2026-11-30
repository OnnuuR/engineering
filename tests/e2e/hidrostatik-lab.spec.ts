import { expect, test, type Page } from './support/test';
import { draggedLevel } from '@/components/sims/hydrostatic/geometry';
import { hydrostaticSim } from '@/lib/sim/hydrostatic.sim';
import { canvas, recordCanvas, recordedFrame } from './support/canvas';
import { BERNOULLI, expectTaskShown, HIDROSTATIK, islandsSettled, live, seedStorage } from './support/concepts';
import {
  areaSlider,
  demoFinished,
  expectBenchOnOneScreen,
  layoutOf,
  levelSlider,
  markBuildTimeValues,
  openGate,
  PAGE,
  PAGE_ID,
  predict,
  readoutCells,
  selectFluid,
  valueIn,
} from './support/hydrostatic';
import { applyWideText } from './support/wide-text';

/**
 * Depo görünümünün laboratuvarla sözleşmesi: kilitliyken tutamaç yoktur; tahminden sonra gösteri
 * üst bölümü kapının sorusundaki boruya daraltır; dönüş ziyareti gösterinin bittiği durumda açılır; tutamaçla varılan hedef öğrencinin kendi işi sayılır;
 * vurgu düğmesi, görev satırı ve iki kaydırıcı telefonda çizimle aynı ekrandadır.
 *
 * Ortak adaların (görevler, kapı, vurgu) ayrıntılı davranışı Bernoulli sayfası üzerinden
 * `lab-flow.spec.ts` içinde sınanır; burada sınanan, bu görünümün aynı sözleşmeyi karşılamasıdır.
 */

/**
 * Zamana bağlı olmayan bir şeyin hâlâ olmadığını sınarken gerçek süre beklenmez: sayfanın saati
 * (`page.clock.install()` ile kurulmuş olmalı) ileri sarılır ve o sürede kurulmuş her zamanlayıcı çalışır.
 * Böylece "olmadı" iddiası yarış değil, zamanlayıcının ateşlendiği bir noktadan sonra verilir.
 * Görevin bekleme süresi 700 ms'dir; kalan ikisi gösterinin başlama (500 ms) ve özetin yazılma (900 ms) süreleridir.
 */
const PAST_TIMERS_MS = 1300;
const letTimersRun = (page: Page) => page.clock.runFor(PAST_TIMERS_MS);

/** Zamanla bir değişimi anlatan sözcükler ("indi", "artık", "aynı kalırken", "değişmedi"…). */
const CHANGE_OVER_TIME = /(?<!\p{L})(?:artık|kalırken|indi|iner|azaldı|arttı|düştü|daraldı|değişmedi)(?!\p{L})/iu;

const LEVEL_RANGE = hydrostaticSim.range('h', hydrostaticSim.defaults());

const stage = (page: Page) => page.locator('[data-sim-stage]');
const bench = (page: Page) => page.locator('[data-sim-bench]');
const handle = (page: Page) => page.locator('.handle');
const counter = (page: Page) => page.locator('.challenges header .tag');
const task = (page: Page, no: number) => page.locator('.challenges ol > li').nth(no - 1);
const taskLine = (page: Page) => page.locator('.toolbar .status');
const chip = (page: Page, name: string) => page.locator('.presets').getByRole('button', { name, exact: true });
const option = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const pinToggle = (page: Page, kind: string) => page.locator(`#formul button[data-hl-toggle="${kind}"]`);
const showInSim = (page: Page) => page.getByRole('button', { name: 'Simülasyonda gör', exact: true });
const unpinChip = (page: Page) => page.getByRole('button', { name: /^Vurgu: / });
const summary = (page: Page) => page.locator('.view > [role="status"]');

/** Kayıtlı ilerlemeyi sayfa betiklerinden önce yazar. */
async function seedProgress(page: Page, progress: Record<string, unknown>): Promise<void> {
  await seedStorage(page, JSON.stringify({ [PAGE_ID]: { challenges: [], asks: {}, ...progress } }));
}

async function expectAllLive(page: Page, id: string, text: string | RegExp): Promise<void> {
  const nodes = await page.locator(`[data-live="${id}"]`).all();
  expect(nodes.length).toBeGreaterThan(1);
  for (const node of nodes) await expect(node).toHaveText(text);
}

/**
 * Tutamacı düşeyde sürükler ve çizimin o yolu çevirdiği sıvı yüksekliğini döndürür. Yol tam
 * piksele yuvarlanır; beklenen değer görünümün kullandığı aynı saf fonksiyondan hesaplanır.
 */
async function dragHandle(page: Page, metres: number): Promise<number> {
  await stage(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const layout = await layoutOf(page);
  const from = Number(await levelSlider(page).inputValue());
  const box = await handle(page).boundingBox();
  if (!box) throw new Error('tutamaç görünmüyor');
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  // Yukarı sürüklemek sıvıyı yükseltir: ekranda aşağı pozitiftir.
  const deltaY = -Math.round(metres * layout.metre);
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x, centre.y + deltaY, { steps: 6 });
  await page.mouse.up();
  return draggedLevel(layout, from, deltaY, LEVEL_RANGE);
}

test.describe('hareket azaltılmış', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  // ------------------------------------------------------------ kilitli tezgâh ve kapı

  test('kilitli tezgâhta tutamaç yoktur', async ({ page }) => {
    await page.goto(PAGE);
    await islandsSettled(page);
    await expect(page.getByText('Simülasyonu açmak için')).toBeVisible();
    await expect(page.locator('.bench-inner[inert]')).toHaveAttribute('aria-hidden', 'true');
    await expect(handle(page)).toHaveCount(0);
  });

  test('kapının figürü sorunun iki deposunu gösterir, cevabı göstermez; soru telefonda kısa kalır', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(PAGE);
    const gate = page.locator('.gate');
    const figure = gate.getByRole('img');
    await expect(figure).toHaveCount(1);
    // Metin karşılığı figürün etiketlerini taşır; tabandaki kuvvet yalnızca soru işaretidir.
    await expect(figure).toHaveAttribute('aria-label', /118 kN/);
    await expect(figure).toHaveAttribute('aria-label', /29 kN/);
    await expect(figure).toHaveAttribute('aria-label', /soru işareti/);
    await expect(figure).toHaveText(/≈ 118 kN/);
    await expect(figure).toHaveText(/≈ 29 kN/);
    await expect(figure).toContainText('?');
    // Figür ne çizimde ne metninde cevabı söyler: sağdaki taban için bir kuvvet ya da kat yoktur.
    const name = (await figure.getAttribute('aria-label')) ?? '';
    const drawn = ((await figure.textContent()) ?? '').replace(/\s+/g, ' ');
    expect(`${name} ${drawn}`).not.toMatch(/4 kat|88|117,72|58,86/);

    // Figür kapının sütununa sığar.
    await expect
      .poll(async () => {
        const [figureBox, gateBox] = await Promise.all([figure.boundingBox(), gate.boundingBox()]);
        return figureBox!.x >= gateBox!.x && figureBox!.x + figureBox!.width <= gateBox!.x + gateBox!.width;
      })
      .toBe(true);

    // Soru depoları adıyla anar ve sorduğu şeyin öznesini söyler; azalan su miktarını figür gösterir.
    const prompt = gate.locator('.prompt');
    await expect(prompt).toContainText('İki deponun tabanı aynı');
    await expect(prompt).toContainText(/Sağdaki su, tabanı kaç kN ile iter\?$/);
    // Düzeneği figür anlattığı için soru kısadır: 360 px'te en çok altı, 320 px'te en çok sekiz satır.
    const promptLines = () =>
      prompt.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
      });
    await expect.poll(promptLines).toBeLessThanOrEqual(6);
    await page.setViewportSize({ width: 320, height: 740 });
    await expect.poll(promptLines).toBeLessThanOrEqual(8);
  });

  test('gösteri bitince çizimin yanındaki satır görevlere işaret eder ve listeye götürür', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openGate(page);
    await stage(page).scrollIntoViewIfNeeded();
    await demoFinished(page);
    await expect(taskLine(page)).toHaveText('3 görev seni bekliyor');
    await expect(task(page, 1)).not.toBeInViewport();
    await taskLine(page).click();
    await expect(task(page, 1)).toBeFocused();
    // Görevin hedefi ve sorusu birlikte ekrandadır.
    await expectTaskShown(page, task(page, 1));
  });

  // Kapının üç seçeneği: her açıklama da okunur. Üçüncü yanlış seçenek fikstürde değil, yalnızca burada geçer.
  for (const [answer, verdict] of [
    [HIDROSTATIK.gate.correct, 'Doğru tahmin.'],
    [HIDROSTATIK.gate.wrong, 'Yaygın bir tahmin, ama yanlış.'],
    ["118 kN'dan fazla: dar boru suyu sıkıştırır", 'Yaygın bir tahmin, ama yanlış.'],
  ] as const) {
    test(`tahmin (${answer}) tezgâhı açar; gösteri üst bölümü tek adımda boruya daraltır`, async ({ page }) => {
      await page.goto(PAGE);
      await predict(page, answer);
      const feedback = page.locator('.gate .feedback');
      await expect(feedback).toContainText(verdict);
      // Soru iki depoyu yan yana karşılaştırır; açıklama da karşılaştırır, zamanla bir değişimden söz etmez.
      // Gösteri üst bölümü daraltır, ama açıklama gösteriden önce, sorunun kendisini anlatır.
      await expect(feedback).not.toContainText(CHANGE_OVER_TIME);
      await expect(page.locator('.bench-inner[inert]')).toHaveCount(0);
      await expect(levelSlider(page)).toBeEnabled();

      // Gösteri, çizim ekrana girince oynar; hareket azaltılmışken parametre doğrudan hedefine gelir.
      await stage(page).scrollIntoViewIfNeeded();
      await expect(areaSlider(page)).toHaveValue(HIDROSTATIK.demo.value);
      await expect(handle(page)).toBeVisible();
      await expect(page.locator('.alerts .alert')).toContainText('Paradoks.');
      // Kuvvet yerinde durur, ağırlık dörtte birine iner.
      await expect(live(page, 'force')).toHaveText(/^117,72\skN$/);
      await expect(live(page, 'weight')).toHaveText(/^29,43\skN$/);
    });
  }

  test('telefonda kapının cümle uzunluğundaki seçenekleri alt alta, tam genişlikte durur; kısa cevaplar yan yana kalır', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    /** Kapının seçenekleri: kutunun yeri ve metnin kaç satıra bölündüğü. Kapı, ada canlanınca gelir. */
    const optionBoxes = async (count: number) => {
      const options = page.locator('.gate .option');
      await expect(options).toHaveCount(count);
      return options.evaluateAll((elements) =>
        elements.map((element) => {
          const box = element.getBoundingClientRect();
          const text = document.createRange();
          text.selectNodeContents(element);
          const lines = new Set(Array.from(text.getClientRects(), (line) => Math.round(line.top))).size;
          return { left: box.left, top: box.top, width: box.width, lines };
        }),
      );
    };

    await page.goto(PAGE);
    const sentences = await optionBoxes(3);
    for (const box of sentences) {
      expect(box.left).toBe(sentences[0]?.left);
      expect(box.width).toBe(sentences[0]?.width);
      // Yan yana iki dar sütunda aynı cümle beş altı satıra bölünürdü.
      expect(box.lines).toBeLessThanOrEqual(3);
    }

    // Bir iki sözcüklük cevaplar ("Azalır", "Artar") eskisi gibi aynı satırı paylaşır.
    await page.goto(BERNOULLI.url);
    const words = await optionBoxes(3);
    expect(words[1]?.top).toBe(words[0]?.top);
    expect(words[1]?.left).toBeGreaterThan(words[0]?.left ?? Infinity);
    for (const box of words) expect(box.lines).toBe(1);
  });

  for (const width of [320, 360]) {
    test(`${width} px: okuma tabloları kutularına sığar; değer ile birimi ayrı satıra düşmez`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await seedProgress(page, { prediction: 'ayni' });
      await page.goto(PAGE);
      await expect(levelSlider(page)).toBeEnabled();

      /** Her tablo: kutu ve içerik genişliği; birden çok satıra bölünen hücrelerin metni. */
      const tables = () =>
        page.locator('.readout').evaluateAll((boxes) =>
          boxes.map((box) => ({
            box: box.clientWidth,
            content: box.scrollWidth,
            // Görünen metnin satırları; görsel olarak gizli (mutlak konumlu) birim sayılmaz.
            broken: Array.from(box.querySelectorAll('td'))
              .filter((cell) => {
                const lines = new Set<number>();
                const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
                for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                  if (getComputedStyle(node.parentElement as Element).position === 'absolute') continue;
                  const text = document.createRange();
                  text.selectNodeContents(node);
                  for (const line of text.getClientRects()) lines.add(Math.round(line.top));
                }
                return lines.size > 1;
              })
              .map((cell) => cell.textContent),
          })),
        );

      // Uç durumlar: en uzun değerler (12 m, 117,72 / 219,0 kPa), en kısa sıvı, geniş basamak.
      const states = [
        { fluid: 'water', h: 12, a2: 0.1 },
        { fluid: 'water', h: 11, a2: 4.5 },
        { fluid: 'water', h: 1, a2: 4.5 },
        { fluid: 'gasoline', h: 12, a2: 2 },
      ] as const;
      for (const state of states) {
        await areaSlider(page).fill(String(state.a2));
        await levelSlider(page).fill(String(state.h));
        if (state.fluid === 'gasoline') await selectFluid(page, 'gasoline');
        // Tablo yeni durumun değerlerini yazana dek beklenir; eski değerlerle ölçmek uç durumu sınamaz.
        await expect(readoutCells(page, 'Hacim V')).toHaveText(valueIn(state, 'volume'));
        await expect(readoutCells(page, 'Taban').nth(1)).toHaveText(valueIn(state, 'pBottom'));
        for (const table of await tables()) {
          expect(table.content, JSON.stringify(state)).toBeLessThanOrEqual(table.box);
          expect(table.broken, JSON.stringify(state)).toEqual([]);
        }
      }

      // Dar sütunda satır adı kısalır, birim sütun başlığına çıkar; ekran okuyucu tam adı ve
      // hücrenin birimini yine okur.
      const depthTable = page.locator('.readout table').first();
      await expect(depthTable.getByRole('rowheader', { name: 'Gövde tavanı hizası', exact: true })).toBeVisible();
      await expect(depthTable.locator('tbody .short-name')).toHaveText(['Yüzey', 'Gövde üstü']);
      for (const short of await depthTable.locator('tbody .short-name').all()) await expect(short).toBeVisible();
      for (const full of await depthTable.locator('tbody .full-name').all()) {
        expect((await full.boundingBox())?.width).toBeLessThanOrEqual(1);
      }
      await expect(depthTable.locator('thead .column-unit')).toHaveText(['(m)', '(kPa)', '(kPa)']);
      await expect(depthTable.locator('thead .column-unit').first()).toBeVisible();
      // Benzin, 12 m: 88,29 kPa. Hücrenin metni birimiyle durur; birim yalnızca görsel olarak gizlidir.
      await expect(readoutCells(page, 'Taban').nth(1)).toHaveText(/^88,29\skPa$/);
      const unit = await readoutCells(page, 'Taban').nth(1).locator('.unit').boundingBox();
      expect(unit?.width).toBeLessThanOrEqual(1);
    });
  }

  test('320 px: üst bölüm kesitinin değeri etiketiyle aynı satırdadır; erişilebilir ad tamdır', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await seedProgress(page, { prediction: 'ayni' });
    await page.goto(PAGE);
    await expect(areaSlider(page)).toHaveAccessibleName('Üst bölüm kesiti A₂');
    for (const no of [0, 1]) {
      const label = page.locator('.controls .field label').nth(no);
      await expect
        .poll(
          async () => {
            const [name, value] = await label.evaluate((element) =>
              Array.from(element.children, (child) => Math.round(child.getBoundingClientRect().top)),
            );
            return value === name;
          },
          { message: `kaydırıcı ${no + 1}` },
        )
        .toBe(true);
    }
  });

  // ------------------------------------------------------------ dönüş ziyareti

  test('dönüş ziyareti gösterinin bittiği durumda açılır; "Sıfırla" dik çeperli depoya döner', async ({ page }) => {
    await seedProgress(page, { prediction: 'agirlik' });
    await markBuildTimeValues(page);
    await page.goto(PAGE);
    await expect(page.locator('.gate.answered')).toBeVisible();

    // Dik çeperli depoda açılsaydı "kuvvet ağırlığın 4 katı" diyen kapının altında F ile W eşit görünürdü.
    await expect(areaSlider(page)).toHaveValue(HIDROSTATIK.demo.value);
    await expectAllLive(page, 'weight', /^29,43\skN$/);
    await expect(live(page, 'stepForce')).toHaveText(/^88,29\skN$/);
    await expect(page.getByRole('img', { name: /^Terazi üstünde, tabanı 2\sm² olan/ })).toBeAttached();

    // Hazır gelen bu durum görev saydırmaz.
    await expect(counter(page)).toHaveText('0 / 3');

    await chip(page, 'Sıfırla').click();
    await expect(areaSlider(page)).toHaveValue('2');
    await expect(levelSlider(page)).toHaveValue('6');
    await expectAllLive(page, 'weight', /^117,72\skN$/);
    await expect(page.locator('.alerts')).toHaveCount(0);
  });

  // ------------------------------------------------------------ görevler ve tutamaç

  test('hazır ayar ve tek kaydırıcı "az su, büyük kuvvet" görevini tamamlamaz; tutamaçla suyu indirmek tamamlar', async ({
    page,
  }) => {
    await page.clock.install();
    await seedProgress(page, { prediction: 'ayni', asks: { 'az-su-buyuk-kuvvet': 'yirmi' } });
    await page.goto(PAGE);
    await expect(counter(page)).toHaveText('0 / 3');

    // Hazır ayar (su, 12 m, 0,2 m²) hedefte değildir: 4,2 m³ su, F/W = 5,71.
    await chip(page, 'Depo ve ince boru').click();
    await expect(live(page, 'volume')).toHaveText(/^4,2\sm³$/);
    await letTimersRun(page);
    await expect(counter(page)).toHaveText('0 / 3');

    // Boruyu en ince hâline getirmek oranı aşırır (7,74) ama hacim 3,1 m³'tür: tek adım yetmez.
    await areaSlider(page).fill('0.1');
    await expect(live(page, 'volume')).toHaveText(/^3,1\sm³$/);
    await expect(taskLine(page)).toHaveText('Görev 1/3: F/W ≥ 6, V ≤ 3 m³');
    await letTimersRun(page);
    await expect(counter(page)).toHaveText('0 / 3');

    // Tutamaç suyu 10,5 m'ye indirir (V = 2,95 m³, F/W = 7,12): sınırın (3 m³) üstünde durulmaz.
    const level = await dragHandle(page, -1.5);
    expect(level).toBe(10.5);
    await expect(levelSlider(page)).toHaveValue('10.5');
    await expect(live(page, 'volume')).toHaveText(/^2,95\sm³$/);
    await expect(counter(page)).toHaveText('1 / 3');
    await expect(taskLine(page)).toHaveText('✓ Görev 1 tamamlandı');
    await expect(task(page, 1)).toHaveClass(/done/);
    await expect(page.locator('[data-application="ince-boru"]')).toHaveClass(/is-unlocked/);
  });

  test('hazır ayardan sonra tutamaçla varılan hedef öğrencinin kendi işi sayılır', async ({ page }) => {
    await seedProgress(page, { prediction: 'ayni', asks: { 'iki-atmosfer': 'iki-atm-su' } });
    await page.goto(PAGE);
    await chip(page, 'Depo ve ince boru').click();
    await expect(levelSlider(page)).toHaveValue('12');

    // 12 m'den 10,3 m'ye: mutlak basınç 2 atm. Kaydırıcıya hiç dokunulmadı.
    const level = await dragHandle(page, -1.7);
    expect(level).toBe(10.3);
    await expect(levelSlider(page)).toHaveValue('10.3');
    await expect(live(page, 'absRatio')).toHaveText('2,00');
    await expect(counter(page)).toHaveText('1 / 3');
    await expect(task(page, 3)).toHaveClass(/done/);
    await expect(page.locator('[data-application="barometre"]')).toHaveClass(/is-unlocked/);
  });

  test('tutamacı yalnızca birincil düğme sürükler; adımı değiştirmeyen hareket depoya yazılmaz', async ({ page }) => {
    // Her kare `clearRect` ile başlar: sayaç, tuvalin kaç kez yeniden çizildiğidir.
    await page.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype;
      const clearRect = proto.clearRect;
      (window as unknown as { __draws: number }).__draws = 0;
      proto.clearRect = function (...args: Parameters<typeof clearRect>) {
        (window as unknown as { __draws: number }).__draws += 1;
        return clearRect.apply(this, args);
      };
    });
    const draws = () => page.evaluate(() => (window as unknown as { __draws: number }).__draws);
    await seedProgress(page, { prediction: 'ayni' });
    await page.goto(PAGE);
    await stage(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(levelSlider(page)).toHaveValue('6');
    const box = await handle(page).boundingBox();
    if (!box) throw new Error('tutamaç görünmüyor');
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

    // Sağ ve orta tuş sürüklemez (sağ tuş masaüstünde bağlam menüsünü açar).
    for (const button of ['right', 'middle'] as const) {
      await page.mouse.move(centre.x, centre.y);
      await page.mouse.down({ button });
      await page.mouse.move(centre.x, centre.y + 40, { steps: 4 });
      await page.mouse.up({ button });
      await expect(levelSlider(page)).toHaveValue('6');
    }

    // Bırakma olayı kaybolmuşsa ilk düğmesiz hareket sürüklemeyi bitirir; değer değişmez.
    await handle(page).dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientY: centre.y });
    await expect(handle(page)).toHaveClass(/dragging/);
    await handle(page).dispatchEvent('pointermove', { pointerId: 1, isPrimary: true, buttons: 0, clientY: centre.y + 40 });
    await expect(handle(page)).not.toHaveClass(/dragging/);
    await expect(levelSlider(page)).toHaveValue('6');

    // Yatay hareket sıvı yüksekliğini değiştirmez: tuval yeniden çizilmez.
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    const before = await draws();
    for (let step = 1; step <= 30; step += 1) await page.mouse.move(centre.x + step, centre.y);
    await expect(levelSlider(page)).toHaveValue('6');
    expect(await draws()).toBe(before);
    // Düşey hareket değeri değiştirir ve kareyi yeniden çizer.
    await page.mouse.move(centre.x, centre.y - 40, { steps: 4 });
    await page.mouse.up();
    await expect(levelSlider(page)).not.toHaveValue('6');
    await expect.poll(draws).toBeGreaterThan(before);
  });

  test('benzin seçiliyken sıvının adı çizimdedir ve "az su, büyük kuvvet" görevi benzinle de tamamlanır', async ({ page }) => {
    await recordCanvas(page);
    await seedProgress(page, { prediction: 'ayni', asks: { 'az-su-buyuk-kuvvet': 'yirmi' } });
    await page.goto(PAGE);
    // Kaydedilen kare tuvalden okunur: önce görünüm inmiş olmalı.
    await expect(handle(page)).toBeVisible();
    const drawn = async () => (await recordedFrame(page)).texts.map((item) => item.text);
    await expect.poll(drawn).toContain('Su');

    // Sıvıyı değiştirmeyen hazır ayar "Gelişmiş"i kapalı bırakır.
    await chip(page, 'Depo ve ince boru').click();
    await expect(levelSlider(page)).toHaveValue('12');
    await expect(page.locator('.controls details')).not.toHaveAttribute('open');

    // Hazır ayar sıvıyı benzine çevirir: "Gelişmiş" açılır, çizim ve özet sıvının adını söyler.
    await chip(page, 'Akaryakıt tankı').click();
    await expect(page.locator('.controls details')).toHaveAttribute('open', '');
    await expect(page.locator('.segment.selected')).toHaveText('Benzin');
    await expect.poll(drawn).toContain('Benzin');
    await expect.poll(drawn).not.toContain('Su');

    // F/W ile V sıvıya bağlı değildir: 0,1 m² ve 9,5 m benzinle de hedeftir (V = 2,85 m³, F/W = 6,67).
    await areaSlider(page).fill('0.1');
    await levelSlider(page).fill('9.5');
    await expect(live(page, 'volume')).toHaveText(/^2,85\sm³$/);
    await expect(counter(page)).toHaveText('1 / 3');
    await expect(task(page, 1)).toHaveClass(/done/);
    await expect(summary(page)).toHaveText(/^Benzin, sıvı yüksekliği 9,5\sm/);
  });

  test('üçüncü görev yalnızca oranın "2,00" yazdığı durumda tamamlanır; ileti ekrandaki cıva sütunuyla tutar', async ({ page }) => {
    await page.clock.install();
    await seedProgress(page, { prediction: 'ayni', asks: { 'iki-atmosfer': 'iki-atm-su' } });
    await page.goto(PAGE);
    // 10,4 m: oran 2,01 yazar; görev "2 atm" der, tamamlanmaz.
    await levelSlider(page).fill('10.4');
    await expect(live(page, 'absRatio')).toHaveText('2,01');
    await letTimersRun(page);
    await expect(counter(page)).toHaveText('0 / 3');

    await levelSlider(page).fill('10.3');
    await expect(live(page, 'absRatio')).toHaveText('2,00');
    await expect(counter(page)).toHaveText('1 / 3');
    await expect(live(page, 'mercuryHead')).toHaveText(/^757\smm$/);
    await expect(task(page, 3).locator('.success')).toContainText(/yaklaşık 760\smm cıva/);
  });

  test('üçüncü görevin kısa satırı suyu adıyla anar: benzinle çalışan öğrenci nedenini görür', async ({ page }) => {
    await seedProgress(page, {
      prediction: 'ayni',
      challenges: ['az-su-buyuk-kuvvet', 'yarim-kuvvet'],
      asks: { 'iki-atmosfer': 'iki-atm-su' },
    });
    await page.goto(PAGE);
    await selectFluid(page, 'gasoline');
    await levelSlider(page).fill('10.3');
    await expect(taskLine(page)).toHaveText('Görev 3/3: Su ile, mutlak basınç 2 atm');
    await expect(counter(page)).toHaveText('2 / 3');
  });

  test('"Simülasyonda göster" hazır ayarı yükler ve çizime götürür; görev saydırmaz', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openGate(page);
    await page.locator('[data-application="hidrostatik-test"] button').click();
    await expect(stage(page)).toBeInViewport({ ratio: 1 });
    await expect(bench(page)).toBeFocused();
    await expect(page.locator('.segment.selected')).toHaveText('Benzin');
    // Sıvı "Gelişmiş" altındadır: kart sıvıyı değiştirdiği için bölüm açılır.
    await expect(page.locator('.controls details')).toHaveAttribute('open', '');
    await expect(levelSlider(page)).toHaveValue('8');
    await expect(counter(page)).toHaveText('0 / 3');
  });

  // ------------------------------------------------------------ vurgu, görev satırı, tek ekran

  test('çizimin yanındaki vurgu düğmesi terimi formüldeki adıyla anar; kaldırınca odak tezgâhta kalır', async ({ page }) => {
    await openGate(page);
    const toggles = page.locator('#formul button[data-hl-toggle]');
    await expect(toggles).toHaveCount(2);
    for (const toggle of await toggles.all()) {
      await toggle.click();
      const label = (await toggle.innerText()).trim();
      await expect(unpinChip(page)).toHaveAccessibleName(`Vurgu: ${label} (vurguyu kaldır)`);
    }

    await pinToggle(page, 'static').click();
    await showInSim(page).click();
    await expect(stage(page)).toBeInViewport({ ratio: 1 });
    await expect(unpinChip(page)).toHaveAccessibleName('Vurgu: basınç (vurguyu kaldır)');
    // Okuma tablosunda basınç hücreleri de vurguludur.
    await expect(page.locator('td.cell-static.active')).not.toHaveCount(0);

    await unpinChip(page).click();
    await expect(unpinChip(page)).toHaveCount(0);
    await expect(pinToggle(page, 'static')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('td.active')).toHaveCount(0);
    await expect(bench(page)).toBeFocused();
    await expect(page.locator('.toolbar')).toContainText('tutamacı sürükle');
  });

  for (const wide of [false, true]) {
    test(`telefonda çizim, iki kaydırıcı, vurgu düğmesi ve görev satırı aynı ekrandadır${wide ? ' (geniş metin)' : ''}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await seedProgress(page, { prediction: 'ayni', asks: { 'az-su-buyuk-kuvvet': 'yirmi' } });
      await page.goto(PAGE);
      await expect(page.locator('.gate.answered')).toBeVisible();
      // Öğrenci simülasyona dokunana dek kullanım ipucu durur; sürekli hareket yoktur, duraklatma düğmesi de.
      await expect(taskLine(page)).toHaveCount(0);
      await expect(page.locator('.toolbar')).toContainText('tutamacı sürükle');
      await expect(page.locator('.toolbar button')).toHaveCount(0);
      await expectBenchOnOneScreen(page);

      // Görevin iki büyüklüğü (F/W ve V) çizimde, kısa hedef çizimin hemen altındadır.
      await levelSlider(page).fill('6.1');
      await expect(taskLine(page)).toHaveText('Görev 1/3: F/W ≥ 6, V ≤ 3 m³');
      await expect(taskLine(page)).toHaveRole('button');
      await pinToggle(page, 'elevation').click();
      await showInSim(page).click();
      await expect(unpinChip(page)).toHaveAccessibleName('Vurgu: sıvı sütunu (vurguyu kaldır)');
      if (wide) await applyWideText(page);
      await expectBenchOnOneScreen(page, unpinChip(page));
      await expect(taskLine(page)).toBeInViewport({ ratio: 1 });
      // Görev listesinin kendisi bu sırada ekranın dışındadır.
      await expect(task(page, 1)).not.toBeInViewport();
    });
  }

  // ------------------------------------------------------------ ekran okuyucu özeti

  test('simülasyon özeti sayfa açılışında okunmaz; öğrencinin değişikliğinden sonra okunur', async ({ page }) => {
    await page.clock.install();
    await seedProgress(page, { prediction: 'ayni' });
    await page.goto(PAGE);
    await expect(levelSlider(page)).toBeEnabled();
    await expect(summary(page)).toBeAttached();
    // Özet değerler durulduktan 0,9 s sonra yazılır; açılış durumu için hiç yazılmaz.
    await letTimersRun(page);
    await expect(summary(page)).toHaveText('');

    // Tek kısa cümle: sıvı, h, A₂, F, W ve F/W birer kez; uyarı kutusunun metni tekrarlanmaz.
    await levelSlider(page).fill('7');
    await expect(summary(page)).toHaveText(
      /^Su, sıvı yüksekliği 7,0\sm, üst bölüm kesiti 0,2\sm²: tabandaki kuvvet 137,34\skN, ağırlık 31,39\skN, F\/W 4,38\.$/,
    );
    await expect(page.locator('.alerts .alert')).toContainText('Paradoks.');
  });

  // ------------------------------------------------------------ çizim inemezse

  test('çizim inemezse uyarı çıkar; kaydırıcılar ve metin birbirini tutar', async ({ page }) => {
    await page.route(HIDROSTATIK.viewChunk, (route) => route.abort());
    await page.goto(PAGE);
    await predict(page);
    await expect(page.getByText('Simülasyon yüklenemedi.')).toBeVisible();
    // Gösterinin oynayacağı çizim yok: simülasyon doğrudan gösterinin bittiği duruma geçer.
    await expect(areaSlider(page)).toHaveValue(HIDROSTATIK.demo.value);
    await expect(live(page, 'a2')).toHaveText(/^0,2\sm²$/);
    await levelSlider(page).fill('8');
    await expect(live(page, 'pBottom')).toHaveText(/^78,48\skPa$/);
  });
});

test.describe('animasyonlu', () => {
  test('tahminden sonra çizimi görmeden aşağı inen öğrenci dik çeperli deponun sayılarını okumaz', async ({ page }) => {
    await page.clock.install();
    await markBuildTimeValues(page);
    await page.goto(PAGE);
    // Tahmin düğmeleri ekranın altında, çizim ekranın dışında.
    await option(page, HIDROSTATIK.gate.correct).evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await expect(stage(page)).not.toBeInViewport();
    await predict(page);

    // Kapı açık ama gösteri bekliyor: metin derleme anındaki örnek durumda (gösterinin bittiği durum).
    await page.locator('#ornek-baslik').evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await letTimersRun(page);
    await expectAllLive(page, 'weight', 'DERLEME');
    await expect(page.locator('#ornek [data-live="stepForce"]').first()).toHaveText(/^88,29\skN$/);
    await expect(areaSlider(page)).toHaveValue('2');

    // Çizime dönünce gösteri oynar; metin artık simülasyonu izler.
    await stage(page).scrollIntoViewIfNeeded();
    await demoFinished(page);
    await expectAllLive(page, 'weight', /^29,43\skN$/);
    await areaSlider(page).fill('4');
    await expectAllLive(page, 'weight', /^215,82\skN$/);
  });

  test('gösteri üst bölümü boruya daraltırken kaydırıcının söylenen değeri akmaz; bitince bir kez yazılır', async ({ page }) => {
    await page.goto(PAGE);
    await option(page, HIDROSTATIK.gate.correct).evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await predict(page);
    await areaSlider(page).evaluate((element) => {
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

    await stage(page).scrollIntoViewIfNeeded();
    await demoFinished(page);
    await expect(areaSlider(page)).toHaveValue(HIDROSTATIK.demo.value);

    const seen = () =>
      page.evaluate(() => {
        const state = window as unknown as { __spoken: string[]; __shown: Set<string> };
        return { spoken: state.__spoken.map((text) => text.replace(/\s/g, ' ')), shown: state.__shown.size };
      });
    await expect.poll(async () => (await seen()).spoken).toEqual(['0,2 m²']);
    // Görünen değer animasyonu izler: 2,0 m²'den 0,2 m²'ye ara değerlerden geçer.
    await expect.poll(async () => (await seen()).shown).toBeGreaterThan(10);
    // Görünümün kendi hareketi yoktur: gösteri bitince duraklatılacak bir şey kalmaz. Satırdaki
    // tek düğme, gösterinin sonunda görevlere işaret eden satırdır.
    await expect(canvas(page)).toBeVisible();
    await expect(page.locator('.toolbar .motion-toggle')).toHaveCount(0);
    await expect(page.locator('.toolbar button')).toHaveAccessibleName('3 görev seni bekliyor, görevlere git');
  });
});
