import { formatNumber, joinValue } from '@/lib/format';
import type { VenturiInput, VenturiResult } from '@/lib/physics/venturi';
import { PITOT_ALTITUDE_KM, PITOT_CAL_DENSITY, PITOT_V1_RANGE, indicatedAirspeed, type AltitudeId } from '@/lib/sim/venturi.sim';
import { CASING, FONT, haloText, mix, overlaps, parseHex, type Box, type Theme } from '../shared/canvas';
import { xToPx, type Layout } from './geometry';
import { niceCeil } from './meter';

/**
 * Pitot-statik sonda ve hız göstergesi (sayfa düzeyindeki `pitot` seçeneği). Duvarsız bir hava
 * akımında L biçimli bir sonda durur: ucu akışa bakar (durma deliği, p₀), gövdesinin yanında
 * statik delikler vardır (p). Dikey kolu akımın üstündeki şerit göstergeye çıkar. Çizim fizikle
 * orantılıdır:
 *
 * - Gösterge yalnızca Δp = p₀ − p'yi okur. Turuncu bant ve beyaz ibre Δp'dedir; alt bölmeler
 *   doğrusal Pa'dır, sıfır soldadır.
 * - Ölçek sabittir: ½ρ₀v_max²'nin yuvarlak üstü (ρ₀ deniz seviyesi standart havası, v_max sayfanın
 *   hız aralığının sonu): 4000 Pa. İrtifadan, hızdan ve durumdan bağımsızdır.
 * - Üst yazılar hızdır ve deniz seviyesi havası için basılmıştır: v yazısı Δp = ½ρ₀v² yerindedir
 *   (kare yasasıyla, başta sıkışık). İbrenin üstündeki yazı gösterge hızıdır.
 * - Pembe işaret gerçek hava hızıdır, aynı yazılara göre: x(½ρ₀V²). Pa ekseninde fiziksel bir basınç
 *   değildir; yalnızca üst yazılara göre okunur. Deniz seviyesinde ibreyle çakışır, yüksekte sağında
 *   kalır: Δp = (ρ/ρ₀)·½ρ₀V².
 * - Kapı kilitliyken pembe işaret ve sayısal okumalar çizilmez: kapının sorusu açılış durumunun
 *   kendisidir; bulanık tuvalde bile cevabın yönü seçilebiliyordu.
 *
 * Bu dosyadaki geometri ve metinler saftır; tuvalsiz birim testlerinde sınanır (`venturi-pitot.test.ts`).
 * Çizim de buradadır; `renderer.ts` yalnızca seçeneğe göre dallanır.
 */

/** Göstergenin bölmelendiği yoğunluk [kg/m³]: deniz seviyesinde standart hava. */
export const CAL_DENSITY = PITOT_CAL_DENSITY;
const V1_MAX = PITOT_V1_RANGE.max;

/** Ölçeğin sonu [Pa]: ½ρ₀v_max²'nin yuvarlak üstü (½ × 1,225 × 80² = 3920 → 4000 Pa). */
export function pitotFull(): number {
  return niceCeil(0.5 * CAL_DENSITY * V1_MAX * V1_MAX);
}

/**
 * Parçacıkların hız ölçeği [boru boyu/s, m/s başına]: 80 m/s'de akım tuvali saniyede yaklaşık 0,67
 * kez geçer. Öbür sayfaların ölçeği (1/9) havanın hızlarında izleri seçilemez kılardı.
 */
export const PITOT_SPEED_SCALE = 1 / 120;

/** Akım bandının yarı yüksekliğinin parçacık bölgesine oranı: bandın üst ve alt kenarı soluktur. */
const STREAM_FADE = 1.35;

/** Sahnenin Pitot'a özgü durumu: seçilen irtifa ve kapının kilidi. */
export interface PitotScene {
  altitude: AltitudeId;
  locked: boolean;
}

export interface PitotGeometry {
  compact: boolean;
  /** Küçük ve büyük yazının boyu [px] */
  small: number;
  big: number;
  /** Göstergenin kutusu */
  boxLeft: number;
  boxRight: number;
  boxTop: number;
  boxBottom: number;
  /** Bant: Δp = 0 ve Δp = tam ölçek */
  x0: number;
  x1: number;
  /** Üç okumanın yatay alanı (bantdan biraz geniş: dar tuvalde değerler sığsın) */
  readLeft: number;
  readRight: number;
  /** Okumaların başlık ve değer satırlarının alt kenarı */
  captionY: number;
  valueY: number;
  /** Hız yazılarının alt kenarı */
  speedLabelY: number;
  barTop: number;
  barBottom: number;
  /** Pembe üçgenin alt ucu */
  markBottom: number;
  /** Pa yazılarının ve göstergenin açıklamasının alt kenarı */
  paLabelY: number;
  noteY: number;
  /** Hava akımının bandı (soluk kenarlar dahil) */
  streamTop: number;
  streamBottom: number;
  /** Sonda: eksen, kalınlık, dikey kolun, ucun ve statik deliklerin x'i */
  axisY: number;
  thick: number;
  stemX: number;
  noseX: number;
  holesX: number;
}

/** Göstergenin ve sondanın yeri. Yalnızca tuvalin boyutuna bağlıdır, durumdan bağımsızdır. */
export function pitotGeometry(layout: Layout): PitotGeometry {
  const { compact } = layout;
  const small = compact ? 10.5 : 13;
  const big = compact ? 15 : 24;
  const pad = compact ? 22 : 26;
  const boxTop = layout.topY - (compact ? 4 : 8);
  const captionY = boxTop + (compact ? 6 : 10) + small;
  const valueY = captionY + (compact ? 4 : 8) + big;
  const speedLabelY = valueY + (compact ? 6 : 10) + small;
  const barTop = speedLabelY + (compact ? 13 : 16);
  const barBottom = barTop + (compact ? 9 : 14);
  const markBottom = barBottom + 11;
  const paLabelY = markBottom + 3 + small;
  const noteY = paLabelY + (compact ? 5 : 9) + small;
  const boxBottom = noteY + (compact ? 7 : 10);
  // Akım göstergenin hemen altından başlar: arada boş bir bant kalmaz, sondanın kolu kısa olur.
  const streamTop = boxBottom + (compact ? 8 : 12);
  const streamBottom = layout.height - (compact ? 4 : 8);
  return {
    compact,
    small,
    big,
    boxLeft: layout.pipeLeft,
    boxRight: layout.pipeRight,
    boxTop,
    boxBottom,
    x0: layout.pipeLeft + pad,
    x1: layout.pipeRight - pad,
    readLeft: layout.pipeLeft + (compact ? 12 : pad),
    readRight: layout.pipeRight - (compact ? 8 : pad),
    captionY,
    valueY,
    speedLabelY,
    barTop,
    barBottom,
    markBottom,
    paLabelY,
    noteY,
    streamTop,
    streamBottom,
    axisY: (streamTop + streamBottom) / 2,
    thick: Math.max(7, layout.maxRadius * 0.26),
    stemX: xToPx(layout, 0.66),
    noseX: xToPx(layout, 0.3),
    holesX: xToPx(layout, 0.44),
  };
}

/**
 * Hava akımının yerleşimi: sahnenin yerleşimi, ekseni ve yarıçapı akım bandına taşınmış hâli.
 * Parçacıklar ve hız okları bununla çizilir; bant `maxRadius × STREAM_FADE` yarı yüksekliğindedir.
 */
export function streamLayout(layout: Layout, g: PitotGeometry = pitotGeometry(layout)): Layout {
  return { ...layout, centerY: g.axisY, maxRadius: (g.streamBottom - g.streamTop) / 2 / STREAM_FADE };
}

/** Hareket azaltılmışken hız oklarının yüksekliği: sondanın kolunun üstünde, akımın içinde. */
export function arrowLane(stream: Layout): number {
  return stream.centerY - stream.maxRadius * 0.55;
}

/** Farkın bantta x'i [px]; ölçek sabittir, uçta kırpılır. */
export function dpToX(g: PitotGeometry, dp: number): number {
  const f = Math.min(1, Math.max(0, dp / pitotFull()));
  return g.x0 + f * (g.x1 - g.x0);
}

/** İbrenin x'i: okunan fark Δp = ½ρV². */
export function needleX(g: PitotGeometry, result: VenturiResult): number {
  return dpToX(g, result.dyn1);
}

/** Pembe işaretin x'i: gerçek hava hızının deniz seviyesi yazılarındaki yeri, ½ρ₀V². */
export function markX(g: PitotGeometry, result: VenturiResult): number {
  return dpToX(g, 0.5 * CAL_DENSITY * result.v1 * result.v1);
}

/** Hız bölmeleri (deniz seviyesi için): her 10 m/s; x = x(½ρ₀v²). */
export function speedTicks(g: PitotGeometry): Array<{ v: number; x: number }> {
  const ticks = [];
  for (let v = 0; v <= V1_MAX; v += 10) ticks.push({ v, x: dpToX(g, 0.5 * CAL_DENSITY * v * v) });
  return ticks;
}

/** Δp bölmeleri [Pa], doğrusal: her 500 Pa, büyük bölme her 1000 Pa. */
export function paTicks(g: PitotGeometry): Array<{ pa: number; x: number; major: boolean }> {
  const full = pitotFull();
  const ticks = [];
  for (let pa = 0; pa <= full + 1e-6; pa += 500) ticks.push({ pa, x: dpToX(g, pa), major: pa % 1000 === 0 });
  return ticks;
}

/** İbrenin ve pembe işaretin kapladığı kutular (yazılar bunlara değmemeli). */
export function pointerBoxes(g: PitotGeometry, result: VenturiResult): { needle: Box; mark: Box } {
  const xn = needleX(g, result);
  const xm = markX(g, result);
  return {
    needle: { left: xn - 5, right: xn + 5, top: g.barTop - 11, bottom: g.barBottom + 2 },
    mark: { left: xm - 6, right: xm + 6, top: g.barTop - 2, bottom: g.markBottom },
  };
}

/** Sondanın kutuları: dikey kol (göstergeden eksene) ve yatay kol (eksende, uçtan dirseğe). */
export function probeBoxes(g: PitotGeometry): Box[] {
  const t = g.thick / 2;
  return [
    { left: g.stemX - t, right: g.stemX + t, top: g.boxBottom, bottom: g.axisY + t },
    { left: g.noseX, right: g.stemX + t, top: g.axisY - t, bottom: g.axisY + t },
  ];
}

// ------------------------------------------------------------------ yazılar

export type PitotInk = 'text' | 'muted' | 'dynamic' | 'staticColor' | 'mark';

export interface PitotText {
  /** caption/value: üstteki okumalar; speed: hız yazıları; pa: fark yazıları; note: ölçeğin açıklaması; probe: sondanın delikleri */
  role: 'caption' | 'value' | 'speed' | 'pa' | 'note' | 'probe';
  text: string;
  x: number;
  /** Yazının alt kenarı (`textBaseline = 'bottom'`) */
  y: number;
  align: 'left' | 'center' | 'right';
  size: number;
  weight: number;
  ink: PitotInk;
  /** Yazının sığması gereken genişlik (tuval gerekirse sıkıştırır) */
  maxWidth?: number;
  box: Box;
}

/** Yazının genişliği [px]: tuvalin ölçümü. */
export type Measure = (text: string, size: number, weight: number) => number;

const speed = (v: number) => joinValue({ value: formatNumber(v, 1), unit: 'm/s' });
/** Fark hep paskal: ölçek 0-4000 Pa, kPa'ya geçen bir yazım okurun gözünde birim değiştirirdi. */
const pascal = (pa: number) => joinValue({ value: formatNumber(pa, 0), unit: 'Pa' });
const density = (rho: number) => joinValue({ value: formatNumber(rho, 3), unit: 'kg/m³' });

/** Metinde irtifanın adı: "deniz seviyesi", "3 km", "6 km". */
export function altitudeName(altitude: AltitudeId): string {
  const km = PITOT_ALTITUDE_KM[altitude];
  return km === 0 ? 'deniz seviyesi' : `${km} km`;
}

/** Tuvalde ve tabloda irtifanın kısa adı (kontrolün seçenekleriyle aynı): "0 km", "3 km", "6 km". */
export function altitudeShort(altitude: AltitudeId): string {
  return `${PITOT_ALTITUDE_KM[altitude]} km`;
}

/** Hız yazılarının öncelik sırası: uçlar ve yuvarlak değerler önce, sıkışık baştakiler en son. */
const SPEED_LABEL_ORDER = [80, 60, 40, 20, 50, 70, 30, 10];
/** Pa yazılarının öncelik sırası. */
const PA_LABEL_ORDER = [0, 4000, 2000, 1000, 3000];
/** Aynı satırdaki iki yazı arasında kalan en az boşluk [px]. */
const LABEL_GAP = 5;

function boxOf(x: number, bottom: number, width: number, size: number, align: PitotText['align']): Box {
  const left = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
  return { left, right: left + width, top: bottom - size, bottom };
}

/**
 * Göstergenin ve sondanın bütün yazıları. Okumalar her zaman yazılır (kilitliyken yalnızca
 * başlıkları); hız ve Pa yazıları öncelik sırasıyla yerleşir ve aynı satırdaki bir yazıya
 * değecekse düşer (bölmesi kalır). Hiçbir yazı duruma göre yer değiştirmez: ibre ve işaret
 * yazıların arasındaki boşlukta oynar.
 */
export function pitotTexts(layout: Layout, scene: PitotScene, result: VenturiResult, measure: Measure): PitotText[] {
  const g = pitotGeometry(layout);
  const { compact, small, big } = g;
  const texts: PitotText[] = [];
  const add = (text: Omit<PitotText, 'box'>, width: number) => texts.push({ ...text, box: boxOf(text.x, text.y, width, text.size, text.align) });
  const fits = (box: Box, row: PitotText['role']) =>
    box.left >= g.boxLeft + 4 && box.right <= g.boxRight - 4 && !texts.some((t) => t.role === row && overlaps(box, t.box, LABEL_GAP, 0));

  // Üç okuma: fark, gösterge hızı, gerçek hava hızı
  const column = (g.readRight - g.readLeft) / 3;
  const room = column - 8;
  const readouts = [
    { caption: compact ? 'fark Δp' : 'okunan fark Δp = p₀ − p', value: pascal(result.dyn1), ink: 'dynamic' as const },
    { caption: compact ? 'gösterge' : 'gösterge hızı (ibre)', value: speed(indicatedAirspeed(result.dyn1)), ink: 'text' as const },
    {
      caption: compact ? 'gerçek hız' : `gerçek hava hızı (${altitudeShort(scene.altitude)})`,
      value: speed(result.v1),
      ink: 'mark' as const,
    },
  ];
  readouts.forEach((r, i) => {
    const x = g.readLeft + i * column;
    add({ role: 'caption', text: r.caption, x, y: g.captionY, align: 'left', size: small, weight: 500, ink: 'muted', maxWidth: room }, Math.min(room, measure(r.caption, small, 500)));
    if (scene.locked) return;
    add({ role: 'value', text: r.value, x, y: g.valueY, align: 'left', size: big, weight: 700, ink: r.ink, maxWidth: room }, Math.min(room, measure(r.value, big, 700)));
  });

  // Hız yazıları (deniz seviyesi için basılmış)
  const ticks = speedTicks(g);
  for (const v of SPEED_LABEL_ORDER) {
    const tick = ticks.find((t) => t.v === v);
    if (!tick) continue;
    const text = formatNumber(v, 0);
    const width = measure(text, small, 600);
    const box = boxOf(tick.x, g.speedLabelY, width, small, 'center');
    if (fits(box, 'speed')) add({ role: 'speed', text, x: tick.x, y: g.speedLabelY, align: 'center', size: small, weight: 600, ink: 'text' }, width);
  }

  // Fark yazıları (Pa, doğrusal)
  for (const pa of PA_LABEL_ORDER) {
    const tick = paTicks(g).find((t) => t.pa === pa);
    if (!tick) continue;
    const text = formatNumber(pa, 0);
    const width = measure(text, small, 500);
    const box = boxOf(tick.x, g.paLabelY, width, small, 'center');
    if (fits(box, 'pa')) add({ role: 'pa', text, x: tick.x, y: g.paLabelY, align: 'center', size: small, weight: 500, ink: 'muted' }, width);
  }

  // Ölçeğin açıklaması
  const note = compact
    ? 'üst: m/s, deniz seviyesi için; alt: Pa'
    : 'üst yazılar: hız, m/s, deniz seviyesi havası için basılmış; alt yazılar: okunan fark, Pa';
  const noteRoom = g.readRight - g.readLeft;
  add({ role: 'note', text: note, x: g.readLeft, y: g.noteY, align: 'left', size: small, weight: 500, ink: 'muted', maxWidth: noteRoom }, Math.min(noteRoom, measure(note, small, 500)));

  // Sondanın delikleri: uç (p₀) yatay kolun solunda, üstte; yan delikler altta, deliklerin ortasında
  const nose = compact ? 'uç: p₀' : 'durma deliği: p₀';
  add(
    { role: 'probe', text: nose, x: g.noseX - 4, y: g.axisY - g.thick / 2 - 3, align: 'right', size: small, weight: 600, ink: 'dynamic' },
    measure(nose, small, 600),
  );
  const holes = compact ? 'yan delik: p' : 'statik delikler: p';
  add(
    { role: 'probe', text: holes, x: g.holesX, y: g.axisY + g.thick / 2 + 4 + small, align: 'center', size: small, weight: 600, ink: 'staticColor' },
    measure(holes, small, 600),
  );
  return texts;
}

// ------------------------------------------------------------------ metinler

/**
 * Tuvalin ekran okuyucu metni: sahne, göstergenin okuması ve gerçek hız. Kapı kilitliyken yalnızca sahne:
 * okuma ve ibre ile işaretin yeri kapının cevabıdır (çizim de onları göstermez).
 */
export function pitotLabel(scene: PitotScene, input: VenturiInput, result: VenturiResult): string {
  const scenery =
    'Hava akımında L biçimli Pitot-statik sonda: ucu akışa bakar ve durma basıncını (p₀), yanındaki delikler statik ' +
    'basıncı (p) alır. Üstteki şerit gösterge yalnızca farkı okur; hız yazıları deniz seviyesi havası için basılmıştır. ';
  if (scene.locked) return `${scenery}Okumalar tahminden sonra görünür.`;
  const where = altitudeName(scene.altitude);
  const relation =
    scene.altitude === 'isa0'
      ? 'Deniz seviyesinde ibre ile pembe işaret aynı yerde.'
      : 'Pembe işaret ibrenin sağında: gösterge gerçek hızdan azını yazıyor.';
  return (
    scenery +
    `Okunan fark ${pascal(result.dyn1)}, ibre ${speed(indicatedAirspeed(result.dyn1))} gösteriyor. ` +
    `Gerçek hava hızı ${speed(result.v1)} (${where}, ρ = ${density(input.fluid.density)}); pembe işaret onun yeri. ` +
    `${relation} Güncel değerler tabloda.`
  );
}

/** Değer tablosunun altındaki not: göstergenin farkı nasıl hıza çevirdiği. */
export function pitotNote(scene: PitotScene, input: VenturiInput): string {
  return (
    `Gösterge yalnızca farkı okur ve onu deniz seviyesindeki standart havanın yoğunluğuyla (ρ₀ = ${density(CAL_DENSITY)}) ` +
    `hıza çevirir: V_g = √(2Δp/ρ₀). Seçilen irtifada (${altitudeName(scene.altitude)}) ρ = ${density(input.fluid.density)}.`
  );
}

/** Hareket bitince ekran okuyucuya okunan özet. */
export function pitotSummary(scene: PitotScene, result: VenturiResult): string {
  return (
    `Gösterge Δp = ${pascal(result.dyn1)} okuyor: gösterge hızı ${speed(indicatedAirspeed(result.dyn1))}, ` +
    `gerçek hava hızı ${speed(result.v1)} (${altitudeName(scene.altitude)}).`
  );
}

/** Tablonun değerleri; kilitliyken göstergeden türeyen okumalar yazılmaz. */
export function pitotRows(scene: PitotScene, input: VenturiInput, result: VenturiResult): Array<{ label: string; symbol: string; value: string; tone?: 'dynamic' | 'mark' }> {
  const hidden = '—';
  const vIndicated = indicatedAirspeed(result.dyn1);
  return [
    { label: 'İrtifa', symbol: 'h', value: altitudeShort(scene.altitude) },
    { label: 'Yoğunluk', symbol: 'ρ', value: density(input.fluid.density) },
    { label: 'Okunan fark', symbol: 'Δp', value: scene.locked ? hidden : pascal(result.dyn1), tone: 'dynamic' },
    { label: 'Gösterge hızı', symbol: 'V_g', value: scene.locked ? hidden : speed(vIndicated) },
    { label: 'Gerçek hava hızı', symbol: 'V', value: speed(result.v1), tone: 'mark' },
    { label: 'Gerçek − gösterge', symbol: 'V − V_g', value: scene.locked ? hidden : speed(result.v1 - vIndicated) },
  ];
}

// ------------------------------------------------------------------ çizim

/** Duvarsız hava akımı: kenarları soluklaşan bir bant. Parçacıklar bu bandın içinde akar (kırpma yolu). */
export function drawAirStream(ctx: CanvasRenderingContext2D, stream: Layout, theme: Theme): Path2D {
  const half = stream.maxRadius * STREAM_FADE;
  const top = stream.centerY - half;
  const path = new Path2D();
  path.moveTo(0, top);
  path.lineTo(stream.width, top);
  path.lineTo(stream.width, top + 2 * half);
  path.lineTo(0, top + 2 * half);
  path.closePath();
  const pale = parseHex(theme.staticPale);
  const surface = parseHex(theme.surface);
  const gradient = ctx.createLinearGradient(0, top, 0, top + 2 * half);
  gradient.addColorStop(0, mix(pale, surface, 1));
  gradient.addColorStop(0.3, mix(pale, surface, 0.55));
  gradient.addColorStop(0.7, mix(pale, surface, 0.55));
  gradient.addColorStop(1, mix(pale, surface, 1));
  ctx.save();
  ctx.fillStyle = gradient;
  ctx.fill(path);
  ctx.restore();
  return path;
}

function drawProbe(ctx: CanvasRenderingContext2D, g: PitotGeometry, theme: Theme): void {
  const t = g.thick;
  ctx.save();
  // Gövde: dikey kol göstergenin altından eksene, yatay kol eksende yuvarlak uca kadar
  ctx.fillStyle = mix(parseHex(theme.muted), parseHex(theme.surface), 0.25);
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(g.stemX - t / 2, g.boxBottom);
  ctx.lineTo(g.stemX - t / 2, g.axisY - t / 2);
  ctx.lineTo(g.noseX + t / 2, g.axisY - t / 2);
  ctx.arc(g.noseX + t / 2, g.axisY, t / 2, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(g.stemX + t / 2, g.axisY + t / 2);
  ctx.lineTo(g.stemX + t / 2, g.boxBottom);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // İçteki iki kanal: uçtan (p₀, turuncu) ve yan deliklerden (p, mavi) göstergeye
  ctx.lineWidth = Math.max(1.5, t * 0.18);
  ctx.strokeStyle = theme.dynamic;
  ctx.beginPath();
  ctx.moveTo(g.noseX, g.axisY);
  ctx.lineTo(g.stemX - t * 0.18, g.axisY);
  ctx.lineTo(g.stemX - t * 0.18, g.boxBottom);
  ctx.stroke();
  ctx.strokeStyle = theme.staticColor;
  ctx.beginPath();
  ctx.moveTo(g.holesX, g.axisY - t * 0.25);
  ctx.lineTo(g.stemX + t * 0.18, g.axisY - t * 0.25);
  ctx.lineTo(g.stemX + t * 0.18, g.boxBottom);
  ctx.stroke();
  // Delikler
  ctx.fillStyle = theme.dynamic;
  ctx.beginPath();
  ctx.arc(g.noseX - 0.5, g.axisY, Math.max(2, t * 0.22), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = theme.staticColor;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(g.holesX, g.axisY + side * (t / 2), Math.max(1.8, t * 0.18), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/** Sonda, şerit gösterge, okumalar, ibre ve (kilit açıkken) gerçek hızın işareti. */
export function drawPitotGauge(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  result: VenturiResult,
  theme: Theme,
  scene: PitotScene,
): void {
  const g = pitotGeometry(layout);
  drawProbe(ctx, g, theme);

  // Kutu
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(g.boxLeft, g.boxTop, g.boxRight - g.boxLeft, g.boxBottom - g.boxTop, 10);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.muted;
  ctx.stroke();
  ctx.restore();

  // Bant ve okunan farkın dolgusu (turuncu)
  const xNeedle = needleX(g, result);
  ctx.fillStyle = mix(parseHex(theme.border), parseHex(theme.surface), 0.2);
  ctx.fillRect(g.x0, g.barTop, g.x1 - g.x0, g.barBottom - g.barTop);
  ctx.fillStyle = theme.dynamic;
  ctx.fillRect(g.x0, g.barTop, xNeedle - g.x0, g.barBottom - g.barTop);

  // Hız bölmeleri (üstte) ve Pa bölmeleri (altta)
  ctx.save();
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 1.5;
  for (const tick of speedTicks(g)) line(ctx, tick.x, g.barTop - 1, tick.x, g.barTop - 8);
  ctx.strokeStyle = theme.muted;
  for (const tick of paTicks(g)) {
    ctx.lineWidth = tick.major ? 1.5 : 1;
    line(ctx, tick.x, g.barBottom + 1, tick.x, g.barBottom + (tick.major ? 8 : 4));
  }
  ctx.restore();

  // Yazılar; yerleri ve çakışma denetimi `pitotTexts`te
  const measure = (text: string, size: number, weight: number) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  };
  ctx.textBaseline = 'bottom';
  for (const text of pitotTexts(layout, scene, result, measure)) {
    ctx.font = `${text.weight} ${text.size}px ${FONT}`;
    ctx.fillStyle = theme[text.ink];
    ctx.textAlign = text.align;
    if (text.role === 'probe') haloText(ctx, text.text, text.x, text.y, text.maxWidth);
    else ctx.fillText(text.text, text.x, text.y, ...(text.maxWidth === undefined ? [] : [text.maxWidth]));
  }

  // Gerçek hava hızının işareti (pembe), aynı yazılara göre. Kilitliyken çizilmez.
  if (!scene.locked) {
    const xTrue = markX(g, result);
    ctx.save();
    ctx.fillStyle = theme.mark;
    ctx.strokeStyle = theme.mark;
    ctx.lineWidth = 2;
    line(ctx, xTrue, g.barTop - 2, xTrue, g.barBottom + 2);
    ctx.beginPath();
    ctx.moveTo(xTrue, g.barBottom + 2);
    ctx.lineTo(xTrue - 6, g.markBottom);
    ctx.lineTo(xTrue + 6, g.markBottom);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // İbre (beyaz), okunan farkta
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = CASING;
  ctx.lineWidth = 6;
  line(ctx, xNeedle, g.barTop - 9, xNeedle, g.barBottom + 2);
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 3;
  line(ctx, xNeedle, g.barTop - 9, xNeedle, g.barBottom + 2);
  ctx.fillStyle = theme.text;
  ctx.beginPath();
  ctx.moveTo(xNeedle, g.barTop - 2);
  ctx.lineTo(xNeedle - 5, g.barTop - 11);
  ctx.lineTo(xNeedle + 5, g.barTop - 11);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
