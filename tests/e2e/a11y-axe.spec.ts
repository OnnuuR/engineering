import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { recordCanvas } from './support/canvas';
import { expect, MOBIL, test, type Page } from './support/test';
import {
  answerCase,
  FIXTURES,
  finishCases,
  PAGES as CONCEPT_PAGES,
  predictOn,
  slider,
  submit,
  TEMPLATE_FIXTURE,
  type PageFixture,
} from './support/concepts';
import { DOOR, openDoors } from './support/doors';
import { ISI_DEGISTIRICI } from './support/pages/isi-degistiriciler-lmtd-ve-ntu';
import { lostSpaces } from './support/spaces';
import { written, wrongSymbols } from './support/symbols';

/**
 * Erişilebilirlik taraması (axe-core): adlar, roller, iç içe etkileşimli öğeler, etiketler,
 * ARIA kullanımı ve hesaplanabilen kontrast. Elle yazılmış testler tek tek davranışları
 * sınar; bu dosya, öğrencinin ulaşabildiği durumların her birinde motorun bütün kurallarını
 * koşturur. Kural kapatılmaz: gerçek bir ihlal kodda düzeltilir.
 *
 * Durumlara olabildiğince içerik metnine değil yapıya bakan seçicilerle ulaşılır ve her durumun
 * gerçekten oluştuğu taramadan önce doğrulanır; yoksa metni değişen bir sayfada tarama sessizce
 * yanlış durumu ölçerdi.
 */
const REVIEW = '/tekrar/';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const DAY = 24 * 60 * 60 * 1000;

/**
 * Derlenen sayfalar, adresleriyle. Liste elle tutulmaz: `dist/` altından okunur ki yeni
 * eklenen bir sayfa taramanın dışında kalmasın.
 */
function builtPages(): { path: string; interactive: boolean }[] {
  const dist = fileURLToPath(new URL('../../dist', import.meta.url));
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter(
    (file) => path.basename(file) === 'index.html',
  );
  return files
    .map((file) => ({
      path: `/${path.dirname(file).split(path.sep).join('/')}/`.replace('/./', '/'),
      // Adası olan sayfanın görünümü etkileşimle değişir; açılış hali tek başına yetmez.
      interactive: readFileSync(path.join(dist, file), 'utf8').includes('<astro-island'),
    }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

const PAGES = builtPages();
/** Durumları aşağıda tek tek taranan etkileşimli sayfalar. */
const SCANNED_BY_STATE = [...CONCEPT_PAGES.map((concept) => concept.url), REVIEW];

/** Laboratuvar çizildi: simülasyonun tuvali ya da simülasyonsuz sayfada alıştırmanın örneği. */
const DRAWN = '.lab :is(canvas, [data-sim-stage] svg, [data-case])';
const quizItems = (page: Page) => page.locator('.quiz .items > li');
const fadedFields = (page: Page) => page.locator('.faded ol > li');

/**
 * İhlaller, kural adı ve düğümleriyle; boş dizi sayfanın temiz olduğunu gösterir. Son iki kural axe'ın değildir: o, adları
 * kendisi hesaplar ve tarayıcının ağacına girmeyen boşluğu göremez; "alt çizgi" diye okunan ya da bitişik kalan simgeyi de
 * bilmez. Laboratuvar, quiz ve tekrar kartı yalnızca istemcide çizilir: oradaki simgeleri derleme testleri görmez.
 */
async function violations(page: Page): Promise<string[]> {
  await page.addStyleTag({
    content: `
      /* Gövdenin arka planı renk geçişlidir; axe geçişin üstündeki metnin kontrastını hesaplayamaz
         ve "karar verilemedi" der. Geçişin taban rengiyle kontrast ölçülebilir olur. */
      body { background: var(--bg) !important; }
      /* Az önceki tıklamanın renk geçişi sürerken ölçülen kontrast ara bir renge aittir. */
      *, *::before, *::after { transition: none !important; }
    `,
  });
  // Simgeler axe'tan önce okunur: axe yazıyı kendi tuvaline çizerek ölçer ve çizimin kayıttaki karesini siler.
  const symbols = await wrongSymbols(page);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  // "incomplete" (karar verilemeyen) düğümler sayılmaz: yapışkan çubuğun altında kalan ya da
  // KaTeX'in üst üste bindirdiği parçalar motorun ölçemediği, ama ihlal de olmayan yerlerdir.
  return [
    ...results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`),
    ...(await lostSpaces(page)).map((text) => `ekran okuyucuya ulaşmayan boşluk: ${text}`),
    ...symbols,
  ];
}

/**
 * Kavram sayfasının bütün adaları canlanana dek bekler ve Derinleş kapılarını açar: kapalı
 * kapının içeriğini axe taramaz. "Sıra sende" tarayıcı boşta kalınca canlanır; alanları açılana
 * dek beklenmezse kapalı mı açık mı tarandıkları zamanlamaya kalırdı.
 */
async function conceptReady(page: Page): Promise<void> {
  await expect(page.locator(DRAWN)).toBeAttached();
  await expect(page.locator('.quiz')).toBeVisible();
  await openDoors(page);
  await page.locator('.faded').scrollIntoViewIfNeeded();
  await expect(page.locator('.faded input').first()).toBeEnabled();
}

/** Tahmin kapısını geçer ve gösterinin bittiği durumu bekler. */
async function openGate(page: Page, concept: PageFixture, prediction = concept.gate.correct): Promise<void> {
  await page.goto(concept.url);
  await conceptReady(page);
  if ('classify' in concept) {
    await predictOn(page, concept, prediction);
    await expect(page.locator('.gate.answered')).toBeVisible();
    // Tarama belirli bir konumdan yapılır (`answerTheRest`teki gerekçe).
    await page.locator('[data-case]').evaluate((example) => example.scrollIntoView({ block: 'start', behavior: 'instant' }));
    return;
  }
  // Kilitliyken simülasyon erişilebilirlik ağacında yoktur; kaydırıcı CSS ile okunur.
  const initial = await page.locator('.controls input[type="range"]').first().inputValue();
  await page.locator('.gate').getByRole('button', { name: prediction, exact: true }).click();
  await expect(page.locator('.gate.answered')).toBeVisible();
  // Gösteri, çizim alanı ekrana girince oynar; hareket azaltılmışken tek adımda biter.
  await page.locator('[data-sim-stage]').scrollIntoViewIfNeeded();
  await expect(slider(page, concept)).toBeEnabled();
  await expect(slider(page, concept)).not.toHaveValue(initial);
}

/**
 * Quizde bir seçenek yanlış işaretlenene dek seçmeli maddeleri sırayla cevaplar, sonra ilk
 * sayısal maddeye sayı olmayan bir cevap yazar. Hangi seçeneğin yanlış olduğu içerikten
 * okunmaz; işaretlenen sonuçtan anlaşılır.
 */
async function answerSomeWrong(page: Page, numeric = true): Promise<void> {
  const items = quizItems(page);
  const wrong = page.locator('.quiz .option.is-wrong');
  const count = await items.count();
  for (let index = 0; index < count && (await wrong.count()) === 0; index++) {
    const options = items.nth(index).locator('.option');
    if ((await options.count()) === 0) continue;
    await options.first().click();
    await expect(options.first()).toHaveAttribute('aria-disabled', 'true');
  }
  await expect(wrong).toHaveCount(1);

  // Sayısal maddesi olmayan quizde (fikstürde `quiz.numeric`) geçersiz sayı durumu yoktur.
  if (!numeric) {
    await expect(page.locator('.quiz .numeric input')).toHaveCount(0);
    return;
  }
  await submit(page.locator('.quiz .numeric input').first(), 'abc');
  await expect(page.locator('.quiz input[aria-invalid="true"]')).toHaveCount(1);
}

/** Kalan bütün maddeleri cevaplar; sonuç ve "kendi cümlenle açıkla" bölümü görünür. */
async function finishQuiz(page: Page, numeric = true): Promise<void> {
  await answerSomeWrong(page, numeric);
  await answerTheRest(page);
}

/**
 * `answerSomeWrong`tan sonra kalan maddeleri cevaplar. Ayrı tutulur ki yürüyüş, aradaki durumu
 * (bir yanlış seçenek ve geçersiz bir sayı) aynı yüklemede tarayabilsin.
 */
async function answerTheRest(page: Page): Promise<void> {
  const items = quizItems(page);
  const count = await items.count();
  for (let index = 0; index < count; index++) {
    const item = items.nth(index);
    const options = item.locator('.option');
    if ((await options.count()) > 0) {
      if ((await options.first().getAttribute('aria-disabled')) !== 'true') await options.first().click();
      await expect(options.first()).toHaveAttribute('aria-disabled', 'true');
    } else {
      // Yanlış sayısal cevap "Doğru cevap: …" satırını ve yanılgı etiketini de tarar.
      await submit(item.locator('input'), '1');
      await expect(item.locator('input')).toHaveAttribute('readonly', '');
    }
  }
  await expect(page.locator('.quiz .result h3')).toBeVisible();
  await expect(page.locator('.quiz .after textarea')).toBeVisible();
  // Odaktaki öğe (son tıklanan seçenek) yapışkan çubukların altında kalmaz.
  const focusHidden = await page.evaluate(() => {
    const focused = document.activeElement;
    if (!focused || focused === document.body) return 'odak yok';
    const box = focused.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return hit && focused.contains(hit) ? null : `${focused.outerHTML.slice(0, 80)} örtülü`;
  });
  expect(focusHidden).toBeNull();
  // Tarama belirli bir konumdan yapılır. Son cevaptan sonraki konumu sayfa değil Playwright'ın son
  // tıklamadan önceki kaydırması belirler ve zamanlamaya göre değişir (aynı akışta 4466, 4740, 4840
  // px ölçüldü); kimi konumda cevaplanmış, odakta olmayan bir alan içindekiler şeridinin altından
  // geçer ve axe onu "örtülü hedef" sayar. Kaydırırken içeriğin yapışkan şeridin altından geçmesi
  // sayfa hatası değildir; odaktaki öğenin örtülmemesini yukarısı ve layout-robustness sınar. Quiz
  // başlığı şeridin hemen altında durur (kaydırma payı), maddeler onun altından akar.
  await page.locator('#quiz').evaluate((quiz) => quiz.scrollIntoView({ block: 'start', behavior: 'instant' }));
}

/** Kavramın kartlarını quiz üzerinden tekrar kuyruğuna ekler. */
async function enroll(page: Page, concept: PageFixture): Promise<void> {
  await openGate(page, concept);
  await finishQuiz(page, concept.quiz.numeric);
  const button = page.locator('.quiz .enroll button');
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.locator('.quiz .enroll .ok-text')).toBeVisible();
}

/**
 * Kartları kuyruğa ekler ve tekrar sayfasını iki gün sonrasında açar: kartın ilk vadesi
 * eklendiği anda da, ertesi güne ertelenmiş olsa da gelmiştir.
 */
async function openDueCard(page: Page, concept: PageFixture): Promise<void> {
  await enroll(page, concept);
  await page.clock.setFixedTime(Date.now() + 2 * DAY);
  await page.goto(REVIEW);
  await expect(page.locator('.review .front')).toBeVisible();
}

/**
 * Yürüyüşte her durum, ayrı bir test gibi ilk ziyaretten başlar: ilerleme (tahmin, açık kapılar,
 * görevler) silinir; ardından `openGate` ya da `page.goto` sayfayı yeniden yükler. Önceki durumun
 * kalıntısı (kavitasyon, seçili ön ayar) sonrakinin taramasını gizleyemez ya da bozamaz.
 */
async function forgetProgress(page: Page): Promise<void> {
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
}

/**
 * Bir yürüyüşün taramalarını toplar: her ihlal, taranan durumun adıyla yazılır; yürüyüş sonunda
 * `expect(found).toEqual([])` hepsini birden gösterir. İlk ihlal öteki durumların sonucunu gizlemez.
 */
function collector(page: Page) {
  const found: string[] = [];
  return {
    found,
    async scan(state: string): Promise<void> {
      found.push(...(await violations(page)).map((violation) => `${state}: ${violation}`));
    },
  };
}

test.beforeEach(async ({ page }) => {
  // Tarama bir animasyonun ortasına denk gelmesin: gösteri tek adımda biter, geçişler anlıktır.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test.describe('statik sayfalar', () => {
  // Bilinmeyen adres 404 sayfasını getirir; o sayfa `dist/` içinde bir klasör değil, tek dosyadır.
  const STATIC = [...PAGES.filter((page) => !page.interactive).map((page) => page.path), '/boyle-bir-sayfa-yok/'];

  // Bir test her projede: sayfalar sırayla yüklenir, ihlaller adresiyle toplanır ve sonda denetlenir.
  test('her statik sayfa ihlalsizdir', { tag: MOBIL }, async ({ page }) => {
    // Bütün statik sayfaları tek koşuda gezer; süre sınırı sayfa sayısıyla büyür.
    test.setTimeout(30_000 + STATIC.length * 2_000);
    const { found, scan } = collector(page);
    for (const url of STATIC) {
      await page.goto(url);
      await expect.soft(page.locator('main h1'), url).toBeVisible();
      await scan(url);
    }
    expect(found).toEqual([]);
  });

  test('etkileşimli her sayfanın durumları ayrıca taranır', () => {
    // Burada kırılıyorsa yeni bir etkileşimli sayfa eklenmiştir: kavram sayfasıysa fikstürünü
    // `support/pages/` altına yaz, değilse durumlarını bu dosyada tara ve adresini
    // SCANNED_BY_STATE listesine ekle.
    expect(PAGES.length).toBeGreaterThan(0);
    expect(PAGES.filter((page) => page.interactive).map((page) => page.path)).toEqual([...SCANNED_BY_STATE].sort());
  });
});

/**
 * İçeriğe bağlı durumlar, kavram başına bir yürüyüş: masaüstünde her kavram, telefonda FIXTURES.
 * Şablonun durumları (formül vurgusu, "Sıra sende", quiz ara durumu, kart ekleme) içerikten
 * bağımsızdır; aşağıda TEMPLATE_FIXTURE'da yürünür.
 */
for (const concept of CONCEPT_PAGES) {
  const tag = FIXTURES.some((fixture) => fixture === concept) ? [MOBIL] : [];
  test.describe(`kavram sayfası: ${concept.key}`, { tag }, () => {
    test('kapılar, yanlış tahmin, laboratuvarın durumları, görev ipucu ve biten quiz ihlalsizdir', async ({ page }) => {
      test.setTimeout(120_000);
      const { found, scan } = collector(page);
      // Tuvalin yazısı DOM'da yoktur: simge yargısı onu kaydından okur.
      await recordCanvas(page);

      await page.goto(concept.url);
      // Öğrencinin ilk gördüğü sayfa: kapılar kapalı, yalnızca özetleri (başlık ve tanıtım satırı) taranır.
      await expect(page.locator(DRAWN)).toBeAttached();
      await expect(page.locator('.quiz')).toBeVisible();
      await expect(page.locator(`${DOOR}[open]`)).toHaveCount(0);
      await scan('kapılar kapalı');

      await conceptReady(page);
      await expect(page.locator('.gate')).not.toHaveClass(/answered/);
      await scan('kapılar açık');

      await forgetProgress(page);
      await openGate(page, concept, concept.gate.wrong);
      await expect(page.locator('.gate .option.wrong')).toHaveCount(1);
      await expect(page.locator('.gate .option.correct')).toHaveCount(1);
      await scan('yanlış tahminden sonra');

      if ('classify' in concept) {
        await forgetProgress(page);
        await openGate(page, concept);
        await scan('alıştırma açık');
        await answerCase(page, concept.classify[0]!, 'missed');
        await scan('iki hakkı da yanlış kullanılmış örnek');
        await forgetProgress(page);
        await openGate(page, concept);
        await finishCases(page, concept, [0]);
        await scan('bitmiş alıştırma');
      } else {
        // Simülasyona özgü durumlar: uyarıların açıldığı uçlar. Her biri yeniden yüklenen sayfada.
        for (const state of concept.states) {
          await forgetProgress(page);
          await openGate(page, concept);
          await state.reach(page);
          await scan(state.name);
        }

        await forgetProgress(page);
        await openGate(page, concept);
        const ask = page.locator('.challenges .ask').first();
        if (concept.taskAsk) {
          await ask.locator('.chip').first().click();
          await expect(ask.locator('.chip').first()).toHaveAttribute('aria-pressed', 'true');
          await expect(ask.locator('.ask-feedback')).not.toBeEmpty();
        }
        const hint = page.locator('.challenges .hint-toggle').first();
        await hint.click();
        await expect(hint).toHaveAttribute('aria-expanded', 'true');
        if (!concept.taskAsk) await expect(page.locator('.challenges .ask')).toHaveCount(0);
        await scan(concept.taskAsk ? 'görev sorusu cevaplanmış ve ipucu açıkken' : 'ipucu açıkken');
      }

      await forgetProgress(page);
      await openGate(page, concept);
      await finishQuiz(page, concept.quiz.numeric);
      await scan('quiz bitince');

      expect(found).toEqual([]);
    });
  });
}

test.describe(`şablonun durumları: ${TEMPLATE_FIXTURE.key}`, { tag: MOBIL }, () => {
  const concept = TEMPLATE_FIXTURE;

  test('"Sıra sende" cevapları, formül vurgusu, quizin ara durumu ve kart ekleme ihlalsizdir', async ({ page }) => {
    test.setTimeout(120_000);
    const { found, scan } = collector(page);

    await page.goto(concept.url);
    await conceptReady(page);
    const fields = fadedFields(page);
    // Üç durum: gösterilmiş cevap, sayı olmayan cevap, ipucu açık yanlış cevap. Son ikisi aynı
    // alanda sırayla sınanır; iki alanlı sayfa da üçünü taşır.
    await expect(fields).toHaveCount(concept.fadedFields);
    expect(concept.fadedFields).toBeGreaterThanOrEqual(2);

    // Birinci alan: iki yanlış denemeden sonra cevap gösterilir.
    const first = fields.first();
    await submit(first.locator('input'), '0');
    await expect(first.locator('input')).toHaveAttribute('aria-invalid', 'true');
    await first.locator('input').press('Enter');
    await first.locator('.helpers .link').last().click();
    await expect(first.locator('input')).toHaveAttribute('readonly', '');

    // Son alan: önce sayı olmayan cevap, sonra ipucu açıkken yanlış cevap.
    const last = fields.last();
    await submit(last.locator('input'), 'abc');
    await expect(last.locator('input')).toHaveAttribute('aria-invalid', 'true');
    await scan('"Sıra sende": gösterilmiş ve geçersiz cevap');
    await submit(last.locator('input'), '0');
    await last.locator('.helpers .link').first().click();
    await expect(last.locator('.hint')).toBeVisible();
    await expect(page.locator('.faded input[aria-invalid="true"]')).toHaveCount(1);
    await scan('"Sıra sende": ipucu açıkken yanlış cevap');

    await forgetProgress(page);
    await openGate(page, concept);
    const toggle = page.locator('[data-hl-toggle]').first();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await scan('formülde bir terim vurgulanmışken');

    // Quizin ara durumu, ayrı bir testteki gibi tahminden hemen sonra kurulur; kart ekleme aynı
    // akışın devamıdır (`enroll` de tahmin, quiz ve ekleme düğmesidir).
    await forgetProgress(page);
    await openGate(page, concept);
    await answerSomeWrong(page);
    await scan('quiz: bir yanlış seçenek ve geçersiz bir sayı');
    await answerTheRest(page);
    const button = page.locator('.quiz .enroll button');
    await expect(button).toBeEnabled();
    await button.click();
    await expect(page.locator('.quiz .enroll .ok-text')).toBeVisible();
    await scan('kartlar tekrar kuyruğuna eklenince');

    expect(found).toEqual([]);
  });
});

test.describe('tekrar sayfası', { tag: MOBIL }, () => {
  test('kuyruk boşken ihlalsizdir', async ({ page }) => {
    await page.goto(REVIEW);
    await expect(page.locator('.review .empty h2')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });

  test('kartın ön ve arka yüzünde ve oturum bitince ihlalsizdir', async ({ page }) => {
    // Simge yargısı alt simge taşımayan kartta hiçbir şey sınamaz: bu sayfanın ilk kartının iki yüzünde de ΔT_lm vardır.
    const concept = ISI_DEGISTIRICI;
    const { found, scan } = collector(page);
    await openDueCard(page, concept);
    expect((await written(page.locator('.review .front')))[0]).toContain('ΔT_lm');
    await scan('ön yüz');
    await page.getByRole('button', { name: 'Cevabı göster' }).click();
    await expect(page.locator('.review .back')).toBeVisible();
    expect((await written(page.locator('.review .back')))[0]).toContain('ΔT_lm');
    const grades = page.locator('.review .grades .grade');
    await expect(grades).not.toHaveCount(0);
    await scan('arka yüz');

    // Kalan kartlar da notlanır; bitiş ekranı ne çalışıldığını ve sıradaki kartın zamanını söyler.
    for (let left = concept.flashcards; left > 0; left--) {
      if (left < concept.flashcards) await page.getByRole('button', { name: 'Cevabı göster' }).click();
      await grades.last().click();
      await expect(page.locator('.review .back')).toHaveCount(0);
    }
    await expect(page.locator('.review .empty')).toContainText(`Bu oturumda ${concept.flashcards} kart çalıştın. Sıradaki kart`);
    await scan('oturum bitince');
    expect(found).toEqual([]);
  });
});
