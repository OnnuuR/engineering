import { CONTINUITY_PROFILE, areaAt } from '@/lib/physics/continuity';
import { CONTINUITY_A1_CM2, CONTINUITY_SLICE_L, continuitySim } from '@/lib/sim/continuity.sim';
import type { NumberRange } from '@/lib/sim/types';
import type { FlowProfile } from '../shared/particles';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Süreklilik sahnesinin yerleşimi: borunun nerede ve hangi ölçekle çizildiği, dilimlerin nereye
 * düştüğü ve sürüklemenin değere nasıl çevrildiği. Tuval ve DOM gerektirmez; çizim
 * (`renderer.ts`) ve görünüm buradaki sayıları kullanır, birim testleri de aynı sayıları sınar.
 *
 * Boru yandan görülür ve yüksekliği kesit ALANIYLA orantılıdır (çapla değil): her dilimin
 * çizimdeki alanı hacmiyle orantılıdır, "eşit hacim" gözle doğrulanabilir. Dairesel bir boru
 * yarıçapı √A ile çizilseydi dörtte bir kesitteki dilim ekranda iki kat büyük görünürdü.
 *
 * Düşey sıra: üstte sabit bir bantta üç kesitin A, v ve Q yazıları; altında boru (en geniş orta
 * bölüme göre yer ayrılır); en altta kesit numaraları ve altlarında adları ("orta bölüm" dairenin
 * yanına yazılsaydı dar telefonda çıkışın dairesine binerdi). Yazılar borunun biçimiyle oynamaz.
 */

const A2_RANGE: NumberRange = continuitySim.range('a2', continuitySim.defaults());
/** Düşey ölçeğin tam değeri: orta bölümün en geniş hâli [cm²]. */
export const AREA_FULL_SCALE = A2_RANGE.max;

/** Çizilen boru bu uzunluktaki bir boruyu temsil eder [cm]: girişte 24 dilim. */
export const PIPE_LENGTH_CM = 240;
/**
 * Bir dilimin hacmi, giriş kesitinde boru boyuna göre: dilimler, parçacıklar ve hacim koordinatı
 * aynı boyutsuz birimle çalışır (boru boyu 1, giriş kesiti 1).
 */
export const SLICE_VOLUME = (CONTINUITY_SLICE_L * 1000) / (CONTINUITY_A1_CM2 * PIPE_LENGTH_CM);

/** Kesit istasyonları (boru boyunun kesri). */
export const STATIONS = [CONTINUITY_PROFILE.station1, CONTINUITY_PROFILE.station2, CONTINUITY_PROFILE.station3] as const;

/** Yazı satırlarının arası [px] ve bantla en geniş boru arasındaki boşluk (tutamacın çemberi sığar). */
const LINE_GAP = 6;
const BAND_PIPE_GAP = 18;
/** Kesit numarasının dairesi [px]. */
export const STATION_RADIUS = 9;
const STATION_GAP = 8;
/** Kesit adının yazısı [px] ve dairenin altındaki aralık: ad dairenin altında ortalanır. */
export const STATION_FONT = 11;
const NAME_GAP = 3;

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  pipeLeft: number;
  pipeRight: number;
  centerY: number;
  /** En geniş kesitin (AREA_FULL_SCALE) yarı yüksekliği [px] */
  maxHalf: number;
  fontSize: number;
  /** Yazı bandının üç satırının orta çizgileri [px] */
  lineY: readonly [number, number, number];
  /** Bandın alt kenarı [px]: kesit çizgisi buradan başlar. */
  bandBottom: number;
  /** Kesit numaralarının ortası [px] */
  stationY: number;
  /** Kesit adlarının orta çizgisi [px] */
  nameY: number;
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const padX = compact ? 8 : 18;
  const padY = compact ? 8 : 12;
  const fontSize = compact ? 11 : 12.5;
  const line = (row: number) => padY + fontSize / 2 + row * (fontSize + LINE_GAP);
  const bandBottom = padY + 3 * fontSize + 2 * LINE_GAP;
  const nameY = height - padY - STATION_FONT / 2;
  const stationY = nameY - STATION_FONT / 2 - NAME_GAP - STATION_RADIUS;
  const pipeTop = bandBottom + BAND_PIPE_GAP;
  const pipeBottom = stationY - STATION_RADIUS - STATION_GAP;
  return {
    width,
    height,
    compact,
    pipeLeft: padX,
    pipeRight: width - padX,
    centerY: (pipeTop + pipeBottom) / 2,
    maxHalf: Math.max(0, (pipeBottom - pipeTop) / 2),
    fontSize,
    lineY: [line(0), line(1), line(2)],
    bandBottom,
    stationY,
    nameY,
  };
}

export function xToPx(layout: Layout, x: number): number {
  return layout.pipeLeft + x * (layout.pipeRight - layout.pipeLeft);
}

/** Bir kesitin çizimdeki yarı yüksekliği [px]: alanla orantılı. */
export function halfHeight(layout: Layout, areaCm2: number): number {
  return (layout.maxHalf * areaCm2) / AREA_FULL_SCALE;
}

/** Boru konumunda (0-1) duvarın eksenden uzaklığı [px]. */
export function wallHalf(layout: Layout, x: number, a2: number): number {
  return halfHeight(layout, areaAt(x, CONTINUITY_A1_CM2, a2));
}

/** Borunun biçimi, girişe oranla: parçacıkların ve dilimlerin hacim tablosu bununla kurulur. */
export function flowProfile(a2: number): FlowProfile {
  const key = a2 / CONTINUITY_A1_CM2;
  return { key, area: (x) => areaAt(x, 1, key) };
}

/**
 * Tutamacın borudaki yeri: orta bölümün üst duvarında, kesit çizgisinin sağında. Kesitin üstünde
 * dursaydı dar kesitte hız okunun ve kesit çizgisinin üstünü kapatırdı; okun ucu en uzun hâlinde
 * kesitten boru boyunun 0,1'i kadar ileridedir.
 */
export const HANDLE_X = 0.66;

/** Orta bölüm tutamacının (üst duvar) tuval koordinatı. */
export function handlePosition(layout: Layout, a2: number): { x: number; y: number } {
  return { x: xToPx(layout, HANDLE_X), y: layout.centerY - halfHeight(layout, a2) };
}

/**
 * Sürüklenen tutamacın verdiği orta bölüm kesiti [cm²], kaydırıcının adımına oturtulmuş ve
 * aralığına sıkıştırılmış. Sürükleme görelidir: tutamacın yakalandığı andaki alandan başlar,
 * işaretçinin dikey yer değiştirmesi (`deltaY`, aşağı pozitif) kadar ilerler. Duvar alanla
 * doğrusal çizildiği için yol da doğrusaldır. `gain` > 1 ise aynı aralık o kat uzun bir yola
 * yayılır (parmakla sürükleme).
 */
export function draggedArea(layout: Layout, startArea: number, deltaY: number, gain = 1): number {
  const raw = startArea - (deltaY * AREA_FULL_SCALE) / (layout.maxHalf * gain);
  const stepped = Math.round(raw / A2_RANGE.step) * A2_RANGE.step;
  return Math.min(A2_RANGE.max, Math.max(A2_RANGE.min, stepped));
}

/**
 * Çizimdeki hareketin ağır çekimi. Gerçek hızla dar kesitte 4 m/s'lik su orta bölümü saniyenin
 * beşte birinde geçer, dilimin uzaması görülmez.
 */
export const SLOW_MOTION = 10;

/** Girişten saniyede geçen hacim, boyutsuz (boru boyu/s, giriş kesitinde): parçacıkları ve dilimleri taşır. */
export function drawnFlow(v1: number): number {
  return v1 / SLOW_MOTION / (PIPE_LENGTH_CM / 100);
}

/**
 * İşaretli dilimlerin sıklığı: her `MARK_EVERY` dilimden biri vurgu rengiyle çizilir. Eşit kesitli
 * boru 24 dilim alır (açılış durumu): borunun içinde hep iki işaretli dilim vardır, biri çıkarken
 * öteki girer. Dörtte bir kesitte boru 16 dilim kadar tutar, işaretli dilimlerden biri ya da ikisi
 * görünür. Çift olmalıdır: işaretli dilim iki tonun hep aynısının yerini alır.
 */
export const MARK_EVERY = 12;

/**
 * Durağan karede dilimlerin yeri: `flowed` en yakın tam dilim hacmine yuvarlanır. Sabit iki dilim
 * (`referenceSlices`) akış başlamadan (`flowed` = 0) borudaki dilimlerdir; dilim sınırları her dilim
 * hacminde aynı yere döndüğü için yuvarlanan sınırlar onların sınırlarıyla çakışır ve duraklatılan karede
 * pembe dolgunun yanında yarım gri dilim kalmaz. Görünüm duraklatınca akan hacmi de buna oturtur, akış
 * sürünce dilimler durduğu yerden devam eder.
 */
export function stillFlowed(flowed: number): number {
  return Math.round(flowed / SLICE_VOLUME) * SLICE_VOLUME;
}

/**
 * Dilimlerin sınırları, hacim koordinatında (girişten o noktaya kadarki hacim, boyutsuz).
 * `flowed`, girişten o ana dek geçen hacimdir: sınırlar onunla birlikte ilerler. Her dilim
 * `SLICE_VOLUME` kadardır; `parity` iki tonu sırayla verir, `marked` her `MARK_EVERY` dilimden
 * birini işaretler; ikisi de dilim borudan çıkana dek değişmez. Borunun iki ucunda kesilen dilimler
 * de listededir (kısa olurlar).
 */
export interface SliceSpan {
  from: number;
  to: number;
  parity: 0 | 1;
  marked: boolean;
}

export function sliceSpans(flowed: number, volume: number): SliceSpan[] {
  const period = MARK_EVERY * SLICE_VOLUME;
  const phase = ((flowed % period) + period) % period;
  const spans: SliceSpan[] = [];
  // Sınırlar phase − N·ΔV + j·ΔV'dedir; j dilimle birlikte taşınır: çiftliği tonu, N'ye kalanı işareti verir.
  for (let j = 0; ; j++) {
    const from = phase - period + j * SLICE_VOLUME;
    if (from >= volume) break;
    // Bir sonraki sınırla aynı ifade: kayan nokta artığı iki dilim arasında boşluk bırakmasın.
    const to = phase - period + (j + 1) * SLICE_VOLUME;
    if (to <= 0) continue;
    spans.push({ from: Math.max(0, from), to: Math.min(volume, to), parity: (j % 2) as 0 | 1, marked: j % MARK_EVERY === 0 });
  }
  return spans;
}

/**
 * Durağan çizimde hız okunun boyu [px]. Boy hızla orantılıdır ve ölçek sabittir: girişin oku
 * en uzun okun dörtte biridir (dörtte bir kesit, kaydırıcının en dar ucu). Böylece orta bölüm
 * değişince yalnızca onun oku değişir, giriş oku yerinde durur: "giriş yavaşladı" diye okunmaz.
 */
export const ARROW_SPAN = CONTINUITY_A1_CM2 / A2_RANGE.min;
const ARROW_MIN_LENGTH = 4;
const ARROW_MAX_HEAD = 8;

export function arrowSize(speedRatio: number, maxLength: number): { length: number; head: number } {
  const length = Math.max(ARROW_MIN_LENGTH, (speedRatio / ARROW_SPAN) * maxLength);
  return { length, head: Math.min(ARROW_MAX_HEAD, length * 0.8) };
}

/** En uzun okun boyu [px]: orta bölümün içinde kalır. */
export function arrowMaxLength(layout: Layout): number {
  return (layout.pipeRight - layout.pipeLeft) * 0.2;
}
