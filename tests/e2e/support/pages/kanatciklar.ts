import { expect } from '@playwright/test';
import { openAdvanced, quizOf, slider, type ConceptFixture } from '../fixture';

export const FIN: ConceptFixture = {
  key: 'kanatçık',
  url: '/makine/isi-transferi/surekli-isi-iletimi/kanatciklar/',
  topicUrl: '/makine/isi-transferi/surekli-isi-iletimi/',
  id: 'me.heat-transfer.steady-conduction.fins',
  sim: 'fin',
  title: 'Kanatçıklar',
  viewChunk: /\/_astro\/FinView\.[^/]+\.js$/,
  gate: { correct: 'Artar', wrong: 'Değişmez', correctId: 'artar' },
  sliders: [/Parça sayısı/, /Toplam boy/],
  // Gösteri kapının sorduğu kesmeyi yapar: tek parça ikiye bölünür.
  demo: { value: '2', valueText: /^2 parça$/ },
  // Gövdedeki canlı değerler ℓ ile parçanın boyudur; kapının cevabı (atılan ısı) canlı yazılmaz.
  liveProbe: 'piece',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^20\scm'lik kenarını$/ }).click();
      await quiz.getByRole('button', { name: 'Yaklaşık %4', exact: true }).click();
      await quiz.getByRole('button', { name: /^Yaklaşık 5\skatına çıkarır$/ }).click();
    },
    wrong: ['Fark etmez, yüzey aynı', 'Yaklaşık %100', 'Değiştirmez, yüzey aynı'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'az-metal', card: 'islemci' },
  taskAsk: false,
  presets: { calm: 'Dört kısa alüminyum', alert: null },
  advanced: true,
  states: [
    {
      // En uzun çerçeve ve en çok ok: dört uzun bakır kanatçık, h = 100.
      name: 'en büyük ısıda',
      async reach(page) {
        await slider(page, FIN).fill('4');
        await slider(page, FIN, 1).fill('20');
        await page.getByRole('radio', { name: 'Bakır' }).check({ force: true });
        await openAdvanced(page);
        await page.getByRole('slider', { name: /Isı taşınım katsayısı/ }).fill('100');
        await expect(page.locator('.readout tbody td').first()).toHaveText(/^173,2\sW$/);
      },
    },
    {
      // Uyuyan uç: cetvelin iki adı köke sıkışır, ucun oku kalmaz.
      name: 'uzun çelikte',
      async reach(page) {
        await slider(page, FIN).fill('1');
        await slider(page, FIN, 1).fill('20');
        await page.getByRole('radio', { name: 'Paslanmaz çelik' }).check({ force: true });
        await expect(page.locator('.readout tbody td').nth(1)).toHaveText(/^20,0\s°C$/);
      },
    },
  ],
  // Kapının sorduğu değişiklik (kesmek, iki parça) ve gerekçesi (soğuk uç); cümle ısının uca varıp varmadığını sorar.
  lede: { forbidden: ['kes', 'böl', 'parça', 'iki', 'kısa', 'alan', 'yüzey', 'soğu ', 'soğuk', 'uyu'], asks: 'ne kadarı uca varır?' },
  units: /\d\u202f(?:cm|°C|W)(?!\p{L})/u,
  legend: [
    /^Sıcaklık: kökte 80\s°C, koyulaştıkça havanınkine \(20\s°C\) iner$/,
    /^Havaya atılan ısı: oklar \(h büyüyünce kalınlaşır\) ve alttaki çubuk$/,
    /^Çubuğun çerçevesi: kanatçığın her yeri 80\s°C olsa atılacak ısı$/,
    /^Cetvel: sönme boyu ℓ ve 2ℓ$/,
    /^Şeridin tek parçayken uzandığı yer; kalınlığı ölçekli değil$/,
  ],
  tableEnd: 'Sönme boyu ℓ',
};
