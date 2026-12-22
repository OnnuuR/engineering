import type { StageBox } from '../stage';

// Oran, sahne penceresininki (airfoil/geometry.ts: geniş 2,7 × 1,44 veter, telefonda 1,81 × 1,34):
// sahne kutuyu iki eksende doldurur, telefonda veter genişliğin %55'inden büyüktür.
export const stage: StageBox = { ratio: 0.5334, min: 300, max: 460, compact: { ratio: 0.7403, min: 190, max: 420 } };
