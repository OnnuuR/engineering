# Simülasyon notu: `fin` (kanatçık)

Kanatçıklar sayfasının simülasyonu (2026-12-23): sıcak duvardan uzanan metal şerit, uca doğru sönen sıcaklığı ve havaya attığı ısı. Şerit eşit parçalara kesilip hepsi duvara takılabilir.

**Neden yeni simülasyon.** Isıl direnç duvarında ısı bir yandan girer, öbür yandan çıkar; akı yol boyunca aynıdır. Kanatçıkta ısı yolda yan yüzeylerden kaçar, akı ve sıcaklık boy boyunca değişir. Bu, var olan simülasyonların hiçbirinde yoktur.

**Karar.** Fizik `src/lib/physics/fin.ts`, tanım `src/lib/sim/fin.sim.ts`, görünüm `src/components/sims/fin/`.

| Kontrol | Aralık |
| --- | --- |
| Parça sayısı n | 1-4 |
| Toplam boy | 4-20 cm, adım 1 |
| Malzeme (k) | bakır 400, alüminyum 200, paslanmaz çelik 15 W/(m·K) |
| Isı taşınım katsayısı h ("Gelişmiş") | 10-100 W/(m²·K), adım 10 |

Sabitler: kalınlık 1 mm, genişlik 10 cm, kök 80 °C, hava 20 °C. Kesmek toplam boyu, metali ve yüzeyi değiştirmez; yalnızca metalin köke uzaklığını değiştirir. Kapının cevabı (artar) bütün ızgarada doğrudur: ikiye kesmek ısıyı 1,02-2,00 katına çıkarır. Tek kanatçığı iki kat uzatmak en çok 1,86 katına çıkarır; dört parçada bu 1,99'a kadar varır.

**L bir parçanın boyudur.** Formüldeki, tablodaki ve verimdeki L aynı büyüklüktür. "Toplam boy" kontrolünün harfi yoktur; görevler onu sözle anar.

**Model varsayımları.** Sürekli rejim, tek boyutlu iletim, sabit k ve h, ucu yalıtılmış sayılan ince dikdörtgen kanatçık: ℓ = √(kt/(2h)), Q = n·w·60 °C·√(2hkt)·tanh(L/ℓ). Işınım h'nin içindedir. Ucun dar yüzünü saymamanın hatası bütün ızgarada %5'in altındadır (en çok %4,75, 1 cm'lik parçada); kalınlık boyunca Biot sayısı 0,004'ü geçmez. Birim testi aynı sonuçları dilim dilim ısı dengesiyle ve yüzeyden çıkan ısının toplamıyla yeniden bulur. Model aralığın her yerinde geçerlidir, uyarı yoktur.

**"Sönme boyu" adı.** Ders kitapları çoğunlukla 1/ℓ'yi m harfiyle yazar. Sayfa ℓ'yi kullanır, çünkü santimetreyle ölçülür ve boyun yanına cetvel olarak konabilir. Ad hakem notundadır; Euler sayfasındaki "etkin boy" (KL) ile karışmasın diye o ad kullanılmaz.

**Çizim.**

- Şerit kökte pembe, 20 °C'de koyudur; renk geçişinin durakları modelin sıcaklığıdır. Şeridin kalınlığı ölçekli değildir (lejantta yazar).
- Ok, yüzeyden havaya çıkar. Boyu oradaki sıcaklık farkıyla, kalınlığı h ile orantılıdır: ikisinin çarpımı atılan ısıdır. Yaklaşık her santimetrede bir ok vardır.
- Beyaz cetvel ℓ, soluk uzantısı ikinci ℓ kadardır; 20 cm'yi aşan parçası çizilmez.
- Alttaki çubuk Q'dur, çerçevesi her yeri 80 °C olan kanatçığın atacağı ısıdır; doluluk oranı verimdir.
- Kesik çizgi, şeridin tek parçayken uzandığı yerdir.
- Bütün ölçekler sabittir: boy 20 cm, ok 60 °C ve h = 100, çubuk 240 W.
- Kilitliyken yalnızca duvar, renksiz kanatçık ve boyu çizilir.

**Kesme canlandırması.** Parça sayısı tam sayıdır, gösteri onu 1'den 2'ye bir anda çevirir. Görünüm bölümleri 1,4 s içinde yeni yerlerine kaydırır (`motion.ts`): kayan parça duvara varana dek soğuktur, sonra ısınır ve çubuk uzar. Bu bir zaman hesabı değil, iki sürekli rejim arasında geçiştir. Yazılan değerler baştan son durumundur. Hareket azaltılmışken geçiş oynamaz; başka bir kontrol değişince de oynamaz.

**Telefonda ana etki.** 390 px'te kesilen yarı 74 px yol alır, ucundaki ok 2,8 katına uzar. Çubuk 34 px'ten 57 px'e, 1,65 katına çıkar.

**Renklerin anlamı.** Pembe (`--c-mark`) sıcaklık, turuncu (`--c-dynamic`) havaya atılan ısı: Isıl Direnç Devreleri sayfasındakiyle aynı. Beyaz (`--text`) sönme boyu cetveli ve çubuğun çerçevesi.

**Bilinen sınırlar.** Boy ölçeği 20 cm için sabit olduğundan geniş ekranın sağ yarısı açılışta boştur. h = 10'da oklar bir pikselden incedir. Kök sıcaklığı sabittir: ürettiği ısı sabit olan bir kaynakta kanatçığın duvarı, fanın kökü soğutması yalnızca "Nerede bozulur?" bölümünde ve işlemci soğutucusu kartında anlatılır. Sık dizilen kanatçıkların arasında h'nin düşmesi, temas direnci ve kesiti değişen kanatçık modelde yoktur.
