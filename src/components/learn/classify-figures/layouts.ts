import type { ClassifyFigureName } from './index';

/**
 * Sınıflandırma şemalarında anlam taşıyan yerleşim: 1 ve 2 numaralı yerler, adları, aralarındaki yol ve
 * yolun üstündeki işaret. Bileşenden ayrı durur: tarayıcısız sınanır ve içerikteki cevapla (`stops`)
 * karşılaştırılır (`tests/build/pages/gunluk-hayatta-bernoulli.test.ts`).
 */
export type Pt = readonly [x: number, y: number];
export interface Layout {
  points: readonly [Pt, Pt];
  /** Yer adlarının ortası */
  labels: readonly [Pt, Pt];
  /** "Arada ne var" yazısının ortası */
  note: Pt;
  path: string;
  /** Yolun üstündeki işaret: enerji ekleyen makine (artı) ya da kopukluk (çarpı) */
  mark?: { kind: 'machine' | 'break'; at: Pt };
}
export const LAYOUTS: Record<ClassifyFigureName, Layout> = {
  // 2 numaralı yer fandan yaklaşık iki çap ötededir: hemen önünde basınç odanınkinden yüksektir.
  fan: {
    points: [[34, 82], [266, 82]],
    labels: [[38, 114], [262, 114]],
    note: [160, 186],
    path: 'M34 82H266',
    mark: { kind: 'machine', at: [98, 82] },
  },
  valve: {
    points: [[62, 78], [190, 78]],
    labels: [[70, 162], [212, 162]],
    note: [160, 188],
    path: 'M62 78H190',
  },
  spin: {
    points: [[172, 134], [172, 34]],
    labels: [[172, 168], [172, 13]],
    note: [160, 188],
    path: 'M18 83H88C128 83 126 34 172 34M88 83C128 83 126 134 172 134',
  },
  jet: {
    points: [[252, 104], [110, 112]],
    labels: [[252, 136], [46, 118]],
    note: [234, 184],
    path: 'M238 104.8L124 111.2',
    mark: { kind: 'break', at: [181, 108] },
  },
  nozzle: {
    points: [[56, 82], [214, 82]],
    labels: [[56, 154], [222, 124]],
    note: [160, 184],
    path: 'M56 82H214',
  },
};
