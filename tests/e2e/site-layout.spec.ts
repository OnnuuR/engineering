import { expect, MOBIL, test, type Page } from './support/test';
import { BERNOULLI, islandsSettled, stickyBottom, TEMPLATE_FIXTURE } from './support/concepts';
import { openDoors } from './support/doors';

/**
 * Sayfa iskeletinin tarayıcıda ölçülen davranışı: yapışkan çubuklar ve kaydırma
 * payı, dar ekranda site başlığı, adalar canlanmadan önce ayrılan yer. Bunlar
 * CSS'in ve yerleşimin sonucudur; birim testiyle sınanamaz.
 */

// Klavyeyle geri dolaşırken odağın çubukların altında kalmadığını layout-robustness'in
// "geniş ekranda kaydırma payı … odak çerçevesi de örtülmez" testi, çerçevenin 5 px'iyle birlikte sınar.
test.describe(`kaydırma payı: ${TEMPLATE_FIXTURE.key}`, () => {
  test.beforeEach(async ({ page }) => {
    // Kaydırma anında bitsin; ölçüm yumuşak kaydırmanın ortasına denk gelmesin.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(TEMPLATE_FIXTURE.url);
    await islandsSettled(page);
  });

  test('içindekiler bağlantısı bölüm başlığını çubukların hemen altına getirir', async ({ page }) => {
    await page.locator('.toc a[href="#formul"]').click();
    await expect(page).toHaveURL(/#formul$/);
    const headingTop = await page.locator('#formul h2').evaluate((heading) => heading.getBoundingClientRect().top);
    const gap = headingTop - (await stickyBottom(page));
    // Başlık örtülmez; üstünde yalnızca bölümün kendi iç payı kalır (kaydırma payı iki kez sayılmaz).
    expect(gap).toBeGreaterThan(8);
    expect(gap).toBeLessThan(80);
  });
});

test.describe('telefon genişliğinde site başlığı', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('marka kısa adıyla tek satırdadır', async ({ page }) => {
    await page.goto('/');
    // Ad görünen yazıdan kurulur: bu genişlikte kısa ad.
    const brand = page.getByRole('link', { name: 'Müh. Atlası ana sayfa', exact: true });
    await expect(brand.locator('.brand-short')).toBeVisible();
    await expect(brand.locator('.brand-full')).toBeHidden();
    // Tek satır: adın kendi kutusu bir satır kutusunu (yazı boyutunun 1,65 katı) aşmaz.
    // Bağlantının kutusu ölçülmez: o, dokunma hedefi olarak en az 44 px yüksektir.
    const { height, lineHeight } = await brand.locator('.brand-short').evaluate((name) => ({
      height: name.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(name).lineHeight),
    }));
    expect(height).toBeLessThanOrEqual(lineHeight + 1);
    expect((await brand.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  // Kabuk sayfalarının büyütülmüş yazıda yana taşmaması ve gezinme bağlantılarının sağ kenarı
  // site-text-spacing'in "kabuk sayfası" testindedir (320 px, yazı %200, geniş metin aralığı).
});

test('ders kartında etiket başlığın yanında kalır; uzun başlık kendi içinde satır kırar', { tag: MOBIL }, async ({ page }) => {
  await page.goto('/makine/');
  const heads = await page.locator('.courses .head').evaluateAll((nodes) =>
    nodes.map((head) => {
      const title = head.querySelector('h3')?.getBoundingClientRect();
      const tag = head.querySelector('.tag')?.getBoundingClientRect();
      return { name: head.textContent?.trim() ?? '', drop: (tag?.top ?? 0) - (title?.top ?? 0), gap: (tag?.left ?? 0) - (title?.right ?? 0) };
    }),
  );
  expect(heads.length).toBeGreaterThan(5);
  for (const head of heads) {
    // Etiket başlığın ilk satırıyla aynı hizada ve sağındadır (alt satıra düşseydi `drop` bir satır kadar olurdu).
    expect(head.drop, head.name).toBeLessThan(10);
    expect(head.gap, head.name).toBeGreaterThanOrEqual(0);
  }
});

for (const path of ['/cevrimdisi/', '/sayfa-yok/']) {
  test(`${path}: yan yana düğmeler birbirine yapışmaz`, { tag: MOBIL }, async ({ page }) => {
    await page.goto(path);
    const boxes = await page.locator('main .actions .button').evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect().toJSON() as DOMRect),
    );
    expect(boxes).toHaveLength(2);
    const [first, second] = boxes as [DOMRect, DOMRect];
    // Aynı satırdaysa yatayda, alt alta inmişse dikeyde aralık kalır.
    const gap = Math.max(second.left - first.right, second.top - first.bottom);
    expect(gap).toBeGreaterThanOrEqual(8);
  });
}

test.describe('adalar için ayrılan yer', () => {
  /** Ayrılan yükseklik, adanın gerçek yüksekliğinden en çok bu oranda sapabilir. */
  const TOLERANCE = 0.15;
  const heightOf = (page: Page, selector: string) =>
    page.locator(selector).evaluate((element) => element.getBoundingClientRect().height);

  // Şablonun davranışıdır: tek fikstürde sınanır. Her kavramın ayrılan yüksekliğini layout-robustness'in kademe testi sınar.
  test.describe(`${TEMPLATE_FIXTURE.key}: servis çalışanı engelli`, () => {
    // Servis çalışanı sayfayı devralınca (ilk ziyarette yüklemeden yaklaşık 1-2 s sonra) parçaları
    // ön-önbellekten verir: bekletilen ya da düşürülen istek ağa hiç çıkmaz, yol sınanmadan test geçebilir.
    test.use({ serviceWorkers: 'block' });
    const concept = TEMPLATE_FIXTURE;
    /** Simülasyonun tanımını taşıyan parça: şablonun ayrı betiği ister, laboratuvar ve quiz onu bekler (`page-sim.ts`). */
    const simChunk = new RegExp(`/_astro/${concept.sim}\\.sim\\.[^/?]+\\.js$`);

    test(`${concept.key}: yedek içerik, canlanan adanın kaplayacağı yüksekliği baştan ayırır`, async ({ page }) => {
      // Ada betikleri bekletilir: önce yedek içerik, sonra tanımı bekleyen adalar, sonra çizimi bekleyen
      // laboratuvar ölçülür. Depo da bekletilir: o inmeden ne adalar ne sayfa betiği çalışır.
      const held = { islands: Promise.withResolvers<void>(), sim: Promise.withResolvers<void>(), view: Promise.withResolvers<void>() };
      const asked = { view: Promise.withResolvers<void>() };
      await page.route(/\/_astro\/(ConceptLab|Quiz|store)\.[^/]+\.js$/, async (route) => {
        await held.islands.promise;
        await route.continue();
      });
      await page.route(simChunk, async (route) => {
        await held.sim.promise;
        await route.continue();
      });
      // Sayfanın istediği parçalar ve tanımlar. Derleme testi (`sim-chunks.test.ts`) hangi parçanın hangi tanımı
      // isteyebileceğini gösterir; sayfanın gerçekten kaçını istediği burada görünür.
      const requested: string[] = [];
      page.on('request', (request) => requested.push(new URL(request.url()).pathname));
      const definitions = () => [...new Set(requested.flatMap((path) => /^\/_astro\/([^/.]+)\.sim\./.exec(path)?.[1] ?? []))];
      await page.route(concept.viewChunk, async (route) => {
        asked.view.resolve();
        await held.view.promise;
        await route.continue();
      });

      // Sayfa betiği depoyu, `load` olayı da sayfa betiğini bekler: yalnızca ayrıştırmanın (ve stillerin) bitmesi beklenir.
      await page.goto(concept.url, { waitUntil: 'commit' });
      await page.waitForFunction(() => document.readyState !== 'loading');
      await expect(page.locator('.lab-fallback')).toBeVisible();
      // Quizin yeri adanın yuvasında (`.quiz-slot`) ayrılır, yedek paragrafta değil.
      const reserved = { lab: await heightOf(page, '.lab-slot'), quiz: await heightOf(page, '.quiz-slot') };

      // Tanımı ayrı bir betik ister; ne sayfa betiğini ne adaları bekler (ikisi de bekletilen depoyu ister). Bekleseydi
      // tahmin kapısı ve quiz gecikmesi yüksek ağda bir gidiş dönüş geç kurulurdu.
      await expect.poll(() => requested, 'deponun parçası istendi ve bekletiliyor').toContainEqual(expect.stringMatching(/^\/_astro\/store\./));
      await expect.poll(definitions, 'depo ve adalar inmeden istenen tanımlar').toEqual([concept.sim]);

      // Adaların parçası indi, tanım inmedi: ada kurulmaz, yedek içerik yerinde durur. Laboratuvarın parçası
      // çalışınca görünümü tanımı beklemeden ister; o istekten önce "kurulmadı" demek hiçbir şey sınamazdı.
      held.islands.resolve();
      await asked.view.promise;
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect(page.locator('.lab-fallback')).toBeVisible();
      await expect(page.locator('.lab, .quiz')).toHaveCount(0);
      expect(await heightOf(page, '.lab-slot')).toBeGreaterThanOrEqual(reserved.lab);

      // Ada canlandı ama çizim henüz inmedi: ayrılan yer korunur, sayfa kısalıp yeniden uzamaz.
      held.sim.resolve();
      await expect(page.locator('.lab .placeholder')).toBeAttached();
      await expect(page.locator('.quiz')).toBeVisible();
      await expect(page.locator('.lab [data-sim-stage]')).toHaveCount(0);
      expect(await heightOf(page, '.lab-slot')).toBeGreaterThanOrEqual(reserved.lab);

      held.view.resolve();
      await islandsSettled(page);
      expect(definitions(), 'sayfa yerleşene dek istenen tanımlar').toEqual([concept.sim]);
      const actual = { lab: await heightOf(page, '.lab'), quiz: await heightOf(page, '.quiz') };

      for (const island of ['lab', 'quiz'] as const) {
        const ratio = reserved[island] / actual[island];
        expect(ratio, `${island}: ayrılan ${reserved[island]} px, gerçek ${actual[island]} px`).toBeGreaterThan(1 - TOLERANCE);
        expect(ratio, `${island}: ayrılan ${reserved[island]} px, gerçek ${actual[island]} px`).toBeLessThan(1 + TOLERANCE);
      }
    });

    test(`${concept.key}: adanın parçası inemezse yuva bırakılır, yedek ileti inemediğini bir kez söyler`, async ({ page }) => {
      // Astro düşen parçayı bir saniye sonra `?astro-retry=` ile bir kez daha ister: desen ikisini de
      // yakalar, yoksa ikinci istek geçer ve ada canlanır (hata yolu hiç çalışmaz).
      const attempts: string[] = [];
      await page.route(/\/_astro\/(ConceptLab|Quiz)\.[^/?]+\.js(\?astro-retry=\d+)?$/, (route) => {
        attempts.push(new URL(route.request().url()).search);
        return route.abort();
      });
      // İletinin metni kaç kez değişti: canlı bölgedir, her değişiklik yeniden okunur.
      await page.addInitScript(() => {
        const writes: string[] = [];
        (window as unknown as { __writes: string[] }).__writes = writes;
        document.addEventListener('DOMContentLoaded', () => {
          for (const message of document.querySelectorAll('[data-load-failed]')) {
            new MutationObserver(() => writes.push(message.textContent!.trim())).observe(message, {
              childList: true,
              characterData: true,
              subtree: true,
            });
          }
        });
      });
      await page.goto(concept.url);

      const lab = page.locator('.lab-slot .lab-fallback [role="status"]');
      const quiz = page.locator('.quiz-slot [role="status"]');
      await expect(lab).toHaveText('Etkileşimli simülasyon yüklenemedi; sayfayı yenilemek işe yarayabilir.');
      await expect(quiz).toHaveText('Quiz yüklenemedi; sayfayı yenilemek işe yarayabilir.');
      // İki ada da iki kez istendi (ilk deneme ve Astro'nun yeniden denemesi); ikisi de düştü.
      expect(attempts.filter((search) => search === '')).toHaveLength(2);
      expect(attempts.filter((search) => search.startsWith('?astro-retry='))).toHaveLength(2);
      // Yuva iletiyle aynı anda bırakıldı, 5 s'lik süre beklenmedi: öğrenci kırpılmış bir ileti görmez.
      const released = await page.evaluate(() => [...document.querySelectorAll('[data-hold]')].map((slot) => slot.hasAttribute('data-ready')));
      expect(released).toEqual([true, true]);
      await expect(page.locator('.lab-slot .lab')).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { __writes: string[] }).__writes)).toHaveLength(2);
    });

    test(`${concept.key}: simülasyonun tanımı inemezse yedek içerik kalır, yuvalar bırakılır, sayfanın geri kalanı çalışır`, async ({ page }) => {
      let attempts = 0;
      await page.route(simChunk, (route) => {
        attempts += 1;
        return route.abort();
      });
      await page.goto(concept.url);

      // Ada kendi parçası inememiş gibi davranır: aynı iletiler, yuvalar süre beklenmeden bırakılır.
      await expect(page.locator('.lab-slot .lab-fallback [role="status"]')).toHaveText(
        'Etkileşimli simülasyon yüklenemedi; sayfayı yenilemek işe yarayabilir.',
      );
      await expect(page.locator('.quiz-slot [role="status"]')).toHaveText('Quiz yüklenemedi; sayfayı yenilemek işe yarayabilir.');
      expect(attempts).toBeGreaterThan(0);
      const released = await page.evaluate(() => [...document.querySelectorAll('[data-hold]')].map((slot) => slot.hasAttribute('data-ready')));
      expect(released).toEqual([true, true]);
      await expect(page.locator('.lab, .quiz')).toHaveCount(0);
      await expect(page.locator('.lab-fallback .gate-question')).toBeVisible();

      // Sayfa betiği tanımı bekleyip durmaz: vurgu düğmeleri ve kapılar çalışır. Yakalanmamış hata olsaydı
      // testin ortak denetimi (`support/test.ts`) düşerdi.
      const toggle = page.locator('#formul button[data-hl-toggle]').first();
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await page.locator('.meta a[href="#derinles"]').click();
      await page.locator('#uygulamalar > summary').click();
      await expect(page.locator('#uygulamalar button[data-preset]').first()).toBeEnabled();
    });
  });

  test.describe('JavaScript kapalıyken', () => {
    test.use({ javaScriptEnabled: false });

    test('adalar gelmeyeceği için boş yer ayrılmaz', async ({ page }) => {
      await page.goto(BERNOULLI.url);
      await expect(page.locator('.lab-fallback')).toContainText('JavaScript kapalıysa simülasyon çalışmaz');
      const viewport = page.viewportSize()?.height ?? 0;
      expect(await heightOf(page, '.lab-slot')).toBeLessThan(viewport / 2);
      expect(await heightOf(page, '.quiz-slot')).toBeLessThan(viewport / 2);
    });

    test('betiğin açacağı düğmeler görünmez (basılınca hiçbir şey yapmayan düğme kalmaz)', async ({ page }) => {
      await page.goto(BERNOULLI.url);
      // Kartların düğmeleri Derinleş kapısındadır; kapalı kapıda her düğme zaten görünmez olurdu.
      await openDoors(page);
      // `hidden` özniteliği, `display` veren `.button` sınıfına yenilmemeli.
      for (const selector of ['button[data-preset]', 'button[data-hl-toggle]']) {
        const buttons = page.locator(selector);
        expect(await buttons.count(), selector).toBeGreaterThan(0);
        for (const button of await buttons.all()) await expect(button, selector).toBeHidden();
      }
      await expect(page.locator('.hl-toggles')).toBeHidden();
    });
  });
});
