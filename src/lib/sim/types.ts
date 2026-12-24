/**
 * Simülasyon sözleşmesi. Her simülasyon (Venturi, Mohr dairesi, ...) bir
 * `SimDefinition` dışa aktarır; içerik dosyaları, canlı metin, görevler ve quiz
 * yalnızca bu sözleşmedeki kimliklerle (param/quantity id) konuşur. Böylece
 * pedagojik bileşenler simülasyondan bağımsız kalır.
 */
import type { SimHighlight } from './terms';

export type ParamValue = number | string | boolean;
export type SimParams = Record<string, ParamValue>;
export type SimQuantities = Record<string, number | boolean>;

export type QuantityKind =
  /** Pa cinsinden saklanır; gösterimde Pa/kPa/MPa otomatik seçilir. */
  | 'pressure'
  /** Sabit birim ve basamak sayısıyla yazılır. */
  | 'number'
  /** Doğru/yanlış bayrağı; metinde gösterilmez, koşullarda kullanılır. */
  | 'flag';

export interface QuantityMeta {
  kind: QuantityKind;
  /** Ekran okuyucu ve tablo etiketleri için Türkçe ad */
  label: string;
  /** Simge, kaynaktaki yazımıyla (`v₂`, `T_H`, `σ_{x′}`; src/lib/symbols.ts); ekranda alt simge gerçek alt simge olur */
  symbol: string;
  unit?: string;
  digits?: number;
  /** Sondaki anlamsız sıfırları at (ör. yoğunluk: 1000 ve 1,2) */
  trimZeros?: boolean;
}

interface ParamBase {
  id: string;
  label: string;
  symbol: string;
  /** Kontrolün altında gösterilen kısa açıklama (ör. anahtarın neyi açtığı, seçimin modeldeki sınırı) */
  hint?: string;
}

export interface NumberParam extends ParamBase {
  kind: 'number';
  unit: string;
  digits: number;
  /**
   * Kaydırıcının ekran okuyucuya söylenen değeri (`aria-valuetext`). Verilmezse biçimlenmiş sayı ve
   * birim okunur. İşaretli bir değerin sözle okunması gerektiğinde kullanılır (ör. "yüzeyin 0,5 m
   * üstünde"; "eksi 0,5 m derinlik" değil).
   */
  valueText?: (value: number) => string;
}

export interface ChoiceParam extends ParamBase {
  kind: 'choice';
  options: ReadonlyArray<{ value: string; label: string }>;
}

export interface ToggleParam extends ParamBase {
  kind: 'toggle';
}

export type ParamMeta = NumberParam | ChoiceParam | ToggleParam;

export interface NumberRange {
  min: number;
  max: number;
  step: number;
}

/** Modelin geçerlilik bildirimi. Tanımlı değilse model her durumda geçerli sayılır. */
export interface SimValidity {
  /** Bayrak kimlikleri. Herhangi biri doğruysa model geçersizdir. */
  invalidWhen: ReadonlyArray<string>;
  /** Bayrak kimlikleri. Herhangi biri doğruysa sonuç imkânsız değil ama güvenilmezdir. */
  doubtfulWhen: ReadonlyArray<string>;
  /** Model geçersizken gerçek bir okuma olmayan büyüklükler; canlı metinde üstleri çizilir. */
  affected: ReadonlyArray<string>;
  /** Çözümlü örneğin başında, model geçersiz ya da şüpheliyken görünen not. */
  note: string;
}

export interface SimDefinition {
  key: string;
  params: ReadonlyArray<ParamMeta>;
  quantities: Readonly<Record<string, QuantityMeta>>;
  /** Görünümün öne çıkarabildiği terimler. Vurgusu olmayan simülasyon boş dizi verir. */
  highlights: ReadonlyArray<SimHighlight>;
  validity?: SimValidity;
  /**
   * Görünümün tanıdığı sayfa düzeyindeki çizim seçenekleri (içerikte `sim.view`) ve her birinin
   * sayfada sabit kalmasını istediği parametreler: seçenek açık sayfada bunlar kontrol olamaz,
   * hazır ayarlar da onları değiştiremez. Bildirilmeyen seçenek içerikte derleme hatasıdır.
   * `excludes`: bu seçenekle birlikte açılamayan seçenekler (ikisi de çizimin aynı yerini alıyorsa).
   */
  viewOptions?: Readonly<Record<string, { fixed: ReadonlyArray<string>; excludes?: ReadonlyArray<string> }>>;
  /** Kodun bildiği güvenli varsayılanlar; içerik bunları `sim.defaults` ile ezebilir. */
  defaults(): SimParams;
  /** Sayısal parametrenin o anki geçerli aralığı (başka parametrelere bağlı olabilir). */
  range(id: string, params: SimParams): NumberRange;
  /**
   * ETKİLEŞİM yolu: kullanıcının yaptığı değişikliği (`patch`) önceki duruma
   * uygular. Bozuk değerleri onarır, arayüz aralığına sıkıştırır ve bağımlı
   * parametreleri günceller (ör. akışkan değişince giriş basıncı o akışkanın
   * varsayılanına döner; ama `patch` basıncı açıkça veriyorsa ona dokunmaz).
   */
  normalize(patch: SimParams, previous?: SimParams): SimParams;
  /**
   * HESAP yolu: saf fonksiyon, aynı parametre her zaman aynı sonucu verir.
   * Eksik parametreleri varsayılanla tamamlar ama ASLA arayüz aralığına
   * sıkıştırmaz: içerikteki "10 m/s" kaydırıcı 6'da bitiyor diye 6 olmaz.
   * Geçersiz tip ya da fiziksel olarak anlamsız değer hata fırlatır.
   */
  solve(params: SimParams): SimQuantities;
  /**
   * Sayfa düzeyindeki çizim seçenekleri (`sim.view`) açıkken kullanılacak tanım. Bir seçenek bir
   * aralığı yalnızca kendi sayfasında değiştirebilir (fark göstergesinde suyun giriş basıncı);
   * öbür sayfalar aynı tanımı görür. Verilmezse tanım her sayfada aynıdır.
   */
  forView?(view: Readonly<Record<string, boolean | undefined>>): SimDefinition;
}
