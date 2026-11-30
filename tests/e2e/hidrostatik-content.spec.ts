import { expect, test, type Locator, type Page } from './support/test';
import { recordCanvas, recordedFrame } from './support/canvas';
import { cardKeysOf, live, seedStorage } from './support/concepts';
import {
  areaSlider,
  finishQuiz,
  levelSlider,
  openGateAfterDemo,
  PAGE,
  PAGE_ID,
  readoutCells,
  selectFluid,
} from './support/hydrostatic';

/**
 * Hidrostatik Basınç sayfasının kendi iddiaları. Metin elle yazılır ve şema yalnızca biçimini
 * denetler; burada sınanan, metnin söylediğinin sayfada gerçekten öyle olmasıdır: kap değişince
 * basınç değişmez, tablonun satırları yazılan basamağa kadar toplanır, metindeki sabit sayılar
 * simülasyonun o durumda gösterdiği sayılardır, uyarı anlattığı durumda çıkar.
 */

/** Serbest yüzeydeki mutlak basınç, tablonun yazdığı basamaklarla [kPa]. */
const SURFACE_KPA = 101.325;

const alerts = (page: Page) => page.locator('.alerts');
const chip = (page: Page, name: string) => page.locator('.presets').getByRole('button', { name, exact: true });
const text = async (locator: Locator): Promise<string> => ((await locator.textContent()) ?? '').replace(/\s+/g, ' ').trim();

/** "58,86 kPa" -> 58.86 */
async function numberIn(cell: Locator): Promise<number> {
  const content = await text(cell);
  const value = Number(content.replace('−', '-').replace(/[^\d,-]/g, '').replace(',', '.'));
  if (!Number.isFinite(value)) throw new Error(`sayı okunamadı: "${content}"`);
  return value;
}

/** Okulda öğretilen yuvarlama, tam sayı aritmetiğiyle: yarım yukarı. */
const roundTo1 = (value: number): number => Math.round(Math.round(value * 1000) / 100) / 10;

test.beforeEach(async ({ page }) => {
  // Gösteri animasyonu beklenmesin: değer doğrudan hedefe atlar.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('üst bölümün kesiti değişirken taban basıncı ve tabandaki kuvvet değişmez; ağırlık değişir', async ({ page }) => {
  await openGateAfterDemo(page);
  const pressure = readoutCells(page, 'Taban').nth(1);
  const force = readoutCells(page, 'Tabandaki kuvvet F');
  const weight = readoutCells(page, 'Ağırlık W (terazi)');

  const weights: string[] = [];
  for (const a2 of ['0.1', '1', '2', '3.3', '4.5']) {
    await areaSlider(page).fill(a2);
    await expect(areaSlider(page)).toHaveAttribute('aria-valuetext', new RegExp(`^${a2.replace('.', ',')}(,0)?\\sm²$`));
    // Metnin ilk paragrafı: "mavi üçgen ise yerinden kıpırdamaz".
    await expect(pressure).toHaveText(/^58,86\skPa$/);
    await expect(force).toHaveText(/^117,72\skN$/);
    weights.push(await text(weight));
  }
  // En ince borudan en geniş hazneye ağırlık yaklaşık 10 katına çıkar.
  expect(weights).toEqual(['24,53 kN', '68,67 kN', '117,72 kN', '181,49 kN', '240,35 kN']);
});

test('okuma tablosunda gösterge basıncı ile yüzeydeki 101,325 kPa, yazılan mutlak basınca toplanır', async ({ page }) => {
  await openGateAfterDemo(page);
  const surface = readoutCells(page, 'Serbest yüzey');
  await expect(surface.nth(0)).toHaveText(/^0\sm$/);
  await expect(surface.nth(1)).toHaveText(/^0\skPa$/);
  await expect(surface.nth(2)).toHaveText(/^101,325\skPa$/);
  expect(await numberIn(surface.nth(2))).toBe(SURFACE_KPA);

  // "101,3" yazılsaydı 6,7 m'de satırlar tutmazdı: 65,73 + 101,3 = 167,03, tabloda ise 167,1.
  for (const fluid of ['water', 'gasoline'] as const) {
    await selectFluid(page, fluid);
    for (const h of ['1', '1.3', '1.5', '3.7', '6', '6.7', '8.2', '10.3', '11.9', '12']) {
      await levelSlider(page).fill(h);
      await expect(readoutCells(page, 'Taban').nth(0)).toHaveText(new RegExp(`^${Number(h).toFixed(1).replace('.', ',')}\\sm$`));
      for (const row of ['Gövde tavanı hizası', 'Taban']) {
        const cells = readoutCells(page, row);
        const gauge = await numberIn(cells.nth(1));
        const absolute = await numberIn(cells.nth(2));
        expect(roundTo1(gauge + SURFACE_KPA), `${fluid}, h = ${h} m, ${row}: ${gauge} + ${SURFACE_KPA}`).toBe(absolute);
      }
    }
  }
});

test('gösteri sonunda tavanın karşıladığı kuvvet 88,29 kN yazar; çözümlü örnek ve kapının açıklaması aynı sayıları verir', async ({
  page,
}) => {
  await openGateAfterDemo(page);
  await expect(readoutCells(page, 'Tavanın karşıladığı')).toHaveText(/^88,29\skN$/);
  await expect(readoutCells(page, 'F/W')).toHaveText('4,00');
  await expect(readoutCells(page, 'Kütle m')).toHaveText(/^3\ston$/);

  // Çözümlü örneğin "Fark nerede?" adımı aynı kuvveti çeperden hesaplar: 49,05 kPa × 1,8 m².
  const fifth = page.locator('#ornek .worked > li').nth(4);
  await expect(fifth).toContainText('Fark nerede?');
  await expect(fifth.locator('[data-live="pStep"]')).toHaveText(/^49,05\skPa$/);
  await expect(fifth.locator('[data-live="stepArea"]').first()).toHaveText(/^1,8\sm²$/);
  await expect(fifth.locator('[data-live="stepForce"]')).toHaveText(/^88,29\skN$/);

  // Kapının açıklamasındaki sabit sayılar, simülasyonun bu durumda gösterdikleridir.
  const feedback = await text(page.locator('.gate .feedback'));
  for (const cell of [readoutCells(page, 'Taban').nth(1), readoutCells(page, 'Tabandaki kuvvet F'), readoutCells(page, 'Tavanın karşıladığı')]) {
    expect(feedback).toContain(await text(cell));
  }
  // Kapının sorusu ağırlığı yuvarlak verir: "yaklaşık 29 kN" ve "yaklaşık 118 kN".
  expect(Math.round(await numberIn(readoutCells(page, 'Ağırlık W (terazi)')))).toBe(29);
  expect(Math.round(await numberIn(readoutCells(page, 'Tabandaki kuvvet F')))).toBe(118);
});

test('iki uyarı da anlattığı durumda çıkar; fark yazılan oranda görünmüyorsa uyarı da çeper adı da yoktur', async ({ page }) => {
  await openGateAfterDemo(page);
  // Dar üst bölüm: kuvvet ağırlıktan büyük, farkı tavan karşılar.
  await expect(alerts(page).locator('.alert')).toHaveText(
    /^Paradoks\. Sıvı tabanı 117,72\skN ile itiyor, ağırlığı ise 29,43\skN\. Aradaki 88,29\skN gövdenin tavanındadır: .* Terazi yine 29,43\skN gösterir\.$/,
  );

  // Geniş hazne: ağırlığın bir kısmını basamak taşır; taban ile basamak birlikte ağırlığı verir.
  await chip(page, 'Geniş hazne').click();
  await expect(alerts(page).locator('.alert')).toHaveText(
    /^Basamak taşıyor\. Sıvının ağırlığı 215,82\skN, tabandaki kuvvet 117,72\skN\. Aradaki 98,10\skN geniş bölümün tabanına, basamağa biner\. Terazi yine 215,82\skN gösterir: /,
  );
  await expect(readoutCells(page, 'Basamağın taşıdığı')).toHaveText(/^98,10\skN$/);
  // 117,72 + 98,10 = 215,82: tabandaki kuvvet ile basamağın payı ağırlığı verir.
  expect(Math.round((await numberIn(readoutCells(page, 'Ağırlık W (terazi)'))) * 100)).toBe(11772 + 9810);

  // Dik çeperli depo: fark yoktur.
  await chip(page, 'Dik çeperli depo').click();
  await expect(alerts(page)).toHaveCount(0);
  await expect(readoutCells(page, 'Fark')).toHaveText(/^0,00\skN$/);

  // 1,1 m ve 1,9 m²: F ile W eşit değildir (fark 0,10 kN) ama oran "1,00" yazılır; sayfa çelişmez.
  await areaSlider(page).fill('1.9');
  await levelSlider(page).fill('1.1');
  await expect(readoutCells(page, 'F/W')).toHaveText('1,00');
  await expect(readoutCells(page, 'Fark')).toHaveText(/^0,10\skN$/);
  await expect(alerts(page)).toHaveCount(0);
});

test('hazır ayarların ve uygulama kartlarının andığı sayılar simülasyonun gösterdikleridir', async ({ page }) => {
  await openGateAfterDemo(page);
  const describedBy = async (name: string) =>
    text(page.locator(`[id="${await chip(page, name).getAttribute('aria-describedby')}"]`));

  // "4,2 ton su tabanı 235,44 kN ile iter."
  await chip(page, 'Depo ve ince boru').click();
  const pipe = await describedBy('Depo ve ince boru');
  await expect(readoutCells(page, 'Kütle m')).toHaveText(/^4,2\ston$/);
  expect(pipe).toContain(await text(readoutCells(page, 'Kütle m')));
  expect(pipe).toContain(await text(readoutCells(page, 'Tabandaki kuvvet F')));

  // "22 ton suyun 215,82 kN'luk ağırlığının yalnızca 117,72 kN'u tabana biner."
  await chip(page, 'Geniş hazne').click();
  const reservoir = await describedBy('Geniş hazne');
  await expect(readoutCells(page, 'Kütle m')).toHaveText(/^22\ston$/);
  for (const row of ['Kütle m', 'Ağırlık W (terazi)', 'Tabandaki kuvvet F']) {
    expect(reservoir, row).toContain(await text(readoutCells(page, row)));
  }

  // "8 m benzinin taban basıncı 6 m suyunkiyle aynıdır: 58,86 kPa (gösterge)."
  await chip(page, 'Akaryakıt tankı').click();
  await expect(page.locator('.segment.selected')).toHaveText('Benzin');
  await expect(readoutCells(page, 'Taban').nth(0)).toHaveText(/^8,0\sm$/);
  await expect(readoutCells(page, 'Taban').nth(1)).toHaveText(/^58,86\skPa$/);
  await expect(page.locator('[data-application="hidrostatik-test"]')).toContainText(/8\sm benzinin taban basıncı 6\sm suyunkiyle aynıdır: 58,86\skPa/);
  // "Aynı yükseklikteki su üçte bir daha fazla basınç yapar": 78,48 / 58,86 = 4/3.
  await selectFluid(page, 'water');
  await expect(readoutCells(page, 'Taban').nth(1)).toHaveText(/^78,48\skPa$/);
});

test('metnin andığı kontroller ve çizim öğeleri söylenen yerdedir', async ({ page }) => {
  await recordCanvas(page);
  await openGateAfterDemo(page);

  // Sıvı seçimi kapalı duran "Gelişmiş" bölümündedir; görevin iletisi yerini söyler.
  const gasoline = page.locator('label.segment', { hasText: 'Benzin' });
  await expect(gasoline).toBeHidden();
  await page.locator('.controls details summary').click();
  await expect(gasoline).toBeVisible();
  const fluidHint = page.locator('.controls details .hint');
  await expect(fluidHint).toHaveText(/su 1000, benzin 750\skg\/m³/);
  // İpucu içerik şemasından geçmez; değer ile birim yine satır sonunda ayrılmaz. (`toHaveText`
  // boşlukları tek tipe indirir; bağlayan karakter ham metinden okunur.)
  expect(await fluidHint.textContent()).toContain('750\u202fkg/m³');

  // İkinci görevin ipucu, en geniş üst bölümün yetmediği sıvı yüksekliğini doğru söyler: 4,6 m'de
  // oran 0,51 yazar, 4,7 m'de 0,50 (bkz. birim testi).
  const halfTask = page.locator('.challenges ol > li').nth(1);
  await halfTask.getByRole('button', { name: '0,50 olarak kalırdı' }).click();
  await halfTask.getByRole('button', { name: 'İpucu' }).click();
  await expect(halfTask.locator('.hint')).toContainText(/Sıvı yüksekliği 4,7\sm'nin altındaysa/);

  // Üçüncü görevin ipucu çizimdeki "1 atm" çizgisini gösterir.
  expect((await recordedFrame(page)).texts.map((item) => item.text)).toContain('1 atm');
  // 10,3 m su: mutlak basınç 2 atm, cıva sütunu yaklaşık 760 mm (model 757 mm verir).
  await levelSlider(page).fill('10.3');
  await expect(live(page, 'mercuryHead')).toHaveText(/^757\smm$/);
  await expect(live(page, 'absRatio')).toHaveText('2,00');
  await expect(live(page, 'waterHead')).toHaveText(/^10,30\sm$/);
  // "Üst bölümü daralt ya da genişlet: sonuç değişmez."
  await areaSlider(page).fill('4.5');
  await expect(live(page, 'absRatio')).toHaveText('2,00');

  // Açıklama, çizimdeki renkleri adlarıyla anar.
  await expect(page.locator('.legend').getByRole('listitem')).toHaveText([
    'mavi: basınç (koyu: yüksek, açık: düşük)',
    'yeşil: derinlik h ve taban üstündeki kesikli sütun',
    'F: sıvının tabana uyguladığı kuvvet',
    'W: sıvının ağırlığı (terazinin gösterdiği)',
    'taralı: tavanın ya da basamağın karşıladığı fark',
  ]);
});

test('"Sıra sende": cevaplar modelden gelir; g = 10 ile bulunan sonuç kabul edilir, kuvvet yerine ağırlık edilmez', async ({
  page,
}) => {
  await page.goto(PAGE);
  const faded = page.locator('.faded');
  const inputs = faded.locator('input');
  await faded.scrollIntoViewIfNeeded();
  await expect(inputs.first()).toBeEnabled();

  // 750 × 9,81 × 10 = 73,575 kPa; g = 10 ile 75 kPa (%1,9 fazla) kabul edilir.
  await inputs.nth(0).fill('75');
  await inputs.nth(0).press('Enter');
  await expect(faded.locator('ol > li').nth(0)).toContainText(/Doğru\. 73,58\skPa\./);

  // Kuvvet yerine benzinin ağırlığını (27,96 kN) yazan öğrenci geçmez.
  await inputs.nth(1).fill('27,96');
  await inputs.nth(1).press('Enter');
  await expect(faded.getByText('Tutmadı.')).toBeVisible();
  await inputs.nth(1).fill('147,15');
  await inputs.nth(1).press('Enter');
  await expect(faded.locator('ol > li').nth(1)).toContainText(/Doğru\. 147,15\skN\./);

  await inputs.nth(2).fill('27.9');
  await inputs.nth(2).press('Enter');
  await expect(faded.locator('ol > li').nth(2)).toContainText(/Doğru\. 27,96\skN\./);
  await expect(faded.locator('header .tag')).toHaveText('3 / 3');
});

test('quizin sabit maddeleri: ağırlık ve alansız basınç kabul edilmez; 4 atm ve 3,9 atm edilir; q6 her yanlışın sonucunu söyler', async ({ page }) => {
  await page.goto(PAGE);
  const quiz = page.locator('.quiz');
  await quiz.scrollIntoViewIfNeeded();
  const item = (no: number) => quiz.locator('.items > li').nth(no - 1);

  // q2: F = 1000 × 9,81 × 8 × 2 = 156,96 kN. 5,5 ton suyun ağırlığı (53,96 kN) cevap değildir.
  await expect(item(2).locator('.prompt')).toContainText(/içinde 5,5\ston su var/);
  await item(2).getByRole('textbox').fill('53,96');
  await item(2).getByRole('textbox').press('Enter');
  await expect(item(2).locator('.feedback')).toContainText(/Yanlış\. Doğru cevap: 156,96\skN\./);

  // q6: dört seçenek aynı yapıdadır; doğru olan tek "çıplak" sayı olarak göze batmaz.
  await expect(item(6).getByRole('button')).toHaveText([/^0\skPa\s*$/, /^19,62\skPa'dan az\s*$/, /^19,62\skPa\s*$/, /^19,62\skPa'dan çok\s*$/]);
  // Açıklama her yanlış inanca kendi sonucunu verir: su rafa hiç basmasaydı 0, basınç en çok aşağı
  // etkiseydi daha az, raf suyu sıkıştırsaydı daha çok.
  await item(6).getByRole('button').first().click();
  const explanation = item(6).locator('.feedback');
  await expect(explanation).toContainText(/hiç basmasaydı ikinci gösterge 0\skPa\sgösterirdi;/);
  await expect(explanation).toContainText(/aşağı doğru etkiseydi 19,62\skPa'dan az;/);
  await expect(explanation).toContainText(/sıkıştırsaydı\s19,62\skPa'dan çok\./);

  // q4: (101,325 + 3 × 98,1) / 101,325 = 3,9 atm; "yaklaşık 4" de kabul edilir.
  await item(4).getByRole('textbox').fill('4');
  await item(4).getByRole('textbox').press('Enter');
  await expect(item(4).locator('.feedback')).toContainText('Doğru.');
});

test('tahmin sorusunun ve quizin cevabını sayfanın başka bir yeri vermez', async ({ page }) => {
  await page.goto(PAGE);
  /** Kök metni, verilen bölümler çıkarılmış ve boşlukları tek tipe indirilmiş olarak. */
  const textWithout = (...selectors: string[]) =>
    page.locator('[data-concept-root]').evaluate((root, removed) => {
      const copy = root.cloneNode(true) as HTMLElement;
      for (const node of copy.querySelectorAll(removed.join(', '))) node.remove();
      return (copy.textContent ?? '').replace(/\s+/g, ' ');
    }, selectors);

  // Üçüncü görevin sorusu: 10,3 m'de 2 atm ise 3 atm kaç metrededir? Cevap (yaklaşık 21 m) ve
  // seçeneklerin derinlikleri başka yerde geçmez; "3 atm" de geçmez.
  const outsideTasks = await textWithout('.challenges');
  expect(outsideTasks).not.toMatch(/\b(?:15|15,5|20|20,7|21|31) m\b/);
  expect(outsideTasks).not.toMatch(/\b3 atm\b/);
  // Gösterge basıncı yanılgısının kartı görevle aynı derinlikleri kullanmaz.
  const gaugeCard = page.locator('#yanilgilar article', { hasText: 'Gösterge basıncı ile mutlak basınç aynıdır' });
  await expect(gaugeCard).toContainText(/3\sm'dekinin 3\skatıdır/);
  expect(await gaugeCard.textContent()).not.toMatch(/\b10(?:,3)?\sm\b/);

  // q2: 156,96 kN ("157" diye de yazılır). Uygulama kartı başka bir sayı verir.
  const outsideQuiz = await textWithout('.quiz');
  expect(outsideQuiz).not.toMatch(/156,96|\b157 kN/);
  await expect(page.locator('[data-application="ince-boru"]')).toContainText(/3\sm × 3\sm tavanda bu yaklaşık 353\skN/);
});

for (const width of [320, 360, 1280]) {
  test(`${width} px: türetimin ve çözümlü örneğin formülleri kutularına sığar`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(PAGE);
    for (const step of await page.locator('#turetim details').all()) await step.evaluate((node) => ((node as HTMLDetailsElement).open = true));
    const formulas = await page.locator('#turetim .katex-display, #ornek .katex-display').evaluateAll((nodes) =>
      nodes
        .filter((node) => node.checkVisibility())
        .map((node) => ({ text: node.querySelector('.katex-mathml annotation')?.textContent ?? '', box: node.clientWidth, content: node.scrollWidth })),
    );
    // Her formül bir kez görünür: dar yazımı olanlar telefonda iki satır, geniş ekranda tek satırdır.
    expect(formulas).toHaveLength(9);
    for (const formula of formulas) expect(formula.content, formula.text).toBeLessThanOrEqual(formula.box);
    const twoLine = formulas.filter((formula) => formula.text.includes('aligned'));
    expect(twoLine).toHaveLength(width < 1000 ? 3 : 0);
  });
}

test('İngilizce kaynak adları dil etiketi taşır; Türkçe kaynak taşımaz', async ({ page }) => {
  await page.goto(PAGE);
  const sources = page.locator('article > footer ul li');
  await expect(sources).toHaveCount(5);
  await expect(sources.locator('[lang="en"]')).toHaveText([
    /^White, F\. M\. Fluid Mechanics\./,
    /^Munson, B\. R\./,
    /^Loverude, M\. E\./,
    /^Besson, U\./,
  ]);
  await expect(sources.first()).toContainText('Çengel, Y. A., Cimbala, J. M. Akışkanlar Mekaniği');
  await expect(sources.first().locator('[lang]')).toHaveCount(0);
  // Yanılgı kartlarındaki İngilizce kaynak da etiketlidir.
  await expect(page.locator('#yanilgilar .misconception [lang="en"]')).toHaveText(/^White, F\. M\./);
});

test('litre ve katsayı sözcükleri sayısından satır sonunda ayrılmaz', async ({ page }) => {
  // Kapı açık gelir: üç görevin tahmin sorusu da sayfadadır ("100 litre", "6 katı").
  await seedStorage(page, JSON.stringify({ [PAGE_ID]: { prediction: 'ayni', challenges: [], asks: {} } }));
  await page.goto(PAGE);
  await expect(page.locator('.challenges .ask')).toHaveCount(3);
  const authored = await page.locator('[data-concept-root]').evaluate((root) => {
    const copy = root.cloneNode(true) as HTMLElement;
    for (const computed of copy.querySelectorAll('.live, .readout, .katex')) computed.remove();
    return copy.textContent ?? '';
  });
  expect(authored).toMatch(/100\u202flitre/);
  expect(authored).toMatch(/6\u00a0katı/);
  expect(authored).not.toMatch(/\d (?:litre|katı(?:na|yla|ndan|dır)?)(?!\p{L})/u);
});

test('sayfanın elle yazılmış metinlerinde uzun tire ve kısa tire yoktur', async ({ page }) => {
  // Bütün görevler tamamlanmış gelir: tamamlanma iletileri ve tahmin açıklamaları da sayfadadır.
  await seedStorage(
    page,
    JSON.stringify({
      [PAGE_ID]: {
        prediction: 'agirlik',
        challenges: ['az-su-buyuk-kuvvet', 'yarim-kuvvet', 'iki-atmosfer'],
        asks: { 'az-su-buyuk-kuvvet': 'agirlik', 'yarim-kuvvet': 'duser', 'iki-atmosfer': 'orantili' },
      },
    }),
  );
  await page.goto(PAGE);
  await expect(page.locator('.challenges .success')).toHaveCount(3);
  await finishQuiz(page);

  /**
   * Tireli metin parçaları. Hesaplanan değerler taranmaz: canlı değerler ve okuma tablosu, var
   * olmayan bir değer için biçimlendiricinin "—" işaretini yazar; formüller de KaTeX'in çıktısıdır.
   */
  const dashes = () =>
    page.locator('[data-concept-root]').evaluate((root) => {
      const copy = root.cloneNode(true) as HTMLElement;
      for (const computed of copy.querySelectorAll('.live, .readout, .katex')) computed.remove();
      return (copy.textContent ?? '').match(/[^.!?]*[–—][^.!?]*/g) ?? [];
    });

  await expect(page.locator('.alerts .alert')).toContainText('Paradoks.');
  expect(await dashes()).toEqual([]);
  await areaSlider(page).fill('4.5');
  await expect(page.locator('.alerts .alert')).toContainText('Basamak taşıyor.');
  expect(await dashes()).toEqual([]);

  // Tekrar kartları sayfada değil, kart dosyasındadır.
  const cards = (await (await page.request.get('/veri/kartlar.json')).json()) as Record<string, unknown>;
  const own = await cardKeysOf(page, PAGE_ID);
  expect(own.length).toBeGreaterThan(0);
  for (const key of own) expect(JSON.stringify(cards[key]), key).not.toMatch(/[–—]/);
});
