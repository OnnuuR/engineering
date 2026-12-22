import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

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
  sim: 'airfoil',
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
  // Doğru cevabın (üstteki önce, erken) ve iki yanlışın (aynı anda, alttaki) sözcükleri; kopukluk ve buluşma da yok.
  // Cümle duman çizgisinin ikiye ayrıldığını söyler, firar kenarındaki sonucu kapıya bırakır.
  lede: { forbidden: ['önce', 'aynı', 'erken', 'buluş', 'birleş', 'kopa', 'kopu', 'üstte', 'altta'], asks: 'firar kenarında ne olur?' },
  units: /\d\u202f(?:ms|N\/m|m\/s|m)(?!\p{L})/u,
  legend: [/^Kanadın üstünden geçen duman$/, /^Kanadın altından geçen duman$/, /^Taşıma \(model\): ok boyu taşımayla orantılı$/],
  tableEnd: 'Hava hızı, veter',
};
