import type { Component } from 'svelte';
import SteppedTankFigure from './SteppedTankFigure.svelte';

/**
 * Tahmin kapısının figürleri: içerikteki `predict.figure` anahtarı -> durağan bir çizim. Figür,
 * sorunun yalnızca sözle anlatılan düzeneğini gösterir; cevabı göstermez. Aynı bileşen kapının
 * JavaScript'siz hâlinde (şablon) ve canlanmış hâlinde (`PredictGate`) çizilir: canlanırken yeri ve
 * boyu değişmez. Bileşenler eşzamanlı içe aktarılır; tembel inen bir figür kapıyı sonradan uzatırdı.
 *
 * İçerik doğrulayıcı bilinmeyen anahtarı derleme hatası sayar (anahtarlar `ValidationContext`
 * ile oraya bu kayıttan gider).
 */
export const GATE_FIGURES: Readonly<Record<string, Component>> = {
  'stepped-tank': SteppedTankFigure,
};
