import type { StageBox } from '../stage';

// Dik kolon: 2 m'lik en uzun boy kutunun yüksekliğini doldurur (buckling/geometry.ts).
export const stage: StageBox = { ratio: 0.7, min: 380, max: 470, compact: { ratio: 1.45, min: 400, max: 470 } };
