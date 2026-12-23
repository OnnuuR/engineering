import type { StageBox } from '../stage';

// Üç bant alt alta (kiriş, V, M) her genişlikte aynıdır: boy, bantların ölçeğini verir.
export const stage: StageBox = { ratio: 0.72, min: 430, max: 470, compact: { ratio: 1.3, min: 428, max: 440 } };
