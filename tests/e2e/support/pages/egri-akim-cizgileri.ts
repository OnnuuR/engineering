import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Eğri akım çizgileri sayfasının değer tablosunda bir satırın değeri (başlığıyla bulunur). */
const egriRow = (page: Page, label: string): Locator =>
  page.locator('.readout table').first().locator('tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const EGRI: ConceptFixture = {
  key: 'egri',
  url: '/makine/akiskanlar-mekanigi/bernoulli/egri-akim-cizgileri/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.normal-pressure-gradient',
  sim: 'walljet',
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
  // Doğru cevabın (aynı, fark yok, çevre basıncı) ve iki yanlışın (düşük, yüksek) sözcükleri; cümle yalnızca gözlemi
  // söyler, nedeni (basınç) kapıya bırakır (S6).
  lede: { forbidden: ['aynı', 'eşit', 'çevre', 'fark', 'düşük', 'yüksek', 'basınç', 'bastır', 'emer', 'çeker'], asks: 'şeridi ne kaldırır?' },
  units: /\d\u202f(?:Pa|mN|m\/s|mm|N)(?!\p{L})/u,
  legend: [
    /^Hava jeti, 5\smm kalınlığında: levhayı sonuna kadar izlediği varsayılır$/,
    /^Yüzeyde basınç düşüşü \(çekme\): ok boyu farkla orantılı$/,
    /^Levhaya etkiyen net kuvvet$/,
  ],
  tableEnd: 'Kalınlık / yarıçap t/R',
};
