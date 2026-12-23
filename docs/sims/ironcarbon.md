# Simülasyon notu: `ironcarbon` (demir-karbon diyagramı ve kaldıraç kuralı)

Demir-Karbon Diyagramı ve Kaldıraç Kuralı sayfasının simülasyonu (2026-12-23): diyagramın çelik bölgesi, tahterevalli olarak büyütülmüş bağ çizgisi ve şematik mikroyapı.

**Neden yeni simülasyon.** Bileşim, faz bölgesi ve faz payı var olan simülasyonların hiçbirinde yoktur.

**Karar.** Fizik `src/lib/physics/ironcarbon.ts`, tanım `src/lib/sim/ironcarbon.sim.ts`, görünüm `src/components/sims/ironcarbon/`. Kontroller: sıcaklık (400-1000 °C, adım 2) ve karbon yüzdesi (%0-%2,14, adım 0,02). Sıcaklığın adımı 727 °C'ye uğramaz: orada üç faz birlikte bulunur ve paylar belirsizdir. Hazır ayarlardaki "hemen üstü" 728 °C, "hemen altı" 726 °C'dir.

**Model.** Dönüşüm noktaları ders kitaplarında yaygın değerlerdir (912 °C; 727 °C'de %0,022 ve %0,76; 1147 °C'de %2,14; sementit %6,70) ve hakem onayı bekler. Sınırlar bu noktalar arasında doğru parçasıdır; ferrit sınırı 727 °C'den 20 °C'ye doğrusal iner. Yalnızca denge anlatılır.

**Perlitin payı.** 727 °C'nin kendi uçlarıyla (0,022; 0,76; 6,70) hesaplanır ve altında değişmez. 728 °C'deki östenit payından farkı 1 °C'lik sınır eğiminden gelir (%0,40 karbonda %51,5 ve %51,2). Soğurken ferritten ayrılan üçüncül sementit perlitin payından düşülmez; %0,022'den az karbonda perlit yoktur.

**İki kaldıraç.** 727 °C'nin altında tahterevalli fazları gösterir (ferrit ve sementit); perlit bir faz olmadığı için onda durmaz, payı mikroyapıda ve tabloda yazar. Perlitin payı kaldıraçla 727 °C'nin hemen üstünde okunur: östenitin payıdır. Tahterevallideki ferrit ve sementit payları perlitin içindekini de sayar (%0,40 karbonda ferrit: 0,943 = 0,488 + 0,512 × 0,889). Mikroyapının altında yalnızca perlitten önce ayrılan faz yazar; aynı ad iki değer taşımasın diye adı "ilk ferrit" ya da "ilk sementit"tir, farkı açıklama listesi söyler.

**Çizim.**

- Diyagram %2,14'te biter, sementitin ucu %6,70'tir: bağ çizgisi sağ kenarda okla sürer; okun anlamı açıklama listesinde ve ekran okuyucu metninde yazar. Kolların oranı bu yüzden altta, boyu sabit bir tahterevallide gösterilir; uçlar ve dayanak aynı orandadır.
- Her kol, payını verdiği fazın rengindedir (soldaki fazınki sağ kol). Kutuların yüksekliği payla orantılıdır (%100 = 36 piksel).
- Mikroyapı eş altıgen tanelerdir. Çekirdeğin yarıçapı payın kareköküyle değişir ve kutu döşemenin tam bir tekrarıdır: görünen alan oranı modelin payıdır. Ağırlık payı alan payı sayılır (fazların yoğunlukları yakındır). Perlitteki sementit çizgilerinin kalınlığı aralığın %11,1'idir. Doğrultular sabittir, rastgelelik yoktur.
- Ferritin bölgesi gerçek genişliğiyle çizilir (telefonda en çok 3 piksel). İçinde bulunulan bölgenin adı diyagramın üstünde yazar, içinde yazmaz.
- Telefonda mikroyapının altındaki iki pay aynı satırdadır. 320 px'te geniş harf aralığıyla sığmazlarsa ikisi de bir piksel küçülür.
- Kilitliyken nokta, kollar, mikroyapının payları ve değerler çizilmez.

**Telefonda ana etki.** 390 px'te gösteri noktayı yaklaşık 70 piksel indirir; mikroyapı bütünüyle östenitten yarı ferrit, yarı çizgili perlite döner.

**Renklerin anlamı.** Mavi (`--c-static`) ferrit, turuncu (`--c-dynamic`) östenit, beyaz (`--text`) sementit; perlit mavi üstünde beyaz çizgidir.

**Bilinen sınırlar.** Delta ferrit ve sıvı bölgesi, dökme demir, grafit, alaşım elementleri, soğuma hızı, martenzit ve beynit modelde yoktur. "%0,40 C" yazımındaki C ortak birim listesinde değildir: boşluk elle U+202F yazılır, sayfanın derleme testi denetler.
