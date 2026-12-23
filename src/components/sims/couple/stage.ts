import type { StageBox } from '../stage';

// Üst üste üç şerit yüksekliği, levha ve üç yazı satırı: telefonda neredeyse kare, geniş ekranda yatay kutu.
export const stage: StageBox = { ratio: 0.5, min: 320, max: 400, compact: { ratio: 0.92, min: 290, max: 330 } };
