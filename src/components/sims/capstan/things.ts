/**
 * Yükün göz önüne geleceği şeyler: kütle aralığı, adı ve yandan görünüşü (saf veri). Kütleler kabaca doğrudur; amaç
 * sayıyı tartabilmektir. Çizimin başlangıcı halatın ucudur: x ortadan ölçülür, y aşağı artar [px, ölçek 1].
 */
export interface Part {
  d: string;
  /** `body` ve `far`: dolgu; `cut`: zemin renginde dolgu; `line`: ince çizgi; `limb`: kalın, yuvarlak uçlu çizgi */
  tone: 'body' | 'far' | 'cut' | 'line' | 'limb';
}
export interface Thing {
  id: string;
  /** Bu kütleden (kg) hafif yükler; öncekinin sınırından başlar */
  below: number;
  /** "… kadar" */
  text: string;
  /** Yarı eni ve boyu, askısıyla birlikte */
  half: number;
  height: number;
  parts: readonly Part[];
}

const wheel = (x: number, y: number, r: number): Part[] => [
  { d: `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`, tone: 'cut' },
  { d: `M${x - r + 2} ${y}a${r - 2} ${r - 2} 0 1 0 ${2 * r - 4} 0a${r - 2} ${r - 2} 0 1 0 ${4 - 2 * r} 0Z`, tone: 'far' },
];
const sling = (left: number, right: number, y: number): Part => ({ d: `M0 0L${left} ${y}M0 0L${right} ${y}`, tone: 'line' });

export const THINGS: readonly Thing[] = [
  {
    id: 'bavul',
    below: 45,
    text: 'dolu bir bavul kadar',
    half: 15,
    height: 48,
    parts: [
      { d: 'M-6 12V4Q-6 0 -2 0H2Q6 0 6 4V12', tone: 'line' },
      { d: 'M-11 11H11Q15 11 15 15V41Q15 45 11 45H-11Q-15 45 -15 41V15Q-15 11 -11 11Z', tone: 'body' },
      { d: 'M-8 17V39M0 17V39M8 17V39', tone: 'line' },
      { d: 'M-12 45h5v3h-5ZM7 45h5v3h-5Z', tone: 'far' },
    ],
  },
  {
    id: 'insan',
    below: 150,
    text: 'bir insan kadar',
    half: 13,
    height: 72,
    parts: [
      { d: 'M-1.5 1L-10.5 14L-7.5 28M1.5 1L10.5 14L7.5 28', tone: 'limb' },
      { d: 'M-4 48L-5.5 69M4 48L5.5 69', tone: 'limb' },
      { d: 'M-5.5 18a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0Z', tone: 'body' },
      { d: 'M-5.5 26H5.5Q9.5 26 9.5 30L7 49Q7 51 5 51H-5Q-7 51 -7 49L-9.5 30Q-9.5 26 -5.5 26Z', tone: 'body' },
    ],
  },
  {
    id: 'piyano',
    below: 350,
    text: 'bir piyano kadar',
    half: 27,
    height: 62,
    parts: [
      sling(-23, 23, 17),
      { d: 'M-25 16H25Q27 16 27 18V59H-27V18Q-27 16 -25 16Z', tone: 'body' },
      { d: 'M-22 21H22V33H-22Z', tone: 'far' },
      { d: 'M-27 37H27V45H-27Z', tone: 'cut' },
      { d: 'M-25 38.5H25V43.5H-25Z', tone: 'body' },
      { d: 'M-20 38.5V41.5M-15 38.5V41.5M-7 38.5V41.5M-2 38.5V41.5M3 38.5V41.5M11 38.5V41.5M16 38.5V41.5', tone: 'line' },
      { d: 'M-25 59h6v3h-6ZM19 59h6v3h-6Z', tone: 'far' },
    ],
  },
  {
    id: 'at',
    below: 700,
    text: 'bir at kadar',
    half: 37,
    height: 72,
    parts: [
      sling(-9, 13, 29),
      { d: 'M13 44C16 50 17 54 15 60L14 71H19L20 60C22 55 23 50 22 44ZM-6 45L-5 58L-7 71H-2L0 58L1 45Z', tone: 'far' },
      { d: 'M27 30C35 33 35 42 33 54C32 57 30 57 30 54C31 46 31 40 26 37Z', tone: 'far' },
      {
        d: 'M-21 14L-19 18C-12 20 -9 25 -5 28C3 31 11 30 18 27C25 26 29 31 29 38C29 42 27 45 26 47C28 51 29 54 28 58L27 71H22L22 58C22 54 19 51 16 47C8 50 0 50 -7 47L-9 58L-9 71H-14L-14 58L-17 45C-20 41 -20 37 -21 32C-23 31 -25 31 -26 30L-31 36C-33 38 -37 36 -36 32L-29 20C-28 18 -25 17 -23 17Z',
        tone: 'body',
      },
    ],
  },
  {
    id: 'otomobil',
    below: 2000,
    text: 'bir otomobil kadar',
    half: 37,
    height: 47,
    parts: [
      sling(-11, 15, 17),
      {
        d: 'M-37 38V33Q-36 29 -30 28L-20 26L-11 17.5Q-9 16 -6 16H11Q14 16 16 18L25 26L33 27Q37 28 37 32V38Q37 40 35 40H-35Q-37 40 -37 38Z',
        tone: 'body',
      },
      { d: 'M-15 26L-8 19.5H1V26ZM4 19.5H12L19 26H4Z', tone: 'cut' },
      ...wheel(-21, 40, 7),
      ...wheel(22, 40, 7),
    ],
  },
  {
    id: 'kamyonet',
    below: 4000,
    text: 'bir kamyonet kadar',
    half: 39,
    height: 53,
    parts: [
      sling(-10, 34, 17),
      { d: 'M-39 46V35L-34 25Q-33 23 -31 23H-17V46Z', tone: 'body' },
      { d: 'M-34 34L-30.5 26.5H-21V34Z', tone: 'cut' },
      { d: 'M-15 16H37Q39 16 39 18V46H-15Z', tone: 'body' },
      ...wheel(-27, 46, 7),
      ...wheel(25, 46, 7),
    ],
  },
  {
    id: 'kamyon',
    below: Infinity,
    text: 'bir kamyon kadar',
    half: 41,
    height: 62,
    parts: [
      sling(-18, 36, 15),
      { d: 'M-41 55V30Q-41 26 -37 26H-26V55Z', tone: 'body' },
      { d: 'M-38 38V30H-29V38Z', tone: 'cut' },
      { d: 'M-24 14H39Q41 14 41 16V55H-24Z', tone: 'body' },
      { d: 'M-12 19V50M0 19V50M12 19V50M24 19V50', tone: 'line' },
      ...wheel(-31, 55, 7),
      ...wheel(13, 55, 7),
      ...wheel(29, 55, 7),
    ],
  },
];

/** Bu kütleye en yakın gündelik şey */
export const thingOf = (kg: number): Thing => THINGS.find(({ below }) => kg < below)!;
