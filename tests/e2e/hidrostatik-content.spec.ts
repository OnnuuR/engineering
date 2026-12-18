import { expect, test, type Locator, type Page } from './support/test';
import { seedStorage } from './support/concepts';
import { openDoors } from './support/doors';
import {
  areaSlider,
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
 * basınç değişmez, tablonun satırları yazılan basamağa kadar toplanır, uyarı anlattığı durumda çıkar.
 * Tarayıcı gerektirmeyenler (hazır ayarların ve kapının sayıları modelin sayılarıdır, quiz ve "Sıra
 * sende" toleransları, tire taraması, kaynakların dil etiketi) tests/build/ içinde sınanır.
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
  // Bütün (sıvı, yükseklik) durumlarının toplamını hydrostatic-sim.test.ts modelin yazdığı sayılarla
  // sınar; burada tablonun aynı sayıları yazdığı her sıvıda bir yükseklikte görülür.
  for (const fluid of ['water', 'gasoline'] as const) {
    await selectFluid(page, fluid);
    const h = '6.7';
    await levelSlider(page).fill(h);
    await expect(readoutCells(page, 'Taban').nth(0)).toHaveText(new RegExp(`^${Number(h).toFixed(1).replace('.', ',')}\\sm$`));
    for (const row of ['Gövde tavanı hizası', 'Taban']) {
      const cells = readoutCells(page, row);
      const gauge = await numberIn(cells.nth(1));
      const absolute = await numberIn(cells.nth(2));
      expect(roundTo1(gauge + SURFACE_KPA), `${fluid}, h = ${h} m, ${row}: ${gauge} + ${SURFACE_KPA}`).toBe(absolute);
    }
  }
});

test('gösteri sonunda tavanın karşıladığı kuvvet 88,29 kN yazar; çözümlü örnek aynı sayıları verir', async ({
  page,
}) => {
  await openGateAfterDemo(page);
  await expect(readoutCells(page, 'Tavanın karşıladığı')).toHaveText(/^88,29\skN$/);
  await expect(readoutCells(page, 'F/W')).toHaveText('4,00');
  await expect(readoutCells(page, 'Kütle m')).toHaveText(/^3\ston$/);

  // Çözümlü örneğin son adımı aynı ağırlığı, oranı ve farkı yazar.
  await openDoors(page);
  const last = page.locator('#ornek .worked > li').nth(2);
  await expect(last).toContainText('Ağırlık ve F/W');
  await expect(last.locator('[data-live="weight"]')).toHaveText(/^29,43\skN$/);
  await expect(last.locator('[data-live="forceRatio"]')).toHaveText('4,00');
  await expect(last.locator('[data-live="stepForce"]')).toHaveText(/^88,29\skN$/);

  // Kapının açıklamasındaki ve sorusundaki sabit sayıların modelin bu durumdaki sayıları olması
  // tests/build/content.test.ts içinde sınanır.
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
  // Hazır ayarın açıklaması düğmeye bağlıdır ve tablonun o ayardaki sayılarını yazar: "22 ton suyun
  // 215,82 kN'luk ağırlığının yalnızca 117,72 kN'u tabana biner." Bütün hazır ayarların sayıları
  // tests/build/content.test.ts içinde modele karşı sınanır; bağın kendisi yalnızca tarayıcıda vardır.
  const reservoir = await text(page.locator(`[id="${await chip(page, 'Geniş hazne').getAttribute('aria-describedby')}"]`));
  await expect(readoutCells(page, 'Kütle m')).toHaveText(/^22\ston$/);
  for (const row of ['Kütle m', 'Ağırlık W (terazi)', 'Tabandaki kuvvet F']) {
    expect(reservoir, row).toContain(await text(readoutCells(page, row)));
  }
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

test('metnin andığı kontroller ve çizim öğeleri söylenen yerdedir', async ({ page }) => {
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


  // Açıklama, çizimdeki renkleri adlarıyla anar.
  await expect(page.locator('.legend').getByRole('listitem')).toHaveText([
    'mavi: basınç (koyu: yüksek, açık: düşük)',
    'yeşil: derinlik h ve taban üstündeki kesikli sütun',
    'F: sıvının tabana uyguladığı kuvvet',
    'W: sıvının ağırlığı (terazinin gösterdiği)',
    'taralı: tavanın ya da basamağın karşıladığı fark',
  ]);
});

test('görev sorusunun ve quizin cevabını sayfanın başka bir yeri vermez', async ({ page }) => {
  await page.goto(PAGE);
  await openDoors(page);
  /** Kök metni, verilen bölümler çıkarılmış ve boşlukları tek tipe indirilmiş olarak. */
  const textWithout = (...selectors: string[]) =>
    page.locator('[data-concept-root]').evaluate((root, removed) => {
      const copy = root.cloneNode(true) as HTMLElement;
      for (const node of copy.querySelectorAll(removed.join(', '))) node.remove();
      return (copy.textContent ?? '').replace(/\s+/g, ' ');
    }, selectors);

  // İlk görevin sorusu: boruya eklenen 1 m su tabandaki kuvveti ne kadar artırır? Cevabı
  // (19,62 kN, yaklaşık 20 kN) yalnızca görevin açıklamasında geçer.
  const outsideTasks = await textWithout('.challenges');
  expect(outsideTasks).not.toMatch(/19,62 kN|\b20 kN\b/);


  // Kalan yanılgı kartı `gauge-reads-absolute` kendi derinlik çiftiyle (3 m ve 9 m) anlatılır:
  // 130,76 ve 189,62 kPa, oran 1,45. Hiçbir görev ya da quiz sorusu bu derinlikleri ya da
  // sayıları kullanmaz; yoksa kart o sorunun cevabını önceden verirdi.
  const card = page.locator('#yanilgilar .misconception', { hasText: 'Gösterge basıncı ile mutlak basınç aynıdır' });
  await expect(card).toContainText(/3\sm'de mutlak basınç 130,76\skPa, 9\sm'de 189,62\skPa/);
  await expect(card).toContainText(/oran 3\sdeğil 1,45/);
  // Görev soruları tahmin kapısı açılınca görünür; kapıyı açıp sayfayı yeniden yükle.
  await seedStorage(page, JSON.stringify({ [PAGE_ID]: { prediction: 'ayni', challenges: [], asks: {} } }));
  await page.reload();
  await expect(page.locator('.challenges .ask')).toHaveCount(1);
  for (const area of ['.challenges', '.quiz']) {
    const text = (await page.locator(area).first().textContent())?.replace(/\s+/g, ' ') ?? '';
    expect(text, `${area}: kartın sayıları`).not.toMatch(/130,76|189,62|1,45/);
    expect(text, `${area}: kartın derinlikleri`).not.toMatch(/(?<![\d,])[39]\sm(?![²³\p{L}\d])/u);
  }

  // Litre ve katsayı sözcükleri sayısından satır sonunda ayrılmaz. Kapı açıktır: görevin tahmin
  // sorusu da sayfadadır ("100 litre", "6 katı"). Kartlar ve türetim layout-robustness'in
  // "elle yazılmış değer ile birimi" testinde de taranır; görev sorusu yalnızca burada.
  await openDoors(page);
  const authored = await page.locator('[data-concept-root]').evaluate((root) => {
    const copy = root.cloneNode(true) as HTMLElement;
    for (const computed of copy.querySelectorAll('.live, .readout, .katex')) computed.remove();
    return copy.textContent ?? '';
  });
  expect(authored).toMatch(/100\u202flitre/);
  expect(authored).toMatch(/6\u00a0katı/);
  expect(authored).not.toMatch(/\d (?:litre|katı(?:na|yla|ndan|dır)?)(?!\p{L})/u);
});

// 360 px, 320 ile 1280'in arasındadır: formüller iki uçta sınanır.
for (const width of [320, 1280]) {
  test(`${width} px: türetimin ve çözümlü örneğin formülleri kutularına sığar`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(PAGE);
    await openDoors(page);
    for (const step of await page.locator('#turetim details').all()) await step.evaluate((node) => ((node as HTMLDetailsElement).open = true));
    const formulas = await page.locator('#turetim .katex-display, #ornek .katex-display').evaluateAll((nodes) =>
      nodes
        .filter((node) => node.checkVisibility())
        .map((node) => ({ text: node.querySelector('.katex-mathml annotation')?.textContent ?? '', box: node.clientWidth, content: node.scrollWidth })),
    );
    // Her formül bir kez görünür: dar yazımı olanlar telefonda iki satır, geniş ekranda tek satırdır.
    expect(formulas).toHaveLength(5);
    for (const formula of formulas) expect(formula.content, formula.text).toBeLessThanOrEqual(formula.box);
    const twoLine = formulas.filter((formula) => formula.text.includes('aligned'));
    expect(twoLine).toHaveLength(width < 1000 ? 1 : 0);
  });
}
