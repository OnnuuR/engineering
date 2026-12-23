import type { StageBox } from '../stage';

// Düşeyde tek ölçek: en uzun yay (tavandan en aşağı çekilmiş kütleye) ile 60 mm'lik genlik aynı kutuya sığar.
export const stage: StageBox = { ratio: 0.52, min: 440, max: 460, compact: { ratio: 1.3, min: 430, max: 460 } };
