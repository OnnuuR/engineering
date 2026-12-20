import { expect, MOBIL, test, type Page } from './support/test';
import { seedStorage, SIMS, STORAGE_KEY, TEMPLATE_FIXTURE } from './support/concepts';
import { enlargeText } from './support/wide-text';

/**
 * Geniş ekranda laboratuvar iki sütundur: solda çizimin bölmesi (çizim, araç satırı, açıklama,
 * uyarılar), sağda kontroller, görevler ve tablolar. Bölme ekrana sığdığında yapışır: öğrenci sağ
 * sütunda aşağı inerken sonucu görmeye devam eder. Düzen görünümün `data-sim-*` özniteliklerine
 * bağlıdır; her simülasyon kendi sayfasında bir kez sınanır (`SIMS`). Sığma kararının hesabı
 * birim testindedir (tests/unit/pin.test.ts), geç gelen adanın düzeltmesi de
 * (tests/unit/hold-late.test.ts).
 *
 * Yenilemede kayma: yuvalar ada hazır olana dek ayrılan yükseklikte tutulur ve bir kez bırakılır;
 * okurun baktığı satır ilk boyamadan yerleşime dek yerinden oynamaz.
 */

type Box = { left: number; top: number; right: number; bottom: number };

const boxOf = (page: Page, selector: string): Promise<Box> =>
  page.locator(selector).last().evaluate((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return { left, top, right, bottom };
  });

/**
 * Tahmin kapısının yerleşimi (PredictGate.svelte): kapının boyu, en geniş seçenek ve geri bildirim
 * kökün rem'iyle, geri bildirim kapının içini dolduruyor mu, seçenekler ve geri bildirim figürün sağında mı (figürsüz
 * kapıda `null`).
 */
const gateLayout = (page: Page) =>
  page.locator('.lab .gate').evaluate((gate) => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const style = getComputedStyle(gate);
    const inner = gate.getBoundingClientRect().right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth);
    const options = [...gate.querySelectorAll('.option')].map((option) => option.getBoundingClientRect());
    const feedback = gate.querySelector('.feedback')!.getBoundingClientRect();
    const figure = gate.querySelector('.gate-figure')?.getBoundingClientRect();
    return {
      heightRem: gate.getBoundingClientRect().height / rem,
      widestOptionRem: Math.max(...options.map((option) => option.width)) / rem,
      feedbackRem: feedback.width / rem,
      feedbackFillsGate: Math.abs(feedback.right - inner) <= 1,
      besideFigure: figure ? [...options, feedback].every((part) => part.left >= figure.right) && options[0]!.top < figure.bottom : null,
    };
  });

const readerTop = (page: Page): Promise<number> =>
  page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);

/** Sayfa bir süre kaydırılmadan durana dek bekler (bir önceki adımın başlattığı kaydırma bitsin). */
const scrollSettled = (page: Page): Promise<void> =>
  page.evaluate(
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

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const { view: sim, concept } of SIMS) {
  test(`${sim}: geniş ekranda çizim solda ve son görevde de yapışıktır; uyarı onu oynatmaz, iki kat yazıda tek sütun`, async ({
    page,
  }) => {
    // Kapı önceki ziyarette cevaplanmış: gösteri ve ardından görevlere işaret eden satır yoktur (o satır
    // görünürken bölmenin geri kalanı uzar ve çizim kısalır).
    await seedStorage(page, JSON.stringify({ [concept.id]: { prediction: concept.gate.correctId, challenges: [], asks: {} } }));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(concept.url);
    await expect(page.locator('.lab-slot[data-settled]')).toBeAttached();
    const preset = (name: string) => page.locator('.lab [data-sim-controls]').getByRole('button', { name, exact: true }).click();
    // Uyarısız hazır ayarı olmayan sayfada (`calm: null`) adım açılış durumunda koşar.
    if (concept.presets.calm !== null) await preset(concept.presets.calm);
    await expect(page.locator('.lab .alerts')).toHaveCount(0);
    const stage = '.lab [data-sim-stage]';

    // İki sütun: çizim solda; kontroller, görevler ve tablo sağda, DOM sırasıyla alt alta.
    const columns = await page.evaluate((stageSelector) => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const [left, controls, tasks, readout] = [stageSelector, '.lab [data-sim-controls]', '.lab .challenges', '.lab [data-sim-readout]'].map(box);
      return {
        rightOfStage: [controls, tasks, readout].every((part) => part!.left >= left!.right),
        stacked: controls!.bottom <= tasks!.top && tasks!.bottom <= readout!.top,
      };
    }, stage);
    expect(columns).toEqual({ rightOfStage: true, stacked: true });
    // Tablolar sütunlarına bakar (`@container`, kap `[data-sim-readout]`): 19-22rem'lik sütunda dar düzene
    // geçer, yana taşmaz. Kap kuralını unutan görünümde tablo ekrana göre geniş kalır ve sütundan taşar.
    const overflow = await page
      .locator('.lab [data-sim-readout]')
      .evaluateAll((readouts) => readouts.map((readout) => readout.scrollWidth - readout.clientWidth));
    expect(overflow.length).toBeGreaterThan(0);
    expect(overflow, 'tablonun sütundan taşan genişliği [px]').toEqual(overflow.map(() => 0));

    // Kapı tezgâh kadar geniştir, içeriği değil: seçenek en çok 34rem, geri bildirim en çok 38rem
    // (satırda 75 harf kadar); figürlü kapıda seçenekler ve geri bildirim figürün sağındadır. Önce
    // seçenekler kapının içini dolduruyordu (1280 px'te 1208 px).
    const wideGate = await gateLayout(page);
    expect(wideGate.widestOptionRem).toBeLessThanOrEqual(34);
    expect(wideGate.feedbackRem).toBeLessThanOrEqual(38);
    expect(wideGate.feedbackFillsGate).toBe(false);
    if (wideGate.besideFigure !== null) expect(wideGate.besideFigure, 'figürün sağında').toBe(true);
    // Cevaplanmış kapı tezgâhı yarım ekran aşağı itmez. Boy yazı tipine bağlıdır: 1280x800'de
    // Hidrostatik'in kapısı sistemin yazı tipiyle (Inter) 417 px, CI'ın yazı tipiyle (DejaVu, daha geniş)
    // 492 px; önce 612 px'ti. Sınır CI'da bir satırlık büyümeyi (26-28 px) yakalar (ADR-0005).
    expect(wideGate.heightRem, 'cevaplanmış kapının boyu [rem]').toBeLessThanOrEqual(31.5);

    // Son görev ekranın altındayken çizim çubukların hemen altında ve bütünüyle ekrandadır. Sağ sütunu
    // kısa olan sayfada (Süreklilik: iki kontrol, "Gelişmiş" yok) son göreve varan kaydırma bölmenin
    // yapışacağı yere ulaşmaz; o zaman sayfa bölmenin yapışacağı yerin `PAST` px ötesine kaydırılır (tam
    // o yerde yapışmayan bölme de kaydırma payında dururdu), son görev yine ekranda kalır.
    const PAST = 48;
    await page
      .locator('.lab .challenges li')
      .last()
      .evaluate((task, past) => {
        const toTask = task.getBoundingClientRect().bottom - window.innerHeight + 8;
        const pane = document.querySelector('.lab [data-sim-pane]')!.getBoundingClientRect();
        const toPin = Math.ceil(pane.top - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0));
        window.scrollBy({ top: Math.max(toTask, toPin + past), behavior: 'instant' });
      }, PAST);
    await scrollSettled(page);
    const top = await readerTop(page);
    // Tezgâhın başı çubukların üstünde kalmıştır: çizim yerinde durmuyorsa onunla yukarı giderdi.
    expect((await boxOf(page, '.lab .bench')).top).toBeLessThan(top);
    const pinned = await boxOf(page, stage);
    expect(Math.abs(pinned.top - top), `çizimin üstü ${pinned.top} px, kaydırma payı ${top} px`).toBeLessThanOrEqual(1);
    expect(pinned.bottom).toBeLessThanOrEqual(page.viewportSize()!.height);
    await expect(page.locator('.lab .challenges li').last()).toBeInViewport();

    // Uyarı açan hazır ayar bölmeyi uzatır, ama çizim yerinde ve aynı boyda kalır: bölme yukarı kaymaz,
    // yapışıklık düşmez, çizim uyarıya yer açmak için küçülmez (ölçeği değişmezdi). Uyarısı olmayan
    // simülasyonda (fikstürde `alert: null`) hiçbir hazır ayar uyarı açmaz: fikstürden `alert` düşerse
    // adım sessizce atlanmaz, uyarısı olan simülasyonda burası kırılır.
    if (concept.presets.alert === null) {
      const names = await page.locator('.lab [data-sim-controls] .presets button').allTextContents();
      expect(names.length, 'hazır ayar sayısı').toBeGreaterThan(1);
      for (const name of names) {
        await preset(name.trim());
        await expect(page.locator('.lab .alerts'), `"${name.trim()}" uyarı açmaz`).toHaveCount(0);
      }
    } else {
      await preset(concept.presets.alert);
      await expect(page.locator('.lab .alerts')).toBeVisible();
      await scrollSettled(page);
      const after = await boxOf(page, stage);
      expect(Math.abs(after.top - top), `uyarıdan sonra çizimin üstü ${after.top} px`).toBeLessThanOrEqual(1);
      expect(Math.abs(after.bottom - pinned.bottom), `çizimin altı ${pinned.bottom} px, uyarıdan sonra ${after.bottom} px`).toBeLessThanOrEqual(1);
    }

    // Yazı iki katına çıkınca 1280 px'lik pencere tek sütuna döner: kontroller çizimin altına iner,
    // bölme yapışmaz (iki katı yazıyla sığmazdı).
    await enlargeText(page, 200);
    await expect
      .poll(async () => {
        const [drawing, controls] = await Promise.all([boxOf(page, stage), boxOf(page, '.lab [data-sim-controls]')]);
        return controls.top >= drawing.bottom;
      })
      .toBe(true);
    expect(await page.locator('.lab [data-sim-pane]').evaluate((pane) => getComputedStyle(pane).position)).not.toBe('sticky');
    // Kapı da tek sütuna döner: geri bildirim kapının içini doldurur, seçenekler figürün altındadır.
    const narrowGate = await gateLayout(page);
    expect(narrowGate.feedbackFillsGate).toBe(true);
    if (narrowGate.besideFigure !== null) expect(narrowGate.besideFigure, 'figürün sağında').toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

{
  const concept = TEMPLATE_FIXTURE;
  test(`${concept.key}: yenilenen sayfada okunan satır ilk boyamadan yerleşime dek yerinden oynamaz (quiz; açık kapı, hareket azaltılmış)`, { tag: MOBIL }, async ({
    page,
    isMobile,
  }) => {
    // Yenilemede tarayıcı eski konumu okunan öğeye göre geri yükler; yuvalar ayrılan yükseklikte
    // tutulur ve bir kez bırakılır. Kayıtlı ilerlemeli bir öğrenci: kapı cevaplı, bir görev tamam.
    if (!isMobile) await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const progress = { [concept.id]: { prediction: concept.gate.correctId, challenges: [concept.unlock.task], asks: {} } };
    await page.addInitScript(
      ([key, value]) => {
        if (!localStorage.getItem(key as string)) localStorage.setItem(key as string, value as string);
      },
      [STORAGE_KEY, JSON.stringify(progress)],
    );
    // Okunan satırın ekrandaki yeri her karede, sayfanın ilk karesinden başlayarak.
    await page.addInitScript(() => {
      const anchor = sessionStorage.getItem('anchor');
      if (!anchor) return;
      const samples: number[] = [];
      (window as unknown as { __samples: number[] }).__samples = samples;
      const frame = (): void => {
        const element = document.querySelector(anchor);
        if (element) samples.push(element.getBoundingClientRect().top);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    const ready = async (): Promise<void> => {
      await expect(page.locator('.quiz-slot[data-ready]')).toBeAttached();
      await expect(page.locator('.lab-slot[data-settled]')).toBeAttached();
    };

    /** Okunan öğe ekrandaki yerindeyken sayfayı yeniler; kaymayı ve yenilemeden önceki yerine uzaklığı sınar. */
    const reloadKeeps = async (anchor: string, what: string): Promise<void> => {
      await page.evaluate((selector) => sessionStorage.setItem('anchor', selector), anchor);
      await scrollSettled(page);
      const before = (await boxOf(page, anchor)).top;
      await page.reload();
      await ready();
      // Bırakmanın ardından laboratuvar bir kare daha yerleşir; yükleme sonundaki geri yükleme de geçsin.
      await page.waitForTimeout(500);
      const samples = await page.evaluate(() => (window as unknown as { __samples: number[] }).__samples);
      expect(samples.length, what).toBeGreaterThan(10);
      const settled = samples.at(-1)!;
      const drift = Math.max(...samples.map((top) => Math.abs(top - settled)));
      // Sınır 4 px bu fikstüre (Bernoulli) göre ayarlıdır: burada ölçülen kayma 0,1-2 px. Hidrostatik bu
      // testte koşmaz; yüklü makinede (iki boş döngü, üç paralel tarayıcı) ilk boyamadan sonra 3,7 px'e,
      // boyamadan önceki karelerle bir koşuda 4,2 px'e çıktı (ADR-0005, "Sonuçlar"). Bekletme olmasaydı
      // kayma yüzlerce piksel olurdu.
      expect(drift, `${what}: ilk kare ${samples[0]} px, son ${settled} px, ${samples.length} kare`).toBeLessThanOrEqual(4);
      expect(Math.abs(settled - before), `${what}: yenilemeden önce ${before} px, sonra ${settled} px`).toBeLessThanOrEqual(4);
    };

    await page.goto(concept.url);
    await ready();
    // Quizin başlığı ekranın üst kısmında: laboratuvarın yuvası okurun üstündedir.
    await page.evaluate(() => {
      const heading = document.querySelector('#quiz-baslik')!;
      window.scrollBy({ top: heading.getBoundingClientRect().top - 270, behavior: 'instant' });
    });
    await reloadKeeps('#quiz-baslik', 'quiz');

    // Hareket azaltılmış, "Gerçek dünya" kapısı açık, son kart ekranın altında: görevin açtığı kart
    // ("Görevde gördün") ve kapı yenilemede yeniden açılır, iki yuva da okurun üstündedir. Hareket
    // azaltılınca geçişler kapalıdır (global.css); kısaltılmış geçişler yükte bu satırı 20-170 px
    // kaydırıyordu (geçişlerin kapalılığını derleme testi her koşuda sınar, tests/build/styles.test.ts).
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('#uygulamalar > summary').click();
    await expect(page.locator(`[data-application="${concept.unlock.card}"]`)).toHaveClass(/is-unlocked/);
    const lastCard = await page.evaluate(() => {
      const card = [...document.querySelectorAll('#uygulamalar [data-application]')].at(-1)!;
      window.scrollBy({ top: card.getBoundingClientRect().bottom - (window.innerHeight - 40), behavior: 'instant' });
      return `#${card.id}`;
    });
    await reloadKeeps(lastCard, 'açık kapı');
    await expect(page.locator('#uygulamalar')).toHaveAttribute('open', '');
  });
}
