import { expect, type Locator, type Page } from '@playwright/test';
import { START_CONCEPT } from '@/config/site';
import { canvas, recordCanvas, recordedFrame } from './canvas';

/**
 * Kavram sayfalarını süren testlerin ortak katmanı. Bir sayfanın testlerce bilinmesi gereken
 * yanları (adresi, kapının cevapları, kaydırıcı adları, quizin çözümü…) tek bir `ConceptFixture`
 * içinde durur. Her kavram sayfasında geçerli olması gereken testler `PAGES` üzerinde döner,
 * simülasyonu sınayanlar `CONCEPTS` üzerinde: yeni bir sayfa buraya yazılınca o testlerin hepsi ona
 * da koşar, spec dosyaları değişmez. Simülasyonsuz sayfanın fikstürü `ClassifyFixture`tır.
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
  /** Giriş cümlesinde geçmemesi gereken cevap sözcükleri ve cümlenin kurduğu soru */
  lede: { forbidden: readonly string[]; asks: string };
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
}

/** Simülasyona bağlı alanlar: simülasyonlu sayfada hepsi zorunludur (`ConceptFixture`), öbüründe yoktur. */
type LabField =
  | 'viewChunk' | 'sliders' | 'demo' | 'liveProbe' | 'unlock' | 'presets' | 'advanced' | 'taskAsk' | 'states' | 'legend' | 'tableEnd';

/** Simülasyonsuz sayfa (Katman C): laboratuvarın yerinde sınıflandırma alıştırması durur. `'classify' in page` iki türü ayırır. */
export interface ClassifyFixture extends Omit<ConceptFixture, LabField> {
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

export const BERNOULLI: ConceptFixture = {
  key: 'bernoulli',
  url: '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.bernoulli-equation',
  title: 'Bernoulli Denklemi',
  viewChunk: /\/_astro\/VenturiView\.[^/]+\.js$/,
  gate: { correct: 'Azalır', wrong: 'Artar', correctId: 'azalir' },
  sliders: [/Boğaz kesit alanı/, /Giriş hızı/],
  // Gösteri boğazı 20 cm²'ye daraltır.
  demo: { value: '20', valueText: /^20,0\scm²$/ },
  liveProbe: 'v2',
  quiz: {
    total: 4,
    numeric: true,
    /** Canlı maddenin cevabı sorudaki alan oranından hesaplanır. */
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /Azalır; çünkü/ }).click();
      const prompt = await quizItem(page, 2).locator('.prompt').innerText();
      const ratio = Number(/=\s*([\d,]+)/.exec(prompt)?.[1]?.replace(',', '.'));
      await submit(quizItem(page, 2).getByRole('textbox'), String(ratio * ratio).replace('.', ','));
      await quiz.getByRole('button', { name: 'Sıkıştırılamaz akış', exact: true }).click();
      await quiz.getByRole('button', { name: /Giriş ile boğaz arasındaki/ }).click();
    },
    wrong: [/^Artar; çünkü/, 'Daimi akış', /^Hız arttığı için/],
  },
  flashcards: 7,
  fadedFields: 2,
  unlock: { task: 'cap-yari', card: 'venturimetre' },
  // Hızlı hava: vakum ve sıkıştırılabilirlik, iki uyarı; 1280x800'de bölme ekranın altına taşar.
  taskAsk: true,
  presets: { calm: 'Düz boru', alert: 'Hızlı hava' },
  advanced: true,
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
  legend: [/^mavi: statik basınç/, /^turuncu: hız ve dinamik basınç$/, /^taralı: atmosfer basıncının altı/, /^gri taralı: kalıcı kayıp$/],
  tableEnd: 'Toplam',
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
    correctId: 'ayni',
  },
  sliders: [/Üst bölüm kesiti/, /Sıvı yüksekliği/],
  // Gösteri üst bölümü 0,2 m²'lik boruya daraltır.
  demo: { value: '0.2', valueText: /^0,2\sm²$/ },
  // Gösteriden önce 117,72 kN, sonra 29,43 kN.
  liveProbe: 'weight',
  quiz: {
    total: 3,
    numeric: true,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^Haksız; basınç yaklaşık 59\skPa artar/ }).click();
      await submit(quizItem(page, 2).getByRole('textbox'), '3,9');
      await quiz.getByRole('button', { name: /^Göstergeler aynı, teraziler farklı/ }).click();
    },
    wrong: [/^Haklı; artış/, /^Göstergeler de teraziler de/],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'az-su-buyuk-kuvvet', card: 'ince-boru' },
  // Dik çeperde taban kuvveti ağırlığa eşittir, uyarı yoktur; geniş haznede "Basamak taşıyor".
  taskAsk: true,
  presets: { calm: 'Dik çeperli depo', alert: 'Geniş hazne' },
  advanced: true,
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
  legend: [/^mavi: basınç/, /^yeşil: derinlik h/, /^F: sıvının tabana/, /^W: sıvının ağırlığı/, /^taralı: tavanın ya da basamağın/],
  tableEnd: 'Taban',
};

export const SUREKLILIK: ConceptFixture = {
  key: 'sureklilik',
  url: '/makine/akiskanlar-mekanigi/akis-kinematigi/sureklilik-denklemi/',
  topicUrl: '/makine/akiskanlar-mekanigi/akis-kinematigi/',
  id: 'me.fluid-mechanics.kinematics.continuity',
  title: 'Süreklilik Denklemi',
  viewChunk: /\/_astro\/ContinuityView\.[^/]+\.js$/,
  gate: { correct: '2 litre', wrong: '0,5 litre', correctId: 'ayni' },
  sliders: [/Orta bölümün kesit alanı/, /^Debi/],
  // Gösteri orta bölümü 20 cm²'den 5 cm²'ye daraltır.
  demo: { value: '5', valueText: /^5,0\scm²$/ },
  // Gösteriden önce 1,00 m/s, sonra 4,00 m/s.
  liveProbe: 'v2',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Kesitleri bilinmeden söylenemez', exact: true }).click();
      await quiz.getByRole('button', { name: /^1,5\sm\/s$/ }).click();
      await quiz.getByRole('button', { name: /^Hızlanır, önünde/ }).click();
    },
    wrong: [/^A, çünkü/, /^5\sm\/s$/, /^Yavaşlar, önünde/],
  },
  flashcards: 6,
  fadedFields: 2,
  unlock: { task: 'boru-sec', card: 'boru-secimi' },
  // Su sıkışmaz: hiçbir ayarda uyarı yoktur, uyarı açan hazır ayar da yoktur (F1).
  taskAsk: false,
  presets: { calm: 'Eşit kesitler', alert: null },
  advanced: false,
  states: [
    {
      // En büyük sayılar: en çok debi, en dar orta bölüm (8,00 m/s, 40,0 cm'lik dilim).
      name: 'debi en çok ve orta bölüm en darken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Dörtte bir kesit', exact: true }).click();
        await slider(page, SUREKLILIK, 1).fill('4');
        await expect(page.locator('.readout').first()).toContainText(/8,00\sm\/s/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // Orta bölüm en geniş hâlinde: borunun en yüksek çizimi ve en kısa dilimler. Durumlar art arda
      // da ulaşılır (`layout-robustness.spec.ts`); 2 L/s önce hazır ayarla gelir.
      name: 'orta bölüm en genişken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Eşit kesitler', exact: true }).click();
        await slider(page, SUREKLILIK, 0).fill('40');
        await expect(page.locator('.readout').first()).toContainText(/0,50\sm\/s/);
      },
    },
  ],
  // Doğru cevabın sözcükleri: debi aynı kalır, su dört kat hızlanır.
  lede: { forbidden: ['aynı', 'eşit', 'değiş', 'korun', 'hızlan', 'dört'], asks: 'ne kadar su geçer' },
  units: /\d\u202f(?:cm²|m²|m³\/s|m\/s|L\/s|litre|mm|cm)(?!\p{L})/u,
  legend: [/^dilim: her biri/, /^işaretli dilim:/, /^izler ve oklar: hız/, /^Çizimde borunun yüksekliği kesit alanıyla orantılıdır/],
  tableEnd: 'Debi Q = A·v',
};

export const UC_BASINC: ConceptFixture = {
  key: 'uc-basinc',
  url: '/makine/akiskanlar-mekanigi/bernoulli/statik-dinamik-durma-basinci/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.three-pressures',
  title: 'Statik, Dinamik ve Durma Basıncı',
  // Bernoulli ile aynı simülasyon; çizim sayfa düzeyindeki `sim.view.probes` seçeneğiyle ölçme tüplerini çizer.
  viewChunk: /\/_astro\/VenturiView\.[^/]+\.js$/,
  gate: { correct: 'Aynı yükseklikte', wrong: 'Boğazdaki tüpte', correctId: 'ayni' },
  sliders: [/Boğaz kesit alanı/, /Giriş hızı/],
  // Gösteri boğazı 12,5 cm²'ye daraltır.
  demo: { value: '12.5', valueText: /^12,5\scm²$/ },
  // Gösteriden önce 2,00 m/s, sonra 8,00 m/s.
  liveProbe: 'v2',
  quiz: {
    total: 4,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^4,5\skPa$/ }).click();
      await quiz.getByRole('button', { name: /^2\sm\/s$/ }).click();
      await quiz.getByRole('button', { name: /^52\skPa$/ }).click();
      await quiz.getByRole('button', { name: 'Aynı basıncı', exact: true }).click();
    },
    wrong: [/^44\skPa$/, /^4\skatını$/],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'hiz-olc', card: 'akarsu' },
  // Hazır ayarların hiçbiri vakumda ya da kavitasyonda durmaz; uyarılar yalnızca kaydırıcıyla açılır.
  taskAsk: false,
  presets: { calm: 'Daralmasız boru', alert: null },
  advanced: false,
  states: [
    {
      // Boğazda atmosferin altı: sol tüp boş ve "Vakum" uyarısı. Durumlar art arda da ulaşılır; hız önce
      // 2 m/s'ye döner (6 m/s'de aynı boğaz kavitasyon verir).
      name: 'boğazda vakum varken',
      async reach(page) {
        await slider(page, UC_BASINC, 1).fill('2');
        await slider(page, UC_BASINC, 0).fill('6');
        await expect(page.locator('.alerts .alert')).toContainText('Vakum.');
      },
    },
    {
      // En büyük sayılar: tablodaki üstü çizili hücreler ve en uzun uyarı.
      name: 'kavitasyon uyarısı açıkken',
      async reach(page) {
        await slider(page, UC_BASINC, 1).fill('6');
        await slider(page, UC_BASINC, 0).fill('2');
        await expect(page.locator('.alerts .alert--bad')).toContainText('Kavitasyon.');
      },
    },
  ],
  // Kapının doğru cevabı ve iki yanlış seçeneğin yeri: aynı, eşit, yüksek; boğaz.
  lede: { forbidden: ['aynı', 'eşit', 'yüksek', 'boğaz'], asks: 'neyi okur' },
  units: /\d\u202f(?:kPa|Pa|m\/s|cm²|cm|m)(?!\p{L})/u,
  // Ölçme tüpleri (`sim.view.probes`): sütunlu çizimin lejantı yerine tüplerin üç maddesi.
  legend: [
    /^sol tüp, çeperdeki delik: statik basınç p$/,
    /^sağ tüp, akışa bakan uç: durma basıncı p₀; turuncu kısım ½ρv²$/,
    /^boş sol tüp: basınç atmosferin altında$/,
  ],
  tableEnd: 'Durma basıncı p₀',
};

export const VENTURI_ETKISI: ConceptFixture = {
  key: 'venturi-etkisi',
  url: '/makine/akiskanlar-mekanigi/bernoulli/venturi-etkisi/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.venturi-effect',
  title: 'Venturi Etkisi ve Venturimetre',
  // Bernoulli ile aynı simülasyon; çizim sayfa düzeyindeki `sim.view.meter` seçeneğiyle fark basınç göstergesini çizer.
  viewChunk: /\/_astro\/VenturiView\.[^/]+\.js$/,
  gate: { correct: 'Dört katını', wrong: 'İki katını', correctId: 'dort-kat' },
  // Tek kontrol: boğaz sabittir, tutamaç yoktur.
  sliders: [/Giriş hızı/],
  // Gösteri giriş hızını 2 m/s'den 4 m/s'ye çıkarır.
  demo: { value: '4', valueText: /^4,00\sm\/s$/ },
  // Gösteriden önce 10,00 L/s, sonra 20,00 L/s. Fark (Δp) gövdede canlı yazılmaz: derlemede gösterinin
  // sonuyla yazılan 120 kPa, kilitli kapının altında doğru seçeneğin sayısını ele verirdi.
  liveProbe: 'q',
  quiz: {
    total: 4,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^3\skatına$/ }).click();
      await quiz.getByRole('button', { name: 'İkisinde aynı', exact: true }).click();
      await quiz.getByRole('button', { name: 'Farkın küçük bir kesri kadar', exact: true }).click();
      await quiz.getByRole('button', { name: 'Fark da kayıp da büyür', exact: true }).click();
    },
    wrong: [/^9\skatına$/, /^400\skPa'lık hatta$/, /^120\skPa'ya yakın$/],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'fark-iki-kat', card: 'venturimetre' },
  // Kayıplı ölçerde kalıcı kayıp uyarısı açılır; yarım debide uyarı yoktur.
  taskAsk: false,
  presets: { calm: 'Yarım debi', alert: 'Kayıplı ölçer' },
  advanced: false,
  states: [
    {
      // En büyük debi: ibre kadranın %90'ında, "Vakum" uyarısı. Durumlar art arda da ulaşılır; hattın
      // basıncı önce hazır ayarla 200 kPa'ya döner (400 kPa'da boğaz atmosferin altına inmez).
      name: 'boğazda vakum varken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Yarım debi', exact: true }).click();
        await slider(page, VENTURI_ETKISI, 0).fill('6');
        await expect(page.locator('.alerts .alert')).toHaveCount(1);
        await expect(page.locator('.alerts')).toContainText('Vakum.');
      },
    },
    {
      // En uzun uyarılar: kalıcı kayıp ve vakum birlikte; kadranda kırmızı kayıp işareti.
      name: 'kalıcı kayıp ve vakum uyarıları açıkken',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Kayıplı ölçer', exact: true }).click();
        await slider(page, VENTURI_ETKISI, 0).fill('6');
        await expect(page.locator('.alerts .alert')).toHaveCount(2);
        await expect(page.locator('.alerts')).toContainText('Kalıcı kayıp 27,0');
        // Göstergeli kipin kendi uyarısı: okunan farkın küçük bir kısmı kaybolur, çoğu geri kazanılır.
        // Sütunlu çizimin "fark ısıya dönüştü" cümlesi burada yanlıştır (K6).
        await expect(page.locator('.alerts')).toContainText('okunan farkın geri gelmeyen kısmı. Kalan 243,0');
        await expect(page.locator('.alerts')).not.toContainText('ısıya');
      },
    },
    {
      // Tablodaki en büyük sayılar: hattın basıncı 400 kPa, en büyük debi (toplam 418 kPa); uyarı yok. Hazır ayar
      // giriş hızını vermez, o anki duruma yama olarak uygulanır: tıklamadan önce kaydırıcı ne açılıştaki 2 ne
      // gösterinin sonundaki 4 olan 3,3 m/s'ye getirilir. Tıklamadan sonra kaydırıcı 3,3'te, fark (7500·3,3² Pa =
      // 81,7 kPa), not ve tuvalin ibre okuması aynı kalır; tablodaki giriş statik basıncı 400 kPa'ya çıkar.
      // Hazır ayar kaybı da kapatır: önceki durumdan (kayıplı) gelindiğinde tuvalin kayıp cümlesi kalkar, bu
      // yüzden tuval metninin yalnızca ibre okuması karşılaştırılır. Hazır ayar açılış durumunun üstüne
      // uygulansaydı kaydırıcı 2'ye, ibre 30 kPa'ya atlardı. Kaydırıcı ondan sonra en büyük hıza getirilir.
      name: 'hattın basıncı iki katıyken',
      async reach(page) {
        const readout = page.locator('.readout').first();
        const note = readout.locator('p.small');
        const inlet = readout.locator('tbody tr.row-static td').first();
        await slider(page, VENTURI_ETKISI, 0).fill('3.3');
        await expect(note).toContainText(/Δp = p₁ − p₂ = 81,7\skPa/);
        await expect(inlet).toHaveText(/^\s*200,0\skPa\s*$/);
        const noteBefore = await note.textContent();
        // Tuvalin ibre okuması: fark ve debi.
        const reading = /İbre Δp = [^;]+;[^.]+\./;
        const canvasReading = async () => (await canvas(page).getAttribute('aria-label'))?.match(reading)?.[0];
        const before = await canvasReading();
        expect(before).toMatch(/^İbre Δp = 81,7\skPa/);
        await page.locator('.controls').getByRole('button', { name: 'Hat basıncı iki katı', exact: true }).click();
        await expect(inlet).toHaveText(/^\s*400,0\skPa\s*$/);
        await expect(slider(page, VENTURI_ETKISI, 0)).toHaveValue('3.3');
        await expect(note).toHaveText(noteBefore ?? '');
        await expect.poll(canvasReading).toBe(before);
        await slider(page, VENTURI_ETKISI, 0).fill('6');
        await expect(page.locator('.readout').first().locator('tbody tr').last()).toContainText(/418,0\skPa/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
  ],
  // Kapının doğru cevabının sözcükleri: dört kat, kare yasası.
  lede: { forbidden: ['dört', 'kare', 'kat'], asks: 'ölçebilir misin' },
  units: /\d\u202f(?:kPa|Pa|m\/s|L\/s|cm²|m²|m³\/s)(?!\p{L})/u,
  // Fark basınç göstergesi (`sim.view.meter`): sütunlu çizimin lejantı yerine göstergenin üç maddesi.
  legend: [
    /^ince borular: girişteki \(\+\) ve boğazdaki \(−\) çeper delikleri$/,
    /^iç bölmeler: okunan fark Δp = p₁ − p₂$/,
    /^dış bölmeler: debi Q; kesikli ibre: Q\/2'deki fark$/,
  ],
  tableEnd: 'Toplam',
};

/** Pitot sayfasının değer tablosunda bir satırın değeri (başlığıyla bulunur). */
const pitotRow = (page: Page, label: string): Locator =>
  page.locator('.readout table').first().locator('tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const PITOT: ConceptFixture = {
  key: 'pitot',
  url: '/makine/akiskanlar-mekanigi/bernoulli/pitot-tupu/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.pitot-tube',
  title: 'Pitot Tüpü ve Hız Göstergesi',
  // Bernoulli ile aynı simülasyon; çizim sayfa düzeyindeki `sim.view.pitot` seçeneğiyle hava akımında
  // Pitot-statik sondayı ve şerit göstergeyi çizer. Akışkan havadır, seçilen şey irtifadır.
  viewChunk: /\/_astro\/VenturiView\.[^/]+\.js$/,
  gate: { correct: "50 m/s'den az", wrong: 'Yine 50 m/s', correctId: 'az' },
  // Kaydırıcı tektir (gerçek hava hızı); irtifa üç seçenekli bir seçimdir.
  sliders: [/Gerçek hava hızı/],
  // Gösteri 6 km'de gerçek hava hızını 50 m/s'den 74 m/s'ye çıkarır; hiçbir görevin hedefinde bitmez.
  demo: { value: '74', valueText: /^74,0\sm\/s$/ },
  // Gövdedeki tek canlı değer gerçek hava hızıdır; kapının cevabı olan gösterge hızı canlı yazılmaz.
  liveProbe: 'v1',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Yalnızca havanın yoğunluğuna ve hıza', exact: true }).click();
      await quiz.getByRole('button', { name: /^Yaklaşık 5,5 ve 11,1\sm\/s$/ }).click();
      await quiz.getByRole('button', { name: /^68,1\sm\/s$/ }).click();
    },
    // Her biri bağlı olduğu yanılgının cevabı: dış basınç düşünce fark büyür; gösterge gerçek hızı okur;
    // taşıma gerçek hıza bağlıdır.
    wrong: ['Dış basınç düşünce fark büyür', /^İkisinde de sıfır$/, /^50\sm\/s$/],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'gosterge-50', card: 'ias-tas' },
  taskAsk: false,
  // Hiçbir durumda uyarı yoktur: her irtifada ve hızda Ma < 0,3 (derleme testi).
  presets: { calm: 'Deniz seviyesi, 50 m/s', alert: null },
  advanced: false,
  states: [
    {
      // Kapının sorusu açılış durumunun kendisidir: kilitliyken tablo göstergeden türeyen okumaları yazmaz,
      // tuvalin metni de okumayı söylemez. Kilitli sayfa, öğrencinin açtığı sayfaya dokunmadan, depoyu
      // paylaşmayan yeni bir ziyaretçide açılır; ardından açık sayfada okumaların yazıldığı doğrulanır.
      name: 'kapı kilitliyken okumalar görünmez',
      async reach(page) {
        const browser = page.context().browser();
        if (!browser) throw new Error('pitot: tarayıcıya ulaşılamadı');
        const visitor = await browser.newContext();
        try {
          const fresh = await visitor.newPage();
          // Tuvalin çizdiği son kare kaydedilir: kilit görünümden çizime de geçmeli (tablo ve metin yetmez).
          await recordCanvas(fresh);
          await fresh.goto(new URL(PITOT.url, page.url()).href);
          await islandsSettled(fresh);
          await expect(fresh.locator('.gate')).not.toHaveClass(/answered/);
          // Görünmeyen tuval çizilmez: kaydı okumadan önce tuval ekrana getirilir.
          await canvas(fresh).scrollIntoViewIfNeeded();
          await expect
            .poll(async () => (await recordedFrame(fresh)).texts.map((text) => text.text).join(' | '), { message: 'kilitli tuvalin yazıları' })
            .toMatch(/gösterge/u);
          const drawn = (await recordedFrame(fresh)).texts.map((text) => text.text);
          expect(drawn.filter((text) => /\d[\s\u202f](?:Pa|m\/s)$/u.test(text)), 'kilitli tuvalde sayısal okuma').toEqual([]);
          for (const label of ['Okunan fark', 'Gösterge hızı', 'Açıklık']) {
            await expect(pitotRow(fresh, label), label).toHaveText(/^\s*—\s*$/);
          }
          await expect(pitotRow(fresh, 'Gerçek hava hızı')).toHaveText(/^\s*50,0\sm\/s\s*$/);
          await expect(canvas(fresh)).toHaveAttribute('aria-label', /Okumalar tahminden sonra görünür\.$/);
          await expect(canvas(fresh)).not.toHaveAttribute('aria-label', /\d/);
        } finally {
          await visitor.close();
        }
        for (const label of ['Okunan fark', 'Gösterge hızı', 'Açıklık']) {
          await expect(pitotRow(page, label), label).toHaveText(/\d/);
        }
      },
    },
    {
      // Tek hazır ayar: deniz seviyesinde ibre ile pembe işaret çakışır, gösterge gerçek hızı yazar.
      name: 'deniz seviyesi hazır ayarı',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: PITOT.presets.calm!, exact: true }).click();
        await expect(slider(page, PITOT)).toHaveValue('50');
        await expect(pitotRow(page, 'İrtifa')).toHaveText(/^\s*0\skm\s*$/);
        await expect(pitotRow(page, 'Okunan fark')).toHaveText(/^\s*1531\sPa\s*$/);
        await expect(pitotRow(page, 'Gösterge hızı')).toHaveText(/^\s*50,0\sm\/s\s*$/);
        await expect(pitotRow(page, 'Açıklık')).toHaveText(/^\s*0,0\sm\/s\s*$/);
        await expect(canvas(page)).toHaveAttribute('aria-label', /Deniz seviyesinde ibre ile pembe işaret aynı yerde\./);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // En büyük açıklık ve tablodaki en uzun değerler: 6 km, 80 m/s (ikinci görevin bölgesi).
      name: '6 km ve en büyük hızdayken',
      async reach(page) {
        await page.locator('label.segment', { hasText: /\b6\skm\b/ }).click();
        await slider(page, PITOT).fill('80');
        await expect(pitotRow(page, 'Okunan fark')).toHaveText(/^\s*2111\sPa\s*$/);
        await expect(pitotRow(page, 'Açıklık')).toHaveText(/^\s*21,3\sm\/s\s*$/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
  ],
  // Kapının sözcükleri; "az" yok ("yazar" içinde geçer). Cümle bir hız yazıldığını söyler, hangisini değil.
  lede: { forbidden: ['fazla', 'yine', 'aynı', 'seyrek', 'küçük', 'düşük'], asks: 'bir hız yazar' },
  units: /\d\u202f(?:Pa|kPa|m\/s|kg\/m³|km|K)(?!\p{L})/u,
  // Pitot sondası (`sim.view.pitot`): sütunlu çizimin lejantı yerine göstergenin ve sondanın üç maddesi.
  legend: [
    /^turuncu bant ve beyaz ibre: okunan fark Δp = p₀ − p; üst yazılar onu deniz seviyesi havasıyla hıza çevirir$/,
    /^pembe işaret: gerçek hava hızı, aynı yazılara göre$/,
    /^sonda: durma deliği p₀ \(turuncu\), statik delikler p \(mavi\)$/,
  ],
  // Pitot tablosu tek sütunludur; son satır gerçek hız ile gösterge hızı arasındaki açıklık.
  tableEnd: 'Açıklık V − V_g',
};

/** Sifon sayfasının değer tablosunda bir satırın değeri (başlığıyla bulunur). */
const sifonRow = (page: Page, label: string): Locator =>
  page.locator('.readout table').first().locator('tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const SIFON: ConceptFixture = {
  key: 'sifon',
  url: '/makine/akiskanlar-mekanigi/bernoulli/torricelli-ve-sifon/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.torricelli-and-siphon',
  title: 'Torricelli Yasası ve Sifon',
  // Dördüncü simülasyon: depo, duvardaki delik, sifon hortumu ve buhar basıncının tavan çizgisi.
  viewChunk: /\/_astro\/SiphonView\.[^/]+\.js$/,
  gate: { correct: 'Değişmez', wrong: 'Azalır', correctId: 'degismez' },
  // İlki gösterinin oynattığı tepe yüksekliği H, ikincisi çıkış derinliği h.
  sliders: [/Tepenin yüzeyin üstündeki yüksekliği/, /Çıkışın yüzeyin altındaki derinliği/],
  // Gösteri tepeyi 2 m'den 8 m'ye çıkarır; çıkış 1 m'de kalır.
  demo: { value: '8', valueText: /^8,0\sm$/ },
  // Gövdedeki tek canlı değer tepe ile çıkış arasıdır (gösteriden önce 3,0 m, sonra 9,0 m); kapının cevabı
  // olan hız canlı yazılmaz.
  liveProbe: 'crestAboveOutlet',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Dörtte birine inmiş', exact: true }).click();
      await quiz.getByRole('button', { name: /^4,95\sm\/s$/ }).click();
      await quiz.getByRole('button', { name: 'Ucunu daha aşağı indiririm', exact: true }).click();
    },
    // Her biri bağlı olduğu yanılgının cevabı: hız derinlikle orantılı; h tepeden ölçülür; tepe hızı belirler.
    wrong: ['Yarısına inmiş', /^9,13\sm\/s$/, 'Hortumu daha alçaktan geçiririm'],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'hizli-jet', card: 'akvaryum' },
  taskAsk: false,
  // İki hazır ayarın ikisi de bir bölge uyarısı açar: uyarısız adım açılış durumunda koşar.
  presets: { calm: null, alert: 'Sınıra yakın' },
  advanced: false,
  states: [
    {
      // Geçersiz bölge: sifonun hızı ve tepe basıncı "—", kırmızı uyarı; delik akar.
      name: 'tepe buhar basıncına inmişken (geçersiz bölge)',
      async reach(page) {
        await slider(page, SIFON, 1).fill('1');
        await slider(page, SIFON, 0).fill('9.5');
        await expect(page.locator('.alerts .alert--bad')).toContainText('model bu bölgeyi hesaplamaz. Delik akmayı sürdürür.');
        await expect(sifonRow(page, 'Sifondan çıkış hızı')).toHaveText(/^\s*—\s*$/);
        await expect(sifonRow(page, 'Tepede mutlak basınç')).toHaveText(/^\s*—\s*$/);
        await expect(sifonRow(page, 'Tepede gösterge basıncı')).toHaveText(/^\s*—\s*$/);
        await expect(sifonRow(page, 'Delikten çıkış hızı')).toHaveText(/^\s*4,43\sm\/s\s*$/);
      },
    },
    {
      // Akış yok: çıkış yüzeyin 0,5 m üstünde; iki hız 0, tepe basıncı yok.
      name: 'çıkış yüzeyin üstündeyken (akış yok)',
      async reach(page) {
        await slider(page, SIFON, 0).fill('2');
        await slider(page, SIFON, 1).fill('-0.5');
        await expect(page.locator('.alerts')).toContainText('Çıkış yüzeyden aşağıda değil');
        // Ekran okuyucu eksi işaretli derinlik okumaz (T26): kaydırıcının değer metni sözle.
        await expect(slider(page, SIFON, 1)).toHaveAttribute('aria-valuetext', 'yüzeyin 0,5\u202fm üstünde');
        await expect(sifonRow(page, 'Sifondan çıkış hızı')).toHaveText(/^\s*0,00\sm\/s\s*$/);
        await expect(sifonRow(page, 'Tepede mutlak basınç')).toHaveText(/^\s*—\s*$/);
        await expect(sifonRow(page, 'Tepede gösterge basıncı')).toHaveText(/^\s*—\s*$/);
      },
    },
    {
      // En büyük hız ve en uzun şüpheli uyarı: h 2,5 m, tepe sınıra 1 m'den yakın (7,2 m).
      name: 'en derin çıkış, sınıra yakınken',
      async reach(page) {
        await slider(page, SIFON, 1).fill('2.5');
        await slider(page, SIFON, 0).fill('7.2');
        await expect(page.locator('.alerts .alert--warn')).toContainText('buhar basıncı sınırına');
        await expect(sifonRow(page, 'Sifondan çıkış hızı')).toHaveText(/^\s*7,00\sm\/s\s*$/);
      },
    },
  ],
  // Doğru cevabın sözcükleri (hız aynı kalır) ve iki yanlışın yönü; cümle yalnızca soruyu kurar.
  lede: { forbidden: ['değiş', 'aynı', 'sabit', 'azal', 'artar', 'yavaş', 'hızlan'], asks: 'hızını hangi yükseklik belirler?' },
  units: /\d\u202f(?:kPa|Pa|m\/s|m)(?!\p{L})/u,
  legend: [
    /^Jetler 0,35\ss uçuş boyunca çizilir: boyu hızla orantılı$/,
    /^h: yüzeyden çıkışa düşü; delik ve sifonun ucu aynı derinlikte$/,
    /^Kırmızı çizgi: tepe buraya çıkarsa basıncı buhar basıncına iner\. Aradaki açıklık basınç payıdır$/,
  ],
  tableEnd: 'Tepe ile çıkış arası H + h',
};

/** Eğri akım çizgileri sayfasının değer tablosunda bir satırın değeri (başlığıyla bulunur). */
const egriRow = (page: Page, label: string): Locator =>
  page.locator('.readout table').first().locator('tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const EGRI: ConceptFixture = {
  key: 'egri',
  url: '/makine/akiskanlar-mekanigi/bernoulli/egri-akim-cizgileri/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.normal-pressure-gradient',
  title: 'Eğri Akım Çizgileri ve Coanda Etkisi',
  // Beşinci simülasyon: eğri levhayı izleyen hava jeti, basınç düşüşü okları ve levhaya net kuvvet.
  viewChunk: /\/_astro\/WalljetView\.[^/]+\.js$/,
  gate: { correct: 'Aynı', wrong: 'Düşük', correctId: 'ayni' },
  // İlki gösterinin oynattığı eğrilik yarıçapı R, ikincisi jet hızı V.
  sliders: [/Eğrilik yarıçapı/, /Jet hızı/],
  // Gösteri levhayı kıvırır: R 100 mm'den 55 mm'ye; jet 25 m/s'de kalır.
  demo: { value: '55', valueText: /^55\smm$/ },
  // Gövdedeki iki canlı değer eğri bölümün farkı ve kuvvettir; kapının cevabı (düz bölümde fark yok) canlı yazılmaz.
  liveProbe: 'deltaP',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Yüksek', exact: true }).click();
      await quiz.getByRole('button', { name: 'Suya doğru çekilir', exact: true }).click();
      await quiz.getByRole('button', { name: "B'de: V²/R oranı daha büyük", exact: true }).click();
    },
    // Her biri bağlı olduğu yanılgının cevabı: hızlı jetin basıncı düşük; jet yüzeye bastırır; hızlı jetin farkı büyük.
    wrong: ['Düşük: jet hızlı akıyor', 'Sudan uzağa itilir', "A'da: jet daha hızlı akıyor"],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'duzlestir', card: 'uflenen-kagit' },
  taskAsk: false,
  // Aralık ince jet sınırında kesilir: hiçbir durumda uyarı yoktur (derleme testi).
  presets: { calm: 'Üflenen kâğıt', alert: null },
  advanced: false,
  states: [
    {
      // Tam ölçek: en hızlı jet, en keskin kıvrım. En uzun oklar ve tablodaki en uzun değerler.
      name: 'en hızlı jet ve en keskin kıvrımdayken',
      async reach(page) {
        await slider(page, EGRI, 1).fill('30');
        await slider(page, EGRI, 0).fill('35');
        await expect(egriRow(page, 'Yüzeyde basınç düşüşü')).toHaveText(/^\s*154\sPa\s*$/);
        await expect(egriRow(page, 'Levhaya net kuvvet')).toHaveText(/^\s*292\smN\s*$/);
        await expect(egriRow(page, 'Jetin dönme açısı')).toHaveText(/^\s*65°\s*$/);
        await expect(egriRow(page, 'Kalınlık / yarıçap')).toHaveText(/^\s*0,14\s*$/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // En küçük okumalar: en yavaş jet, en geniş kıvrım (oklar 2-4 px).
      name: 'en yavaş jet ve en geniş kıvrımdayken',
      async reach(page) {
        await slider(page, EGRI, 1).fill('10');
        await slider(page, EGRI, 0).fill('200');
        await expect(egriRow(page, 'Yüzeyde basınç düşüşü')).toHaveText(/^\s*3\sPa\s*$/);
        await expect(egriRow(page, 'Levhaya net kuvvet')).toHaveText(/^\s*6\smN\s*$/);
        await expect(egriRow(page, 'Jetin dönme açısı')).toHaveText(/^\s*11°\s*$/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // Kâğıt kartının hazır ayarı: iki kontrol birden değişir.
      name: '"Üflenen kâğıt" hazır ayarı',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: EGRI.presets.calm!, exact: true }).click();
        await expect(slider(page, EGRI)).toHaveValue('60');
        await expect(slider(page, EGRI, 1)).toHaveValue('10');
        await expect(egriRow(page, 'Yüzeyde basınç düşüşü')).toHaveText(/^\s*10\sPa\s*$/);
        await expect(egriRow(page, 'Levhaya net kuvvet')).toHaveText(/^\s*20\smN\s*$/);
      },
    },
  ],
  // Doğru cevabın (aynı, fark yok, çevre basıncı) ve iki yanlışın sözcükleri; cümle yalnızca gözlemi söyler.
  lede: { forbidden: ['aynı', 'eşit', 'çevre', 'fark', 'düşük', 'yüksek', 'basınç', 'bastır', 'emer', 'çeker'], asks: 'şeridi ne kaldırır?' },
  units: /\d\u202f(?:Pa|mN|m\/s|mm|N)(?!\p{L})/u,
  legend: [
    /^Hava jeti, 5\smm kalınlığında: levhayı sonuna kadar izlediği varsayılır$/,
    /^Yüzeyde basınç düşüşü \(çekme\): ok boyu farkla orantılı$/,
    /^Levhaya etkiyen net kuvvet$/,
  ],
  tableEnd: 'Kalınlık / yarıçap t/R',
};

/** Kanat sayfasının değer tablosunda bir satırın değeri (başlığının başıyla bulunur). */
const kanatRow = (page: Page, label: string): Locator =>
  page
    .locator('.readout table')
    .first()
    .locator('tr', { has: page.locator('th', { hasText: new RegExp(`^\\s*${label}`) }) })
    .locator('td');

/** Kanat seçimi: radyo düğmesi (etiketiyle). */
const kanatProfile = (page: Page, name: string): Locator => page.locator('.controls').getByRole('radio', { name, exact: true });

/** Kanadı öğrencinin yaptığı gibi seçer: radyo düğmesi görsel olarak gizlidir, etiketine tıklanır. */
async function chooseKanat(page: Page, name: string): Promise<void> {
  await page.locator('.controls').getByText(name, { exact: true }).click();
  await expect(kanatProfile(page, name)).toBeChecked();
}

export const KANAT: ConceptFixture = {
  key: 'kanat',
  url: '/makine/akiskanlar-mekanigi/bernoulli/kanat-tasimasi/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.airfoil-lift',
  title: 'Kanat Nasıl Taşıma Üretir? Eşit Geçiş Süresi Yanılgısı',
  // Altıncı simülasyon: Joukowski kanadı, kanatta ikiye bölünen duman çizgisi ve sabit ölçekli taşıma oku.
  viewChunk: /\/_astro\/AirfoilView\.[^/]+\.js$/,
  gate: { correct: 'Üstteki önce varır', wrong: 'Aynı anda varırlar', correctId: 'ust' },
  // Tek sayısal kaydırıcı: hücum açısı (kanat, radyo düğmeleriyle seçilir).
  sliders: [/Hücum açısı/],
  // Gösteri hücum açısını 4°'den 8°'ye büyütür; kaydırıcı sözle okunur.
  demo: { value: '8', valueText: /^burun 8°\syukarı$/ },
  // Gövdedeki canlı değer taşımanın büyüklüğüdür; kapının cevabı (varış farkı) canlı yazılmaz.
  liveProbe: 'liftAbs',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Onda birinden azı', exact: true }).click();
      await quiz.getByRole('button', { name: 'İkisi de geçerli', exact: true }).click();
      await quiz.getByRole('button', { name: 'Basınç: akış yönünde artıyor', exact: true }).click();
    },
    // Her biri bağlı olduğu yanılgının cevabı: eşit geçiş süresi, Bernoulli ya da Newton, hız basıncı düşürür.
    wrong: ['Tamamı', 'Newton haklı; Bernoulli geçersiz', 'Hiçbir kuvvet: yavaşladığı için basınç artar'],
  },
  flashcards: 3,
  fadedFields: 1,
  unlock: { task: 'asagi', card: 'yaris-kanadi' },
  taskAsk: false,
  // Aralık modelin savunulabildiği yerde kesilir: hiçbir durumda uyarı yoktur (derleme testi).
  presets: { calm: 'Simetrik kanat', alert: null },
  advanced: false,
  states: [
    {
      // En büyük aşağı taşıma: sırtüstü kanat, burun 10° aşağı. Tablonun en uzun değerleri ve aşağı ok.
      name: 'sırtüstü kanat burun 10° aşağıyken',
      async reach(page) {
        await chooseKanat(page, 'Sırtüstü');
        await slider(page, KANAT).fill('-10');
        await expect(kanatRow(page, 'Firar kenarına varış')).toHaveText(/^\s*alttaki 20,1\sms önce\s*$/);
        await expect(kanatRow(page, 'Taşıma \\(model\\)')).toHaveText(/^\s*898\sN\/m aşağı\s*$/);
        await expect(kanatRow(page, 'Eşit geçiş kuramının taşıması')).toHaveText(/^\s*17\sN\/m aşağı\s*$/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // En büyük yukarı taşıma: kamburlu kanat, burun 10° yukarı.
      name: 'kamburlu kanat burun 10° yukarıyken',
      async reach(page) {
        await chooseKanat(page, 'Kamburlu');
        await slider(page, KANAT).fill('10');
        await expect(kanatRow(page, 'Firar kenarına varış')).toHaveText(/^\s*üstteki 20,1\sms önce\s*$/);
        await expect(kanatRow(page, 'Taşıma \\(model\\)')).toHaveText(/^\s*898\sN\/m yukarı\s*$/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // "Sıfır taşıma" hazır ayarı: iki kontrol birden değişir; ok yok, ayraç neredeyse kapanmış.
      name: '"Sıfır taşıma" hazır ayarı',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Sıfır taşıma', exact: true }).click();
        await expect(slider(page, KANAT)).toHaveValue('-4');
        await expect(kanatProfile(page, 'Kamburlu')).toBeChecked();
        await expect(kanatRow(page, 'Firar kenarına varış')).toHaveText(/^\s*üstteki 0,4\sms önce\s*$/);
        await expect(kanatRow(page, 'Taşıma \\(model\\)')).toHaveText(/^\s*0\sN\/m\s*$/);
      },
    },
  ],
  // Doğru cevabın (üstteki önce, erken) ve iki yanlışın (aynı anda, alttaki) sözcükleri; kopukluk ve buluşma da yok.
  lede: { forbidden: ['önce', 'aynı', 'erken', 'buluş', 'birleş', 'kopa', 'kopu', 'üstte', 'altta'], asks: 'firar kenarında ne olur?' },
  units: /\d\u202f(?:ms|N\/m|m\/s|m)(?!\p{L})/u,
  legend: [/^Kanadın üstünden geçen duman$/, /^Kanadın altından geçen duman$/, /^Taşıma \(model\): ok boyu taşımayla orantılı$/],
  tableEnd: 'Hava hızı, veter',
};

/** Rezonans: okuma tablosunun satırı. */
const rezonansRow = (page: Page, label: RegExp): Locator =>
  page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const REZONANS: ConceptFixture = {
  key: 'rezonans',
  url: '/makine/mekanik-titresimler/zorlanmis-titresim/rezonans-ve-faz/',
  topicUrl: '/makine/mekanik-titresimler/zorlanmis-titresim/',
  id: 'me.vibrations.forced.resonance-and-phase',
  title: 'Rezonans ve Faz',
  viewChunk: /\/_astro\/ResonanceView\.[^/]+\.js$/,
  gate: { correct: 'Küçük genlikle, kuvvete zıt yönde', wrong: 'Büyük genlikle, kuvvetle aynı yönde', correctId: 'zit' },
  sliders: [/Frekans oranı/, /Sönüm oranı/],
  // Gösteri frekansı rezonansın içinden geçirir ve kapının sorduğu üç katta durur.
  demo: { value: '3', valueText: /^3,00$/ },
  // Gövdedeki canlı değerler r ve 1/(2ζ)'dır; kapının cevabı (M ve φ) canlı yazılmaz.
  liveProbe: 'r',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^12,5\skatı$/ }).click();
      await quiz.getByRole('button', { name: 'Gecikmenin çeyrek tur olduğu frekans', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yaklaşık beşte birine düşer', exact: true }).click();
    },
    wrong: ['Sonsuz katı', 'Gecikmenin sıfır olduğu frekans', 'Yaklaşık iki katına çıkar'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'buyut', card: 'camasir' },
  taskAsk: false,
  presets: { calm: 'Tam rezonans', alert: null },
  advanced: false,
  states: [
    {
      // En büyük genlik: en küçük sönüm, r = 1.
      name: 'en hafif sönümle doğal frekansta',
      async reach(page) {
        await slider(page, REZONANS).fill('1');
        await slider(page, REZONANS, 1).fill('0.1');
        await expect(rezonansRow(page, /^\s*Genlik oranı/)).toHaveText('5,00');
        await expect(rezonansRow(page, /Faz açısı/)).toHaveText('90°');
      },
    },
    {
      name: '"Ağır sönüm" hazır ayarı (tepe yok)',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Ağır sönüm', exact: true }).click();
        await expect(rezonansRow(page, /Eğrinin tepesi/)).toHaveText('tepe yok');
        await expect(rezonansRow(page, /^\s*Genlik oranı/)).toHaveText('0,91');
      },
    },
  ],
  lede: { forbidden: ['zıt', 'ters yön', 'küçü', 'büyü', 'birlikte', 'azal', 'genlik'], asks: 'salıncak ne yapar?' },
  units: /\d\u202f(?:rad\/s|N\/m|N|mm|kg)(?!\p{L})/u,
  legend: [/^Kuvvet F: ok ve uzun ibre$/, /^Kütlenin yer değiştirmesi x:/, /^Faz açısı φ:/, /^Kesikli dikey çizgi: doğal frekans/],
  tableEnd: 'r = 1 iken genlik oranı 1/(2ζ)',
};

export const GUNLUK: ClassifyFixture = {
  key: 'gunluk',
  url: '/makine/akiskanlar-mekanigi/bernoulli/gunluk-hayatta-bernoulli/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.everyday-gallery',
  title: 'Günlük Hayatta Bernoulli: Doğru ve Yanlış Örnekler',
  gate: { correct: 'Daha yüksek', wrong: 'Daha düşük', correctId: 'yuksek' },
  classify: [
    {
      id: 'vantilator',
      title: 'Vantilatörün rüzgârı',
      answers: ['2 Enerjisi aynı mı?'],
      verdict: 'Yanlış atfedilir',
      replies: ['Evet', 'Hayır', 'Hayır'],
      feedback: [
        '“Aynı akış mı?” sorusunun cevabı “evet”. Hava arkadan gelir',
        '“Hızın nedeni belli mi?” sorusunun cevabı “hayır”, ama ilk “hayır” bu değil. İki yer arasında dar geçit yok',
      ],
      result: ['2. soruda takılıyor.', 'Hava yolda fandan enerji alır.', 'fandan uzakta basınç'],
      between: 'arada fan: enerji ekler',
      mark: 'machine',
    },
    {
      id: 'donen-top',
      title: 'Dönen top',
      answers: ['3 Hızın nedeni belli mi?'],
      verdict: 'Kısmen',
      replies: ['Evet', 'Evet', 'Hayır'],
      feedback: ['cevabı “evet”. Topla birlikte gidersen', 'cevabı “evet”. Arada fan ya da pompa yok'],
      result: ['3. soruda takılıyor.', 'İki yanda geçit aynı', 'hız farkının nedenini söylemez'],
      between: 'tek akış, ama neden hızlı?',
    },
    {
      id: 'kapak',
      title: 'Daralmış kalp kapağı',
      answers: [PASSES_NAME],
      verdict: 'Gerçekten bu ilke',
      replies: ['Evet', 'Evet', 'Evet'],
      feedback: ["cevabı “evet”. Kan 1'den 2'ye akar.", 'cevabı “evet”. Yol kısa ve akış hızlanıyor'],
      result: ['Üç sorudan da geçiyor.', 'Kan atımlı akar'],
      between: 'tek akış, dar geçit',
    },
    {
      id: 'kurutma',
      title: 'Saç kurutma makinesinde top',
      answers: ['1 Aynı akış mı?', '2 Enerjisi aynı mı?'],
      verdict: 'Yanlış atfedilir',
      replies: ['Hayır', 'Hayır', 'Hayır'],
      feedback: ['cevabı “hayır”, ama ilk “hayır” bu değil. Jeti dar bir geçit değil', 'Üç sorudan en az birinin cevabı “hayır”.'],
      result: ['1. soruda takılıyor (2. soru da doğru cevaptır).', 'iki ayrı havadır.', 'fan ona enerji verir.', 'Jetin topu neden sardığı'],
      between: 'ayrı hava, arada fan',
      mark: 'break',
    },
    {
      id: 'meme',
      title: 'Yangın hortumunun memesi',
      answers: [PASSES_NAME],
      verdict: 'Gerçekten bu ilke',
      replies: ['Evet', 'Evet', 'Evet'],
      feedback: ['cevabı “evet”. Su hortumdan', 'cevabı “evet”. Meme kısa ve düzgün'],
      result: ['Üç sorudan da geçiyor.', 'Daralma suyu hızlanmaya zorlar'],
      between: 'tek akış, dar geçit',
    },
  ],
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^2\sm\/s/ }).click();
      await quiz.getByRole('button', { name: /^Hayır: tepki/ }).click();
      await quiz.getByRole('button', { name: /^Boğazdan önce/ }).click();
    },
    wrong: [/^9,2/, /^Hayır: taşıma/, /^Düşük basınç/],
  },
  flashcards: 4,
  fadedFields: 1,
  lede: { forbidden: ['düşük', 'yüksek', 'aynı', 'basınç'], asks: 'hangisinde bu doğru?' },
  units: /\d\u202f(?:m\/s|Pa|kPa|mmHg)(?!\p{L})/u,
};

/** Mohr sayfasının değer tablosunda bir satırın değeri (simgesiyle bulunur). */
const mohrRow = (page: Page, symbol: string): Locator =>
  page.locator('.readout tr', { has: page.locator('.symbol', { hasText: new RegExp(`^${symbol}$`) }) }).locator('td');

export const MOHR: ConceptFixture = {
  key: 'mohr',
  url: '/makine/mukavemet/gerilme-donusumu/mohr-dairesi/',
  topicUrl: '/makine/mukavemet/gerilme-donusumu/',
  id: 'me.mechanics-of-materials.stress-transformation.mohrs-circle',
  title: 'Mohr Dairesi',
  // Yedinci simülasyon: dönen gerilme elemanı ve Mohr dairesi.
  viewChunk: /\/_astro\/MohrView\.[^/]+\.js$/,
  gate: { correct: "45°'de, 50\u202fMPa", wrong: 'Yalnızca çekiliyor, kayma yok', correctId: 'kirkbes' },
  sliders: [/Elemanın dönme açısı/, /x yüzünde normal gerilme/, /Uygulanan kayma gerilmesi/],
  demo: { value: '45', valueText: /^saat yönünün tersine 45°$/ },
  liveProbe: 'twoTheta',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Saat yönünün tersine 35° döndürürüm', exact: true }).click();
      await quiz.getByRole('button', { name: /^Normal 50\sMPa, kayma 30\sMPa$/ }).click();
      await quiz.getByRole('button', { name: /^60\sMPa kayma, normal gerilme yok$/ }).click();
    },
    wrong: ['Saat yönünün tersine 70° döndürürüm', /^Normal 0\sMPa, kayma 30\sMPa$/, /^60\sMPa normal gerilme, kayma yok$/],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'asal', card: 'mil' },
  taskAsk: false,
  // Model her durumda kesindir: hiçbir hazır ayarda uyarı yoktur.
  presets: { calm: 'Saf kayma', alert: null },
  advanced: true,
  states: [
    {
      // En büyük daire ve tablonun en uzun değerleri: iki uçta zıt işaretli yük ve eksi kayma.
      name: 'en büyük dairede',
      async reach(page) {
        await openAdvanced(page);
        await slider(page, MOHR, 1).fill('-100');
        await slider(page, MOHR, 2).fill('-50');
        await page.getByRole('slider', { name: /y yüzünde normal gerilme/ }).fill('100');
        await slider(page, MOHR).fill('167');
        await expect(mohrRow(page, 'R')).toHaveText(/^\s*112\sMPa\s*$/);
        await expect(mohrRow(page, 'σx′')).toHaveText(/^\s*−68\sMPa\s*$/);
        await expect(page.locator('.alerts')).toHaveCount(0);
      },
    },
    {
      // Daire bir noktadır: açı tanımsız yazılır.
      name: '"Her yönde eşit çekme" hazır ayarı',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Her yönde eşit çekme', exact: true }).click();
        await expect(mohrRow(page, 'R')).toHaveText(/^\s*0\sMPa\s*$/);
        await expect(mohrRow(page, 'θp')).toHaveText(/tanımsız/);
      },
    },
  ],
  lede: { forbidden: ['kayma', '45', '50', 'yarı', 'çekil'], asks: 'tek bir çizimde görebilir misin?' },
  units: /\d\u202fMPa(?!\p{L})/u,
  legend: [/^Normal gerilme: ok boyu gerilmeyle orantılı$/, /^Kayma gerilmesi: yüz boyunca$/, /^Dönüş: elemanda θ, dairede 2θ; boş halka θ = 0$/],
  tableEnd: 'σ₁ düzleminin açısı θp',
};

/** Kolun diyagramında bir seçimi yapar: önce kesimin düğmesi, sonra kuvvetin düğmesi. */
export async function chooseForce(page: Page, site: 'Mafsal' | 'Halat' | 'Askı' | 'Başka', force: string): Promise<void> {
  await page.locator('.build .site', { hasText: site }).click();
  const pick = page.locator('.build .pick', { hasText: force });
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
}
export const dropArm = (page: Page) => page.getByRole('button', { name: 'Kolu bırak', exact: true }).click();

export const SERBEST: ConceptFixture = {
  key: 'serbest-cisim',
  url: '/makine/statik/denge/serbest-cisim-diyagrami/',
  topicUrl: '/makine/statik/denge/',
  id: 'me.statics.equilibrium.free-body-diagram',
  title: 'Serbest Cisim Diyagramı',
  viewChunk: /\/_astro\/FreebodyView\.[^/]+\.js$/,
  gate: { correct: 'Yukarı ve duvardan uzağa iterim', wrong: 'Yalnızca yukarı iterim', correctId: 'uzaga' },
  sliders: [/Kolu çevresinden ayır/, /Tabelanın mafsaldan uzaklığı/],
  demo: { value: '6', valueText: /^kol ayrıldı$/ },
  liveProbe: 'cuts',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Yatay, duvardan odaya doğru', exact: true }).click();
      await quiz.getByRole('button', { name: /^150\sN$/ }).click();
      await quiz.getByRole('button', { name: 'Hiçbiri çizilmez, sınır onları kesmez', exact: true }).click();
    },
    wrong: ['Yatay, odadan duvara doğru', /^200\sN$/, 'İkisi de çizilir, toplamları sıfırdır'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'kur', card: 'vinc' },
  taskAsk: false,
  presets: { calm: 'Halat kopmuş', alert: null },
  advanced: false,
  states: [
    {
      name: 'yanlış kuvvetle ikinci kez bırakılmış',
      async reach(page) {
        await chooseForce(page, 'Mafsal', 'İki bileşen ve bir moment');
        await dropArm(page);
        await expect(page.locator('.build .verdict')).toContainText('Bu, kolun diyagramı değil.');
        await page.getByRole('button', { name: 'Kolu yeniden tut', exact: true }).click();
        await dropArm(page);
        await expect(page.locator('.build .verdict')).toContainText('Kesim 1: mafsal moment uygulayamaz.');
      },
    },
    {
      name: 'diyagram tamamken',
      async reach(page) {
        await chooseForce(page, 'Mafsal', 'İki bileşen: yatay ve düşey');
        await chooseForce(page, 'Halat', 'Halat boyunca çeken');
        await chooseForce(page, 'Askı', 'Aşağı bir kuvvet');
        await chooseForce(page, 'Başka', 'Kolun ağırlığı');
        await dropArm(page);
        await expect(page.locator('.build .verdict')).toContainText('Kol duruyor: diyagram tamam.');
      },
    },
  ],
  lede: { forbidden: ['yukarı', 'duvar', 'iter', 'çeker'], asks: 'ona tam olarak ne yapıyor?' },
  units: /\d\u202f(?:N|m)(?!\p{L})/u,
  legend: [],
  tableEnd: 'ΣMA',
};

/** Uç bağlantısı, kesit ve malzeme düğmeleri (radyo). */
export const pickOption = (page: Page, name: string | RegExp): Promise<void> =>
  page.locator('.controls').getByRole('radio', { name, exact: true }).check({ force: true });

export const EULER: ConceptFixture = {
  key: 'euler',
  url: '/makine/mukavemet/burkulma/euler-burkulmasi/',
  topicUrl: '/makine/mukavemet/burkulma/',
  id: 'me.mechanics-of-materials.buckling.euler-buckling',
  title: 'Euler Burkulması',
  // Sekizinci simülasyon: basılan narin kolon ve yük göstergesi.
  viewChunk: /\/_astro\/BucklingView\.[^/]+\.js$/,
  gate: { correct: 'Aynı kalır', wrong: 'İki katına çıkar', correctId: 'ayni' },
  sliders: [/Kolonun üstündeki yük/, /Kolonun boyu/],
  demo: { value: '14', valueText: /^14,0\skN$/ },
  liveProbe: 'load',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Çelik henüz akmamıştı; düz duruş kararsızlaştı', exact: true }).click();
      await quiz.getByRole('button', { name: /^Yaklaşık 29\skN'da burkulur$/ }).click();
      await quiz.getByRole('button', { name: /^10\smm'lik kenarı yönünde$/ }).click();
    },
    wrong: ['Çelik aktı; kolon yumuşadığı için eğildi', /^Yine 10\skN'da burkulur$/, 'İkisi de olabilir, şansa bağlı'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'tasit', card: 'iskele' },
  taskAsk: false,
  presets: { calm: 'Üst ucu serbest', alert: 'Bodur kolon' },
  advanced: true,
  states: [
    {
      // En uzun konsol burkulmuş: kolon göstergeye en çok burada yaklaşır, uyarı açıktır.
      name: 'burkulmuş en uzun konsolda',
      async reach(page) {
        await pickOption(page, 'Bir ucu serbest');
        await slider(page, EULER, 1).fill('2');
        await slider(page, EULER).fill('80');
        await expect(page.locator('.alerts .alert--bad')).toContainText('Burkuldu.');
      },
    },
    {
      // Bodur kolon ezilmiş: Euler sayısı yazılmaz, uyarının en uzun hâli.
      name: 'ezilmiş bodur kolonda',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'Bodur kolon', exact: true }).click();
        await expect(page.locator('.alerts .alert--warn')).toContainText('Euler burada geçersiz');
        await slider(page, EULER).fill('80');
        await expect(page.locator('.alerts .alert--bad')).toContainText('kolon ezildi');
        await expect(page.locator('.readout tbody td').first()).toHaveText('—');
      },
    },
  ],
  lede: { forbidden: ['aynı', 'değiş', 'dayan', 'akma', 'iki kat', 'artar', 'rijit'], asks: 'o yükü ne belirler?' },
  units: /\d\u202f(?:kN|MPa|GPa|mm|m)(?!\p{L})/u,
  legend: [
    /^Yük P; göstergede dolu kısım, üst uç 80\skN$/,
    /^Etkin boy KL: yarım dalganın boyu; konsolda yarısı görünür$/,
    /^Kolon: yana sapması 10 kat büyütülmüş$/,
    /^Kesitte kesikli çizgi: en küçük I'nın ekseni$/,
  ],
  tableEnd: 'Ezilme yükü A·σ_akma',
};

/** Ders ders, öğrenme sırasıyla. Sitenin başlangıç kavramı bu sıradan çıkmaz: `START`. */
export const CONCEPTS: readonly [ConceptFixture, ...ConceptFixture[]] = [SERBEST, MOHR, EULER, HIDROSTATIK, SUREKLILIK, BERNOULLI, UC_BASINC, VENTURI_ETKISI, PITOT, SIFON, EGRI, KANAT, REZONANS];

const startFixture = CONCEPTS.find((concept) => concept.id === START_CONCEPT);
if (!startFixture) throw new Error(`Başlangıç kavramının fikstürü yok: ${START_CONCEPT}`);
/** Ana sayfadaki düğmenin ve boş tekrar kuyruğunun götürdüğü kavram (`src/config/site.ts`). */
export const START: ConceptFixture = startFixture;

/** Bütün kavram sayfaları, simülasyonsuzlar da: yalnızca sayfaya bakan testler bunun üzerinde döner. */
export const PAGES: readonly [PageFixture, ...PageFixture[]] = [...CONCEPTS, GUNLUK];

/**
 * Şablon katmanını süren testlerin dondurulmuş fikstürleri. Yeni bir kavram sayfası bu listeye
 * girmez: şablonun her dalı bu iki sayfadan birinde yürür. Yalnızca Hidrostatik'te kapı figürü ve
 * cümle uzunluğunda kapı seçenekleri, yalnızca Bernoulli'de geçerlilik işaretleri ve Derinleş
 * içindeki formüller vardır. Tek istisna simülasyonsuz daldır (`GUNLUK`): onu, `PAGES` üzerinde dönen
 * testler yürütür. Girdisi sayfanın kendi içeriği olan testler `PAGES` ve `CONCEPTS` üzerinde döner.
 */
export const FIXTURES: readonly [ConceptFixture, ...ConceptFixture[]] = Object.freeze([HIDROSTATIK, BERNOULLI] as const);

/** Tek sayfada yürüyen şablon testlerinin fikstürü: geçerlilik ve Derinleş formülleri yalnızca bu sayfada vardır. */
export const TEMPLATE_FIXTURE: ConceptFixture = BERNOULLI;

/**
 * Simülasyon başına bir sayfa: görünüm sözleşmesini (`SimViewProps`) sınayan testler sayfalar
 * değil simülasyonlar üzerinde döner. Aynı simülasyonu kullanan yeni bir sayfa test eklemez;
 * yeni bir simülasyonu taşıyan ilk sayfa `CONCEPTS`e yazılınca kendiliğinden buraya girer.
 * `view` çizimi taşıyan parçanın adıdır (`VenturiView`), test adlarında geçer.
 */
export const SIMS: ReadonlyArray<{ view: string; concept: ConceptFixture }> = CONCEPTS.filter(
  (concept, index) => CONCEPTS.findIndex((other) => other.viewChunk.source === concept.viewChunk.source) === index,
).map((concept) => ({ view: /(\w+View)/.exec(concept.viewChunk.source)?.[1] ?? concept.key, concept }));
