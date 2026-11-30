import { expect, type Locator, type Page } from '@playwright/test';
import { canvas } from './canvas';

/**
 * Kavram sayfalarını süren testlerin ortak katmanı. Bir sayfanın testlerce bilinmesi gereken
 * yanları (adresi, kapının cevapları, kaydırıcı adları, quizin çözümü…) tek bir `ConceptFixture`
 * içinde durur. Her kavram sayfasında geçerli olması gereken testler `CONCEPTS` üzerinde döner:
 * yeni bir sayfa buraya yazılınca o testlerin hepsi ona da koşar, spec dosyaları değişmez.
 *
 * Sayfaya özgü olmayan yardımcılar da buradadır; `support/concept.ts` hepsini Bernoulli sayfasına
 * bağlanmış adlarıyla yeniden dışa açar.
 */
export interface ConceptFixture {
  /** Test adlarında geçen kısa ad */
  key: string;
  url: string;
  /** Kavramın konu sayfası */
  topicUrl: string;
  /** `canonical_id`: ilerleme kaydının ve kart anahtarlarının öneki */
  id: string;
  /** Sayfanın `h1` başlığı */
  title: string;
  /** Çizimi taşıyan, ayrı inen parça */
  viewChunk: RegExp;
  /** Tahmin kapısının düğme adları */
  gate: { correct: string; wrong: string };
  /** Birincil sayısal kaydırıcıların erişilebilir adları; ilki gösterinin oynattığı parametredir */
  sliders: readonly RegExp[];
  /** Gösteri bitince ilk kaydırıcının değeri ve ekran okuyucu metni */
  demo: { value: string; valueText: RegExp };
  /** Derleme anı değerini işaretlemek için kullanılan canlı büyüklük kimliği */
  liveProbe: string;
  quiz: {
    total: number;
    /** Bütün maddeleri doğru cevaplar. */
    solve(page: Page): Promise<void>;
    /** Yanılgıya bağlı seçmeli maddelerin birer yanlış seçeneği (düğme adları) */
    wrong: ReadonlyArray<string | RegExp>;
  };
  flashcards: number;
  fadedFields: number;
  /** Simülasyona özgü, ayrıca ulaşılan durumlar (uyarıların açıldığı uçlar). `reach`, duruma varıldığını da doğrular. */
  states: ReadonlyArray<{ name: string; reach(page: Page): Promise<void> }>;
  /** Giriş cümlesinde geçmemesi gereken cevap sözcükleri ve cümlenin kurduğu soru */
  lede: { forbidden: readonly string[]; asks: string };
  /** Elle yazılmış metinde bağlanmış olması beklenen birimler */
  units: RegExp;
}

/** Küçük arayüz durumunun (tahmin, görevler, quiz sonucu) localStorage anahtarı */
export const STORAGE_KEY = 'atlas.progress.v1';

/** Metindeki canlı değer; aynı kimlik birden çok yerde geçiyorsa ilki. */
export const live = (page: Page, id: string): Locator => page.locator(`[data-live="${id}"]`).first();

/**
 * Klavyeyle etkinleştirir: odaklanıp Enter'a basar. Düğmenin etkin olmasını beklemez;
 * bazı testler `aria-disabled` düğmeye bilerek basar.
 */
export async function activate(page: Page, target: Locator): Promise<void> {
  await target.focus();
  await page.keyboard.press('Enter');
}

/** Sayısal cevabı yazar ve Enter ile gönderir. */
export async function submit(input: Locator, value: string): Promise<void> {
  await input.fill(value);
  await input.press('Enter');
}

export const quizOf = (page: Page): Locator => page.locator('.quiz');
/** Quiz maddesi; `no` sayfadaki sıra numarasıdır (1'den başlar). */
export const quizItem = (page: Page, no: number): Locator => quizOf(page).locator('.items > li').nth(no - 1);

/**
 * Adalar yerleşti: laboratuvarın çizim alanı ve quiz sayfada. Yerleşim ölçen testler bunu bekler.
 * Görünüm sözleşmesinin zorunlu kıldığı `data-sim-stage`i bekler; çizimin tuval olması gerekmez.
 */
export async function islandsSettled(page: Page): Promise<void> {
  await expect(page.locator('.lab [data-sim-stage]')).toBeAttached();
  await expect(quizOf(page)).toBeVisible();
}

/** Yapışkan çubukların (site başlığı, sayfa içi gezinme) alt kenarı; yapışkan çubuk yoksa 0. */
export const stickyBottom = (page: Page): Promise<number> =>
  page.evaluate(() =>
    Math.max(
      0,
      ...Array.from(document.querySelectorAll('.site-header, .toc'))
        .filter((bar) => getComputedStyle(bar).position === 'sticky')
        .map((bar) => bar.getBoundingClientRect().bottom),
    ),
  );

/**
 * Görev satırının götürdüğü görev ekrandadır: sığıyorsa bütünü (hedefi ve sorusu) yapışkan
 * çubukların altında görünür; sığmıyorsa başı çubukların hemen altındadır (kaydırma payı kadar).
 */
export async function expectTaskShown(page: Page, item: Locator): Promise<void> {
  await expect
    .poll(async () => {
      const [bars, box] = await Promise.all([stickyBottom(page), item.boundingBox()]);
      const screen = page.viewportSize()?.height ?? 0;
      if (!box) return 'görev yok';
      const bottom = box.y + box.height;
      const where = `görev ${Math.round(box.y)}-${Math.round(bottom)} px, çubuklar ${bars} px, ekran ${screen} px`;
      if (box.y < bars - 0.5) return `görevin başı çubukların altında (${where})`;
      if (box.height <= screen - bars) return bottom <= screen + 0.5 ? 'görünür' : `görevin sonu ekranın dışında (${where})`;
      const padding = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
      return box.y <= Math.max(bars, padding) + 0.5 ? 'görünür' : `görevin başı çubuklardan uzakta (${where})`;
    })
    .toBe('görünür');
}

/**
 * Sayfa açılmadan önce ilerleme deposuna ham değer yazar. Yalnızca ilk yüklemede:
 * yenilemede sayfanın kendi yazdığı kayıt korunur.
 */
export async function seedStorage(page: Page, raw: string): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem('test-seeded')) return;
      sessionStorage.setItem('test-seeded', '1');
      localStorage.setItem(key as string, value as string);
    },
    [STORAGE_KEY, raw],
  );
}

/** Kontrollerdeki kapalı "Gelişmiş" bölümünü açar; açıksa dokunmaz. */
export async function openAdvanced(page: Page): Promise<void> {
  const details = page.locator('.controls details');
  if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) await details.locator('summary').click();
}

/** Kavramın birincil kaydırıcısı; `index` fikstürdeki sıradır (0: gösterinin oynattığı). */
export function slider(page: Page, concept: ConceptFixture, index = 0): Locator {
  const name = concept.sliders[index];
  if (!name) throw new Error(`${concept.key}: ${index} numaralı kaydırıcı fikstürde yok`);
  return page.getByRole('slider', { name });
}

/** Açık sayfada tahmin kapısını cevaplar ve simülasyonun açılmasını bekler. */
export async function predictOn(page: Page, concept: ConceptFixture, answer = concept.gate.correct): Promise<void> {
  await page.getByRole('button', { name: answer, exact: true }).click();
  await expect(slider(page, concept)).toBeEnabled();
}

/** Kavram sayfasını açar ve tahmin kapısını geçer. Gösterinin oynamasını beklemez. */
export async function openGateOf(page: Page, concept: ConceptFixture, answer?: string): Promise<void> {
  await page.goto(concept.url);
  await predictOn(page, concept, answer);
}

/**
 * Kapıyı geçer ve gösterinin bitmesini bekler. Gösteri, çizim ekrana girince oynar; hareket
 * azaltılmışken parametreyi doğrudan hedefine getirir.
 */
export async function openGateAfterDemoOf(page: Page, concept: ConceptFixture): Promise<void> {
  await openGateOf(page, concept);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(slider(page, concept)).toHaveValue(concept.demo.value);
}

/**
 * Açılış gösterisi bitti: parametre hedefinde ve kaydırıcının ekran okuyucu metni yazıldı.
 * Görünen değere bakılmaz; o, gösteri başlamadan önce de derleme anındaki örnek durumu gösterir.
 */
export async function demoFinishedOn(page: Page, concept: ConceptFixture): Promise<void> {
  await expect(slider(page, concept)).toHaveAttribute('aria-valuetext', concept.demo.valueText, { timeout: 10_000 });
}

/** Quizin bütün maddelerini doğru cevaplar ve sonucun tam puan olduğunu doğrular. */
export async function finishQuizOf(page: Page, concept: ConceptFixture): Promise<void> {
  await concept.quiz.solve(page);
  const { total } = concept.quiz;
  await expect(quizOf(page).locator('.result h3')).toHaveText(`${total} / ${total} doğru`);
}

/** Yanılgıya bağlı seçmeli maddeleri yanlış cevaplar: her birinin altında "Yaygın yanılgı: …" etiketi çıkar. */
export async function answerQuizWrongOf(page: Page, concept: ConceptFixture): Promise<void> {
  const quiz = quizOf(page);
  await quiz.scrollIntoViewIfNeeded();
  for (const name of concept.quiz.wrong) await quiz.getByRole('button', { name }).click();
  await expect(quiz.locator('.feedback .tag')).toHaveCount(concept.quiz.wrong.length);
}

/**
 * Derleme anında yazılan canlı değeri işaretler ("DERLEME"): sayfa betiğinin metne dokunup
 * dokunmadığı böyle ayırt edilir.
 */
export async function markBuildTimeValuesOf(page: Page, concept: ConceptFixture): Promise<void> {
  // Öznitelik listesi kimlikle bitmeyebilir (`data-live-guarded`).
  const written = new RegExp(`(data-live="${concept.liveProbe}"[^>]*>)[^<]*<`, 'g');
  await page.route(
    (url) => url.pathname === concept.url,
    async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace(written, '$1DERLEME<');
      await route.fulfill({ response, body: html });
    },
  );
}

/**
 * Telefonda tuval ekranın en üstüne (site başlığı yapışkansa onun hemen altına) getirilince
 * tuvalin tamamı, birincil kaydırıcılar ve (verildiyse) tuvalin yanındaki öğe aynı ekrandadır;
 * sayfa yana taşmaz. Öğrenci parametreyi değiştirirken sonucu da görür.
 */
export async function expectBenchOnOneScreenOf(page: Page, concept: ConceptFixture, beside?: Locator): Promise<void> {
  const stage = page.locator('[data-sim-stage]');
  const sliders = concept.sliders.map((_, index) => slider(page, concept, index));
  // Kontroller, görünümün parçası inmeden önce de sayfadadır; çizim alanı sonradan gelir.
  await expect(stage).toBeVisible();
  // Önceki adım (bir kaydırıcıya odaklanmak, "Simülasyonda gör") yumuşak bir kaydırma başlatmış
  // olabilir. O sürerken verilen göreli kaydırma hedefi birkaç piksel aşar; önce sayfa durmalı.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = window.scrollY;
        let still = 0;
        const tick = (): void => {
          if (window.scrollY === last) still += 1;
          else [last, still] = [window.scrollY, 0];
          if (still >= 6) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  const covered = await page.evaluate(() => {
    const header = document.querySelector('.site-header') as HTMLElement;
    const target = document.querySelector('[data-sim-stage]') as HTMLElement;
    // Yapışkan başlık ekranın üstünü kaplar; yapışkan değilse kaydırınca ekrandan çıkar.
    const stuck = ['sticky', 'fixed'].includes(getComputedStyle(header).position) ? header.getBoundingClientRect().height : 0;
    window.scrollBy({ top: target.getBoundingClientRect().top - stuck - 4, behavior: 'instant' });
    return stuck;
  });
  const viewport = page.viewportSize()?.height ?? 0;
  expect((await stage.boundingBox())?.y).toBeGreaterThanOrEqual(covered);
  for (const control of sliders) {
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport);
  }
  await expect(stage).toBeInViewport({ ratio: 1 });
  for (const control of sliders) await expect(control).toBeInViewport({ ratio: 1 });
  if (beside) await expect(beside).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

/**
 * Bir kavramın tekrar kartlarının anahtarları, kart dosyasındaki sırayla. Dosya bütün kavramların
 * kartlarını taşır ve kavramların sırası güvence altında değildir: "bu kavramın kartları" diyen
 * test dosyanın başını kesmez, buradan sorar.
 */
export async function cardKeysOf(page: Page, conceptId: string): Promise<string[]> {
  const cards = (await (await page.request.get('/veri/kartlar.json')).json()) as Record<string, unknown>;
  return Object.keys(cards).filter((key) => key.startsWith(`${conceptId}#`));
}

export const BERNOULLI: ConceptFixture = {
  key: 'bernoulli',
  url: '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.bernoulli-equation',
  title: 'Bernoulli Denklemi',
  viewChunk: /\/_astro\/VenturiView\.[^/]+\.js$/,
  gate: { correct: 'Azalır', wrong: 'Artar' },
  sliders: [/Boğaz kesit alanı/, /Giriş hızı/],
  // Gösteri boğazı 20 cm²'ye daraltır.
  demo: { value: '20', valueText: /^20,0\scm²$/ },
  liveProbe: 'v2',
  quiz: {
    total: 6,
    /** Canlı maddenin cevabı sorudaki alan oranından hesaplanır. */
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /Azalır; çünkü/ }).click();
      const prompt = await quizItem(page, 2).locator('.prompt').innerText();
      const ratio = Number(/=\s*([\d,]+)/.exec(prompt)?.[1]?.replace(',', '.'));
      await submit(quizItem(page, 2).getByRole('textbox'), String(ratio * ratio).replace('.', ','));
      await submit(quizItem(page, 3).getByRole('textbox'), '4');
      await quiz.getByRole('button', { name: /Yanlıştır; deneylerde/ }).click();
      await quiz.getByRole('button', { name: 'Sıkıştırılamaz akış', exact: true }).click();
      await quiz.getByRole('button', { name: /Giriş ile boğaz arasındaki/ }).click();
    },
    wrong: [/^Artar; çünkü/, /^Doğrudur; Bernoulli/, 'Daimi akış', /^Hız arttığı için/],
  },
  flashcards: 7,
  fadedFields: 3,
  states: [
    {
      // En uzun uyarılar ve tablodaki üstü çizili hücreler ile gizli "(model geçersiz)" metinleri.
      name: 'kavitasyon ve kalıcı kayıp uyarıları açıkken',
      async reach(page) {
        await slider(page, BERNOULLI, 1).fill('6');
        await slider(page, BERNOULLI, 0).fill('2');
        await openAdvanced(page);
        await page.getByRole('checkbox', { name: /Gerçek akışkan/ }).check();
        await expect(page.locator('.alerts .alert--bad')).toBeVisible();
        await expect(page.locator('.alerts .alert')).toHaveCount(2);
        await expect(page.locator('.alerts')).toContainText('Kalıcı kayıp hesaplanamıyor.');
      },
    },
    {
      name: 'sıkıştırılabilirlik uyarısı açıkken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Hızlı hava', exact: true }).click();
        await expect(page.locator('.alerts .alert--warn')).toBeVisible();
      },
    },
  ],
  // Kapının üç seçeneği ve doğru cevabın metinlerdeki eş anlamlısı.
  lede: { forbidden: ['artar', 'azalır', 'değişmez', 'düşer'], asks: 'basıncına ne olur?' },
  units: /\d (?:kPa|Pa|m\/s)/,
};

export const HIDROSTATIK: ConceptFixture = {
  key: 'hidrostatik',
  url: '/makine/akiskanlar-mekanigi/akiskan-statigi/hidrostatik-basinc/',
  topicUrl: '/makine/akiskanlar-mekanigi/akiskan-statigi/',
  id: 'me.fluid-mechanics.fluid-statics.hydrostatic-pressure',
  title: 'Hidrostatik Basınç',
  viewChunk: /\/_astro\/HydrostaticView\.[^/]+\.js$/,
  // Etiketlerde sayı ile birim dar bölünemez boşlukla bağlıdır; ad eşleştirmesi boşlukları tek tipe indirir.
  gate: {
    correct: 'Yaklaşık 118 kN: su, tabanı ağırlığının 4 katıyla iter',
    wrong: 'Yaklaşık 29 kN: su, tabanı ağırlığı kadar iter',
  },
  sliders: [/Üst bölüm kesiti/, /Sıvı yüksekliği/],
  // Gösteri üst bölümü 0,2 m²'lik boruya daraltır.
  demo: { value: '0.2', valueText: /^0,2\sm²$/ },
  // Gösteriden önce 117,72 kN, sonra 29,43 kN.
  liveProbe: 'weight',
  quiz: {
    total: 6,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^Göstergeler aynı değeri gösterir/ }).click();
      // F = 156,96 kN; %2'lik pencere 153,82 ile 160,10 arasıdır.
      await submit(quizItem(page, 2).getByRole('textbox'), '157');
      await quiz.getByRole('button', { name: /^Eşit; ikisi de/ }).click();
      await submit(quizItem(page, 4).getByRole('textbox'), '3,9');
      await quiz.getByRole('button', { name: /^Haksız; basınç yaklaşık 59\skPa artar/ }).click();
      await quiz.getByRole('button', { name: /^19,62\skPa$/ }).click();
    },
    wrong: [/^Göstergeler de teraziler de/, /^K'de daha büyük/, /^Haklı; basınç/, /^0\skPa$/],
  },
  flashcards: 8,
  fadedFields: 3,
  states: [
    {
      // Üst bölüm en geniş hâlinde: tuvaldeki en geniş depo ve "Basamak taşıyor" uyarısı.
      name: 'basamak uyarısı açıkken',
      async reach(page) {
        await slider(page, HIDROSTATIK, 0).fill('4.5');
        await expect(page.locator('.alerts .alert')).toContainText('Basamak taşıyor.');
      },
    },
    {
      // En büyük sayılar: tablo hücreleri ve uyarı en uzun hâlindedir.
      name: 'sıvı en yüksek hâlindeyken',
      async reach(page) {
        await slider(page, HIDROSTATIK, 1).fill('12');
        await expect(page.locator('.readout').first().locator('tbody tr').last()).toContainText(/117,72\skPa/);
      },
    },
    {
      name: 'benzin seçiliyken',
      async reach(page) {
        await openAdvanced(page);
        await page.locator('label.segment', { hasText: 'Benzin' }).click();
        await expect(page.locator('.segment.selected')).toHaveText('Benzin');
      },
    },
  ],
  // Kapının cevabını ele veren özellikler: ağırlık, miktar, şekil, yükseklik, derinlik, kalınlık.
  lede: { forbidden: ['ağırlı', 'miktar', 'şekl', 'şekil', 'yüksek', 'derin', 'kalın'], asks: 'aynı kısa bağıntı' },
  units: /\d\u202f(?:m²|m³|m|kN|kPa|atm|bar|mm|ton)(?!\p{L})/u,
};

/** Öğrenme sırasıyla: ilki ana sayfanın ve boş tekrar kuyruğunun gösterdiği kavramdır. */
export const CONCEPTS: readonly [ConceptFixture, ...ConceptFixture[]] = [HIDROSTATIK, BERNOULLI];
