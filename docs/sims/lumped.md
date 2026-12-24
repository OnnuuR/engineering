# Üç küre simülasyonu (`lumped`)

Kullanan sayfa: Yığık Sistem Analizi ve Biot Sayısı.

**Neden yeni simülasyon.** `thermalwall` ve `boiling` sürekli rejimi çözer; sıcaklığın zamanla ve cismin içinde değiştiği bir model yoktu. Sayfanın sorusu ("ısı içeride mi bekliyor, yüzeyde mi?") ancak kesitin içi görününce cevaplanır.

## Kapsam ve model

Yan yana üç küre: bakır, paslanmaz çelik, patates. Hepsi 80 °C'den, 20 °C'lik ortamda soğur. Çap, ortam ve hacimce ısı sığası ortaktır; tek fark ısı iletim katsayısıdır. Bu yüzden zaman sabiti τ = ρ·c·L_c/h de ortaktır ve üçü aynı saatle izlenir.

Sıcaklıklar kürenin kesin seri çözümüdür (`src/lib/physics/lumped.ts`). Serinin kökleri ikiye bölmeyle bulunur ve toplama, terim e⁻⁴⁵'in altına inince kesilir: en kısa süre ile en büyük Bi'de yaklaşık 165 terim. Birim testleri aynı sıcaklıkları seriyi hiç kullanmayan bir sonlu hacim çözümüyle ve enerji dengesiyle (ortalama sıcaklığın azalışı, yüzeyden çıkan ısıdır) yeniden bulur.

| Büyüklük | Değer |
| --- | --- |
| k | bakır 400, çelik 15, patates 0,5 W/(m·K) (sabit) |
| ρ·c | 3,6 MJ/(m³·K), üçünde de (sabit) |
| Geçen süre | 0-2 τ, adım 0,05 |
| Ortam ve h | durgun hava 10, üflenen hava 50, akan su 1000 W/(m²·K) |
| Çap | 1-10 cm, adım 0,5 |

Biot sayısı karakteristik uzunlukla yazılır: Bi = h·L_c/k, L_c = V/A = D/6. Serideki hR/k bunun üç katıdır.

**Süre neden τ'nun katı.** Aynı kaydırıcı durgun havadaki 200 dakikaya da akan sudaki 12 saniyeye de yeter. Saatin kendisi çizimde ve özette dakika (hava) ya da saniye (su) yazar. Tablodaki yarıya inme süresi ise her ortamda dakikadır: ortam değişince satırın üç sayısı doğrudan karşılaştırılır.

**Aralıkların gerekçesi.** Çapın adımı 0,5 cm'dir: ilk görev (patateste Bi < 0,1) açılıştan ve gösteri sonundan dört kaydırıcı değeriyle tamamlanır, 1 cm'lik adımda iki değer kalırdı. 3 cm'lik patates durgun havada tam sınırdadır (Bi = 0,1) ve yığık sayılmaz.

## Çizim

- Renk sıcaklıktır: 20 °C'de mavi, 80 °C'de turuncu. Lejanttaki şeridin uçları tuvaldekilerle aynıdır; birim testi eşler.
- Halka eş sıcaklık çizgisidir: merkezden dışarı her 10 °C'lik düşüşte bir halka. Bi < 0,1 olan hiçbir durumda halka çıkmaz: Bi = 0,1 iken içerideki fark en çok 7,4 °C'dir.
- Kürenin dış kenarına çizgi çekilmez; halka sanılırdı.
- Çizim boyu çapla değişmez, gerçek çap yazıyla verilir. Küre 390 px'te yaklaşık 94 px, 1280 px'te 250 px genişliktedir.
- Ortam bandı: suda mavi zemin ve akış çizgileri, üflenen havada yalnızca akış çizgileri, durgun havada boş.

Kapı kilitliyken küreler başlangıçtaki hâlleriyle, 80 °C'de ve halkasız çizilir. Tabloda yalnızca verilen k değerleri yazar.

## Bilinen sınırlar

- Akan suda patatesin halkaları kabuğun ilk birkaç milimetresindedir. Çizginin kalınlığı komşu halkaya uzaklığın yarısını aşmaz; yine de 320 px'te, çok kısa sürede ve büyük çapta halkalar tek bir açık kenar gibi görünür. Sayıyı tuvalin adı ve ekran okuyucu özeti söyler.
- h sabittir: gerçekte suya daldırılan sıcak cismin yüzeyinde su kaynayabilir, doğal taşınımda h sıcaklık farkıyla azalır.
- Üç kürenin ρ·c değeri eşit alınır; tipik değerler bakırda 3,44, çelikte 3,77, patateste 3,84 MJ/(m³·K)'dir.
- Yalnızca küre çözülür. Levha ve silindirin serisi başkadır; Bi = h·L_c/k tanımı aynıdır.
