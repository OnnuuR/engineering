import type { StageBox } from '../stage';

// Basınç oklarının tam ölçeği yüksekliğin 0,52'sidir (walljet/geometry.ts); telefonda sahne kutuyu doldurur.
export const stage: StageBox = { ratio: 0.55, min: 340, max: 460, compact: { ratio: 0.85, min: 200, max: 400 } };
