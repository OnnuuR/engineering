import type { StageBox } from '../stage';

// Geniş ekranda harita solda, cevap sağda; telefonda harita üstte, cevap altta (kutup ±4 rad/s'ye çıkar, iki eksen eşit ölçeklidir).
export const stage: StageBox = { ratio: 0.52, min: 380, max: 440, compact: { ratio: 1.5, min: 490, max: 500 } };
