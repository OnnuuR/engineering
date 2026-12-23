import { expect } from '@playwright/test';
import { quizOf, slider, type ConceptFixture } from '../fixture';

export const ISIL: ConceptFixture = {
  key: 'isil-direnc',
  url: '/makine/isi-transferi/surekli-isi-iletimi/isil-direnc-devreleri/',
  topicUrl: '/makine/isi-transferi/surekli-isi-iletimi/',
  id: 'me.heat-transfer.steady-conduction.thermal-resistance',
  sim: 'thermalwall',
  title: 'Isıl Direnç Devreleri',
  viewChunk: /\/_astro\/ThermalwallView\.[^/]+\.js$/,
  gate: { correct: 'Azalır, ama yarıya inmez', wrong: 'Yarıya iner', correctId: 'azalir' },
  sliders: [/Tuğla kalınlığı/, /Yalıtım kalınlığı/, /Dış sıcaklık/],
  // Gösteri kapının sorduğu değişikliği yapar: tuğla iki katına çıkar.
  demo: { value: '40', valueText: /^40\scm$/ },
  // Gövdedeki canlı değerler tuğlanın kalınlığı ve direncidir; kapının cevabı (akı) canlı yazılmaz.
  liveProbe: 'rBrick',
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^2\s°C$/ }).click();
      await quiz.getByRole('button', { name: 'Yaklaşık yüzde 3', exact: true }).click();
      await quiz.getByRole('button', { name: /^150\scm$/ }).click();
    },
    wrong: [/^10\s°C$/, 'Yaklaşık yüzde 50', /^3\scm$/],
  },
  flashcards: 3,
  fadedFields: 2,
  unlock: { task: 'kayip', card: 'cift-cam' },
  taskAsk: false,
  presets: { calm: 'İnce yalıtım', alert: null },
  advanced: true,
  states: [
    {
      // En uzun zincir: en kalın duvar, en soğuk gün.
      name: 'en kalın duvarda, en soğuk günde',
      async reach(page) {
        await slider(page, ISIL).fill('40');
        await slider(page, ISIL, 1).fill('5');
        await slider(page, ISIL, 2).fill('-15');
        await expect(slider(page, ISIL, 2)).toHaveAttribute('aria-valuetext', /^sıfırın altında 15\s°C$/);
        await expect(page.locator('.readout .layers tr').last()).toContainText('2,165');
      },
    },
    {
      // En büyük akı yakınında ince duvar: iç yüzey en soğuk, yazılar sıkışık.
      name: 'yalıtımsız ince duvarda',
      async reach(page) {
        await slider(page, ISIL).fill('10');
        await slider(page, ISIL, 1).fill('0');
        await slider(page, ISIL, 2).fill('-15');
        await expect(page.locator('.readout tbody td').first()).toHaveText(/^113,7\sW\/m²$/);
      },
    },
  ],
  // Kapının sorduğu değişiklik (kalınlık) ve seçeneklerin yönleri; cümle hangi kısmın yavaşlattığını sorar.
  lede: { forbidden: ['kalın', 'yarı', 'azal', 'film', 'yüzde', 'iki kat'], asks: 'hangi kısmı yavaşlatır?' },
  units: /\d\u202f(?:cm|°C|W\/m²)(?!\p{L})/u,
  legend: [/^Sıcaklık çizgisi$/, /^Isı akısı q: okun kalınlığı$/, /^Tuğla$/, /^Yalıtım$/, /^Yüzey filmleri;/],
  tableEnd: 'İç yüzey sıcaklığı',
};
