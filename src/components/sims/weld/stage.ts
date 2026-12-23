import type { StageBox } from '../stage';

// Üstte 254 mm'lik kuyruk, altta 30 mm'lik kesit: dar tuvalde oran, kesitin milimetresini 6 pikselden büyük tutar.
export const stage: StageBox = { ratio: 0.56, min: 440, max: 476, compact: { ratio: 1.24, min: 386, max: 416 } };
