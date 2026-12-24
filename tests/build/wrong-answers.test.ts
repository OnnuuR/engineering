import { describe, expect, it } from 'vitest';
import { isWithinTolerance, parseUserNumber } from '@/lib/format';
import { CONCEPTS, quantityOf, simOf } from './support/page';

/**
 * "Sıra sende" cevabının kabul payı, sık yapılan yanlış çözümü eler, doğru yoldan giderek yuvarlayanı elemez. Pay ikisini
 * ayıramıyorsa sorunun verisi değişir. `wrong`: yanlış yol ve vardığı sayı; `rounded`: doğru yolun kabaca yuvarlanmışı,
 * hesabı tam çıkan alanda cevabın kendisi. Satırlar sayfa adına göre sıralıdır.
 */
interface Row {
  page: string;
  field: string;
  wrong: Record<string, number>;
  rounded: number[];
}

const ROWS: Row[] = [
  {
    page: 'akim-cizgisi',
    field: 'kose',
    wrong: { 'köşe ilk rüzgârın ucunda sanılır, 2 × 10': 20, 'bütün süre alınır, 2 × 14': 28, 'süre yazılır, hızla çarpılmaz': 4 },
    rounded: [8],
  },
  {
    page: 'akim-cizgisi',
    field: 'top',
    wrong: {
      'aldığı yol yazılır, 20 + 8': 28,
      "aldığı yol √2'ye bölünür, 28/√2": 19.8,
      'kapının sonundaki uzaklık kopyalanır': 28.3,
      'kapının sonundaki uzaklık süreyle orantılanır, 28,3 × 14/20': 19.8,
      'yalnızca ilk parça yazılır': 20,
      'ilk alandaki yanlış 4 ile hesaplanır, √(20² + 4²)': 20.4,
    },
    rounded: [21.5, 22], // √464 = 21,54
  },
  {
    page: 'ayarli-kutle-sonumleyici',
    field: 'kule',
    wrong: { 'kapının ayar oranı 0,98 iken yazdığı değer kopyalanır': 6.6, 'çekiş çıkarılmaz, çarpılır': 18.7 },
    rounded: [6.3, 6.25], // çekiş 0,748 ve 0,75
  },
  {
    page: 'bode-diyagrami',
    field: 'kose',
    wrong: { 'çözümlü örneğin köşe frekansı yazılır': 4.13, 'τ, ω ile çarpılır, 0,25 × 40': 10 },
    rounded: [4],
  },
  {
    page: 'bode-diyagrami',
    field: 'oran',
    wrong: { 'ωₖ çözümlü örnekten alınır, 4,13 rad/s': 0.103, 'kareler ve kök atlanır, M = 1/11': 0.0909 },
    rounded: [0.1, 0.099], // köşeli çizimdeki 4/40 ile 0,1
  },
  {
    page: 'bode-diyagrami',
    field: 'inis',
    wrong: { 'ωₖ çözümlü örnekten alınır, 4,13 rad/s': 19.8, 'kareler ve kök atlanır, M = 1/11': 20.8 },
    rounded: [20, 20.1], // M = 0,10 ve M = 0,099
  },
  {
    page: 'buhar-sikistirmali-sogutma',
    field: 'qh',
    wrong: { "iş 0,75'e bölünmez, 1,25 ile çarpılır": 146.2, "100 kJ'ye h2s − h1 eklenir": 143.6 },
    rounded: [149, 150], // COP = 2,03 ve COP = 2
  },
  {
    page: 'carnot-cevrimi',
    field: 'ql',
    wrong: { 'çözümlü örneğin cevabı kopyalanır': 480, "çözümlü örneğin %60'ı kullanılır": 360, 'işin kendisi yazılır': 504 },
    rounded: [396],
  },
  {
    page: 'carpisma',
    field: 'vuran',
    wrong: { 'kütle merkezine göre hızı yazılır, 0,2 × 35': 7, 'ayrılma hızı yazılır, 0,2 × 50': 10, 'momentum hız sanılır, 0,09 × 50': 4.5 },
    rounded: [8],
  },
  {
    page: 'carpisma',
    field: 'vurulan',
    wrong: {
      'ilk alanın yanlışı 10, momentum denklemine konur': 17.14,
      'ilk alanın yanlışı 7, momentum denklemine konur': 18.43,
      "ilk alandaki yanlış 7'ye 10 eklenir": 17,
      'ayrılma hızı iki diske eşit bölünür, 15 + 5': 20,
      'momentum hız sanılır, 0,21 × 50': 10.5,
    },
    rounded: [18],
  },
  {
    page: 'civata-on-yuku',
    field: 'cekme',
    wrong: { 'Φ = 1/7 alınır': 19.71, 'Φ = 1/5 alınır': 20.4 },
    rounded: [20, 20.04], // Φ = 0,17 ile 20,04
  },
  {
    page: 'civata-on-yuku',
    field: 'ayrilma',
    wrong: { 'bölünmez, ön yüke Φ kadarı eklenir': 21, 'Φ = 1/5 alınır': 22.5 },
    rounded: [21.7, 22], // 18/0,83 = 21,7
  },
  {
    page: 'demir-karbon-diyagrami',
    field: 'perlit',
    wrong: { '0,022 yalnız koldan çıkarılır': 76.1, '0,022 yalnız çizgiden çıkarılır': 81.3 },
    rounded: [78, 79], // 0,58/0,74 ve 0,58/0,738
  },
  {
    page: 'dislokasyon-ve-peklesme',
    field: 'dayanim',
    wrong: { 'aşılmaz engel bağıntısı yazılır, G·b/ℓ': 236, "σ₀ yerine yumuşak bakırın 36 MPa'sı eklenir": 252 },
    rounded: [237, 245], // türetimdeki r = 1,7·ℓ ile 237, çarpan 11 N/m alınınca 245
  },
  {
    page: 'dort-cubuk-mekanizmasi',
    field: 'toplam',
    wrong: { 'giriş ile biyel toplanır': 8, 'öbür ikisi toplanır': 12 },
    rounded: [9],
  },
  {
    page: 'dort-cubuk-mekanizmasi',
    field: 'aci',
    wrong: { 'üçgen dik sanılır, sin μ = 5/6': 56.4, '40° sınırı yazılır': 40, 'üçgen dik sanılır, tan μ = 5/6': 39.8 },
    rounded: [49.5, 49],
  },
  {
    page: 'egilme-gerilmesi-ve-tarafsiz-eksen',
    field: 'eksen',
    wrong: {
      'alanı ikiye bölen çizgi aranır': 25.7,
      'iki merkezin düz ortalaması alınır': 25,
      'yüksekliğin ortası yazılır': 30,
      'gövde 60 mm boyunca alınır, kesişen parça iki kez sayılır': 23.5,
    },
    rounded: [28, 27],
  },
  {
    page: 'egilme-gerilmesi-ve-tarafsiz-eksen',
    field: 'cekme',
    wrong: { 'eksen alanı ikiye bölen çizgidir, c = 34,3 mm': 16.1, 'c yüksekliğin yarısı alınır, 30 mm': 14.1, 'eksen düz ortalamadan alınır, c = 35 mm': 16.4 },
    rounded: [15, 15.5],
  },
  {
    page: 'egri-akim-cizgileri',
    field: 'dp',
    wrong: { 'yarıçapa jetin kalınlığı eklenir, 55 mm': 98.2, 'havanın yoğunluğu unutulur': 90 },
    // İkincisi türetimdeki logaritmalı bağıntıdan: pay bu yüzden daralmaz.
    rounded: [110, 102.9],
  },
  {
    page: 'egri-akim-cizgileri',
    field: 'f',
    wrong: { 'basınç farkı eğri yüzeyin alanıyla çarpılır': 216, 'yalnız gelen jete dik bileşen alınır': 193.7 },
    rounded: [210, 210.6],
  },
  {
    page: 'evolvent-disli',
    field: 'i',
    wrong: { 'oran eksen aralığıyla büyütülür': 2.53, '1,6 mm iki çarka yarımşar bölünür': 2.47, '1,6 mm büyük çarka yazılır': 2.54 },
    rounded: [2.5, 2.503],
  },
  {
    page: 'evolvent-disli',
    field: 'aci',
    wrong: {
      'kapının açısı yazılır': 22.4,
      'çözümlü örneğin açısı yazılır': 21.4,
      '1,6 mm büyük çarka yazılır, açı tek çarkla bulunur': 22.6,
      'açı eksen aralığıyla büyütülür': 20.3,
    },
    rounded: [21.9, 21.6], // kosinüs iki ondalıkla 0,93 alınınca 21,6
  },
  {
    page: 'hidrostatik-basinc',
    field: 'f',
    wrong: { 'derinlik yalnız borudaki 9 m sayılır': 132.4, 'gövde derinliğe eklenir, 11 m': 161.9 },
    rounded: [150],
  },
  {
    page: 'iletilebilirlik',
    field: 'oran',
    wrong: { 'sönümlü doğal frekansa bölünür': 2.62, 'ters bölünür': 0.4 },
    rounded: [2.5],
  },
  {
    page: 'iletilebilirlik',
    field: 'gecen',
    wrong: { 'sönüm terimi kesrin altında unutulur': 0.343, 'aynı yanlış, iki ondalıkla': 0.34, "1,50'nin karesi alınmaz": 0.293 },
    rounded: [0.327, 0.33], // 1,8/5,5 = 0,327
  },
  {
    page: 'is-enerji-ilkesi',
    field: 'surat',
    wrong: {
      'kapının sürati yazılır': 49,
      'yolun oranı sürate yazılır, 72 × 16/27,2': 42.4,
      '16 m geliş süratiyle alınmış sayılır, 0,8 s': 50.8,
      'süratin μ katı kalır sanılır': 54,
      'yalnız giden enerjinin sürati yazılır, √(2μgx)': 55.2,
    },
    rounded: [45.5, 46.8], // g = 10 ile 45,5; 12,8 m/s yerine 13 ile 46,8
  },
  {
    page: 'is-enerji-ilkesi',
    field: 'durma',
    wrong: { 'hazır ayarın durma yolu yazılır': 24.6, 'μ unutulur': 20.4, '½ unutulur': 54.4 },
    rounded: [26.7, 27], // g = 10 ile 26,7
  },
  {
    page: 'isil-direnc-devreleri',
    field: 'toplam',
    wrong: { 'dış film unutulur': 1.34, 'aynı yanlış, tek ondalıkla': 1.3, 'tuğla 22 cm sanılır': 1.336, 'iki filme de 8 yazılır': 1.46 },
    rounded: [1.38, 1.4],
  },
  {
    page: 'isil-direnc-devreleri',
    field: 'aki',
    wrong: { 'dış film unutulur': 13.44, 'tuğla 22 cm sanılır': 13.47, 'iki filme de 8 yazılır': 12.29 },
    rounded: [12.9, 13], // 18/1,4 = 12,9
  },
  {
    page: 'kaldirma-kuvveti',
    field: 'kaldirma',
    wrong: {
      'aletin yoğunluğu alınır ya da kütle litre sanılır, 3,75 L batar': 36.8,
      'deniz suyunun yoğunluğu alınır': 25.14,
      'deniz suyunun yoğunluğu alınır, g = 10': 25.63,
      'g unutulur': 2.5,
      'çözümlü örneğin kaldırması yazılır': 29.43,
    },
    rounded: [24.5, 25], // g = 10 ile 25
  },
  {
    page: 'kaldirma-kuvveti',
    field: 'ip',
    wrong: {
      'deniz suyunun yoğunluğu alınır': 11.65,
      'kaldırma ağırlığa eklenir': 61.3,
      'ağırlığın kendisi yazılır': 36.8,
      'kaldırma yazılır': 24.5,
      'çözümlü örneğin cevabı yazılır': 50.03,
    },
    rounded: [12.3, 12, 11.8, 12.5], // 36,8 − 24,5, 37 − 25 ve 36,8 − 25; g = 10 ile 12,5
  },
  {
    page: 'kavitasyon-ve-npsh',
    field: 'eldeki',
    wrong: {
      'z ile hL toplanır': 4.5,
      'gerekli NPSH ile kayıp toplanır, 3 + 1': 4,
      'yük kaybı unutulur': 5.22,
      'sınır 10 m sayılır, 10 − 3,5 − 1': 5.5,
      'z + hL yerine gerekli NPSH düşülür': 5.72,
    },
    // Hava basıncını 100 kPa ya da g'yi 10 alan: soru ikisini de vermez, pay bu yüzden daralmaz.
    rounded: [4.08, 4.05],
  },
  {
    page: 'kavitasyon-ve-npsh',
    field: 'yukseklik',
    wrong: {
      'z ile hL toplanır': 4.5,
      'eldeki NPSH yazılır': 4.22,
      'sınır 10 m sayılır, 10 − 1 − 3': 6,
      "eldeki NPSH'den kayıp yeniden düşülür": 3.22,
    },
    rounded: [4.58, 4.55],
  },
  {
    page: 'kaynama-egrisi',
    field: 'yuzey',
    wrong: { 'çözümlü örneğin cevabı yazılır': 113, 'sıcaklık fazlası akıyla doğru orantılı sayılır': 117.2 },
    rounded: [114, 114.2], // ΔTe = 14 ve 14,2
  },
  {
    page: 'kutuplar-ve-sifirlar',
    field: 'sabit',
    wrong: {
      'hazır ayarın zaman sabiti yazılır': 0.5,
      'düşey yerin tersi alınır': 0.286,
      'merkeze uzaklığın tersi alınır': 0.233,
      "s'li terimin katsayısının tersi alınır": 0.2,
    },
    rounded: [0.4],
  },
  {
    page: 'kutuplar-ve-sifirlar',
    field: 'periyot',
    wrong: {
      'çözümlü örneğin periyodu yazılır': 2.09,
      'kökün içinden 2,5² yerine 5 çıkarılır, 2π/√13,5': 1.71,
      'kökün içinden 2,5² yerine 2,5 çıkarılır, 2π/√16': 1.57,
      'merkeze uzaklık kullanılır, 2π/√18,5': 1.46,
      "s'li terimin katsayısı kullanılır, 2π/5": 1.26,
    },
    rounded: [1.8, 1.79],
  },
  {
    page: 'manometreler',
    field: 'h',
    wrong: { 'sinüs yerine kosinüs alınır': 210.5, 'sinüs yerine tanjant alınır': 81.5, 'kol boyunca okunan yazılır': 224, 'çözümlü örneğin farkı yazılır': 150 },
    rounded: [76.6, 76, 77], // sin 20° = 0,342
  },
  {
    page: 'manometreler',
    field: 'p',
    wrong: { 'sinüs yerine kosinüs alınır': 1.65, 'kol boyu düşey fark sanılır': 1.76, 'sinüs yerine tanjant alınır': 0.64, 'yağ yerine suyun yoğunluğu alınır': 0.75 },
    rounded: [0.6, 0.61], // g = 10 m/s² ile 0,61
  },
  {
    page: 'merchant-dairesi',
    field: 'aci',
    wrong: { 'β = 0,65 radyan sanılır': 33.4, 'çözümlü örneğin açısı yazılır': 33.2, 'α + β yazılır': 47, 'sin β = 0,65 sanılır': 31.7 },
    rounded: [35.5, 35],
  },
  {
    page: 'merchant-dairesi',
    field: 'kayma',
    wrong: { 'φ = 33,4° taşınır': 654, 'φ = 33,2° taşınır': 657, 'φ = 47° taşınır': 492 },
    rounded: [621, 628], // sin φ = 0,58 ile 621, φ = 35° ile 628
  },
  {
    page: 'mohr-dairesi',
    field: 'r',
    wrong: { 'kayma da yarıya bölünür': 63.2, 'kayma unutulur': 60, 'fark yerine toplam alınır': 44.7 },
    rounded: [72, 70],
  },
  {
    page: 'mohr-dairesi',
    field: 's1',
    wrong: { 'kayma da yarıya bölünür, R = 63,2': 43.2, 'σy unutulur': 64.7, "C'de toplam yerine fark alınır": 132.1 },
    rounded: [52, 50],
  },
  {
    page: 'moment-ve-kuvvet-cifti',
    field: 'sag',
    wrong: { 'uzaklık cıvatadan ortaya alınır, 0,45 m': 22.5, 'uzaklık yerine çiftin kolu alınır': 25, 'kapının sayısı kopyalanır': 40 },
    rounded: [35],
  },
  {
    page: 'moment-ve-kuvvet-cifti',
    field: 'toplam',
    wrong: { 'çözümlü örneğin ve görevin sayısı kopyalanır': 30, 'soldakinin yönüne bakılmaz, eklenir': 45 },
    rounded: [25],
  },
  {
    page: 'otto-ve-diesel-cevrimleri',
    field: 'rk',
    wrong: { 'T2 çözümlü örnekten alınır, 909 K': 2.314, 'sıkıştırma oranı 10 alınır': 2.58, 'ısı cv ile verilir': 2.94 },
    rounded: [2.37, 2.4], // 14^0,4 = 2,9 ile 2,37
  },
  {
    page: 'otto-ve-diesel-cevrimleri',
    field: 'eta',
    wrong: { 'T2 basınç oranının üssüyle bulunur': 55.1, 'ısı cv ile verilir': 54.8, 'T2 çözümlü örnekten alınır, 909 K': 59.9 },
    rounded: [56.7, 57], // rk = 2,4 ile 56,7
  },
  {
    page: 'perdovites',
    field: 'tasima',
    wrong: { 'taşımanın düşey bileşeni alınır, cos 13°': 1769, 'verilen cₗ yerine 2πα yazılır': 1971, 'cₗ unutulur': 1382 },
    rounded: [1840, 1820], // sayfanın yazdığı 1,4 kPa ile 1840, yanında cₗ = 1,3 ile 1820
  },
  {
    page: 'perdovites',
    field: 'hiz',
    wrong: {
      'cos 13° taşınır': 36.1,
      'perdövites hızı yazılır': 34.7,
      'verilen cₗ yerine 2πα yazılır': 34.2,
      'açılış durumunun hızı yazılır, 18°': 39.6,
      'cₗ unutulur': 40.8,
    },
    rounded: [36, 35.4], // 0,6 · 1,314 = 0,8 ile 35,4
  },
  {
    page: 'pid-kontrol',
    field: 'e',
    wrong: { 'r hedefin kendisi sayılır': 30, 'paydadaki 1 unutulur': 33.3 },
    rounded: [25],
  },
  {
    page: 'pid-kontrol',
    field: 't',
    wrong: { 'r hedefin kendisi sayılır': 90, 'gösteri sonundaki sıcaklık yazılır': 100, 'paydadaki 1 unutulur': 86.7 },
    rounded: [95],
  },
  {
    page: 'pitot-tupu',
    field: 'vg',
    wrong: { 'çözümlü örneğin göstergesi kopyalanır': 45, 'yoğunluk oranı yerine basınç oranı yarı sayılır': 42.4 },
    rounded: [44, 44.5], // ρ₀ = 1,2 ile 44,5
  },
  {
    page: 'rankine-cevrimi',
    field: 'x',
    wrong: { 'sf unutulur, s4/sg': 0.81, 'çözümlü örneğin kuruluk derecesi yazılır': 0.833, 'sf yalnız paydada unutulur': 0.677 },
    rounded: [0.781, 0.78],
  },
  {
    page: 'rankine-cevrimi',
    field: 'eta',
    wrong: { 'çözümlü örneğin verimi yazılır': 35.5, 'gösteri sonunun verimi yazılır': 33.4, 'x4 = 0,81 taşınır': 32.2, 'h4 = x4·hg yazılır': 37.1 },
    rounded: [34.7, 35], // x4 = 0,78 ile 34,7
  },
  {
    page: 'rezonans-ve-faz',
    field: 'm',
    wrong: { "0,90'ın karesi alınmaz": 0.637, 'aynı yanlış, iki ondalıkla': 0.64, 'iki kare de alınmaz': 0.682 },
    rounded: [0.649, 0.65], // 1/1,54 = 0,649
  },
  {
    page: 'rezonans-ve-faz',
    field: 'phi',
    wrong: { "tanjanta 0,90'ın karesi yazılır": 147, 'kesrin yalnız altının karesi alınır': 150 },
    rounded: [144, 145], // 180 − 36 ve 180 − 35
  },
  {
    page: 'serbest-cisim-diyagrami',
    field: 't',
    wrong: {
      'halat iki ağırlığın toplamı kadar çeker': 360,
      'moment alınmaz, tabela için 240/0,6': 400,
      'kolun ağırlığı da 1,4 m uzağa yazılır': 420,
      'moment alınmaz, iki ağırlık sin θ ile çarpılır': 216,
    },
    rounded: [380, 379], // θ = 37° ile 379
  },
  {
    page: 'serbest-cisim-diyagrami',
    field: 'ax',
    wrong: {
      "tabelanın ağırlığı cos θ'ya bölünür, 240/0,8": 300,
      'halat iki ağırlık kadar çeker, 360 × 0,8': 288,
      'moment alınmaz, 400 × 0,8': 320,
      'moment alınmaz, 216 × 0,8': 172.8,
      'yükün yarısı yazılır': 180,
    },
    rounded: [304, 303.5], // θ = 37° ile 303,5
  },
  {
    page: 'sinir-isi',
    field: 'p2',
    wrong: { 'çözümlü örneğin basıncı yazılır': 180, 'bitiş hacmi yerine hacim artışına bölünür': 300 },
    rounded: [200],
  },
  {
    page: 'sinir-isi',
    field: 'w',
    wrong: { 'çözümlü örnekteki üst yolun işi kopyalanır': 67.5, 'orta hacimdeki basınç ΔV ile çarpılır': 60, 'uçların ortalama basıncı ΔV ile çarpılır': 80, 'P1·ΔV ln ile çarpılır': 131.8 },
    rounded: [66, 65.9],
  },
  {
    page: 'sonum-rejimleri',
    field: 'tasma',
    wrong: { '√(1 − ζ²) unutulur, 37,3': 37, 'kökü alınmaz, 34,7': 35 },
    rounded: [36, 36.6], // üs −0,9 ile 36,6
  },
  {
    page: 'takim-omru-taylor',
    field: 'parca',
    wrong: { 'değiştirme süresi ömrün içinde sayılır': 87.2, 'uç saatte bir kez değişir sanılır': 91.7 },
    rounded: [88, 89], // kesmeye saatin 0,88'i ve 0,89'u kalır
  },
  {
    page: 'venturi-etkisi',
    field: 'v1',
    wrong: { '1 − β⁴ bağıntısına alan oranı konur': 2.91, 'girişteki hız ihmal edilir': 2.905 },
    rounded: [2.995, 3], // 1 − (A₂/A₁)² = 0,94 ile 2,995
  },
  {
    page: 'venturi-etkisi',
    field: 'q',
    wrong: { '1 − β⁴ bağıntısına alan oranı konur': 14.55, 'girişteki hız ihmal edilir': 14.52 },
    rounded: [14.98, 15], // 1 − (A₂/A₁)² = 0,94 ile 14,98
  },
  {
    page: 'volan',
    field: 'alinan',
    wrong: { "motorun gücü 0,9 s'den bulunur": 2.67, 'motorun gücü kapıdaki 2 kW sanılır': 2.8 },
    rounded: [2.7],
  },
  {
    page: 'volan',
    field: 'son-hiz',
    wrong: { 'ilk alandaki yanlış 2,8 kJ ile hesaplanır': 136.3, '210 ortalama hız sayılır, motorun payı unutulur': 144.9, 'motorun payı unutulur': 129.4 },
    rounded: [139.7, 138.4],
  },
];

/** Çözümlü örneğin yazdığı bu sayılar "Sıra sende"nin cevabına eşittir, ama başka bir büyüklüğündür ya da kuralın kendisidir. */
const SAME_NUMBER = [
  'bode-diyagrami inis', // bir dekatta 20 dB
  'pid-kontrol e', // odanın sıcaklığı, 25 °C
  'kesme-ve-moment-diyagramlari ra', // yayılı yük, metrede 4 kN
  'kafes-kesim-yontemi ra', // asılan yük, 6 kN
];

describe('"Sıra sende" kabul payı', () => {
  it.each(ROWS)('$page, $field: bilinen yanlış çözüm kabul edilmez, yuvarlayan elenmez', ({ page, field: id, wrong, rounded }) => {
    const concept = CONCEPTS.find((entry) => entry.id.endsWith(`/${page}`))!;
    const { given, fields } = concept.data.worked.faded;
    const field = fields.find((entry) => entry.id === id)!;
    const expected = simOf(concept).solve(given)[quantityOf(field)] as number;
    const accepted = (value: number) => isWithinTolerance(value, expected, field.tolerance);
    expect(Object.entries(wrong).filter(([, value]) => accepted(value)), `beklenen ${expected}`).toEqual([]);
    expect(rounded.filter((value) => !accepted(value)), `beklenen ${expected}`).toEqual([]);
  });

  it('çözümlü örneğin yazdığı sayı, aynı birimle, cevap diye kabul edilmez', () => {
    const copied = CONCEPTS.filter(({ data }) => data.sim).flatMap((concept) => {
      const { faded, title, intro, steps } = concept.data.worked;
      const solved = simOf(concept).solve(faded.given);
      const text = [title, intro, ...steps.map((step) => step.text)].join(' ');
      return faded.fields.filter(({ unit }) => unit).flatMap((field) => {
        const unit = field.unit!.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
        const numbers = text.matchAll(field.unit === '%' ? /%([\d.,]*\d)/gu : new RegExp(`(\\d[\\d.,]*)\\s*${unit}(?![\\p{L}/·²³])`, 'gu'));
        const same = [...numbers].some(([, number]) => isWithinTolerance(parseUserNumber(number!)!, solved[quantityOf(field)] as number, field.tolerance));
        return same ? [`${concept.id.split('/').at(-1)} ${field.id}`] : [];
      });
    });
    expect(copied).toEqual(SAME_NUMBER);
  });
});
