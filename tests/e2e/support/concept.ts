import { expect, type Locator, type Page } from '@playwright/test';
import { computeLayout, type Layout } from '@/components/sims/venturi/renderer';

/**
 * Kavram sayfasını süren testlerin ortak yardımcıları. Sayfanın adresi, kaydırıcıların
 * erişilebilir adları ve tahmin kapısının geçilme biçimi tek yerde durur: sayfa değişince
 * yalnızca burası güncellenir, spec dosyaları aynı adımı kendi kopyasıyla yapmaz.
 */
export const CONCEPT = '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/';
export const CONCEPT_ID = 'me.fluid-mechanics.bernoulli.bernoulli-equation';
/** Küçük arayüz durumunun (tahmin, görevler, quiz sonucu) localStorage anahtarı */
export const STORAGE_KEY = 'atlas.progress.v1';

/** Metindeki canlı değer; aynı kimlik birden çok yerde geçiyorsa ilki. */
export const live = (page: Page, id: string): Locator => page.locator(`[data-live="${id}"]`).first();
export const throatSlider = (page: Page): Locator => page.getByRole('slider', { name: /Boğaz kesit alanı/ });
export const speedSlider = (page: Page): Locator => page.getByRole('slider', { name: /Giriş hızı/ });
export const canvas = (page: Page): Locator => page.locator('.stage canvas');

/** Açık sayfada tahmin kapısını cevaplar ve simülasyonun açılmasını bekler. */
export async function predict(page: Page, answer = 'Azalır'): Promise<void> {
  await page.getByRole('button', { name: answer, exact: true }).click();
  await expect(throatSlider(page)).toBeEnabled();
}

/** Kavram sayfasını açar ve tahmin kapısını geçer. Gösterinin oynamasını beklemez. */
export async function openGate(page: Page, answer = 'Azalır'): Promise<void> {
  await page.goto(CONCEPT);
  await predict(page, answer);
}

/**
 * Kapıyı geçer ve gösterinin bitmesini bekler. Gösteri, çizim ekrana girince oynar; hareket
 * azaltılmışken boğazı doğrudan 20 cm²'ye getirir.
 */
export async function openGateAfterDemo(page: Page): Promise<void> {
  await openGate(page);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(throatSlider(page)).toHaveValue('20');
}

/**
 * Açılış gösterisi bitti: boğaz 20 cm²'de ve kaydırıcının ekran okuyucu metni yazıldı.
 * Görünen değere bakılmaz; o, gösteri başlamadan önce de derleme anındaki örnek durumu gösterir.
 */
export async function demoFinished(page: Page): Promise<void> {
  await expect(throatSlider(page)).toHaveAttribute('aria-valuetext', /^20,0\scm²$/, { timeout: 10_000 });
}

/**
 * Klavyeyle etkinleştirir: odaklanıp Enter'a basar. Düğmenin etkin olmasını beklemez;
 * bazı testler `aria-disabled` düğmeye bilerek basar.
 */
export async function activate(page: Page, target: Locator): Promise<void> {
  await target.focus();
  await page.keyboard.press('Enter');
}

/** Tuvalin CSS boyutundan, çizimin kullandığı yerleşim. */
export async function layoutOf(page: Page): Promise<Layout> {
  const box = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(box.width, box.height);
}

/**
 * Tuvali ekrana getirir ve çizim döngüsüne bir kare çizecek kadar zaman tanır. Döngü, tuval
 * ekranda değilken uyur: telefonda bir hazır ayara ya da alttaki bir kontrole dokunmak tuvali
 * ekranın dışına kaydırır ve durum değişse de tuvalde eski kare kalır. Değişikliğin son karesinin
 * çizilip çizilmediği, kaydırmanın gözlemciye ne zaman bildirildiğine bağlı bir yarıştır; tuvali
 * okuyan her yardımcı önce bunu çağırır.
 */
export async function canvasOnScreen(page: Page): Promise<void> {
  await canvas(page).scrollIntoViewIfNeeded();
  // Görünürlük bildirimi bir kare sonra gelir, çizim ondan sonraki karededir.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const wait = (frames: number): void => {
          if (frames === 0) resolve();
          else requestAnimationFrame(() => wait(frames - 1));
        };
        wait(3);
      }),
  );
}

export type Rgba = [number, number, number, number];

/** Tuvalden bir dikdörtgenin pikselleri (CSS pikseli koordinatlarıyla; satır satır). */
export async function pixels(page: Page, x: number, y: number, width: number, height: number): Promise<Rgba[]> {
  await canvasOnScreen(page);
  return canvas(page).evaluate(
    (el, area) => {
      const k = (el as HTMLCanvasElement).width / el.clientWidth;
      const ctx = (el as HTMLCanvasElement).getContext('2d');
      if (!ctx) throw new Error('tuval bağlamı yok');
      const { data } = ctx.getImageData(
        Math.round(area.x * k),
        Math.round(area.y * k),
        Math.max(1, Math.round(area.width * k)),
        Math.max(1, Math.round(area.height * k)),
      );
      const out: [number, number, number, number][] = [];
      for (let i = 0; i < data.length; i += 4) {
        out.push([data[i] as number, data[i + 1] as number, data[i + 2] as number, data[i + 3] as number]);
      }
      return out;
    },
    { x, y, width, height },
  );
}

/** Kesitin (0: boru başı, 1: boru sonu) tuvaldeki yatay konumu [CSS px]. */
export const stationX = (layout: Layout, station: number): number =>
  layout.pipeLeft + station * (layout.pipeRight - layout.pipeLeft);

/** Sayısal cevabı yazar ve Enter ile gönderir. */
export async function submit(input: Locator, value: string): Promise<void> {
  await input.fill(value);
  await input.press('Enter');
}

export const quizOf = (page: Page): Locator => page.locator('.quiz');
/** Quiz maddesi; `no` sayfadaki sıra numarasıdır (1'den başlar). */
export const quizItem = (page: Page, no: number): Locator => quizOf(page).locator('.items > li').nth(no - 1);

/** Altı maddeyi de doğru cevaplar. Canlı maddenin cevabı sorudaki alan oranından hesaplanır. */
export async function finishQuiz(page: Page): Promise<void> {
  const quiz = quizOf(page);
  await quiz.getByRole('button', { name: /Azalır; çünkü/ }).click();
  const prompt = await quizItem(page, 2).locator('.prompt').innerText();
  const ratio = Number(/=\s*([\d,]+)/.exec(prompt)?.[1]?.replace(',', '.'));
  await submit(quizItem(page, 2).getByRole('textbox'), String(ratio * ratio).replace('.', ','));
  await submit(quizItem(page, 3).getByRole('textbox'), '4');
  await quiz.getByRole('button', { name: /Yanlıştır; deneylerde/ }).click();
  await quiz.getByRole('button', { name: 'Sıkıştırılamaz akış', exact: true }).click();
  await quiz.getByRole('button', { name: /Giriş ile boğaz arasındaki/ }).click();
  await expect(quiz.locator('.result h3')).toHaveText('6 / 6 doğru');
}

/** Adalar yerleşti: laboratuvarın tuvali ve quiz sayfada. Yerleşim ölçen testler bunu bekler. */
export async function islandsSettled(page: Page): Promise<void> {
  await expect(page.locator('.lab canvas')).toBeAttached();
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
 * Tutamaca sürüklemeden basıp bırakır: değeri değiştirmeyen en küçük "kendi eliyle" etkileşim.
 * Tutamaç ekranda olmalıdır; fare görünüm alanının dışına basamaz.
 */
export async function pressHandle(page: Page): Promise<void> {
  const box = await page.locator('.handle').boundingBox();
  if (!box) throw new Error('tutamaç görünmüyor');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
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

/**
 * Derleme anında yazılan boğaz hızını işaretler ("DERLEME"): sayfa betiğinin metne dokunup
 * dokunmadığı böyle ayırt edilir.
 */
export async function markBuildTimeValues(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === CONCEPT,
    async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace(/(data-live="v2">)[^<]*</g, '$1DERLEME<');
      await route.fulfill({ response, body: html });
    },
  );
}

/**
 * Telefonda tuval ekranın en üstüne (site başlığı yapışkansa onun hemen altına) getirilince
 * tuvalin tamamı, iki ana kaydırıcı ve (verildiyse) tuvalin yanındaki öğe aynı ekrandadır;
 * sayfa yana taşmaz. Öğrenci parametreyi değiştirirken sonucu da görür.
 */
export async function expectBenchOnOneScreen(page: Page, beside?: Locator): Promise<void> {
  const stage = page.locator('[data-sim-stage]');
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
  for (const slider of [throatSlider(page), speedSlider(page)]) {
    const box = await slider.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport);
  }
  await expect(stage).toBeInViewport({ ratio: 1 });
  await expect(throatSlider(page)).toBeInViewport({ ratio: 1 });
  await expect(speedSlider(page)).toBeInViewport({ ratio: 1 });
  if (beside) await expect(beside).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}
