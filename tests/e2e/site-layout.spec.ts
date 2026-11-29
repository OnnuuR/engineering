import { expect, test, type Page } from '@playwright/test';
import { enlargeText } from './support/wide-text';

/**
 * Sayfa iskeletinin tarayıcıda ölçülen davranışı: yapışkan çubuklar ve kaydırma
 * payı, dar ekranda site başlığı, adalar canlanmadan önce ayrılan yer. Bunlar
 * CSS'in ve yerleşimin sonucudur; birim testiyle sınanamaz.
 */
const CONCEPT = '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/';

/** Adalar canlandı ve çizim indi: yerleşim bundan sonra kendiliğinden değişmez. */
async function settled(page: Page): Promise<void> {
  await expect(page.locator('.lab canvas')).toBeAttached();
  await expect(page.locator('.quiz')).toBeVisible();
}

/** Ekranın üstüne yapışmış çubukların (site başlığı, varsa içindekiler) alt kenarı; telefonda çubuk yoktur (0). */
const stickyBottom = (page: Page) =>
  page.evaluate(() =>
    Math.max(
      0,
      ...Array.from(document.querySelectorAll('.site-header, .toc'))
        .filter((bar) => getComputedStyle(bar).position === 'sticky')
        .map((bar) => bar.getBoundingClientRect().bottom),
    ),
  );

test.describe('kaydırma payı', () => {
  test.beforeEach(async ({ page }) => {
    // Kaydırma anında bitsin; ölçüm yumuşak kaydırmanın ortasına denk gelmesin.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(CONCEPT);
    await settled(page);
  });

  test('klavyeyle geri gidilirken odak yapışkan çubukların altında kalmaz', async ({ page }) => {
    await page.getByRole('button', { name: 'Azalır', exact: true }).click();
    await expect(page.getByRole('slider', { name: /Boğaz kesit alanı/ })).toBeEnabled();

    // Sondan başa: tarayıcı her odaklanan öğeyi görünür alanın üst kenarına kaydırır.
    await page.locator('main a[href], main button').last().focus();
    const hidden: string[] = [];
    let stops = 0;
    for (; stops < 200; stops++) {
      await page.keyboard.press('Shift+Tab');
      const stop = await page.evaluate(async () => {
        const element = document.activeElement;
        if (!element || element === document.body) return null;
        // Bir kare beklenir: hareket azaltılmışken bile `:focus` ile değişen konum (atlama
        // bağlantısı) 0,01 ms'lik bir geçişle, yani bir sonraki karede yerine oturur.
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        // Yerel girdisi görünmez tutulan denetimlerde (bölmeli seçim gibi) görünen kutu, girdiyi
        // saran etikettir.
        const target = element.closest('label') ?? element;
        // Üst kenarının hemen altındaki noktada gerçekten bu denetim mi var, yoksa üstünü bir çubuk mu
        // örtüyor? Nokta, yatayda görünen kısımdan seçilir: yana kayan içindekiler listesi bağlantıyı
        // yandan kırpabilir; burada sınanan, üstten örtülmedir.
        const box = target.getClientRects()[0];
        let left = Math.max(box?.left ?? 0, 0);
        let right = Math.min(box?.right ?? 0, window.innerWidth);
        for (let ancestor = target.parentElement; ancestor; ancestor = ancestor.parentElement) {
          if (getComputedStyle(ancestor).overflowX === 'visible') continue;
          const clip = ancestor.getBoundingClientRect();
          left = Math.max(left, clip.left);
          right = Math.min(right, clip.right);
        }
        const probe = box && right > left ? document.elementFromPoint((left + right) / 2, box.top + 2) : null;
        return {
          label: `<${element.tagName.toLowerCase()}> ${(target.textContent?.trim() || element.id).slice(0, 40)}`,
          visible: probe !== null && (target.contains(probe) || probe.contains(target)),
        };
      });
      if (!stop) break;
      if (!stop.visible) hidden.push(stop.label);
    }
    // Döngü gerçekten sayfayı dolaştı: tahmin kapısı, kontroller, quiz, sıra sende...
    expect(stops).toBeGreaterThan(30);
    expect(hidden).toEqual([]);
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

  // Ders ve konu sayfaları kavram listesini taşır: satırdaki numara, başlık ve etiketler dar kalınca alt alta dizilir.
  for (const path of ['/', '/makine/', '/makine/akiskanlar-mekanigi/', '/makine/akiskanlar-mekanigi/bernoulli/', '/cevrimdisi/']) {
    test(`yazı iki katına büyütülünce ${path} yana taşmaz`, async ({ page }) => {
      await page.goto(path);
      // Sistem yazı ölçeğinin (Android, metin yakınlaştırması) kaba karşılığı.
      await enlargeText(page, 200);
      const { scrollWidth, clientWidth, navRight } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        navRight: Math.max(
          ...Array.from(document.querySelectorAll('.site-header nav a')).map((link) => link.getBoundingClientRect().right),
        ),
      }));
      expect(scrollWidth).toBe(clientWidth);
      expect(navRight).toBeLessThanOrEqual(clientWidth);
    });
  }
});

test('ders kartında etiket başlığın yanında kalır; uzun başlık kendi içinde satır kırar', async ({ page }) => {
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
  test(`${path}: yan yana düğmeler birbirine yapışmaz`, async ({ page }) => {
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

  test('yedek içerik, canlanan adanın kaplayacağı yüksekliği baştan ayırır', async ({ page }) => {
    // Ada betikleri bekletilir: önce yedek içerik, sonra çizimi bekleyen laboratuvar ölçülür.
    const held = { islands: Promise.withResolvers<void>(), view: Promise.withResolvers<void>() };
    await page.route(/\/_astro\/(ConceptLab|Quiz)\.[^/]+\.js$/, async (route) => {
      await held.islands.promise;
      await route.continue();
    });
    await page.route(/\/_astro\/VenturiView\.[^/]+\.js$/, async (route) => {
      await held.view.promise;
      await route.continue();
    });

    await page.goto(CONCEPT);
    await expect(page.locator('.lab-fallback')).toBeVisible();
    const reserved = { lab: await heightOf(page, '.lab-slot'), quiz: await heightOf(page, '.quiz-fallback') };

    // Ada canlandı ama çizim henüz inmedi: ayrılan yer korunur, sayfa kısalıp yeniden uzamaz.
    held.islands.resolve();
    await expect(page.locator('.lab .placeholder')).toBeAttached();
    await expect(page.locator('.quiz')).toBeVisible();
    expect(await heightOf(page, '.lab-slot')).toBeGreaterThanOrEqual(reserved.lab);

    held.view.resolve();
    await settled(page);
    const actual = { lab: await heightOf(page, '.lab'), quiz: await heightOf(page, '.quiz') };

    for (const island of ['lab', 'quiz'] as const) {
      const ratio = reserved[island] / actual[island];
      expect(ratio, `${island}: ayrılan ${reserved[island]} px, gerçek ${actual[island]} px`).toBeGreaterThan(1 - TOLERANCE);
      expect(ratio, `${island}: ayrılan ${reserved[island]} px, gerçek ${actual[island]} px`).toBeLessThan(1 + TOLERANCE);
    }
  });

  test.describe('JavaScript kapalıyken', () => {
    test.use({ javaScriptEnabled: false });

    test('adalar gelmeyeceği için boş yer ayrılmaz', async ({ page }) => {
      await page.goto(CONCEPT);
      await expect(page.locator('.lab-fallback')).toContainText('JavaScript kapalıysa simülasyon çalışmaz');
      const viewport = page.viewportSize()?.height ?? 0;
      expect(await heightOf(page, '.lab-slot')).toBeLessThan(viewport / 2);
      expect(await heightOf(page, '.quiz-fallback')).toBeLessThan(viewport / 2);
    });

    test('betiğin açacağı düğmeler görünmez (basılınca hiçbir şey yapmayan düğme kalmaz)', async ({ page }) => {
      await page.goto(CONCEPT);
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
