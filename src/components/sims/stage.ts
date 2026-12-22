/**
 * Çizim alanının kutusu. Yüksekliği görünüm değil CSS verir (`ConceptLab.svelte`): genişlikten
 * bir oranla (`aspect-ratio`), alt ve üst sınırla. Görünüm kutuyu gözlemler ve tuvalini ölçülen
 * kutuya göre çizer; ilk çizimden önce de, görünüm kodu inmeden de (yer tutucu) kutu aynıdır.
 *
 * Değerler simülasyonun klasöründe (`<anahtar>/stage.ts`) yazılır, `views.ts` onları `STAGES`
 * kaydında toplar ve laboratuvar tezgâha CSS değişkeni olarak verir. Görünüm kodu indirilmeden
 * okunabilmeleri bu yüzdendir.
 */
export interface StageSize {
  /** Yükseklik / genişlik */
  ratio: number;
  /** En az yükseklik [px] */
  min: number;
  /** En çok yükseklik [px] */
  max: number;
}

export interface StageBox extends StageSize {
  /** Çizim alanı `COMPACT_STAGE_BELOW` pikselden darken (telefon) geçen değerler; yoksa aynısı. */
  compact?: StageSize;
}

/**
 * Dar sahne eşiği [px, çizim alanının iç genişliği]. CSS'te bir kap sorgusunun koşuludur ve
 * değişken alamaz; bu yüzden her görünüm için aynıdır. İki görünümün çizimi de bu genişliğin
 * altında sıkışık düzene geçer.
 */
export const COMPACT_STAGE_BELOW = 520;

/** CSS'in verdiği yükseklik (yuvarlanmamış): tarayıcının hesabının birim testlerdeki karşılığı. */
export function stageBoxHeight(box: StageBox, width: number): number {
  const size = width < COMPACT_STAGE_BELOW ? (box.compact ?? box) : box;
  return Math.min(size.max, Math.max(size.min, width * size.ratio));
}

/** Tezgâha yazılan CSS değişkenleri; çizim alanı ve yer tutucu bunlarla boyutlanır. */
export function stageVars(box: StageBox): string {
  const compact = box.compact ?? box;
  return [
    `--stage-ratio: 1 / ${box.ratio}`,
    `--stage-min: ${box.min}px`,
    `--stage-max: ${box.max}px`,
    `--stage-compact-ratio: 1 / ${compact.ratio}`,
    `--stage-compact-min: ${compact.min}px`,
    `--stage-compact-max: ${compact.max}px`,
  ].join('; ');
}
