import { expect, type Locator, type Page } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

/** Sifon sayfasının değer tablosunda bir satırın değeri (başlığıyla bulunur). */
const sifonRow = (page: Page, label: string): Locator =>
  page.locator('.readout table').first().locator('tr', { has: page.locator('th', { hasText: label }) }).locator('td');

export const SIFON: ConceptFixture = {
  key: 'sifon',
  url: '/makine/akiskanlar-mekanigi/bernoulli/torricelli-ve-sifon/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.torricelli-and-siphon',
  sim: 'siphon',
  title: 'Torricelli Yasası ve Sifon',
  // Dördüncü simülasyon: depo, duvardaki delik, sifon hortumu ve buhar basıncının tavan çizgisi.
  viewChunk: /\/_astro\/SiphonView\.[^/]+\.js$/,
  gate: { correct: 'Değişmez', wrong: 'Azalır', correctId: 'degismez' },
  // İlki gösterinin oynattığı tepe yüksekliği H, ikincisi çıkış derinliği h.
  sliders: [/Tepenin yüzeyin üstündeki yüksekliği/, /Çıkışın yüzeyin altındaki derinliği/],
  // Gösteri tepeyi 2 m'den 8 m'ye çıkarır; çıkış 1 m'de kalır.
  demo: { value: '8', valueText: /^8,0\sm$/ },
  // Gövdedeki tek canlı değer tepe ile çıkış arasıdır (gösteriden önce 3,0 m, sonra 9,0 m); kapının cevabı
  // olan hız canlı yazılmaz.
  liveProbe: 'crestAboveOutlet',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: 'Dörtte birine inmiş', exact: true }).click();
      await quiz.getByRole('button', { name: /^4,95\sm\/s$/ }).click();
      await quiz.getByRole('button', { name: 'Ucunu daha aşağı indiririm', exact: true }).click();
    },
    // Her biri bağlı olduğu yanılgının cevabı: hız derinlikle orantılı; h tepeden ölçülür; tepe hızı belirler.
    wrong: ['Yarısına inmiş', /^9,13\sm\/s$/, 'Hortumu daha alçaktan geçiririm'],
  },
  flashcards: 5,
  fadedFields: 2,
  unlock: { task: 'hizli-jet', card: 'akvaryum' },
  taskAsk: false,
  // İki hazır ayarın ikisi de bir bölge uyarısı açar: uyarısız adım açılış durumunda koşar.
  presets: { calm: null, alert: 'Sınıra yakın' },
  advanced: false,
  states: [
    {
      // Geçersiz bölge: sifonun hızı ve tepe basıncı "—", kırmızı uyarı; delik akar.
      name: 'tepe buhar basıncına inmişken (geçersiz bölge)',
      async reach(page) {
        await slider(page, SIFON, 1).fill('1');
        await slider(page, SIFON, 0).fill('9.5');
        await expect(page.locator('.alerts .alert--bad')).toContainText('model bu bölgeyi hesaplamaz. Delik akmayı sürdürür.');
        await expect(sifonRow(page, 'Sifondan çıkış hızı')).toHaveText(/^\s*—\s*$/);
        await expect(sifonRow(page, 'Tepede mutlak basınç')).toHaveText(/^\s*—\s*$/);
        await expect(sifonRow(page, 'Tepede gösterge basıncı')).toHaveText(/^\s*—\s*$/);
        await expect(sifonRow(page, 'Delikten çıkış hızı')).toHaveText(/^\s*4,43\sm\/s\s*$/);
      },
    },
    {
      // Akış yok: çıkış yüzeyin 0,5 m üstünde; iki hız 0, tepe basıncı yok.
      name: 'çıkış yüzeyin üstündeyken (akış yok)',
      async reach(page) {
        await slider(page, SIFON, 0).fill('2');
        await slider(page, SIFON, 1).fill('-0.5');
        await expect(page.locator('.alerts')).toContainText('Çıkış yüzeyden aşağıda değil');
        // Ekran okuyucu eksi işaretli derinlik okumaz (T26): kaydırıcının değer metni sözle.
        await expect(slider(page, SIFON, 1)).toHaveAttribute('aria-valuetext', 'yüzeyin 0,5\u202fm üstünde');
        await expect(sifonRow(page, 'Sifondan çıkış hızı')).toHaveText(/^\s*0,00\sm\/s\s*$/);
        await expect(sifonRow(page, 'Tepede mutlak basınç')).toHaveText(/^\s*—\s*$/);
        await expect(sifonRow(page, 'Tepede gösterge basıncı')).toHaveText(/^\s*—\s*$/);
      },
    },
    {
      // En büyük hız ve en uzun şüpheli uyarı: h 2,5 m, tepe sınıra 1 m'den yakın (7,2 m).
      name: 'en derin çıkış, sınıra yakınken',
      async reach(page) {
        await slider(page, SIFON, 1).fill('2.5');
        await slider(page, SIFON, 0).fill('7.2');
        await expect(page.locator('.alerts .alert--warn')).toContainText('buhar basıncı sınırına');
        await expect(sifonRow(page, 'Sifondan çıkış hızı')).toHaveText(/^\s*7,00\sm\/s\s*$/);
      },
    },
  ],
  // Doğru cevabın sözcükleri (hız aynı kalır) ve iki yanlışın yönü; cümle yalnızca soruyu kurar.
  // Doğru cevabın sözcükleri (hız aynı kalır) ve iki yanlışın yönü; cümle yalnızca soruyu kurar.
  lede: { forbidden: ['değiş', 'aynı', 'sabit', 'azal', 'artar', 'yavaş', 'hızlan'], asks: 'hızını hangi yükseklik belirler?' },
  units: /\d\u202f(?:kPa|Pa|m\/s|m)(?!\p{L})/u,
  legend: [
    /^Jetler 0,35\ss uçuş boyunca çizilir: boyu hızla orantılı$/,
    /^h: yüzeyden çıkışa düşü; delik ve sifonun ucu aynı derinlikte$/,
    /^Kırmızı çizgi: tepe buraya çıkarsa basıncı buhar basıncına iner\. Aradaki açıklık basınç payıdır$/,
  ],
  tableEnd: 'Tepe ile çıkış arası H + h',
};
