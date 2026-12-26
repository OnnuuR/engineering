import { expect, type Locator, type Page } from '@playwright/test';
import { canvas } from './canvas';

/**
 * Kavram sayfalarını süren testlerin ortak katmanı: fikstürün türleri ve sayfaya özgü olmayan yardımcılar.
 * Bir sayfanın testlerce bilinmesi gereken yanları (adresi, kapının cevapları, kaydırıcı adları, quizin
 * çözümü…) tek bir `ConceptFixture` içinde, sayfanın kendi dosyasında durur (`pages/<slug>.ts`); listeleri
 * `concepts.ts` kurar. Simülasyonsuz sayfanın fikstürü `ClassifyFixture`tır.
 *
 * Fikstür dosyaları yardımcıları buradan alır, `concepts.ts`ten değil: o, fikstürleri bekleyerek yükler ve
 * ona geri dönen bir içe aktarma yüklemeyi kilitlerdi.
 */
export interface ConceptFixture {
  /** Test adlarında geçen kısa ad */
  key: string;
  url: string;
  /** Kavramın konu sayfası */
  topicUrl: string;
  /** `canonical_id`: ilerleme kaydının ve kart anahtarlarının öneki */
  id: string;
  /** Sayfanın kullandığı simülasyonun anahtarı. İçerik ve derlenmiş sayfa bununla karşılaştırılır (tests/build/dist.test.ts). */
  sim: string;
  /** Sayfanın `h1` başlığı */
  title: string;
  /** Çizimi taşıyan, ayrı inen parça */
  viewChunk: RegExp;
  /** Tahmin kapısının düğme adları; `correctId` doğru seçeneğin ilerleme kaydındaki kimliği */
  gate: { correct: string; wrong: string; correctId: string };
  /** Birincil sayısal kaydırıcıların erişilebilir adları; ilki gösterinin oynattığı parametredir */
  sliders: readonly RegExp[];
  /** Gösteri bitince ilk kaydırıcının değeri ve ekran okuyucu metni */
  demo: { value: string; valueText: RegExp };
  /** Derleme anı değerini işaretlemek için kullanılan canlı büyüklük kimliği */
  liveProbe: string;
  quiz: {
    total: number;
    /** Quizde sayısal madde var mı. Süreklilik'in maddeleri bilerek yalnızca seçmelidir (D6). */
    numeric: boolean;
    /** Bütün maddeleri doğru cevaplar. */
    solve(page: Page): Promise<void>;
    /** Yanılgıya bağlı seçmeli maddelerin birer yanlış seçeneği (düğme adları) */
    wrong: ReadonlyArray<string | RegExp>;
  };
  flashcards: number;
  fadedFields: number;
  /** Tamamlanınca bir gerçek dünya kartını işaretleyen görev ve o kartın kimliği (`uygulama-<card>`) */
  unlock: { task: string; card: string };
  /**
   * İki hazır ayarın düğme adı: `calm` hiçbir uyarı açmaz, `alert` en az birini açar. Geniş ekranda
   * yapışık çizimin uyarıyla yerinden oynamadığı ve küçülmediği bununla sınanır (`lab-wide.spec.ts`).
   * Hiçbir ayarda uyarı vermeyen simülasyonun (Süreklilik) `alert`i açıkça `null`dır: uyarı adımı onda
   * koşmaz, yerine bütün hazır ayarlarında uyarı çıkmadığı sınanır. Hiçbir hazır ayarı uyarısız olmayan
   * sayfanın (Sifon: "Sınıra yakın" şüpheli bölgenin, "Çıkış yüzeyin üstünde" akış yok bölgesinin uyarısını
   * açar) `calm`ı `null`dır: uyarısız adım açılış durumunda koşar, açılışta uyarı olmadığı yine sınanır.
   */
  presets: { calm: string | null; alert: string | null };
  /** Kontrollerde kapalı duran "Gelişmiş" bölümü var mı. Süreklilik'in iki kontrolü de birincildir. */
  advanced: boolean;
  /**
   * Sayfanın ilk görevi bir görev sorusu (`ask`) taşır mı. Taşımayan sayfada (Süreklilik: D5, tahmin
   * kapısı zaten tahmin ettirir) erişilebilirlik yürüyüşü yalnızca ipucunu açar ve sorunun olmadığını doğrular.
   */
  taskAsk: boolean;
  /** Simülasyona özgü, ayrıca ulaşılan durumlar (uyarıların açıldığı uçlar). `reach`, duruma varıldığını da doğrular. */
  states: ReadonlyArray<{ name: string; reach(page: Page): Promise<void> }>;
  /**
   * Giriş cümlesinde geçmemesi gereken, elle seçilmiş cevap sözcükleri ve cümlenin kurduğu soru
   * (tests/build/content.test.ts). Seçeneklerin beş harften uzun sözcükleri zaten kendiliğinden aranır.
   * Canlı anlatımı olan sayfada bulunmaz: orada soru anlatımdan sonra gelir, giriş cümlesi konuyu düz söyler.
   */
  lede?: { forbidden: readonly string[]; asks: string };
  /** Elle yazılmış metinde bağlanmış olması beklenen birimler */
  units: RegExp;
  /**
   * Çizimin lejantı, sırasıyla. Sayfa düzeyindeki çizim seçeneği (`sim.view`) lejantı değiştirir:
   * seçenek şablondan görünüme ulaşmazsa sayfa sessizce öbür çizime döner, bunu lejant gösterir.
   */
  legend: readonly RegExp[];
  /**
   * Laboratuvardaki ilk tablonun son satırının başlığı. Ölçme tüplü sayfada son satır "Durma basıncı p₀",
   * Bernoulli'de "Toplam"dır; seçenek tabloya ulaşmazsa ya da ad geri dönerse fikstür testi kırılır.
   */
  tableEnd: string;
  /**
   * Metinde geçip modelin büyüklük olarak yazmadığı sayılar: içerikteki yeri, sayı ve neden. Metindeki sayıların
   * taraması (tests/build/content.test.ts) bunları atlar; sayfanın derleme testi elle sınar.
   */
  unmodeled?: ReadonlyArray<{ at: string; token: string; why: string }>;
}

/** Simülasyona bağlı alanlar: simülasyonlu sayfada hepsi zorunludur (`ConceptFixture`), öbüründe yoktur. */
type LabField =
  | 'sim' | 'viewChunk' | 'sliders' | 'demo' | 'liveProbe' | 'unlock' | 'presets' | 'advanced' | 'taskAsk' | 'states' | 'legend' | 'tableEnd' | 'unmodeled';

/** Simülasyonsuz sayfa (Katman C): laboratuvarın yerinde sınıflandırma alıştırması durur. `'classify' in page` iki türü ayırır. */
export interface ClassifyFixture extends Omit<ConceptFixture, LabField> {
  sim: null;
  /** Örnekler sırasıyla */
  classify: ReadonlyArray<{
    /** Kayıttaki kimlik */
    id: string;
    title: string;
    /** Doğru sayılan her seçeneğin düğme adı (birden çok olabilir) ve bileşenin yazdığı hüküm */
    answers: readonly [string, ...string[]];
    verdict: string;
    /** Üç sorunun bu örnekteki cevapları */
    replies: readonly ['Evet' | 'Hayır', 'Evet' | 'Hayır', 'Evet' | 'Hayır'];
    /** Doğru olmayan ilk iki seçeneğin (düğme sırasıyla) geri bildiriminden birer parça */
    feedback: readonly [string, string];
    /** Sonuç metninden parçalar: her doğru cevabın gerekçesi ve ortak açıklama */
    result: readonly string[];
    /** Şemada hükümden sonra beliren yazı ve yolun işareti */
    between: string;
    mark?: 'machine' | 'break';
  }>;
}
export type PageFixture = ConceptFixture | ClassifyFixture;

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
 * Adalar yerleşti: laboratuvarın çizim alanı (simülasyonsuz sayfada alıştırmanın örneği) ve quiz sayfada.
 * Yerleşim ölçen testler bunu bekler. Görünüm sözleşmesinin zorunlu kıldığı `data-sim-stage`i bekler;
 * çizimin tuval olması gerekmez.
 */
export async function islandsSettled(page: Page): Promise<void> {
  await expect(page.locator('.lab :is([data-sim-stage], [data-case])')).toBeAttached();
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

/** Açık sayfada tahmin kapısını cevaplar ve simülasyonun (ya da alıştırmanın) açılmasını bekler. */
export async function predictOn(page: Page, concept: PageFixture, answer = concept.gate.correct): Promise<void> {
  await page.getByRole('button', { name: answer, exact: true }).click();
  if ('classify' in concept) await expect(caseOf(page).getByRole('group')).toBeVisible();
  else await expect(slider(page, concept)).toBeEnabled();
}

/** Sınıflandırma alıştırmasında ekrandaki örnek. */
export const caseOf = (page: Page): Locator => page.locator('.lab [data-case]');

/** Hiçbir soruda takılmayan örneğin cevabı; öbür örneklerde yanlış seçimdir. */
export const PASSES_NAME = 'Hiçbirinde takılmıyor';

/** Örneğin bitiş yolu: ilk seçimde, ikinci seçimde ya da iki hak da yanlış kullanılarak. */
type Finish = 'first' | 'second' | 'missed';
/** Örnek satırlarında ve seçilen düğmede yazan durum */
export const CASE_STATUS: Record<Finish, string> = { first: '✓ ilk seçimde bildin', second: 'ikinci seçimde buldun', missed: '✗ bilemedin' };

/**
 * Klavyeyle seçimden sonra: odaktaki düğmenin üstü yapışkan çubukların ya da üstte kalan şemanın altında değildir
 * ve sonuç ekrana gelmiştir; düğme ile sonuç birlikte sığmıyorsa sayfa düğmenin izin verdiği yere dek kaymıştır.
 */
async function expectChoiceInView(page: Page): Promise<void> {
  const problem = () =>
    page.evaluate(() => {
      const button = document.activeElement as HTMLElement;
      if (!button.matches('[data-case] .option')) return 'odak seçilen düğmede değil';
      const box = button.getBoundingClientRect();
      const covered = [0.05, 0.5, 0.95].filter((x) => !button.contains(document.elementFromPoint(box.left + box.width * x, box.top + 4)));
      if (covered.length > 0) return 'düğmenin üstü örtülü';
      const figure = document.querySelector('[data-case] .figure') as Element;
      const bars = [...document.querySelectorAll('body > header, .toc')].filter((bar) => getComputedStyle(bar).position === 'sticky');
      const hidden = Math.max(0, ...bars.map((bar) => bar.getBoundingClientRect().bottom)) - figure.getBoundingClientRect().top;
      if (getComputedStyle(figure).position === 'sticky' && hidden > 1) return `şemanın üstü ${Math.round(hidden)} px örtülü`;
      const result = (document.querySelector('[data-case] .result') as Element).getBoundingClientRect();
      if (result.bottom <= window.innerHeight + 1) return null;
      const above = [...document.querySelectorAll('body > header, .toc, [data-case] .figure')]
        .filter((bar) => getComputedStyle(bar).position === 'sticky')
        .map((bar) => bar.getBoundingClientRect())
        .filter((bar) => bar.left < box.right && bar.right > box.left && bar.top < box.top);
      const room = box.top - Math.max(0, ...above.map((bar) => bar.bottom));
      return room > 64 ? `sonuç ekranın altında, düğmenin üstünde ${Math.round(room)} px boş` : null;
    });
  await expect.poll(problem).toBeNull();
}

/**
 * Fareyle ya da dokunarak seçer: seçenek ekranın alt kenarındadır, sonuç onun altında, ekranın dışında belirir.
 * Bu yolda sonuç önceliklidir: `texts` parçalarını taşıyan sonuç bütünüyle görünür alana gelir ve üstü çubukların ya
 * da şemanın altında kalmaz.
 */
async function clickOption(page: Page, option: Locator, texts: readonly string[]): Promise<void> {
  await option.evaluate((button) => button.scrollIntoView({ block: 'end', behavior: 'instant' }));
  const result = page.locator('[data-case] .result');
  expect(await result.evaluate((el) => el.getBoundingClientRect().bottom > window.innerHeight), 'sonucun yeri seçimden önce ekranın dışındadır').toBe(true);
  await option.click();
  for (const text of texts) await expect(result).toContainText(text);
  const problem = () =>
    result.evaluate((el) => {
      const box = el.getBoundingClientRect();
      if (box.bottom > window.innerHeight + 1) return `sonuç ekranın ${Math.round(box.bottom - window.innerHeight)} px altında`;
      return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + 4)) ? null : 'sonucun üstü örtülü';
    });
  await expect.poll(problem).toBeNull();
}

/**
 * Ekrandaki örneği klavyeyle bitirir; `pointer` ise her seçimi tıklayarak yapar. İlk yanlıştan sonra örnek açık kalır:
 * seçilen sorunun cevabı ve nedeni yazılır, doğru seçenek ve şemanın yolu görünmez. `second` o anda sayfayı
 * yeniler: verilen seçim kayıttadır, hak geri gelmez.
 */
export async function answerCase(page: Page, example: ClassifyFixture['classify'][number], how: Finish = 'first', pointer = false): Promise<void> {
  const now = caseOf(page);
  const result = now.locator('.result');
  await expect(now.getByRole('heading')).toHaveText(example.title);
  await expect(now.locator('.figure .path')).toHaveCount(0);
  await expect(now.locator('.figure')).not.toContainText(example.between);
  await expect(now.locator('.reply')).toHaveCount(0);
  // Sonuç, içeriği gelmeden önce de canlı bölgedir; odak düğmede kalan ekran okuyucu onu buradan duyar.
  await expect(result).toHaveAttribute('aria-live', 'polite');
  // Düğmenin adı koşulu da taşır (görünen yazı adın içindedir); seçenek adının başıyla bulunur.
  const option = (name: string) => now.getByRole('group').getByRole('button').and(page.locator('.option').filter({ hasText: name }));
  const choose = async (name: string, ...texts: string[]) => {
    if (pointer) return clickOption(page, option(name), texts);
    await activate(page, option(name));
    for (const text of texts) await expect(result).toContainText(text);
    await expectChoiceInView(page);
  };
  if (how !== 'first') {
    const questions = ['1 Aynı akış mı?', '2 Enerjisi aynı mı?', '3 Hızın nedeni belli mi?'];
    const names = [...questions, PASSES_NAME].filter((name) => !example.answers.includes(name));
    await choose(names[0]!, example.feedback[0], 'Bir hakkın daha var.');
    if (how === 'second') await page.reload();
    await expect(now).toHaveAttribute('data-outcome', 'open');
    await expect(option(names[0]!)).toHaveAttribute('aria-pressed', 'true');
    await expect(option(names[0]!)).toContainText('✗ seçimin yanlış');
    // Yalnızca seçilen sorunun cevabı açılır; öbür soruların cevabı hükme dek yazılmaz.
    await expect(now.locator('.reply')).toHaveText([example.replies[questions.indexOf(names[0]!)]!]);
    await expect(option(names[0]!).locator('.reply')).toHaveCount(1);
    await expect(result).toContainText(example.feedback[0]);
    await expect(result).toContainText('Bir hakkın daha var.');
    await expect(now.locator('.option.correct')).toHaveCount(0);
    await expect(now.locator('.figure .path')).toHaveCount(0);
    if (how === 'missed') await choose(names[1]!, example.result[0]!);
  }
  if (how !== 'missed') await choose(example.answers[0], example.result[0]!);
  await expect(now).toHaveAttribute('data-outcome', how);
  await expect(result.locator('.tag')).toHaveText(example.verdict);
  for (const part of example.result) await expect(result).toContainText(part);
  // İki hakkı da bitiren öğrenci ikinci seçiminin neden yanlış olduğunu da okur.
  if (how === 'missed') await expect(result).toContainText(example.feedback[1]);
  // Hükümden sonra doğru sayılan her seçenek işaretlenir, öğrenci hangisini seçmiş olursa olsun. Sorunun cevabı
  // seçimin işaretinden ayrı, sözle yazılır.
  const right = now.locator('.option.correct');
  await expect(right).toHaveCount(example.answers.length);
  await expect(right).toContainText([...example.answers]);
  await expect(now.locator('.reply')).toHaveText([...example.replies]);
  await expect(right.first()).toContainText(how === 'missed' ? '✓ doğru seçenek' : '✓ seçimin doğru');
  // Şema: yol, işareti ve "arada ne var"; kopuk yol kesik çizilir. Beliren yazı resmin adına da girer.
  await expect(now.locator('.figure .path')).toHaveCount(1);
  await expect(now.locator('.figure .path[stroke-dasharray]')).toHaveCount(example.mark === 'break' ? 1 : 0);
  await expect(now.locator('.figure [data-mark]')).toHaveCount(example.mark ? 1 : 0);
  if (example.mark) await expect(now.locator('.figure [data-mark]')).toHaveAttribute('data-mark', example.mark);
  await expect(now.locator('.figure')).toContainText(example.between);
  await expect(now.getByRole('img')).toHaveAccessibleName(new RegExp(`“${example.between.replace(/[?]/g, '\\$&')}”`));
}

/**
 * Alıştırmayı baştan sona klavyeyle bitirir. `missed` sıradaki örneklerde iki hak da yanlış kullanılır, `second`
 * sıradakiler ikinci seçimde bulunur, `clicked` sıradakilerde seçimler tıklanarak yapılır. Her geçişte odak yeni
 * örneğin başlığındadır: klavye kullanan öğrenci sayfanın başına düşmez.
 */
export async function finishCases(page: Page, concept: ClassifyFixture, missed: readonly number[] = [], second: readonly number[] = [], clicked: readonly number[] = []): Promise<void> {
  for (const [index, example] of concept.classify.entries()) {
    if (index > 0) {
      await activate(page, caseOf(page).getByRole('button', { name: 'Sıradaki örnek' }));
      await expect(caseOf(page).getByRole('heading')).toBeFocused();
    }
    await answerCase(page, example, missed.includes(index) ? 'missed' : second.includes(index) ? 'second' : 'first', clicked.includes(index));
  }
  await expect(caseOf(page).getByRole('button', { name: 'Sıradaki örnek' })).toHaveCount(0);
  const { length } = concept.classify;
  await expect(page.locator('.lab [data-tally]')).toHaveText(
    `İlk seçimde bildiğin: ${length - missed.length - second.length} / ${length}. Biten örnek: ${length}.`,
  );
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
export async function answerQuizWrongOf(page: Page, concept: PageFixture): Promise<void> {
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
