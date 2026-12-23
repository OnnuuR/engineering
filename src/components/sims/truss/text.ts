import { formatNumber } from '@/lib/format';
import { HEIGHT, LOAD, PANEL, SIN_THETA, type BarKind } from '@/lib/physics/truss';
import { formatById } from '@/lib/sim/display';
import { trussSim, type TrussParams } from '@/lib/sim/truss.sim';
import type { SimQuantities } from '@/lib/sim/types';

/** Görünümün metinleri (saf): tuval yazıları, tablo, ekran okuyucu adı ve özeti, lejant. */
export const HIDDEN = '—';

export const LEGEND = [
  { swatch: 'tension', text: 'Çekme: ok kesik uçtan dışarı' },
  { swatch: 'compression', text: 'Basma: ok kesik uca doğru' },
  { swatch: 'pin', text: 'Raptiye: moment aldığın nokta' },
  { swatch: 'cut', text: 'Kesim: altta yakından, sağı soluk' },
  { swatch: 'external', text: 'Yük ve mesnet tepkileri' },
  { swatch: 'map', text: 'Üstte renkli çubuk: kalınlığı kuvveti kadar' },
] as const;

const say = (q: SimQuantities, id: string): string => formatById(trussSim, q, id);
const bare = (value: number): string => formatNumber(value, 1, true);
const metres = (value: number): string => `${bare(value)}\u202fm`;
const word = (q: SimQuantities): string => (q.tension === true ? 'çekme' : 'basma');

/** Bir satırın yazılışları, uzundan kısaya: sığan ilki çizilir. */
export type Variants = readonly [string, ...string[]];
export interface SceneTexts {
  ra: string;
  rb: string;
  load: string;
  panel: string;
  height: string;
  /** Sol tepkinin ve yükün moment kolu; raptiye yoksa ya da yükün momenti yoksa boş */
  armLeft: string | null;
  armLoad: string | null;
  force: Variants;
  /** Çaprazın düşey bileşeni */
  vertical: string | null;
  /** Tek bilinmeyenli denge: adı, denklemin kendisi, sonuç. Denklemde çubuk çekme varsayılır; eksi sonuç oradan çıkar. */
  title: Variants;
  equation: Variants;
  result: string;
}

export function sceneTexts(q: SimQuantities, seek: BarKind): SceneTexts {
  const [cut, a, ra, pin, m, v] = [q.cut, q.a, q.ra, q.pin, q.m, q.v] as [number, number, number, number, number, number];
  const loaded = v < 0;
  const common = {
    ra: say(q, 'ra'), rb: say(q, 'rb'), load: say(q, 'load'), panel: metres(PANEL), height: metres(HEIGHT),
    force: [`${say(q, 'size')} ${word(q)}`, say(q, 'size')] as Variants,
    result: `N = ${say(q, 'n')}`,
  };
  if (seek === 'diagonal') {
    // Çekilen çapraz sağa doğru yükseliyorsa (tek numara) sol parçayı yukarı, alçalıyorsa aşağı çeker.
    const unknown = `${cut % 2 === 1 ? '+' : '−'} N × ${bare(SIN_THETA)} = 0`;
    const equation: Variants = [`${bare(ra)}${loaded ? ` − ${bare(LOAD)}` : ''} ${unknown}`, `${bare(v)} ${unknown}`];
    return { ...common, armLeft: null, armLoad: null, vertical: `düşeyi ${bare(Math.abs(v))}\u202fkN`, title: ['Düşey denge'], equation };
  }
  // Saat yönünün tersi artı: çekilen alt başlık artı, çekilen üst başlık ile sol tepki eksi döndürür.
  const unknown = `${seek === 'bottom' ? '' : '−'}N × ${bare(HEIGHT)}`;
  /** Yükün kolu; yük sağ parçadaysa ya da tam raptiyenin altındaysa denklemde terimi yoktur. */
  const arm = loaded ? pin - a : 0;
  return {
    ...common,
    armLeft: metres(pin),
    armLoad: arm > 0 ? metres(arm) : null,
    vertical: null,
    title: ['Raptiyeye göre moment', 'Moment dengesi', 'Moment'],
    equation: [
      `${unknown} − ${bare(ra)} × ${bare(pin)}${arm > 0 ? ` + ${bare(LOAD)} × ${bare(arm)}` : ''} = 0`,
      `${unknown} − ${bare(ra * pin)}${arm > 0 ? ` + ${bare(LOAD * arm)}` : ''} = 0`,
      `${unknown} − ${bare(m)} = 0`,
    ],
  };
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  sub: string;
  value: string;
}

/** Kilitliyken yalnızca sol tepki yazar: gerisi kapının sorduğu kuvvete götürür. */
export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol = '', sub = '', value = say(q, id)): ReadoutRow => ({ id, label, symbol, sub, value: locked && id !== 'ra' ? HIDDEN : value });
  return [
    row('ra', 'Sol tepki', 'R', 'A'),
    row('v', 'Solda düşey dış kuvvet toplamı', 'V'),
    // Tuval denklemi saat yönünün tersini artı alır, M orada eksiyle yazar. Yön 36 başlık durumunda da saat yönüdür.
    row('m', 'Raptiyeye göre momentleri, saat yönünde', 'M', '', Number.isFinite(q.m) ? say(q, 'm') : 'raptiye yok'),
    row('n', 'Aranan çubuğun kuvveti', 'N'),
    row('state', 'Çekme mi, basma mı?', '', '', word(q)),
  ];
}

const SUBJECTS: Record<BarKind, string> = { top: 'Üst başlık', diagonal: 'Çapraz', bottom: 'Alt başlık' };

const placeOf = ({ cut, a }: TrussParams, q: SimQuantities): string =>
  `Yük ${say(q, 'load')}, sol mesnetten ${metres(a)} uzaktaki alt düğümde asılı. Kesim soldan ${cut}. çaprazdan geçiyor.`;

/** Aranan çubuğun nasıl bulunduğu ve sonucu, sözle */
function resultText({ seek }: TrussParams, q: SimQuantities): string {
  const found = `${SUBJECTS[seek]} ${say(q, 'size')} ile ${q.tension === true ? 'çekiliyor' : 'basılıyor'}.`;
  if (seek === 'diagonal') {
    const v = q.v as number;
    return `İki başlık paralel olduğu için raptiye yok. Sol parçadaki dış kuvvetlerin düşey toplamı ${bare(Math.abs(v))}\u202fkN, ${v > 0 ? 'yukarı' : 'aşağı'}. ${found}`;
  }
  const side = q.outside === true ? 'sol parçanın dışında' : 'sol parçanın üstünde';
  return `Raptiye sol mesnetten ${say(q, 'pin')} uzakta, ${side}. Sol parçadaki dış kuvvetlerin ona göre momenti saat yönünde ${say(q, 'm')}. ${found}`;
}

export function stageLabel(p: TrussParams, q: SimQuantities, locked: boolean): string {
  const bridge = `İki ucundan mesnetli, dört gözlü kafes köprü. Gözler ${metres(PANEL)}, yükseklik ${metres(HEIGHT)}.`;
  if (locked) return `${bridge} Yük ${say(q, 'load')}, sol mesnetten ${metres(p.a)} uzaktaki alt düğümde asılı. Kesim ve çubuk kuvvetleri tahminden sonra çizilir.`;
  return `${bridge} ${placeOf(p, q)} ${resultText(p, q)}`;
}

export function summaryText(p: TrussParams, q: SimQuantities, locked: boolean): string {
  if (locked) return `Kafes köprüde ${say(q, 'load')} yük asılı.`;
  return `${placeOf(p, q)} ${resultText(p, q)}`;
}
