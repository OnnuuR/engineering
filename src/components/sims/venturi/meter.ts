import { formatNumber, formatPressure, joinValue } from '@/lib/format';
import { PROFILE, type VenturiInput, type VenturiResult } from '@/lib/physics/venturi';
import { venturiSim } from '@/lib/sim/venturi.sim';
import { overlaps, type Box } from '../shared/canvas';
import { radiusAt, xToPx, type Layout } from './geometry';
import { formatLoss } from './readout';

/**
 * Fark basınç göstergesi (sayfa düzeyindeki `meter` seçeneği): venturimetre. Girişteki (+) ve
 * boğazdaki (−) çeper deliklerinden iki ince boru, borunun üstündeki tek bir yuvarlak göstergeye
 * çıkar. Gösterge iki basıncı değil, farklarını okur. Çizim fizikle orantılıdır:
 *
 * - İbrenin açısı Δp = p₁ − p₂ ile doğru orantılıdır; sıfır kadranın başıdır (sol alt).
 * - Ölçek sabittir: kadranın sonu, sayfada ulaşılabilen en büyük farkın yuvarlak üstüdür. Fark
 *   simülasyonun giriş hızı aralığından, sayfada sabit olan akışkan ve boğazla hesaplanır
 *   (`viewOptions.meter.fixed`); kaydırıcı oynarken ölçek değişmez.
 * - İç halka doğrusal Δp bölmeleridir. Dış halka debinin bölmeleridir: Δp ∝ Q² olduğundan bölmeler
 *   kare yasasıyla yerleşir, başta sıkışık, sonra seyrektir.
 * - Kesikli ikinci ibre debinin yarısında okunacak farkı gösterir: Δp/4.
 * - Model kalıcı kaybı hesaplıyorsa aynı Δp ölçeğinde p₁ − p₃'te kısa kırmızı bir işaret durur.
 *
 * Bu dosyadaki hesaplar ve metinler saftır; tuvalsiz birim testlerinde sınanır (`venturi-meter.test.ts`).
 */

/** Kadranın taradığı açı [rad]: 270°. */
export const METER_SWEEP = 1.5 * Math.PI;
/** Kadranın başı [rad, matematik yönü]: 225°, sol alt. İbre saat yönünde döner. */
export const METER_START = 1.25 * Math.PI;

/** Sayfanın giriş hızı aralığının üst ucu: simülasyon tanımından okunur, elle yazılmaz. */
const V1_MAX = venturiSim.range('v1', {}).max;

/** Yuvarlak üst sınır: 1; 1,5; 2; 2,5; 3; 4; 5; 6; 8 × 10ⁿ. */
export function niceCeil(value: number): number {
  if (!(value > 0)) return 1;
  const exp = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8]) if (step * exp >= value * (1 - 1e-12)) return step * exp;
  return 10 * exp;
}

/** Bölme aralığı: `span`i en çok `most` parçaya bölen en küçük 1, 2, 2,5, 5 × 10ⁿ. */
function niceStep(span: number, most: number): number {
  const exp = 10 ** Math.floor(Math.log10(span / most));
  for (const step of [1, 2, 2.5, 5, 10]) if (span / (step * exp) <= most + 1e-9) return step * exp;
  return 10 * exp;
}

/** Verilen debide [m³/s] okunan fark [Pa]: ½ρv₁²[(A₁/A₂)² − 1]; modelin Δp'siyle aynı bağıntı. */
export function dpAt(q: number, input: VenturiInput): number {
  const v1 = q / input.a1;
  const ratio = input.a1 / input.a2;
  return 0.5 * input.fluid.density * v1 * v1 * (ratio * ratio - 1);
}

export interface MeterScale {
  /** Kadranın sonundaki fark [Pa] */
  full: number;
  /** İç halkanın büyük bölme aralığı [Pa]; küçük bölmeler bunun beşte biri */
  dpStep: number;
  /** Sayfada ulaşılabilen en büyük debi [L/s] */
  qMax: number;
  /** Dış halkanın bölme aralığı [L/s] */
  qStep: number;
}

/** Ölçek yalnızca akışkana ve boğaza bağlıdır (sayfada sabit); giriş hızı ve giriş basıncı onu etkilemez. */
export function meterScale(input: VenturiInput): MeterScale {
  const qMax = input.a1 * V1_MAX;
  const full = niceCeil(dpAt(qMax, input));
  return { full, dpStep: niceStep(full, 7), qMax: qMax * 1000, qStep: niceStep(qMax * 1000, 7) };
}

/** Farkın kadrandaki kesri (0-1); kadranın dışına taşmaz. */
export function fractionOf(dp: number, scale: MeterScale): number {
  return Math.min(1, Math.max(0, dp / scale.full));
}

/** Kesrin açısı [rad, matematik yönü]. */
export function angleOf(fraction: number): number {
  return METER_START - fraction * METER_SWEEP;
}

/** İç halkanın bölmeleri: [Δp (Pa), kesir, büyük mü]. */
export function pressureTicks(scale: MeterScale): Array<{ dp: number; fraction: number; major: boolean }> {
  const minor = scale.dpStep / 5;
  const ticks = [];
  for (let k = 0; k * minor <= scale.full * (1 + 1e-9); k++) {
    ticks.push({ dp: k * minor, fraction: fractionOf(k * minor, scale), major: k % 5 === 0 });
  }
  return ticks;
}

/** Dış halkanın bölmeleri: [Q (L/s), kesir]. Kesir debinin karesiyle büyür. */
export function flowTicks(scale: MeterScale, input: VenturiInput): Array<{ q: number; fraction: number }> {
  const ticks = [];
  for (let k = 0; k * scale.qStep <= scale.qMax * (1 + 1e-9); k++) {
    const q = k * scale.qStep;
    ticks.push({ q, fraction: fractionOf(dpAt(q / 1000, input), scale) });
  }
  return ticks;
}

/**
 * Kalıcı kaybın Δp ölçeğindeki kesri: p₁ − p₃. Model kaybı hesaplamıyorsa (kayıp kapalı) `null`:
 * işaret çizilmez.
 */
export function lossFraction(result: VenturiResult, scale: MeterScale): number | null {
  return result.loss > 0 ? fractionOf(result.p1Gauge - result.p3Gauge, scale) : null;
}

type Point = { x: number; y: number };

export interface MeterGeometry {
  cx: number;
  cy: number;
  r: number;
  /** Çeper delikleri: giriş (+) ve boğaz (−), borunun üst çeperinde */
  taps: [Point, Point];
  /** İnce boruların göstergeye girdiği x'ler */
  ports: [number, number];
  /** İki borunun yatay kolunun yüksekliği */
  elbowY: number;
  /** Boruların göstergenin gövdesine girdiği yükseklik (gövde onları örter) */
  bodyBottom: number;
  /** Okumaların sol kenarı ve sığabilecekleri genişlik */
  textLeft: number;
  textRoom: number;
  /** İbrenin ve kesikli ibrenin boyu [px] */
  needle: number;
  half: number;
  /** Dış halkanın bölmesi `r + 1`'den `r + 7`'ye uzanır; yazıların merkezi bu yarıçaptadır */
  outerLabel: number;
  innerLabel: number;
}

/**
 * Dış halkanın bir yazısı ile bir okuma arasında kalan en az boşluk [px]. Aynı satırda 3 px aralık
 * gözle tek bir yazı gibi okunuyordu ("30 30,0 kPa"); 8 px'te iki ayrı yazıdır.
 */
export const OUTER_READOUT_GAP = 8;

/** Dar sahnede okumalara bırakılan en az genişlik [px]: "120,0 kPa" büyük yazıyla sığar. */
const COMPACT_TEXT_ROOM = 92;

export function meterGeometry(layout: Layout, input: VenturiInput): MeterGeometry {
  const { compact } = layout;
  const x1 = xToPx(layout, PROFILE.station1);
  const x2 = xToPx(layout, PROFILE.station2);
  const pipeTop = layout.centerY - layout.maxRadius;
  const pad = compact ? 12 : 16;
  const textGap = compact ? 28 : 30;
  const cx = (x1 + x2) / 2;
  // Dış bölmelerin yazıları için üstte `pad`, alttaki dirsekler için en az 30 px; iki boru göstergenin
  // altına ayrı ayrı girebilmeli; dar sahnede sağda okumalara yer kalmalı.
  const r = Math.max(
    24,
    Math.min(
      (pipeTop - layout.topY - pad - 30) / 2,
      (x2 - x1) * 0.55,
      compact ? layout.pipeRight - textGap - COMPACT_TEXT_ROOM - cx : Infinity,
    ),
  );
  const cy = layout.topY + pad + r;
  const bodyBottom = cy + r * 0.9;
  const elbowY = Math.min(pipeTop - 8, bodyBottom + (pipeTop - bodyBottom) * 0.55);
  const textLeft = Math.max(x2 + (compact ? 10 : 28), cx + r + textGap);
  return {
    cx,
    cy,
    r,
    taps: [
      { x: x1, y: layout.centerY - radiusAt(layout, PROFILE.station1, input) },
      { x: x2, y: layout.centerY - radiusAt(layout, PROFILE.station2, input) },
    ],
    ports: [cx - r * 0.38, cx + r * 0.38],
    elbowY,
    bodyBottom,
    textLeft,
    textRoom: layout.pipeRight - textLeft,
    needle: r * 0.86,
    half: r * 0.8,
    outerLabel: r + (compact ? 14 : 17),
    innerLabel: r - (compact ? 21 : 27),
  };
}

/** Kadranda açının noktası [px]. */
export function pointAt(g: MeterGeometry, angle: number, radius: number): [number, number] {
  return [g.cx + radius * Math.cos(angle), g.cy - radius * Math.sin(angle)];
}

// ------------------------------------------------------------------ yazılar

/** Yazının rengi: temadaki adı. */
export type MeterInk = 'staticColor' | 'dynamic' | 'muted' | 'text' | 'bad' | 'elevation';

export interface MeterText {
  /** inner: Δp bölmesi; outer: debi bölmesi; readout: sağdaki okuma; sign: + ve −; axis: yükseklik vurgusu */
  role: 'inner' | 'outer' | 'readout' | 'sign' | 'axis';
  text: string;
  x: number;
  y: number;
  align: 'left' | 'center' | 'right';
  /** `middle`: y yazının ortası; `bottom`: y yazının alt kenarı */
  baseline: 'middle' | 'bottom';
  size: number;
  weight: number;
  ink: MeterInk;
  /** Okumanın sığması gereken genişlik (tuval yazıyı gerekirse bu genişliğe sıkıştırır) */
  maxWidth?: number;
  box: Box;
}

/** Yazının genişliği [px]: tuvalin ölçümü. */
export type Measure = (text: string, size: number, weight: number) => number;

const pressure = (pa: number) => joinValue(formatPressure(pa));
/** Debi [L/s], simülasyonun `q` büyüklüğü gibi iki ondalıkla. */
const flow = (litres: number) => `${formatNumber(litres, 2)} L/s`;

/** Modelin geçerli bir fark veremediği durum (kavitasyon ya da sıfırın altında mutlak basınç). */
const invalid = (result: VenturiResult) => result.cavitating || result.unphysical;

interface Line {
  text: string;
  size: number;
  weight: number;
  ink: MeterInk;
  /** Bu satırdan sonraki satırın taban çizgisine uzaklık [px] */
  gap: number;
}

/**
 * Sağdaki okumalar, yukarıdan aşağı. Dar sahnede adlar ve değerler ayrı satırlardadır; kesikli
 * ibrenin değeri orada da adıyla yazılır (Δp/4), tek başına bir basınç gibi okunmasın.
 */
function readoutLines(result: VenturiResult, compact: boolean): Line[] {
  const small = compact ? 10.5 : 12;
  const big = compact ? 15 : 20;
  const loss = result.loss > 0 ? result.p1Gauge - result.p3Gauge : null;
  if (compact) {
    const lines: Line[] = [
      { text: 'Δp', size: small, weight: 600, ink: 'staticColor', gap: big + 3 },
      { text: pressure(result.deltaP), size: big, weight: 700, ink: 'staticColor', gap: small + 9 },
      { text: 'Q', size: small, weight: 600, ink: 'dynamic', gap: big + 3 },
      { text: flow(result.flowRate * 1000), size: big, weight: 700, ink: 'dynamic', gap: small + 10 },
      { text: 'kesikli: Q/2', size: small, weight: 600, ink: 'dynamic', gap: small + 4 },
      { text: `Δp/4 = ${pressure(result.deltaP / 4)}`, size: small, weight: 600, ink: 'staticColor', gap: small + 10 },
    ];
    if (loss !== null) {
      lines.push(
        { text: 'kalıcı kayıp', size: small, weight: 600, ink: 'bad', gap: small + 4 },
        { text: formatLoss(loss), size: small, weight: 700, ink: 'bad', gap: 0 },
      );
    }
    return lines;
  }
  const lines: Line[] = [
    { text: 'okunan fark (iç bölmeler, kPa)', size: small, weight: 600, ink: 'muted', gap: big + 5 },
    { text: `Δp = ${pressure(result.deltaP)}`, size: big, weight: 700, ink: 'staticColor', gap: small + 11 },
    { text: 'debi (dış bölmeler, L/s)', size: small, weight: 600, ink: 'muted', gap: big + 5 },
    { text: `Q = ${flow(result.flowRate * 1000)}`, size: big, weight: 700, ink: 'dynamic', gap: small + 13 },
    { text: `kesikli: Q/2 = ${flow(result.flowRate * 500)}`, size: small, weight: 600, ink: 'dynamic', gap: small + 5 },
    { text: `→ Δp/4 = ${pressure(result.deltaP / 4)}`, size: small, weight: 600, ink: 'staticColor', gap: small + 13 },
  ];
  if (loss !== null) {
    lines.push({ text: `kalıcı kayıp p₁ − p₃ = ${formatLoss(loss)}`, size: small, weight: 700, ink: 'bad', gap: 0 });
  }
  return lines;
}

function boxOf(x: number, y: number, width: number, size: number, align: MeterText['align'], baseline: MeterText['baseline']): Box {
  const left = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
  const top = baseline === 'bottom' ? y - size : y - size / 2;
  return { left, right: left + width, top, bottom: top + size };
}

/** Bir doğru parçasının kalınlığıyla kutusu. */
function segmentBox(x0: number, y0: number, x1: number, y1: number, half: number): Box {
  return { left: Math.min(x0, x1) - half, right: Math.max(x0, x1) + half, top: Math.min(y0, y1) - half, bottom: Math.max(y0, y1) + half };
}

/** İnce boruların kutuları: delikten dirseğe, dirsekten göstergeye. */
export function tubeBoxes(g: MeterGeometry): Box[] {
  return g.taps.flatMap((tap, i) => {
    const port = g.ports[i] as number;
    return [
      segmentBox(tap.x, tap.y, tap.x, g.elbowY, 3),
      segmentBox(tap.x, g.elbowY, port, g.elbowY, 3),
      segmentBox(port, g.elbowY, port, g.bodyBottom, 3),
    ];
  });
}

/**
 * Göstergenin bütün yazılarının yeri. Sıra önceliktir: okumalar ve + − işaretleri her zaman
 * yazılır; dış halkanın yazıları önce sıfır ve son bölme, sonra büyükten küçüğe yerleşir ve bir
 * okumaya, bir boruya ya da başka bir yazıya değecekse düşer (bölmenin kendisi kalır). İç halkanın
 * yazıları da birbirine değecekse düşer; ibre onların üstünden geçebilir. `axisLabels` verilirse
 * (yükseklik vurgusu) ilk sığanı borunun üstüne, boğazın sağına yazılır.
 */
export function meterTexts(
  layout: Layout,
  input: VenturiInput,
  result: VenturiResult,
  measure: Measure,
  axisLabels: readonly string[] = [],
): MeterText[] {
  const { compact } = layout;
  const g = meterGeometry(layout, input);
  const scale = meterScale(input);
  const texts: MeterText[] = [];
  const taken: Box[] = [...tubeBoxes(g)];
  const readouts: Box[] = [];
  const add = (text: Omit<MeterText, 'box'>, width: number) => {
    const box = boxOf(text.x, text.y, width, text.size, text.align, text.baseline);
    texts.push({ ...text, box });
    taken.push(box);
    if (text.role === 'readout') readouts.push(box);
  };
  const inside = (box: Box) => box.left >= 0 && box.right <= layout.width && box.top >= 0 && box.bottom <= layout.height;

  // Okumalar: sağda, yukarıdan aşağı; sığmayan satır sıkıştırılır.
  const small = compact ? 10.5 : 12;
  let y = layout.topY + small + (compact ? 4 : 18);
  for (const line of readoutLines(result, compact)) {
    const width = Math.min(measure(line.text, line.size, line.weight), g.textRoom);
    add({ role: 'readout', text: line.text, x: g.textLeft, y, align: 'left', baseline: 'bottom', size: line.size, weight: line.weight, ink: line.ink, maxWidth: g.textRoom }, width);
    y += line.gap;
  }

  // + ve − işaretleri, dirseğin üstünde, borunun dışında
  const signSize = (compact ? 10.5 : 12) + 3;
  add({ role: 'sign', text: '+', x: g.taps[0].x - 6, y: g.elbowY - 4, align: 'right', baseline: 'bottom', size: signSize, weight: 700, ink: 'text' }, measure('+', signSize, 700));
  add({ role: 'sign', text: '−', x: g.taps[1].x + 6, y: g.elbowY - 4, align: 'left', baseline: 'bottom', size: signSize, weight: 700, ink: 'text' }, measure('−', signSize, 700));

  // Dış halka: debinin bölmeleri
  const font = compact ? 10.5 : 12;
  const flows = flowTicks(scale, input);
  const order = [flows[0], flows.at(-1), ...flows.slice(1, -1).toReversed()].filter((tick) => tick !== undefined);
  for (const tick of order) {
    const [x, ly] = pointAt(g, angleOf(tick.fraction), g.outerLabel);
    const text = formatNumber(tick.q, scale.qStep < 1 ? 1 : 0);
    const width = measure(text, font, 600);
    const box = boxOf(x, ly, width, font, 'center', 'middle');
    if (inside(box) && !taken.some((other) => overlaps(box, other, 3)) && !readouts.some((other) => overlaps(box, other, OUTER_READOUT_GAP))) {
      add({ role: 'outer', text, x, y: ly, align: 'center', baseline: 'middle', size: font, weight: 600, ink: 'dynamic' }, width);
    }
  }

  // İç halka: Δp'nin büyük bölmeleri, kPa
  const inner = compact ? 9.5 : 12;
  const majors = pressureTicks(scale).filter((tick) => tick.major);
  const innerOrder = [majors[0], majors.at(-1), ...majors.slice(1, -1).filter((_, i) => i % 2 === 1), ...majors.slice(1, -1).filter((_, i) => i % 2 === 0)].filter(
    (tick) => tick !== undefined,
  );
  const placedInner: Box[] = [];
  for (const tick of innerOrder) {
    const [x, ly] = pointAt(g, angleOf(tick.fraction), g.innerLabel);
    const text = formatNumber(tick.dp / 1000, scale.dpStep < 1000 ? 1 : 0);
    const width = measure(text, inner, 600);
    const box = boxOf(x, ly, width, inner, 'center', 'middle');
    if (!placedInner.some((other) => overlaps(box, other, 2))) {
      placedInner.push(box);
      add({ role: 'inner', text, x, y: ly, align: 'center', baseline: 'middle', size: inner, weight: 600, ink: 'staticColor' }, width);
    }
  }

  // Yükseklik vurgusu: eksenin adı borunun üstünde, boğazın sağında
  const axisSize = compact ? 11 : 12.5;
  const axisLeft = g.taps[1].x + 18;
  const axisY = layout.centerY - layout.maxRadius - 6;
  for (const text of axisLabels) {
    const width = measure(text, axisSize, 600);
    const box = boxOf(axisLeft, axisY, width, axisSize, 'left', 'bottom');
    if (box.right <= layout.pipeRight && !taken.some((other) => overlaps(box, other, 3))) {
      add({ role: 'axis', text, x: axisLeft, y: axisY, align: 'left', baseline: 'bottom', size: axisSize, weight: 600, ink: 'elevation' }, width);
      break;
    }
  }

  // Sıra: tuvale önce bölme yazıları, sonra okumalar (çizim sırası kutuları etkilemez).
  const rank = { inner: 0, outer: 1, sign: 2, readout: 3, axis: 4 } as const;
  return texts.toSorted((a, b) => rank[a.role] - rank[b.role]);
}

// ------------------------------------------------------------------ metinler

/** Tuvalin ekran okuyucu metni: göstergenin ne olduğu ve o anki okumaları. */
export function meterLabel(result: VenturiResult): string {
  const head =
    'Venturimetre: girişteki (+) ve boğazdaki (−) çeper delikleri, ince borularla borunun üstündeki bir fark basınç göstergesine bağlı. ';
  if (invalid(result)) {
    return `${head}Model bu ayarlarda geçerli değil; ibrenin gösterdiği fark gerçek bir okuma değil. Güncel değerler tabloda.`;
  }
  const loss = result.loss > 0 ? ` Kırmızı işaret kalıcı kaybı gösteriyor: ${formatLoss(result.p1Gauge - result.p3Gauge)}.` : '';
  return (
    head +
    `İbre Δp = ${pressure(result.deltaP)} gösteriyor; dış halkada bu, ${flow(result.flowRate * 1000)} debidir. ` +
    `Kesikli ibre debinin yarısındaki farkı gösteriyor: ${pressure(result.deltaP / 4)}, okunan farkın dörtte biri.` +
    loss +
    ' Güncel değerler tabloda.'
  );
}

/** Değer tablosunun altındaki not: göstergenin o anki farkı ve debi. */
export function meterNote(result: VenturiResult): string {
  const head = 'Basınçlar gösterge basıncıdır (atmosfer basıncına göre).';
  if (invalid(result)) return `${head} Model bu ayarlarda geçerli değil: göstergenin farkı gerçek bir okuma değil.`;
  return `${head} Göstergenin okuduğu fark Δp = p₁ − p₂ = ${pressure(result.deltaP)}, debi Q = ${flow(result.flowRate * 1000)}.`;
}

/** Hareket bitince ekran okuyucuya okunan özetin başı. */
export function meterSummary(result: VenturiResult): string {
  return `Gösterge Δp = ${pressure(result.deltaP)} okuyor, debi ${flow(result.flowRate * 1000)}.`;
}

/**
 * Kalıcı kayıp uyarısı (kayıp açıkken, model geçerliyken). "Fark ısıya dönüştü" denmez: bu sayfada
 * "fark" göstergenin okuduğu Δp'dir ve onun yalnızca küçük bir kısmı geri gelmez. Geri gelen kısım
 * boğazdan çıkışa basıncın yükselişidir (p₃ − p₂).
 */
export function meterLossNotice(result: VenturiResult): { lead: string; body: string } {
  return {
    lead: `Kalıcı kayıp ${formatLoss(result.p1Gauge - result.p3Gauge)}:`,
    body: `okunan farkın geri gelmeyen kısmı. Kalan ${formatLoss(result.p3Gauge - result.p2Gauge)} genişleyen bölümde geri kazanıldı.`,
  };
}

/**
 * Vakum uyarısı. Göstergenin iki ucu kapalıdır: boğaz atmosferin altına inse de okumaya devam eder.
 * Vakumun hangi hızda başladığı yazılmaz: eşik giriş basıncına bağlıdır, sayfa onu hazır ayarla değiştirebilir.
 */
export function meterVacuumNotice(result: VenturiResult): string {
  return (
    `Boğaz basıncı atmosfer basıncının ${pressure(-result.p2Gauge)} altında: kapalı fark göstergesi okumaya devam ` +
    'eder, ama bağlantı sızdırırsa boğazdaki delikten hava emilir.'
  );
}
