import { P_ATM } from '@/lib/physics/constants';
import {
  HYDRO_BASE_AREA_M2,
  HYDRO_BODY_HEIGHT_M,
  HYDRO_RIM_M,
  HYDRO_THICKNESS_M,
  hydrostaticSim,
} from '@/lib/sim/hydrostatic.sim';
import type { NumberRange } from '@/lib/sim/types';
import type { Box } from '../shared/canvas';

/**
 * Hidrostatik sahnenin yerleşimi: neyin nerede durduğu, hangi ölçekle çizildiği ve sürüklemenin
 * değere nasıl çevrildiği. Tuval ve DOM gerektirmez; çizim (`renderer.ts`) ve görünüm buradaki
 * sayıları kullanır, birim testleri de aynı sayıları sınar.
 *
 * Sahne tek taban çizgisi üstünde üç bölgedir:
 *   A  terazi üstündeki depo
 *   B  derinliğe göre basınç (mavi üçgen); A ile aynı düşey ölçeği paylaşır
 *   C  tabandaki kuvvet F ile sıvının ağırlığı W (iki sütun)
 */

/**
 * Eksenler sabittir. Kademeli bir ölçek, öğrenci A₂'yi oynatırken üçgeni ya da F sütununu
 * sıçratırdı; fiziksel hiçbir şey değişmemişken küçülen sütun sayfanın anlattığının tersini söyler.
 * Kontrol ızgarasındaki en büyük değerler: 117,72 kPa (su, 12 m) ve 505,2 kN (su, 12 m, 4,5 m²).
 */
/** Basınç ekseninin tam ölçeği [Pa, gösterge] */
export const PRESSURE_FULL_SCALE = 125_000;
/** Kuvvet ekseninin tam ölçeği [N] */
export const FORCE_FULL_SCALE = 520_000;

/**
 * Depo yatayda bu kat geniş çizilir. Gerçek oranda (telefonda metre 16,5 px) gövde 33 px, boru
 * ise 0,1 ve 0,2 m²'de 1,65 ile 3,3 px olurdu: ikisi de bir çeper çizgisinden ince, aradaki fark
 * göze görünmez. Görevlerden biri tam bu iki değeri ayırır. Esneme tek biçimlidir:
 * çizilen sıvı alanı yine hacimle, genişlikler yine kesit alanıyla orantılıdır.
 */
export const HORIZONTAL_EXAGGERATION = 1.5;

/** Bu genişliğin altındaki sahne dardır: yalnızca görevlerin dayandığı etiketler çizilir. */
const COMPACT_BELOW = 520;

/** Kaydırıcının en yüksek sıvı yüksekliği [m]; düşey ölçek buna göre kurulur. */
const LEVEL_MAX = hydrostaticSim.range('h', hydrostaticSim.defaults()).max;

/** Taban çizgisi ve en yüksek sıvının kapladığı pay (sahne yüksekliğinin kesri). */
const BASE_LINE = 0.8;
const PLOT_SPAN = 0.66;

/**
 * Bileşimin en geniş hâli [px]. Daha geniş sahnede bölgeler sahnenin ortasındaki bu genişlikte
 * bir banda yerleşir: sahnenin kesirleriyle yayılsalar depo, üçgen ve sütunlar birbirinden
 * kopar (988 px'lik sahnede depo ile ölçü çizgisi arası 230 px boş kalırdı) ve sütunların
 * değerleri sütunlardan uzakta, sahnenin köşesinde kalırdı.
 */
const COMPOSITION_MAX = 760;

/** Bölgelerin yatay sınırları (bileşim genişliğinin kesri). */
const TANK_AXIS = 0.27;
const TANK_RIGHT = 0.5;
const CHART_LEFT = 0.54;
const WEDGE_LEFT = 0.555;
const CHART_RIGHT = 0.74;
const BARS_LEFT = 0.79;
const BARS_RIGHT = 0.98;

const BAR_MAX_WIDTH = 40;
const BAR_WIDTH_SHARE = 0.08;
const BAR_GAP = 8;
/** Sütunların basınç grafiğine yaklaşabildiği en kısa uzaklık [px]. */
const CHART_BAR_GAP = 8;
/**
 * Geniş sahnede farkın adı ile değerinin (iki satır) W sütununun sol kenarından başlayarak
 * kapladığı genişlik [px]. Ölçüt, CI'daki ve yaygın yazı tiplerinin en genişi DejaVu Sans'tır:
 * 12,5 px yarı kalın yazıda renk anahtarıyla "basamak" 77,5 px, en uzun değer "269,78 kN" 71,4 px.
 */
const WALL_TAG_WIDTH = 78;
/** Sütunun en kısa boyu [px]: en küçük kuvvet de görünür kalır. */
const BAR_MIN_HEIGHT = 3;

/** Çeperin çizgi kalınlığı [px]; çizgi sıvı sınırının dışında durur, sıvıyı örtmez. */
export const WALL_WIDTH = 2;
/** Terazinin tablası tabandan her yanda bu kadar taşar [px]. */
const PLATFORM_OVERHANG = 8;
const PLATFORM_BOTTOM = 0.85;

/** Cetvelin çentikleri, en geniş depoyla arasındaki boşluk ve sayılarının çentikten uzaklığı [px]. */
const RULER_LONG_TICK = 6;
const RULER_SHORT_TICK = 3;
const RULER_GAP = 4;
const RULER_NUMBER_GAP = 4;
/** Dar sahnede cetvelin üst sayısı ile deponun ağzı arasındaki boşluk [px]. */
const RULER_TOP_GAP = 2;
/** Uzun çentikli (geniş sahnede sayısı da yazılan) yükseklikler [m]. */
export const RULER_MAJOR_LEVELS = [0, 4, 8, 12] as const;

/** Basınç işareti: boyu gövde yüksekliğinin bu kesri, ucunun genişliği sabit [px]. */
const MARK_LENGTH_RATIO = 0.45;
export const MARK_HEAD_WIDTH = 4;
/** Tabandaki yan işaretlerin eksenden uzaklığı (taban yarı genişliğinin kesri). */
const BASE_MARK_SPREAD = 0.8;
/** Bundan dar tavan ya da basamak şeridine işaret çizilmez [px]. */
const MARK_MIN_STRIP = 8;
/** Basamaktaki işaretin üstünde kalması gereken sıvı payı [px]. */
const MARK_HEADROOM = 2;

/** Etiketlerin tuval kenarına ve birbirine uzaklıkları [px]. */
const EDGE_PAD = 6;
const BAND_TOP = 2.5;
const BAND_LINE_GAP = 2;
const BELOW_BASE_GAP = 3.5;
const BELOW_LINE_GAP = 4;
const VOLUME_GAP = 7.5;
const SIDE_LABEL_GAP = 8;
/** "1 atm" adı ile kılavuz çizgisinin başı arasındaki boşluk [px]. */
const GUIDE_LABEL_GAP = 2;
/** Tavan hizasındaki basıncın yazıldığı yükseklik (gövde yüksekliğinin kesri): basamağın çeperinin altında kalır. */
const STEP_LABEL_LEVEL = 0.42;

export type Point = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  /** Dar sahne (telefon): yardımcı etiketler çizilmez */
  compact: boolean;
  /** Bileşimin yatay sınırları: dar sahnede sahnenin kendisi, geniş sahnede ortadaki bant */
  composition: { left: number; right: number };
  /** Tuval yazılarının boyu [px] */
  fontSize: number;
  /** Üç bölgenin ortak taban çizgisi */
  baseY: number;
  /** Düşey ölçek [px/m]; A ve B bölgeleri paylaşır */
  metre: number;
  /** Grafiklerin kullandığı yükseklik [px]: en yüksek sıvı ve iki eksenin tam ölçeği */
  plotHeight: number;
  /** Deponun düşey ekseni */
  axisX: number;
  /**
   * Bölgelerin kapladığı dikdörtgenler; B ve C'ninki grafik alanıdır (üst bant dışarıda kalır).
   * Çizim A bölgesinin kutusunu okumaz: depo eksenden çizilir. Kutu bir sözleşmedir; birim testi
   * en geniş deponun cetveliyle birlikte onun içinde kaldığını ve bölgelerin örtüşmediğini sınar.
   */
  tank: Box;
  chart: Box;
  bars: Box;
  /** Cetvelin düşey çizgisi; çentikler ondan sola uzar */
  rulerX: number;
  /** Terazinin tablası */
  platform: Box;
  /** Derinlik ölçü çizgisi */
  dimensionX: number;
  /** Basınç üçgeninin düşey kenarı ve tam ölçekteki taban genişliği */
  wedgeX: number;
  wedgeSpan: number;
  barWidth: number;
  /** F ve W sütunlarının sol kenarları */
  forceBarX: number;
  weightBarX: number;
}

/** Sahnenin yüksekliği [px]. Telefonda sabittir: çizim ile iki kaydırıcı aynı ekrana sığmalıdır. */
export function stageHeight(width: number): number {
  return width < COMPACT_BELOW ? 300 : Math.min(420, Math.max(320, Math.round(width * 0.5)));
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_BELOW;
  const baseY = height * BASE_LINE;
  const plotHeight = height * PLOT_SPAN;
  const metre = plotHeight / LEVEL_MAX;
  const plotTop = baseY - plotHeight;
  const span = Math.min(width, COMPOSITION_MAX);
  const left = (width - span) / 2;
  /** Bileşimin kesrinden sahnedeki x. */
  const at = (share: number): number => left + span * share;
  const right = left + span;
  const axisX = at(TANK_AXIS);
  // Geniş sahnede W sütununun sol kenarından bileşimin sağ kenarındaki paya dek farkın adı ile
  // değeri sığmalıdır. En dar geniş sahnelerde (yaklaşık 630 px'e kadar) sütunlar bu yüzden sola,
  // grafiğe doğru kayar; yetmezse daralır. Telefonda bu etiket yoktur, sütunlar yerinde kalır.
  const barsEnd = compact ? Infinity : right - EDGE_PAD - WALL_TAG_WIDTH;
  const barWidth = Math.min(
    span * BAR_WIDTH_SHARE,
    BAR_MAX_WIDTH,
    // En dar telefonda iki sütun ile aralarındaki boşluk bölgeye ancak sığar; sütun bölgeyi aşmaz.
    (span * (BARS_RIGHT - BARS_LEFT) - BAR_GAP) / 2,
    barsEnd - BAR_GAP - (at(CHART_RIGHT) + CHART_BAR_GAP),
  );
  const forceBarX = Math.min(at(BARS_LEFT), barsEnd - BAR_GAP - barWidth);
  const horizontal = metre * HORIZONTAL_EXAGGERATION;
  const widestHalf = (hydrostaticSim.range('a2', hydrostaticSim.defaults()).max / HYDRO_THICKNESS_M) * horizontal * 0.5;
  const baseHalf = (HYDRO_BASE_AREA_M2 / HYDRO_THICKNESS_M) * horizontal * 0.5;
  return {
    width,
    height,
    compact,
    composition: { left, right },
    fontSize: compact ? 11 : 12.5,
    baseY,
    metre,
    plotHeight,
    axisX,
    tank: { left, right: at(TANK_RIGHT), top: 0, bottom: height },
    chart: { left: at(CHART_LEFT), right: at(CHART_RIGHT), top: plotTop, bottom: baseY },
    bars: { left: forceBarX, right: at(BARS_RIGHT), top: plotTop, bottom: baseY },
    // Cetvel en geniş deponun hemen solundadır: telefonda bu, tuvalin sol kenarıdır.
    rulerX: axisX - widestHalf - WALL_WIDTH - RULER_GAP,
    platform: {
      left: axisX - baseHalf - PLATFORM_OVERHANG,
      right: axisX + baseHalf + PLATFORM_OVERHANG,
      // Tabla tabanın çeperine değer: depo terazinin üstünde durur, havada değil.
      top: baseY + WALL_WIDTH,
      bottom: height * PLATFORM_BOTTOM,
    },
    dimensionX: at(CHART_LEFT),
    wedgeX: at(WEDGE_LEFT),
    wedgeSpan: span * (CHART_RIGHT - WEDGE_LEFT),
    barWidth,
    forceBarX,
    weightBarX: forceBarX + barWidth + BAR_GAP,
  };
}

/** Tabandan `level` [m] yükseklikteki noktanın y'si. */
export function levelToY(layout: Layout, level: number): number {
  return layout.baseY - level * layout.metre;
}

/**
 * Kesit alanı `area` [m²] olan bölümün çizilen genişliği [px]. Depo kâğıt düzlemine dik yönde
 * sabit kalınlıktadır; genişlik alanla doğru orantılıdır ve alt sınırı yoktur: en dar iki ayar
 * (0,1 ve 0,2 m²) farklı görünmelidir.
 */
export function areaToWidth(layout: Layout, area: number): number {
  return (area / HYDRO_THICKNESS_M) * layout.metre * HORIZONTAL_EXAGGERATION;
}

/** Gövdenin ve üst bölümün yarı genişlikleri ile yatay çeperin (tavan ya da basamak) y'si. */
function vesselSpans(layout: Layout, upperArea: number): { body: number; upper: number; stepY: number } {
  return {
    body: areaToWidth(layout, HYDRO_BASE_AREA_M2) / 2,
    upper: areaToWidth(layout, upperArea) / 2,
    stepY: levelToY(layout, HYDRO_BODY_HEIGHT_M),
  };
}

/**
 * Deponun çeperi: ağzı açık, soldaki ağızdan sağdakine tek çizgi. `outset` = 0 sıvının değdiği
 * yüzeydir; pozitif değer çizgiyi dışarı (sıvıdan uzağa) kaydırır. Tavan sıvının üstünde,
 * basamak altındadır: yatay parçanın kayma yönü üst bölümün dar ya da geniş olmasına bağlıdır.
 */
export function vesselOutline(layout: Layout, upperArea: number, outset = 0): Point[] {
  const { axisX } = layout;
  const spans = vesselSpans(layout, upperArea);
  const body = spans.body + outset;
  const upper = spans.upper + outset;
  const stepY = spans.stepY + (upperArea < HYDRO_BASE_AREA_M2 ? -outset : outset);
  const rimY = levelToY(layout, HYDRO_RIM_M);
  const floorY = layout.baseY + outset;
  return [
    [axisX - upper, rimY],
    [axisX - upper, stepY],
    [axisX - body, stepY],
    [axisX - body, floorY],
    [axisX + body, floorY],
    [axisX + body, stepY],
    [axisX + upper, stepY],
    [axisX + upper, rimY],
  ];
}

/** Sıvının kapladığı alanın kapalı sınırı; alanı sıvı hacmiyle orantılıdır. */
export function liquidOutline(layout: Layout, level: number, upperArea: number): Point[] {
  const { axisX, baseY } = layout;
  const { body, upper, stepY } = vesselSpans(layout, upperArea);
  const surfaceY = levelToY(layout, level);
  if (level <= HYDRO_BODY_HEIGHT_M) {
    return [
      [axisX - body, surfaceY],
      [axisX - body, baseY],
      [axisX + body, baseY],
      [axisX + body, surfaceY],
    ];
  }
  return [
    [axisX - upper, surfaceY],
    [axisX - upper, stepY],
    [axisX - body, stepY],
    [axisX - body, baseY],
    [axisX + body, baseY],
    [axisX + body, stepY],
    [axisX + upper, stepY],
    [axisX + upper, surfaceY],
  ];
}

/** Tutamacın merkezi: depo ekseninde, serbest yüzeyin üstünde. */
export function handlePosition(layout: Layout, level: number): { x: number; y: number } {
  return { x: layout.axisX, y: levelToY(layout, level) };
}

/**
 * Sürüklenen tutamacın verdiği sıvı yüksekliği [m]: aralığa sıkıştırılmış ve kaydırıcının
 * adımına oturtulmuş.
 *
 * Sürükleme görelidir: tutamaç yakalandığı andaki yükseklikten (`startLevel`) başlar ve
 * işaretçinin düşey yer değiştirmesi (`deltaY`, aşağı pozitif) kadar, çizimin ölçeğiyle bire bir
 * ilerler. İşaretçinin mutlak konumu kullanılsaydı 44 px'lik hedefin kenarından tutmak değeri
 * sıçratırdı.
 */
export function draggedLevel(layout: Layout, startLevel: number, deltaY: number, range: NumberRange): number {
  const { min, max, step } = range;
  const level = Math.min(max, Math.max(min, startLevel - deltaY / layout.metre));
  // toPrecision: 0,1'lik adımda kayan nokta artığını (6,1000000000000005) temizler.
  return Number((min + Math.round((level - min) / step) * step).toPrecision(12));
}

/** Basınç üçgeninin, gösterge basıncı `gauge` [Pa] olan derinlikteki genişliği [px]. */
export function wedgeWidth(gauge: number, layout: Layout): number {
  return Math.min(1, Math.max(0, gauge / PRESSURE_FULL_SCALE)) * layout.wedgeSpan;
}

/** `force` [N] büyüklüğündeki kuvvetin sütun boyu [px]. */
export function barHeight(force: number, layout: Layout): number {
  const height = (force / FORCE_FULL_SCALE) * layout.plotHeight;
  return Math.min(layout.plotHeight, Math.max(BAR_MIN_HEIGHT, height));
}

export interface WallMark {
  wall: 'base' | 'roof' | 'ledge';
  /** Okun ekseni */
  x: number;
  /** Okun ucu: sıvının ittiği yatay çeper */
  tipY: number;
  /** Sıvının çepere uyguladığı kuvvetin yönü */
  direction: 'up' | 'down';
  length: number;
  /** İşaretin içinde kalması gereken sıvı dikdörtgeni */
  liquid: Box;
}

/**
 * Sıvının yatay çeperlere uyguladığı basıncın işaretleri: sıvının içinde duran, ucu ittiği çepere
 * değen eş boylu oklar. Yalnızca YÖN gösterirler. Büyüklük okun boyuna kodlanmaz: gövdeye sığan
 * bir ölçekte %20'lik fark bir pikseldir. Büyüklük, aynı düşey ekseni paylaşan basınç üçgeninden
 * (o yükseklikteki genişliği) ve sıvının tonundan okunur.
 *
 * Tabandakiler her durumda çizilir (ortadaki ve iki yandaki; boru darken yandakiler tavanın
 * altında kalır). Üst bölüm darsa tavana yukarı, genişse basamağa aşağı birer ok eklenir; şeridi
 * dar olan ya da üstünde yeterince sıvı bulunmayan ok çizilmez.
 */
export function wallMarks(layout: Layout, level: number, upperArea: number): WallMark[] {
  const { axisX, baseY } = layout;
  const { body, upper, stepY } = vesselSpans(layout, upperArea);
  const surfaceY = levelToY(layout, level);
  const length = MARK_LENGTH_RATIO * HYDRO_BODY_HEIGHT_M * layout.metre;

  const bodyLiquid: Box = { left: axisX - body, right: axisX + body, top: Math.max(stepY, surfaceY), bottom: baseY };
  const marks: WallMark[] = [-BASE_MARK_SPREAD, 0, BASE_MARK_SPREAD].map((offset) => ({
    wall: 'base',
    x: axisX + offset * body,
    tipY: baseY,
    direction: 'down',
    length,
    liquid: bodyLiquid,
  }));

  const inner = Math.min(body, upper);
  const outer = Math.max(body, upper);
  const wetHeight = stepY - surfaceY;
  if (outer - inner < MARK_MIN_STRIP || wetHeight <= 0) return marks;

  const roof = upper < body;
  // Basamaktaki ok üst bölümün sıvısında durur; sıvı ondan alçaksa ok serbest yüzeyden taşardı.
  if (!roof && wetHeight < length + MARK_HEADROOM) return marks;

  for (const side of [-1, 1] as const) {
    const [near, far] = [axisX + side * inner, axisX + side * outer];
    marks.push({
      wall: roof ? 'roof' : 'ledge',
      x: (near + far) / 2,
      tipY: stepY,
      direction: roof ? 'up' : 'down',
      length,
      liquid: {
        left: Math.min(near, far),
        right: Math.max(near, far),
        top: roof ? stepY : surfaceY,
        bottom: roof ? baseY : stepY,
      },
    });
  }
  return marks;
}

export interface LabelAnchor {
  x: number;
  /** Satırın düşey ortası */
  y: number;
  align: 'left' | 'center' | 'right';
}

/** Cetvelin sayısı yazılan bir yüksekliği; en üsttekinin yanında birim de yazılır. */
export interface RulerLabel {
  level: number;
  anchor: LabelAnchor;
}

/** Etiketlerin sabit yerleri. Çakışma mantığı yoktur: her etiketin, hiçbir durumda başkasına değmeyen kendi yeri vardır. */
export interface LabelAnchors {
  /** Sağ üstteki bant: F, W ve oranları */
  force: LabelAnchor;
  weight: LabelAnchor;
  forceRatio: LabelAnchor;
  /**
   * "1 atm" kılavuz çizgisinin adı, çizginin başında. Sütun adlarıyla aynı satırda dursaydı
   * telefonda "1 atm F W" diye üçüncü bir sütunun adı gibi okunurdu.
   */
  atmosphere: LabelAnchor;
  /** Üçgenin altında taban basıncı ve derinlik */
  pressure: LabelAnchor;
  depth: LabelAnchor;
  /** Sütunların adları */
  forceName: LabelAnchor;
  weightName: LabelAnchor;
  /** Terazinin altında sıvının hacmi ve onun altında sıvının adı */
  volume: LabelAnchor;
  liquid: LabelAnchor;
  /**
   * Cetvel sayıları. Geniş sahnede `RULER_MAJOR_LEVELS` yüksekliklerinde, çentiklerin solunda.
   * Telefonda cetvel tuvalin sol kenarındadır ve solunda yer yoktur: yalnızca 0 (taban çizgisinin
   * altında) ve en üst değer (deponun ağzının üstünde) yazılır.
   */
  ruler: RulerLabel[];
  /** Yalnızca geniş sahnede çizilen yardımcı etiketler */
  wide: {
    /** Tavan ya da basamak hizasındaki basınç, işaretlerinin yanında */
    stepPressure: LabelAnchor;
    /** Kesikli sütunun eksiği ya da fazlası ("eksik sıvı", "basamaktaki sıvı"), deponun üstünde */
    columnNote: LabelAnchor;
    /**
     * Taralı farkın adı ve değeri, W sütununun altındaki iki satırda, W'nin sol kenarından başlar
     * ve sağa uzar. Fark W'de çizilir; adı da onun altındadır, F sütununa ve altına hiç girmez.
     * Yazı yerine göre sığdırılır, düşürülmez: bir A₂'de görünüp ötekinde kaybolmamalıdır.
     */
    wallTag: LabelAnchor;
    wallValue: LabelAnchor;
    /** İki satırın en geniş olabileceği genişlik [px]: W'nin sol kenarından bileşimin sağ payına */
    wallWidth: number;
  } | null;
}

/** Basınç eksenindeki "1 atm" kılavuz çizgisinin x'i. */
export function atmosphereX(layout: Layout): number {
  return layout.wedgeX + wedgeWidth(P_ATM, layout);
}

export function labelAnchors(layout: Layout): LabelAnchors {
  const { baseY, fontSize, axisX, chart, barWidth, forceBarX, weightBarX, composition } = layout;
  const half = fontSize / 2;
  const band = (row: number): LabelAnchor => ({
    x: composition.right - EDGE_PAD,
    y: BAND_TOP + half + row * (fontSize + BAND_LINE_GAP),
    align: 'right',
  });
  const below = (row: number): number => baseY + BELOW_BASE_GAP + half + row * (fontSize + BELOW_LINE_GAP);
  const chartX = (chart.left + chart.right) / 2;

  return {
    force: band(0),
    weight: band(1),
    forceRatio: band(2),
    atmosphere: { x: atmosphereX(layout), y: chart.top + GUIDE_LABEL_GAP + half, align: 'center' },
    pressure: { x: chartX, y: below(1), align: 'center' },
    depth: { x: chartX, y: below(2), align: 'center' },
    forceName: { x: forceBarX + barWidth / 2, y: below(0), align: 'center' },
    weightName: { x: weightBarX + barWidth / 2, y: below(0), align: 'center' },
    volume: { x: axisX, y: layout.platform.bottom + VOLUME_GAP + half, align: 'center' },
    liquid: { x: axisX, y: layout.platform.bottom + VOLUME_GAP + half + fontSize + BELOW_LINE_GAP, align: 'center' },
    ruler: layout.compact ? compactRuler(layout, below(0)) : wideRuler(layout),
    wide: layout.compact
      ? null
      : {
          stepPressure: {
            x: axisX + areaToWidth(layout, HYDRO_BASE_AREA_M2) / 2 + WALL_WIDTH + SIDE_LABEL_GAP,
            y: levelToY(layout, HYDRO_BODY_HEIGHT_M * STEP_LABEL_LEVEL),
            align: 'left',
          },
          columnNote: { x: axisX, y: band(0).y, align: 'center' },
          wallTag: { x: weightBarX, y: below(1), align: 'left' },
          wallValue: { x: weightBarX, y: below(2), align: 'left' },
          wallWidth: composition.right - EDGE_PAD - weightBarX,
        },
  };
}

/** Telefonda cetvelin iki sayısı: çentiğin sol ucundan başlar, sola taşmaz. */
function compactRuler(layout: Layout, belowBaseY: number): RulerLabel[] {
  const x = layout.rulerX - RULER_LONG_TICK;
  const top = levelToY(layout, HYDRO_RIM_M) - RULER_TOP_GAP - layout.fontSize / 2;
  return [
    { level: 0, anchor: { x, y: belowBaseY, align: 'left' } },
    { level: LEVEL_MAX, anchor: { x, y: top, align: 'left' } },
  ];
}

function wideRuler(layout: Layout): RulerLabel[] {
  return RULER_MAJOR_LEVELS.map((level) => ({
    level,
    anchor: { x: layout.rulerX - RULER_LONG_TICK - RULER_NUMBER_GAP, y: levelToY(layout, level), align: 'right' },
  }));
}

/** Cetvelin çentikleri: her metrede kısa, `RULER_MAJOR_LEVELS` yüksekliklerinde uzun. */
export function rulerTicks(layout: Layout): Array<{ y: number; length: number }> {
  const majors: readonly number[] = RULER_MAJOR_LEVELS;
  return Array.from({ length: Math.floor(LEVEL_MAX) + 1 }, (_, level) => ({
    y: levelToY(layout, level),
    length: majors.includes(level) ? RULER_LONG_TICK : RULER_SHORT_TICK,
  }));
}
