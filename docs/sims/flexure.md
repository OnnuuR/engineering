# Simülasyon notu: `flexure` (eğilme gerilmesi ve tarafsız eksen)

Eğilme Gerilmesi ve Tarafsız Eksen sayfasının simülasyonu (2026-12-23): eğilen kirişin yandan görünüşü, altında kesiti ve gerilme kelebeği.

**Neden yeni simülasyon.** Kesitin biçimi, ağırlık merkezi ve kesit içinde değişen gerilme var olan simülasyonların hiçbirinde yoktur. `mohr` tek bir noktanın gerilmesini, `buckling` kolonun kritik yükünü çizer.

**Karar.** Fizik `src/lib/physics/flexure.ts`, tanım `src/lib/sim/flexure.sim.ts`, görünüm `src/components/sims/flexure/`. Kesit üstte 100 × 20 mm levha ve altında ortalanmış gövdedir; ikisi tek parçadır.

| Kontrol | Aralık |
| --- | --- |
| Gövdenin yüksekliği h | 0-100 mm, adım 1 |
| Gövdenin kalınlığı t | 10-100 mm, adım 10 |
| Eğilme momenti M | 0-1000 N·m, adım 50 |

Kalınlığın simgesi t, koddaki kimliği `b`'dir: sayfadaki W = bH²/6 formülünde b dikdörtgenin genişliğidir.

Yüksekliğin adımı 1 mm'dir: gösteri gövdeyi 0'dan 10 mm'ye büyütür ve `normalize` ara değeri adıma oturtur, 5 mm'lik adımda kanat iki sıçrayışta uzardı.

**Model.** Ağırlık merkezi alan ağırlıklı ortalama, I paralel eksen teoremiyle; σ = M·y/I. Alt yüzü çeken moment artıdır; çekme artı, basma eksidir (Mohr sayfasıyla aynı). Tablo ve metin büyüklüğü yazar, yönü adı söyler. t = 100 iken kesit dikdörtgendir, h = 0 iken yalnız levha. Alt yüz hiçbir durumda üst yüzden daha yakın değildir. Bütün ızgarada en büyük gerilme 217,5 MPa'dır (t = 10, h = 11): 250 MPa'lık çelik akmaz, uyarı ve geçerlilik bildirimi yoktur. Birim testi gerilmenin toplamını (0) ve momentini (M) şeritlerle, I'yı üst kenara göre alıp taşıyarak ikinci yoldan bulur.

**Çizim.**

- Kesit ile kelebeğin düşey ölçeği aynıdır, kesit gerçek biçimindedir; tarafsız eksen ikisini boydan geçen tek beyaz çizgidir. Kılavuz çizgileri 20 mm ve 50 MPa aralıklıdır. Bütün ölçekler tuvalden gelir, durumdan bağımsızdır.
- Kelebek: üst kanat sola (basma), alt kanat sağa (çekme). Bel ağırlık merkezindedir, eğik kenar tek doğrudur.
- Beyaz işaret ve kesikli çizgi: aynı momentle yalnız levhanın alt yüzündeki gerilme. Kanat işareti aşıyorsa gövde gerilmeyi büyütmüştür (gösteri sonu), gerisinde kalıyorsa küçültmüştür.
- Yandan görünüş 340 mm'lik bir parçadır; eğriliği 30 kat büyütülür (yalnız levhada, 1000 N·m'de R = 13,3 m). Dik çizgiler düz kalır; mavi yüz kısalır, turuncu yüz uzar.
- Kesitin rengi o derinlikteki gerilmeyle koyulaşır.
- Kilitliyken kanatlar, c, işaret ve değerler çizilmez, kesit boyanmaz.

**Telefonda ana etki.** 390 px'te gösteri turuncu kanadı 90'dan 130 piksele uzatır (40 piksel, 1,45 katı); 320 px'te 70'ten 101 piksele. Çizim 390 px'te 304 piksel yüksektir: üç kaydırıcıyla aynı ekrana sığar.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) çekme, mavi (`--c-static`) basma, beyaz (`--text`) tarafsız eksen ve levhanın işareti, yeşil (`--c-elevation`) c, pembe (`--c-mark`) moment. Kırmızı sitede uyarıdır, kullanılmaz.

**Bilinen sınırlar.**

- Kesme gerilmesi, akma, eğik eğilme, baştan eğri parça ve iki malzemeli kesit modelde yoktur; Derinleş'te anılır.
- Ölçek en yüksek kesite (120 mm) göredir: gösteri sonunda geniş ekranda kiriş ile kesitin arası ve kesitin altı boş kalır. Boşluk için ölçek değiştirilmez.
- "yalnız levha" yazısı yalnızca sığdığı yerde çizilir; telefonda işareti açıklama listesi anlatır. 320 px'te geniş harf aralığında "tarafsız eksen" yerine "eksen" yazar.
- Gövde yokken (h = 0) kalınlık kaydırıcısı hiçbir şeyi değiştirmez.
- mm⁴ ortak birim listesinde yoktur; sayıyla bağı, başındaki "mm" tanındığı için yine kurulur.
