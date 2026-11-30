import { HYDRO_BASE_AREA_M2, HYDRO_BODY_HEIGHT_M } from '@/lib/sim/hydrostatic.sim';
import type { SteppedVesselInput, SteppedVesselResult } from '@/lib/physics/hydrostatic';
import type { TermKind } from '@/lib/sim/terms';
import { CASING, DIM_ALPHA, FONT, haloText, mix, parseHex, withAlpha, type Box, type Theme } from '../shared/canvas';
import {
  MARK_HEAD_WIDTH,
  PRESSURE_FULL_SCALE,
  WALL_WIDTH,
  areaToWidth,
  atmosphereX,
  barHeight,
  labelAnchors,
  levelToY,
  liquidOutline,
  rulerTicks,
  vesselOutline,
  wallMarks,
  wedgeWidth,
  type LabelAnchor,
  type Layout,
  type Point,
  type WallMark,
} from './geometry';

/**
 * Hidrostatik sahnenin Canvas 2D çizimi. Svelte'ten ve DOM olaylarından bağımsızdır: girdi
 * (model sonucu, yazılacak değerler, yerleşim, tema) verilir, tek kare çizer. Sahne durağandır;
 * çizim döngüsü yoktur, görünüm bir şey değişince yeniden çizdirir.
 *
 * Sayfanın tek iletisi çizimin kendisinde görünmelidir: A₂ değişirken B bölgesi (basınç üçgeni)
 * ve F sütunu yerinden oynamaz, yalnızca sıvının sınırı ile W sütunu değişir. Bu yüzden B
 * bölgesine ve F sütununa çizilen hiçbir şey `upperArea`'yı okumaz; F ile W arasındaki fark da
 * her iki yönde W sütununa çizilir. Sıvının tonu da yalnızca derinliğe bağlıdır: aynı yükseklikte
 * deponun her yerinde aynıdır, çünkü basınç orada aynıdır.
 */

export type Highlight = TermKind | null;

/** F ile W arasındaki farkı karşılayan yatay çeper: gövdenin tavanı ya da üst bölümün basamağı. */
export type WallSide = 'roof' | 'ledge';

/** Tuvale yazılan büyüklükler; kimlikler simülasyon tanımındakilerdir. */
export const SCENE_QUANTITIES = ['force', 'weight', 'forceRatio', 'pBottom', 'h', 'volume', 'pStep', 'stepForce'] as const;
export type SceneQuantity = (typeof SCENE_QUANTITIES)[number];

export interface SceneLabel {
  /** Büyüklüğün simgesi ("F/W") */
  symbol: string;
  /** Birimiyle biçimlendirilmiş değer; okuma tablosundaki hücreyle aynı metin */
  value: string;
}

export interface Scene {
  layout: Layout;
  input: SteppedVesselInput;
  result: SteppedVesselResult;
  /**
   * Farkı karşılayan çeperin adı; fark yazılan oranda görünmüyorsa (F/W "1,00") `null`. Uyarı,
   * tablo satırı ve yazılan oran aynı iki bayrağa bakar; çizim de onlardan ayrı düşmez.
   */
  wall: WallSide | null;
  labels: Readonly<Record<SceneQuantity, SceneLabel>>;
  /** Seçili sıvının adı ("Su", "Benzin"); seçim "Gelişmiş" altında kapalı kalabilir, çizim onu hep söyler. */
  liquid: string;
  theme: Theme;
  highlight: Highlight;
}

const WALL_NAMES: Readonly<Record<WallSide, string>> = { roof: 'tavan', ledge: 'basamak' };
/** Kesikli sütunun depodaki sıvıdan farkı: dar üst bölümde eksik kalan, geniş üst bölümde dışına taşan sıvı. */
const COLUMN_NOTES: Readonly<Record<WallSide, string>> = { roof: 'eksik sıvı', ledge: 'basamaktaki sıvı' };
const ATMOSPHERE_NAME = '1 atm';

const HATCH_SPACING = 6;
/**
 * Basamaktaki sıvının seyrek taraması: koyu, ince ve aralıklı çizgiler sıvının tonunu
 * değiştirmeden onu kesikli sütunun içindekinden ayırır. Açık bir örtü ise orayı daha sığ bir
 * derinliğin tonuna boyar ve "orada basınç düşük" der; bu, sayfanın çürüttüğü yanılgıdır.
 */
const LEDGE_HATCH = { color: 'rgb(6 18 31 / 0.45)', spacing: 9 } as const;
const SWATCH_GAP = 5;
/** Sığmayan satırın yazı boyu bu adımlarla küçültülür [px]. */
const FIT_STEP = 0.5;
/** Tutamacın görünen çemberinin yarıçapı [px]; yüzey üçgeni çemberin dışında, yanında durur. */
const GRIP_RADIUS = 13;
const SURFACE_MARK_SIZE = 7;
/** Serbest yüzeyin hiza çizgisi ile deponun ve ölçü çizgisinin arasındaki boşluk [px]. */
const LEVEL_LINE_GAP = 6;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Sıvının ve basınç üçgeninin tonu: 0 = serbest yüzey (en açık), 1 = eksenin tam ölçeği (en koyu).
 * Ton anlık en büyük basınca değil sabit ölçeğe oranlanır: 12 m'lik sütunun dibi 2 m'likten
 * koyudur, benzin sudan açıktır ve depoyu daraltmak dipteki rengi değiştirmez.
 */
export function pressureShade(gauge: number): number {
  return clamp01(gauge / PRESSURE_FULL_SCALE);
}

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[], close: boolean): void {
  ctx.beginPath();
  points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  if (close) ctx.closePath();
}

function boxPoints({ left, right, top, bottom }: Box): Point[] {
  return [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
}

/** Kutuyu çapraz çizgilerle tarar. Kırpma yolu çizgilerle kurulur: tarama bir sütun değildir. */
function hatch(ctx: CanvasRenderingContext2D, box: Box, color: string, spacing = HATCH_SPACING): void {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  if (width <= 0 || height <= 0) return;
  ctx.save();
  trace(ctx, boxPoints(box), true);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let d = -height; d < width; d += spacing) {
    ctx.moveTo(box.left + d, box.bottom);
    ctx.lineTo(box.left + d + height, box.top);
  }
  ctx.stroke();
  ctx.restore();
}

/** Yüzeyden tabana, o derinlikteki basıncın tonuyla inen dolgu; depo ve üçgen aynısını kullanır. */
function depthGradient(ctx: CanvasRenderingContext2D, scene: Scene): CanvasGradient {
  const { layout, input, result, theme } = scene;
  const pale = parseHex(theme.staticPale);
  const deep = parseHex(theme.staticDeep);
  const gradient = ctx.createLinearGradient(0, levelToY(layout, input.level), 0, layout.baseY);
  gradient.addColorStop(0, mix(pale, deep, 0));
  gradient.addColorStop(1, mix(pale, deep, pressureShade(result.bottomGauge)));
  return gradient;
}

/** Terimi vurgulanan katman tam, ötekiler soluk çizilir; `null` terimsiz (nötr) katmandır. */
function alphaFor(highlight: Highlight, kind: TermKind | null): number {
  return highlight === null || highlight === kind ? 1 : DIM_ALPHA;
}

function drawRuler(ctx: CanvasRenderingContext2D, layout: Layout, theme: Theme): void {
  const ticks = rulerTicks(layout);
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(layout.rulerX, ticks[0]?.y ?? layout.baseY);
  ctx.lineTo(layout.rulerX, ticks.at(-1)?.y ?? layout.baseY);
  for (const { y, length } of ticks) {
    ctx.moveTo(layout.rulerX, y);
    ctx.lineTo(layout.rulerX - length, y);
  }
  ctx.stroke();
}

/** Terazi: yuvarlak köşeli tabla ve ortasında gösterge penceresi (ibresiyle); pencere olmadan tabla bir kaide gibi okunur. */
function drawPlatform(ctx: CanvasRenderingContext2D, layout: Layout, theme: Theme): void {
  const { left, right, top, bottom } = layout.platform;
  const height = bottom - top;
  ctx.fillStyle = theme.border;
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(left, top, right - left, height, 3);
  ctx.fill();
  ctx.stroke();

  const dial = { width: height * 1.6, height: height - 6 };
  const dialLeft = layout.axisX - dial.width / 2;
  ctx.fillStyle = theme.text;
  ctx.beginPath();
  ctx.roundRect(dialLeft, top + 3, dial.width, dial.height, 2);
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(layout.axisX + dial.width * 0.12, top + 3);
  ctx.lineTo(layout.axisX + dial.width * 0.12, top + 3 + dial.height);
  ctx.stroke();
}

/** Tabanın üstünde, serbest yüzeye kadar uzanan kesikli sütun ve depodaki sıvıdan farkı. */
function drawColumn(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, input, theme } = scene;
  const { axisX, baseY } = layout;
  const body = areaToWidth(layout, HYDRO_BASE_AREA_M2) / 2;
  const upper = areaToWidth(layout, input.upperArea) / 2;
  const surfaceY = levelToY(layout, input.level);
  const stepY = Math.max(surfaceY, levelToY(layout, HYDRO_BODY_HEIGHT_M));

  for (const side of [-1, 1] as const) {
    if (upper < body) {
      // Sütunun borunun dışında kalan kısmında sıvı yoktur: eksik sıvı. Tarama borunun
      // çeperine ve gövdenin tavanına binmez; çeper çizgisi sıvının sınırının dışındadır.
      const [near, far] = [axisX + side * (upper + WALL_WIDTH), axisX + side * body];
      const strip: Box = { left: Math.min(near, far), right: Math.max(near, far), top: surfaceY, bottom: stepY - WALL_WIDTH };
      hatch(ctx, strip, withAlpha(theme.elevation, 0.55));
    } else if (upper > body) {
      // Sütunun dışındaki sıvıyı basamak taşır; tabana binmez.
      const [near, far] = [axisX + side * body, axisX + side * upper];
      const strip: Box = { left: Math.min(near, far), right: Math.max(near, far), top: surfaceY, bottom: stepY };
      hatch(ctx, strip, LEDGE_HATCH.color, LEDGE_HATCH.spacing);
    }
  }

  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = theme.elevation;
  ctx.lineWidth = 1.5;
  trace(ctx, boxPoints({ left: axisX - body, right: axisX + body, top: surfaceY, bottom: baseY }), true);
  ctx.stroke();
  ctx.restore();
}

/**
 * Serbest yüzeyin hizası, depodan derinlik ölçüsüne uzanan ince çizgi: depo ile basınç üçgeninin
 * aynı düşey ekseni paylaştığını gösterir. B bölgesine girmez; orada A₂ ile değişen bir şey olmamalı.
 * Çizgi ölçü çizgisinin yanındaki sabit ucundan depoya doğru çizilir: kesiklerin düzeni o uca
 * bağlıdır ve yalnızca A₂ değişirken kesikler yerinde durur, kaymaz.
 */
function drawLevelLine(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, input, theme } = scene;
  const half = areaToWidth(layout, Math.max(input.upperArea, HYDRO_BASE_AREA_M2)) / 2;
  const from = layout.axisX + half + WALL_WIDTH + LEVEL_LINE_GAP;
  const to = layout.dimensionX - LEVEL_LINE_GAP;
  // En dar sahnede en geniş depo ölçü çizgisine dayanır; arada çizgiye yer kalmaz.
  if (to <= from) return;
  const y = levelToY(layout, input.level);
  ctx.save();
  ctx.setLineDash([2, 4]);
  ctx.strokeStyle = withAlpha(theme.elevation, 0.6);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(to, y);
  ctx.lineTo(from, y);
  ctx.stroke();
  ctx.restore();
}

/** Serbest yüzey çizgisi ve yüzey üçgeni (∇). Üçgen tutamacın yanına sığmıyorsa çizilmez. */
function drawSurface(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, input, theme } = scene;
  const half = areaToWidth(layout, input.level > HYDRO_BODY_HEIGHT_M ? input.upperArea : HYDRO_BASE_AREA_M2) / 2;
  const y = levelToY(layout, input.level);
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(layout.axisX - half, y);
  ctx.lineTo(layout.axisX + half, y);
  ctx.stroke();

  const room = half - GRIP_RADIUS;
  if (room < SURFACE_MARK_SIZE + 3) return;
  const x = layout.axisX + GRIP_RADIUS + room / 2;
  ctx.lineWidth = 1.2;
  trace(
    ctx,
    [
      [x - SURFACE_MARK_SIZE / 2, y - SURFACE_MARK_SIZE - 1],
      [x + SURFACE_MARK_SIZE / 2, y - SURFACE_MARK_SIZE - 1],
      [x, y - 1],
    ],
    true,
  );
  ctx.stroke();
}

function drawMarks(ctx: CanvasRenderingContext2D, marks: readonly WallMark[], theme: Theme): void {
  const shafts = new Path2D();
  const heads = new Path2D();
  for (const { x, tipY, direction, length } of marks) {
    // Uçtan kuyruğa doğru: aşağı bakan okun kuyruğu yukarıdadır.
    const back = direction === 'down' ? -1 : 1;
    const head = Math.min(MARK_HEAD_WIDTH, length * 0.55);
    shafts.moveTo(x, tipY + back * length);
    shafts.lineTo(x, tipY + back * head);
    heads.moveTo(x, tipY);
    heads.lineTo(x - MARK_HEAD_WIDTH / 2, tipY + back * head);
    heads.lineTo(x + MARK_HEAD_WIDTH / 2, tipY + back * head);
    heads.closePath();
  }
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = CASING;
  ctx.lineWidth = 3.5;
  ctx.stroke(shafts);
  ctx.lineWidth = 2;
  ctx.stroke(heads);
  ctx.strokeStyle = theme.text;
  ctx.fillStyle = theme.text;
  ctx.lineWidth = 1.5;
  ctx.stroke(shafts);
  ctx.fill(heads);
  ctx.restore();
}

function drawTank(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, input, theme, highlight } = scene;
  const neutral = alphaFor(highlight, null);

  ctx.globalAlpha = neutral;
  drawRuler(ctx, layout, theme);
  drawPlatform(ctx, layout, theme);

  ctx.globalAlpha = alphaFor(highlight, 'static');
  ctx.fillStyle = depthGradient(ctx, scene);
  trace(ctx, liquidOutline(layout, input.level, input.upperArea), true);
  ctx.fill();

  ctx.globalAlpha = neutral;
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = WALL_WIDTH;
  ctx.lineJoin = 'miter';
  trace(ctx, vesselOutline(layout, input.upperArea, WALL_WIDTH / 2), false);
  ctx.stroke();
  drawSurface(ctx, scene);

  ctx.globalAlpha = alphaFor(highlight, 'elevation');
  drawColumn(ctx, scene);
  drawLevelLine(ctx, scene);

  ctx.globalAlpha = alphaFor(highlight, 'static');
  drawMarks(ctx, wallMarks(layout, input.level, input.upperArea), theme);
}

/** Derinlik ölçü çizgisi: serbest yüzeyden tabana, iki ucu oklu. */
function drawDimension(ctx: CanvasRenderingContext2D, layout: Layout, surfaceY: number, color: string): void {
  const x = layout.dimensionX;
  const HEAD = 5;
  const head = Math.min(HEAD, (layout.baseY - surfaceY) / 2);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, surfaceY + head);
  ctx.lineTo(x, layout.baseY - head);
  ctx.stroke();
  for (const [tipY, back] of [
    [surfaceY, 1],
    [layout.baseY, -1],
  ] as const) {
    trace(
      ctx,
      [
        [x, tipY],
        [x - HEAD * 0.6, tipY + back * head],
        [x + HEAD * 0.6, tipY + back * head],
      ],
      true,
    );
    ctx.fill();
  }
}

/** B bölgesi: derinliğe göre basınç. Yalnızca yoğunluğa ve sıvı yüksekliğine bakar. */
function drawChart(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, input, result, theme, highlight } = scene;
  const { baseY, wedgeX } = layout;
  const surfaceY = levelToY(layout, input.level);
  const guideX = atmosphereX(layout);

  // "1 atm" kılavuzu: üçgenin ucu su ile yaklaşık 10,3 m'de buraya değer. Çizgi, başındaki
  // adın altından başlar.
  const guideTop = labelAnchors(layout).atmosphere.y + layout.fontSize / 2 + 2;
  ctx.save();
  ctx.globalAlpha = 0.7 * alphaFor(highlight, null);
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(guideX, guideTop);
  ctx.lineTo(guideX, baseY + 3);
  ctx.stroke();
  ctx.restore();

  ctx.globalAlpha = alphaFor(highlight, 'static');
  ctx.fillStyle = depthGradient(ctx, scene);
  trace(
    ctx,
    [
      [wedgeX, surfaceY],
      [wedgeX + wedgeWidth(result.bottomGauge, layout), baseY],
      [wedgeX, baseY],
    ],
    true,
  );
  ctx.fill();

  ctx.globalAlpha = alphaFor(highlight, 'elevation');
  drawDimension(ctx, layout, surfaceY, theme.elevation);
}

/** Farkın taralı gösterimi; W sütununda, F'nin boyu ile W'nin boyu arasında. */
function drawDifference(ctx: CanvasRenderingContext2D, box: Box, theme: Theme): void {
  ctx.fillStyle = withAlpha(theme.loss, 0.3);
  ctx.fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
  hatch(ctx, box, theme.loss);
}

/** C bölgesi: tabandaki kuvvet F ile sıvının ağırlığı W, aynı sabit eksende. */
function drawBars(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, result, theme, highlight } = scene;
  const { baseY, barWidth, forceBarX, weightBarX } = layout;
  const forceTop = baseY - barHeight(result.bottomForce, layout);
  const weightTop = baseY - barHeight(result.weight, layout);

  ctx.globalAlpha = alphaFor(highlight, 'static');
  ctx.fillStyle = theme.staticColor;
  ctx.fillRect(forceBarX, forceTop, barWidth, baseY - forceTop);

  // F sütununa F'den başka hiçbir şey çizilmez: A₂ değişirken onun görünen boyu sabit kalmalı.
  // Fark her iki yönde W sütunundadır. Tavan varken (F > W) W'nin üstünde, F'nin boyuna kadar:
  // tavanın sıvıyı bastırdığı kuvvet. Basamak varken (F < W) W'nin üst kısmı taranır: ağırlığın
  // basamağa binen payı; dolu kalan alt kısım tabana binen paydır ve F'ye eşittir.
  ctx.globalAlpha = alphaFor(highlight, null);
  ctx.fillStyle = theme.loss;
  const shown = Math.abs(forceTop - weightTop) >= 0.5;
  const solidTop = shown ? Math.max(forceTop, weightTop) : weightTop;
  ctx.fillRect(weightBarX, solidTop, barWidth, baseY - solidTop);
  if (shown) {
    const box = { left: weightBarX, right: weightBarX + barWidth, top: Math.min(forceTop, weightTop), bottom: solidTop };
    drawDifference(ctx, box, theme);
  }
}

/** B ve C bölgelerinin üstünde durduğu taban çizgisi. */
function drawBaseLine(ctx: CanvasRenderingContext2D, { layout, theme, highlight }: Scene): void {
  ctx.globalAlpha = 0.6 * alphaFor(highlight, null);
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(layout.chart.left - 6, layout.baseY + 0.5);
  ctx.lineTo(layout.bars.right, layout.baseY + 0.5);
  ctx.stroke();
}

interface TextPart {
  text: string;
  /** Yazının başındaki renk anahtarı (taralı ya da dolu küçük kare) */
  swatch?: (box: Box) => void;
}

const toRuns = (parts: ReadonlyArray<string | TextPart>): TextPart[] =>
  parts.map((part) => (typeof part === 'string' ? { text: part } : part));

/** Parçaların genişlikleri; renk anahtarı yazının önündeki kare ve aralığıdır. */
function runWidths(ctx: CanvasRenderingContext2D, runs: readonly TextPart[], fontSize: number): number[] {
  return runs.map((run) => ctx.measureText(run.text).width + (run.swatch ? fontSize - 3 + SWATCH_GAP : 0));
}

/** Etiketin bütün genişliği. */
function labelWidth(ctx: CanvasRenderingContext2D, parts: ReadonlyArray<string | TextPart>, fontSize: number): number {
  return runWidths(ctx, toRuns(parts), fontSize).reduce((sum, width) => sum + width, 0);
}

/** Satırların hepsini `room` genişliğine sığdıran en büyük yazı boyu; en çok `size`, yarım piksellik adımlarla. */
function fittingSize(
  ctx: CanvasRenderingContext2D,
  lines: ReadonlyArray<ReadonlyArray<string | TextPart>>,
  size: number,
  room: number,
): number {
  for (let fitted = size; fitted > FIT_STEP; fitted -= FIT_STEP) {
    ctx.font = `600 ${fitted}px ${FONT}`;
    if (lines.every((parts) => labelWidth(ctx, parts, fitted) <= room)) return fitted;
  }
  return FIT_STEP;
}

/**
 * Etiketi sabit yerine yazar. Parçalar ayrı ayrı çizilir: değer her zaman kendi `fillText`
 * çağrısıdır ve metni okuma tablosundaki hücreyle aynıdır (testler çağrıyı hücreyle karşılaştırır).
 */
function drawLabel(
  ctx: CanvasRenderingContext2D,
  anchor: LabelAnchor,
  parts: ReadonlyArray<string | TextPart>,
  fontSize: number,
  halo = false,
): void {
  const runs = toRuns(parts);
  const swatchSize = fontSize - 3;
  const widths = runWidths(ctx, runs, fontSize);
  const total = widths.reduce((sum, width) => sum + width, 0);
  let x = anchor.align === 'right' ? anchor.x - total : anchor.align === 'center' ? anchor.x - total / 2 : anchor.x;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  runs.forEach((run, index) => {
    if (run.swatch) {
      ctx.save();
      run.swatch({ left: x, right: x + swatchSize, top: anchor.y - swatchSize / 2, bottom: anchor.y + swatchSize / 2 });
      ctx.restore();
    }
    const textX = x + (run.swatch ? swatchSize + SWATCH_GAP : 0);
    if (halo) haloText(ctx, run.text, textX, anchor.y);
    else ctx.fillText(run.text, textX, anchor.y);
    x += widths[index] ?? 0;
  });
}

function drawLabels(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, labels, theme, highlight, wall } = scene;
  const anchors = labelAnchors(layout);
  const { fontSize } = layout;
  const neutral = alphaFor(highlight, null);
  const pressure = alphaFor(highlight, 'static');
  const depth = alphaFor(highlight, 'elevation');
  const equation = (id: SceneQuantity): string[] => [`${labels[id].symbol} = `, labels[id].value];
  const write = (anchor: LabelAnchor, parts: ReadonlyArray<string | TextPart>, color: string, alpha: number, halo = false, size = fontSize) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.font = `600 ${size}px ${FONT}`;
    drawLabel(ctx, anchor, parts, size, halo);
  };

  write(anchors.force, equation('force'), theme.staticColor, pressure);
  write(anchors.weight, equation('weight'), theme.text, neutral);
  write(anchors.forceRatio, equation('forceRatio'), theme.text, neutral);
  write(anchors.atmosphere, [ATMOSPHERE_NAME], theme.muted, neutral);
  write(anchors.pressure, [labels.pBottom.value], theme.staticColor, pressure);
  write(anchors.depth, equation('h'), theme.elevation, depth);
  write(anchors.forceName, [labels.force.symbol], theme.staticColor, pressure);
  write(anchors.weightName, [labels.weight.symbol], theme.text, neutral);
  write(anchors.volume, equation('volume'), theme.text, neutral);
  // Sıvının adı her sahnede çizimdedir: seçim "Gelişmiş" altında kapalı kalabilir.
  write(anchors.liquid, [scene.liquid], theme.text, neutral);

  // Birim yalnızca en üstteki sayıda yazılır.
  const topLevel = Math.max(...anchors.ruler.map(({ level }) => level));
  for (const { level, anchor } of anchors.ruler) {
    write(anchor, [level === topLevel ? `${level} m` : String(level)], theme.muted, neutral);
  }

  const { wide } = anchors;
  if (wide) {
    const marked = wallMarks(layout, scene.input.level, scene.input.upperArea).some((mark) => mark.wall !== 'base');
    if (marked) write(wide.stepPressure, [labels.pStep.value], theme.staticColor, pressure, true);
    if (wall) {
      const elevationKey = (box: Box) => {
        if (wall === 'roof') {
          hatch(ctx, box, theme.elevation);
        } else {
          ctx.fillStyle = theme.staticColor;
          ctx.fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
          hatch(ctx, box, LEDGE_HATCH.color, LEDGE_HATCH.spacing / 2);
        }
        ctx.strokeStyle = theme.elevation;
        ctx.lineWidth = 1;
        ctx.strokeRect(box.left + 0.5, box.top + 0.5, box.right - box.left - 1, box.bottom - box.top - 1);
      };
      const differenceKey = (box: Box) => drawDifference(ctx, box, theme);
      write(wide.columnNote, [{ text: COLUMN_NOTES[wall], swatch: elevationKey }], theme.elevation, depth);
      const tag = [{ text: WALL_NAMES[wall], swatch: differenceKey }];
      const value = [labels.stepForce.value];
      // Yerleşim bu iki satıra DejaVu Sans'ın genişliğinde yer ayırır. Daha geniş bir yazı tipinde
      // satırlar küçültülür; düşürülmez ve F sütununun altına taşmaz.
      const size = fittingSize(ctx, [tag, value], fontSize, wide.wallWidth);
      write(wide.wallTag, tag, theme.text, neutral, false, size);
      write(wide.wallValue, value, theme.text, neutral, false, size);
    }
  }
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const { layout } = scene;
  ctx.clearRect(0, 0, layout.width, layout.height);

  // Her katman kendi çizim durumuyla başlar ve onu geri bırakır: bir bölgenin ayarı (çizgi
  // kalınlığı, saydamlık) ötekine sızmaz, depodaki bir değişiklik grafiğe dokunamaz.
  for (const layer of [drawBaseLine, drawTank, drawChart, drawBars, drawLabels]) {
    ctx.save();
    layer(ctx, scene);
    ctx.restore();
  }
}
