import type { StageBox } from '../stage';

// Piston üstte, P-V diyagramı ortada, kJ çubuğu altta; telefonda kutu uzundur, karolar yassılaşmaz.
export const stage: StageBox = { ratio: 0.62, min: 380, max: 460, compact: { ratio: 1.35, min: 420, max: 460 } };
