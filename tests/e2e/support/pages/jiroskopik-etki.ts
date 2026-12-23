import { expect, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Üç kontrolü ayarlar ve tablonun dördüncü satırındaki turu bekler. */
export async function setWheel(page: Page, [omega, d, spin]: readonly [string, string, 'H oku tekere doğru' | 'H oku tekerin tersine'], turn: string | RegExp): Promise<void> {
  await slider(page, JIROSKOP, 0).fill(omega);
  await slider(page, JIROSKOP, 1).fill(d);
  await page.locator('.controls').getByRole('radio', { name: spin, exact: true }).check({ force: true });
  await expect(page.locator('.readout tbody td').nth(3)).toHaveText(turn);
}

export const JIROSKOP: ConceptFixture = {
  key: 'jiroskop',
  url: '/makine/dinamik/uzayda-donme/jiroskopik-etki/',
  topicUrl: '/makine/dinamik/uzayda-donme/',
  id: 'me.dynamics.spatial-rotation.gyroscopic-effect',
  sim: 'gyroscope',
  title: 'Jiroskopik Etki',
  viewChunk: /\/_astro\/GyroscopeView\.[^/]+\.js$/,
  gate: { correct: 'Yarıya inerdi', wrong: 'İki katına çıkardı', correctId: 'yari' },
  // İlki gösterinin oynattığı dönme hızı.
  sliders: [/Tekerin dönme hızı/, /Mafsaldan tekere uzaklık/],
  demo: { value: '60', valueText: /^60\srad\/s$/ },
  // Kapının cevabı olan dolanma hızı ve tur canlı yazılmaz; gövdede tekerin dönme hızı ve moment canlıdır.
  liveProbe: 'omega',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^29\sN$/ }).click();
      await quiz.getByRole('button', { name: 'Yukarı', exact: true }).click();
      await quiz.getByRole('button', { name: 'Yavaş dolananın', exact: true }).click();
    },
    // Her biri bağlı olduğu yanılgının cevabı: dönen teker ağırlıksızdır; moment kendi yönünde devirir; hızlı dönen hızlı dolanır.
    wrong: [/^0\sN$/, 'İleri', 'Hızlı dolananın'],
  },
  flashcards: 4,
  fadedFields: 2,
  unlock: { task: 'ters-yon', card: 'dunya' },
  taskAsk: false,
  // Teker aralığın her yerinde hızlı döner: hiçbir ayar uyarı vermez.
  presets: { calm: 'Ters yönde dönen teker', alert: null },
  advanced: false,
  states: [
    { name: 'en uzun ok, en dar dilim: hızlı teker mafsala yakın', reach: (page) => setWheel(page, ['60', '0.05', 'H oku tekerin tersine'], /^60,3\ss$/) },
    { name: 'en kısa ok, en geniş dilim: yavaş teker mafsaldan uzak', reach: (page) => setWheel(page, ['20', '0.2', 'H oku tekere doğru'], /^5,0\ss$/) },
  ],
  lede: { forbidden: ['yarı', 'iki kat', 'yavaş', 'aynı kal', 'azal', 'artar', 'moment'], asks: 'tekeri neden indiremiyor?' },
  units: /\d\u202f(?:N·m|N|rad\/s|kg|m|s)(?!\p{L})/u,
  legend: [
    /^Teker: 2,5\skg, yarıçapı 0,28\sm; ok dönme yönünü gösterir, dönmesi 10 kat yavaş çizilir$/,
    /^Açısal momentum H: boyu dönme hızıyla orantılı$/,
    /^Ağırlık; üstten bakışta momenti M: yönü mille birlikte döner\. Boyalı dilim, mil sağdayken başlayan 1\ssaniyedir; yayı, M'nin ok ucunu ittiği yoldur$/,
    /^Mafsalın tepkisi$/,
    /^Çentikler: ok ucunun her saniye vardığı yer$/,
  ],
  tableEnd: 'Dolanma yönü, üstten',
};
