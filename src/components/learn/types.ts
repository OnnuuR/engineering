import type { Snippet } from 'svelte';
import type { Condition } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';

/** Adalara (Svelte) geçen, içerikten türetilmiş düz veri tipleri. */
export interface PredictOption {
  id: string;
  label: string;
  correct: boolean;
  feedback: string;
}

export interface PredictConfig {
  prompt: string;
  /** Sorunun düzeneğini gösteren durağan figürün anahtarı (`gate-figures/index.ts`) */
  figure?: string;
  options: PredictOption[];
}

export interface PresetConfig {
  id: string;
  label: string;
  description?: string;
  /** Açıklamanın fare ipucundaki düz yazısı (`symbolPlain`, derlemede); açıklama zaten düz yazıysa yoktur. */
  tooltip?: string;
  /** O anki duruma yama olarak uygulanır: atlanan parametre (yalnızca sayfadaki bir kontrol) öğrencinin değerinde kalır. */
  values: SimParams;
}

export interface DemoConfig {
  param: string;
  to: number;
  durationMs: number;
}

/**
 * Çizimin hemen yanındaki kısa görev satırı. Satır her zaman bir görevi anar; `show` o görevi
 * (sorusu bekliyorsa sorusunu) görev listesinde gösterir ve odağı oraya taşır.
 */
export interface StatusLine {
  /** Kaynaktaki yazımıyla (`d₂/d₁ = 0,50`); alt simgeyi araç satırı işaretler. */
  text: string;
  /** Düğmenin ne yaptığı ("göreve git"); erişilebilir adın sonunda okunur, görünmez. */
  action: string;
  show: () => void;
}

/**
 * Laboratuvarın bir simülasyon görünümüne verdiği prop'lar. Görünüm kaydı (`VIEWS`) bu tipe
 * göre yazılır: yeni bir görünüm tek bir simülasyonun bileşenine değil bu sözleşmeye uyar.
 *
 * Yerleşim sözleşmesi. Laboratuvar görünümü sınıf adlarından ya da sırasından değil şu
 * özniteliklerden tanır; geniş ekranda (60rem ve üstü) iki sütunlu yerleşim yalnızca bunlara
 * bakar (`ConceptLab.svelte`):
 * - `data-sim-view`: görünümün kökü.
 * - `data-sim-pane`: kökün ilk çocuğu; çizim alanını, araç satırını, açıklamayı ve uyarıları
 *   sarar. Geniş ekranda sol sütundur ve sığdığında yapışkan çubukların altında yapışır.
 *   Telefonda kutusu yoktur (`display: contents`): içindekiler kökün ızgarasında eskisi gibi dizilir.
 * - `data-sim-stage`: çizim alanı. Yüksekliği CSS'ten gelir (`STAGES`, `stage.ts`); görünüm
 *   kutuyu (genişlik ve yükseklik) gözlemler ve tuvalini ona göre boyutlandırır. Tahmin
 *   sonrası gösteri bu alan ekrana girince başlar.
 * - `data-sim-toolbar`: çizimin altındaki satır (`SimToolbar` kendisi işaretler).
 * - `data-sim-key`: çizimin açıklaması ve uyarı kutuları. Telefonda kontrollerin altında
 *   görünürler (DOM'da önce gelseler de); odaklanabilen öğe içermezler. Çıkıp kaybolan uyarıların
 *   kutusu `data-sim-key="alerts"` taşır: bölmenin yapışma kararı ve çizimin yükseklik bütçesi
 *   onları saymaz, yapışık bölme uyarı çıkınca yerinden oynamaz (`lib/layout/pin.ts`).
 * - `data-sim-controls`: `children` ile gelen kontroller (`ParamControls` kendisi işaretler).
 *   Görünüm `children`'ı bölmenin hemen arkasına, kökün çocuğu olarak çizer; geniş ekranda
 *   görev listesi de bu parçanın içinde gelir.
 * - `data-sim-readout`: okuma tabloları. Tablonun dar düzen kuralları ekrana değil kutusuna
 *   bakar (`@container`): geniş ekranda sağdaki 19-22rem'lik sütundadır.
 *
 * Geniş ekranda sağ sütun yalnızca `data-sim-controls`, görev listesi ve `data-sim-readout`
 * parçalarını alır; parça sayısının sınırı yoktur (laboratuvar sayar, `ConceptLab`).
 */
export interface SimViewProps {
  /** Tahmin kapısı kapalı: görünüm animasyon oynatmaz, sürükleme tutamacını göstermez. */
  locked?: boolean;
  reducedMotion?: boolean;
  /** Öğrenci çizim üzerinden bir parametreyi kendisi değiştirmeye başladı. */
  oninteract?: () => void;
  /**
   * Çizimin hemen yanında gösterilecek kısa satır (o anki görev, "tamamlandı" iletisi ya da
   * gösteriden sonra görevlere bir işaret). Yoksa görünüm kendi kullanım ipucunu gösterir.
   */
  status?: StatusLine;
  /**
   * Parametre kontrolleri (geniş ekranda arkalarından görev listesi); görünüm onları `data-sim-pane`
   * bölmesinin hemen arkasına yerleştirir. Telefonda çizimin ve araç satırının hemen altındadırlar.
   */
  children?: Snippet;
  /**
   * Sayfa düzeyindeki çizim seçenekleri (içerikte `sim.view`). Sayfanın ömrü boyunca değişmez;
   * seçeneği tanımayan görünüm onu yok sayar, içerik doğrulayıcısı da yalnızca simülasyonun
   * bildirdiği seçeneğe izin verir (`SimDefinition.viewOptions`).
   */
  options?: SimViewOptions;
}

/**
 * Sayfa düzeyindeki çizim seçenekleri. Tür takma adıdır (arayüz değil): `getSim(key, view)` ve
 * `initSim` seçenekleri genel bir kayıt olarak alır.
 */
export type SimViewOptions = {
  /** Venturi: sütunlar yerine her kesitte statik ve durma basıncını gösteren iki ölçme tüpü */
  probes?: boolean;
  /** Venturi: sütunlar yerine girişe ve boğaza bağlı fark basınç göstergesi (venturimetre) */
  meter?: boolean;
  /** Venturi: duvarsız hava akımında L biçimli Pitot-statik sonda ve deniz seviyesi için bölmelenmiş şerit gösterge */
  pitot?: boolean;
};

export interface ChallengeConfig {
  id: string;
  goal: string;
  /** Hedefin çizimin yanındaki tek satıra sığan kısa hali ("d₂/d₁ = 0,50") */
  short?: string;
  hint: string;
  conditions: Condition[];
  ask?: {
    prompt: string;
    options: { id: string; label: string }[];
    correct: string;
    explanation: string;
  };
  success: string;
  unlocks?: string;
}

export interface FadedField {
  id: string;
  label: string;
  unit?: string;
  /** Derleme anında fizik modelinden hesaplanan doğru cevap */
  answer: number;
  /** Cevabın birimiyle biçimlendirilmiş hali ("40,00 m/s") */
  answerText: string;
  tolerance: number;
  hint: string;
}

interface QuizBase {
  id: string;
  prompt: string;
  explanation: string;
  /** Maddenin hedeflediği yanılgı: kimliği (kartı `#yanilgi-<kimlik>`) ve kısa adı */
  misconceptionId?: string;
  misconceptionTitle?: string;
}

export interface ChoiceQuizItem extends QuizBase {
  type: 'choice';
  options: { id: string; label: string }[];
  correct: string;
}

export interface NumericQuizItem extends QuizBase {
  type: 'numeric';
  unit?: string;
  tolerance: number;
  /** Sabit cevap ya da öğrencinin o anki simülasyon durumundan okunacak büyüklük */
  answer: { value: number } | { live: string };
}

export type QuizItemView = ChoiceQuizItem | NumericQuizItem;
