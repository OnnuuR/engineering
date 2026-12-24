import { expect } from '@playwright/test';
import { canvas } from '../canvas';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const VENTURI_ETKISI: ConceptFixture = {
  key: 'venturi-etkisi',
  url: '/makine/akiskanlar-mekanigi/bernoulli/venturi-etkisi/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.venturi-effect',
  sim: 'venturi',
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
        await expect(note).toContainText(/Δp = p1 − p2 = 81,7\skPa/);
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
  // Doğru cevabın sözcükleri: fark dört katına çıkar, debinin karesiyle büyür.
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
