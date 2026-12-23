import type { StageBox } from '../stage';

// Üstte gerilmenin dalgası, altta çatı katı; ikisi aynı gerilme eksenini paylaşır, telefonda da alt altadır.
export const stage: StageBox = { ratio: 0.62, min: 400, max: 450, compact: { ratio: 1.25, min: 400, max: 430 } };
