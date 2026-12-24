import { expect, type Locator, type Page } from '@playwright/test';
import { canvas, recordCanvas, recordedFrame } from '../canvas';
import { islandsSettled, quizOf, slider, type ConceptFixture } from '../fixture';

/** Pitot sayfasının değer tablosunda bir satırın değeri (başlığıyla bulunur). */
const pitotRow = (page: Page, label: string): Locator =>
  page.locator('.readout table').first().locator('tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const PITOT: ConceptFixture = {
  key: 'pitot',
  url: '/makine/akiskanlar-mekanigi/bernoulli/pitot-tupu/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.pitot-tube',
  sim: 'venturi',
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
          // Metindeki tek rakam p₀'ın alt simgesidir; ekran okuyucu metni onu "p0" yazar.
          await expect(canvas(fresh)).not.toHaveAttribute('aria-label', /(?<!p)\d/);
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
  // Doğru cevabın ve yanlış seçeneklerin sözcükleri. "az" yok: "yazar"ın içinde geçer, alt dize olarak aranır.
  // Cümle bir hız yazıldığını söyler, hangi hız olduğunu kapıya bırakır.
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
