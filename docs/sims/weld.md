# Kaynak simülasyonu (`weld`)

Isıdan Etkilenen Bölge (ITAB) sayfasının simülasyonu: üstte ilerleyen arkın sıcak kuyruğu ve bıraktığı iz, altta soğumuş kesit ve soğuma süresinin renk ölçeği.

## Neden yeni simülasyon

İlerleyen bir ısı kaynağı, onun arkasında soğuyan bölge ve kesitte kalan iz hiçbir simülasyonda yoktur. `ironcarbon` yalnızca dengeyi anlatır, süreyi bilmez; `casting` katılaşan bir parçayı, `lumped` bütünüyle aynı sıcaklıkta soğuyan bir cismi çözer.

## Görüntü: kuyruklu yıldız ve izi

Kuyruk kısaysa bıraktığı iz serttir. Üstten bakışta 800 ile 500 °C arasındaki parça tek renkle (turuncu) parlar; boyu soğuma süresi × kaynak hızıdır. Kuyruğun arkasından çıkan iz, kesitteki ITAB ve alttaki renk ölçeğinde işaretin yeri aynı rengi taşır. Gösteri levhayı 10 mm'den 30 mm'ye kalınlaştırır: 390 px telefonda turuncu parça 68 pikselden 19 piksele iner, işaret 136 piksel sola kayar.

## Model

- Levhanın üst yüzünde sabit hızla ilerleyen nokta ısı kaynağı (Rosenthal çözümü). Üst ve alt yüz yalıtılmıştır: `ΔT = q/(2πk)·Σ e^(−v(x + r_n)/(2a))/r_n`, `r_n² = x² + y² + (z − 2nt)²`; `x` arkın önünde artıdır. Toplam, eklenen eş toplamın 10⁻¹⁰'unun altına inince durur.
- Çelik temsilîdir: k = 41 W/(m·K), ρc = 4,5 MJ/(m³·K). Sitenin öbür sayfaları gibi ısı iletim katsayısı k ile yazılır; kaynak kitapları λ yazar. Kaynak hızı 5 mm/s, sabittir.
- Soğuma süresi (t₈/₅) dikişin ekseninde ölçülür. ITAB'ın 1000 °C'yi geçen bölümünde fark %12'yi aşmaz; tepesi 800 °C'yi ancak geçen dış kenarda %40'a varır.
- Dikişin sınırı 1500 °C, ITAB'ın dış sınırı 727 °C'dir (`physics/ironcarbon.ts` içindeki ötektoid). Genişlikler üst yüzde okunur; kesitteki sınırlar her derinlikte ayrı hesaplanır.
- İkinci yol: 30 mm'de süre kalın levha bağıntısından en çok %0,6 ayrılır; 10 mm'de ince levha bağıntısı 20 °C'de, 1 kJ/mm iken %1,3, 0,6 kJ/mm iken %20 fazla verir. İki bağıntının eşitlendiği kalınlık 1 kJ/mm ve 20 °C'de 19 mm'dir.

## Aralıklar

Levhanın kalınlığı 10-30 mm (adım 2), ısı girdisi 0,6-1,2 kJ/mm (adım 0,1), ön ısıtma sıcaklığı 20-150 °C (adım 10; 20 ön ısıtma yok). 1078 ayarda soğuma süresi 1,9-36 s, ITAB 2,2-4,9 mm'dir. Her kontrolde ikisi aynı yönde değişir. Buna karşın "dar ITAB hep serttir" yanlıştır: 10 mm'de 0,6 kJ/mm (2,2 mm; 3,5 s), 30 mm'de 1 kJ/mm'den (2,8 mm; 3,1 s) hem dardır hem yavaş soğur; ikinci görev bunu buldurur.

Dikiş hiçbir ayarda alt yüze varmaz; ITAB 10, 12 ve 14 mm'lik levhada ısı çoksa varır. Aralık bu yüzden 10 mm'den başlar ve uyarı ya da geçerlilik bildirimi yoktur.

## Ölçek ve renkler

- Üstten bakışın milimetresi en uzun kuyruğa göre seçilir (254 mm; 10 mm, 1,2 kJ/mm, 150 °C), kesitinki en kalın levhaya göre: 390 px telefonda 1,2 ve 6,7 px. İkisi de durumdan duruma değişmez; kesitin başlığı "büyütülmüş" der. İnce levhada kesitin altı boş kalır.
- Kor metal: krem 1500 °C'nin, sarı 800 °C'nin üstü; turuncu (`--c-dynamic`) 800-500 °C arası. Gri (`--c-loss`) dikiş.
- ITAB'ın rengi mavi (`--c-static`, yavaş soğumuş, yumuşak) ile pembe (`--c-mark`, çabuk soğumuş, sert) arasındadır. Ölçek sürenin logaritmasına göre bölünür (1,8-37 s): çelikte sertlik de süreyle böyle değişir. Renk bir sertlik değeri değildir; HV sayısı ve "güvenli süre" çizgisi bilerek yoktur, ikisi de çeliğe bağlıdır.
- Arkın parlak dairesi temsilîdir: nokta ısı kaynağı kendi yerinde sınırsız sıcaklık verir.

## Kilit

Kapı kilitliyken yalnızca iki levha ve ark çizilir. Kuyruk, iz, kesitteki sınırlar, renk ölçeği ve yazılar yoktur; tablo "—" yazar.

## Bilinen sınırlar

- Tek paso, geniş levha, yerleşik durum: çok paso, kısa punta, köşe birleşimi ve küçük parça modelde yoktur; sayfa anar.
- Levha hep aynı, sertleşebilen yapı çeliğidir; karbon eşdeğeri bir kontrol değildir.
- ITAB tek renkle çizilir; gerçekte sertlik dikişin kenarından dışa doğru değişir.
- "V" ve "A" ortak birim listesinde değildir; çözümlü örnekte satır sonunda sayıdan ayrılabilir. "kJ/mm", "J/mm" ve "mm/s" listedeki "kJ", "J" ve "mm" üzerinden bağlanır.
