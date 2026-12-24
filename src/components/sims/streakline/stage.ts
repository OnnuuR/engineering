import type { StageBox } from '../stage';

// Haritanın eni 60 m'dir (duman 180°'de bacanın soluna uzar), boyu 20 m; üstte rüzgâr günlüğü durur.
export const stage: StageBox = { ratio: 0.56, min: 296, max: 410, compact: { ratio: 0.7, min: 210, max: 320 } };
