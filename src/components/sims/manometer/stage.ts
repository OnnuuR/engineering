import type { StageBox } from '../stage';

// Üst şeritte tank, altında 400 mm'lik kollar: telefonda ölçeği 10°'ye yatan kolun boyu verir, kutu bu yüzden karedir.
export const stage: StageBox = { ratio: 0.54, min: 350, max: 460, compact: { ratio: 0.96, min: 252, max: 440 } };
