import type { StageBox } from '../stage';

// Kesit 20 cm genişliğinde ve en çok 18 cm yüksekliğindedir: oran, telefonda santimetreyi en büyük pikselle çizer.
export const stage: StageBox = { ratio: 0.72, min: 430, max: 470, compact: { ratio: 1.25, min: 350, max: 416 } };
