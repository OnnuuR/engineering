import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** PID: okuma tablosunun satırı. */
const pidRow = (page: Page, label: RegExp): Locator =>
  page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const PID: ConceptFixture = {
  key: 'pid',
  url: '/makine/sistem-dinamigi-ve-kontrol/geri-beslemeli-kontrol/pid-kontrol/',
  topicUrl: '/makine/sistem-dinamigi-ve-kontrol/geri-beslemeli-kontrol/',
  id: 'me.control.feedback.pid-control',
  sim: 'pid',
  title: 'PID Kontrol',
  viewChunk: /\/_astro\/PidView\.[^/]+\.js$/,
  gate: { correct: 'Hedefin altında', wrong: 'Tam hedefte', correctId: 'altinda' },
  sliders: [/Oransal kazanç/, /İntegral kazancı/, /Türev kazancı/],
  // Gösteri Kp'yi 1'den 4'e çıkarır: sıcaklık 70 °C yerine 100 °C'de durur, hedefe varmaz.
  demo: { value: '4', valueText: /^4$/ },
  // Gövdedeki tek canlı değer kararlılık sınırıdır; kapının cevabı (kalıcı hata) canlı yazılmaz.
  liveProbe: 'integralLimit',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Azalır, ama hiç bitmez', exact: true }).click();
      await quiz.getByRole('button', { name: 'I: düşüşte hata birikmiştir', exact: true }).click();
      await quiz.getByRole('button', { name: 'Sıfır: eğim yoktur', exact: true }).click();
    },
    wrong: ['Bir Kp değerinde sıfır olur', 'Hiçbiri: I hızlandırır', 'Artı: düşüşü önler'],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'sifirla', card: 'hiz' },
  taskAsk: false,
  presets: { calm: 'Yalnız P', alert: 'Çok fazla I' },
  advanced: false,
  states: [
    {
      name: '"PID" hazır ayarı',
      async reach(page) {
        await page.locator('.controls').getByRole('button', { name: 'PID', exact: true }).click();
        await expect(pidRow(page, /Kalıcı hata/)).toHaveText(/^0,0\s°C$/);
        await expect(pidRow(page, /Aşım/)).toHaveText('%3');
      },
    },
    {
      name: 'kararsız: Kp en küçük, Ki en büyük',
      async reach(page) {
        await slider(page, PID).fill('1');
        await slider(page, PID, 1).fill('4');
        await slider(page, PID, 2).fill('0');
        await expect(page.locator('.alerts .alert--bad')).toContainText('Kararsız');
        await expect(pidRow(page, /Kalıcı hata/)).toHaveText('—');
      },
    },
  ],
  // Cevabın (altında, kalıcı hata) ve çeldiricilerin sözcükleri; cümle yalnızca neye bakıldığını sorar.
  lede: { forbidden: ['hata', 'altı', 'üstü', 'hedef', 'eksik', 'durur', 'oran'], asks: 'neye bakarak karar veriyor?' },
  units: /\d\u202f(?:°C|dk(?:⁻¹)?)(?!\p{L})/u,
  legend: [/^Ölçülen sıcaklık$/, /^Hedef \(kesikli\) ve hata:/, /^P: şimdiki hata$/, /^I: birikmiş hata$/, /^D: hatanın gidişi$/],
  tableEnd: 'Kararlılık sınırı Ki',
  unmodeled: [
    { at: 'predict.prompt', token: '120 °C', why: 'Hedef sıcaklık bir girdidir (TARGET_TEMP), büyüklük değildir.' },
    { at: 'predict.prompt', token: '20 °C', why: 'Başlangıç sıcaklığı bir girdidir (START_TEMP), büyüklük değildir.' },
  ],
};
