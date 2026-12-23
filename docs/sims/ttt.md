# Simülasyon notu: `ttt` (TTT diyagramı ve martenzit)

TTT Diyagramı ve Martenzit sayfasının simülasyonu (2026-12-23): ötektoid çeliğin sabit sıcaklık dönüşüm diyagramı, parçanın yolu ve şematik mikroyapı.

**Neden yeni simülasyon.** `ironcarbon` yalnızca dengeyi anlatır; süre, başlama eğrisi, martenzit ve beynit var olan simülasyonların hiçbirinde yoktur.

**Karar.** Fizik `src/lib/physics/ttt.ts`, tanım `src/lib/sim/ttt.sim.ts`, görünüm `src/components/sims/ttt/`. Kontroller: banyo sıcaklığı (20-720 °C, adım 5), banyoda geçen süre (1, 10, 100, 1000 s; seçenek) ve "sonra 20 °C'lik suya at". Süre seçenekli kontroldür: eksen logaritmiktir, eşit adımlar on kat demektir; koşullar ve metin sayısal `time` büyüklüğünü kullanır.

**Model.**

- Başlama süresi (%1 dönüşüm): t_b = [177/(727 − T)]^m · exp{B·[1/(T + 273) − 1/823]} s, B = m·823²/177; 550 °C ve üstünde m = 5 (perlit), altında m = 4 (beynit). İlk çarpan itici gücün azlığını, ikincisi yayılmanın yavaşlığını taşır; B, en kısa süreyi 550 °C'ye ve 1 s'ye koyar. Eğri TEMSİLİDİR: sabitler ders kitaplarındaki ötektoid çelik diyagramına benzesin diye seçildi (700 °C'de 336 s, 650'de 5,2 s, 600'de 1,4 s, 400'de 5,4 s, 300'de 99 s, 250'de 815 s) ve hakem onayı bekler.
- Dönüşen pay: X = 1 − 0,99^((t/t_b)³). Bitiş eğrisi %99'dur ve her sıcaklıkta 7,7 kat sonradır.
- Martenzit: M_s = 220 °C'nin altında, kalan östenitin 1 − e^(−0,011·(220 − T_son)) katı (Koistinen-Marburger). Süre yoktur. 150 °C'de %53,7, 20 °C'de %88,9.
- M_s'nin altında bekletirken beynit sıfır sayılır. Eğrinin M_s altına uzatılması 215 °C'de 1000 s sonunda on binde birden az verirdi.

**Sabit sıcaklık ile sürekli soğuma.** Eğri sabit sıcaklıkta bekletme içindir. Banyoya ve suya iniş bu yüzden bir anda sayılır ve çizimde ayrı bir işaretle (kesikli ok) gösterilir: süre yalnızca banyoda işler. Yol suya inerken yüzün içinden geçebilir, dönüşüm olmaz. Sayfa sürekli soğumada dönüşümün daha geç ve daha soğukta başladığını söyler; birim testi bunu toplama kuralıyla (dt/t_b toplamı 1) dört soğuma hızında doğrular ve eğriye değmeyen sabit hızlı soğumada dönüşümün hiç başlamadığını gösterir. Kritik soğuma hızı yazılmaz.

**Çizim.**

- Süre ekseni 0,06 s ile 10⁴ s arasında logaritmik, sıcaklık ekseni 0-760 °C doğrusaldır; ölçek duruma bağlı değildir. Banyoya iniş 0,1 s'de çizilir, logaritmik eksende sıfır yoktur.
- Başlama eğrisinin sağı M_s'ye dek dolar: sola bakan bir yüz, ucu burun. Göz süstür. Bitiş eğrisinin sağında dolgu koyulaşır.
- Yol iki biçimdedir. Kalın bant dönüşümün olabildiği yerdir (banyoda bekleme ve M_s'nin altı); enindeki şeritler o andaki paylardır, yatayda perlit altta durur. Kesikli ok ani iniştir.
- Mikroyapı Demir-Karbon'un altıgen taneleridir (`ironcarbon/geometry.ts`). Perlit ve beynit tane sınırında başlar: tanenin dışını dönüşen pay kadar kaplar. İçte kalan östenit martenzit iğnelerine döner, iğnelerin arası artık östenittir. Görünen alan oranları modelin paylarıdır (birim testi nokta sayarak %2 içinde denetler). Perlitin çizgisi sürekli, beynitinki kesiktir.
- Yazılar ilk boş yere konur; 320 px'te "burun" bir piksel küçülebilir, "M_s: martenzit başlar" "M_s"ye kısalabilir. Geniş harf aralığında sığmayan bölge adı yazılmaz.
- Kilitliyken eğriler, M_s çizgisi, yol, tanelerin yapısı ve paylar çizilmez.

**Telefonda ana etki.** 390 px'te 10 saniyelik yolun ucu 700 °C'de yüzden 82 piksel uzakta durur, 600 °C'de 46 piksel içindedir (320 px'te 62 ve 35); aynı anda tanelerin %97,7'si östenitten perlite döner.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) östenit, mavi (`--c-static`) perlit, beynit ve eğriler, pembe (`--c-mark`) martenzit ve M_s, beyaz (`--text`) parçanın yeri ve ani inişler. Perlit ile beynit renkle değil çizgiyle ayrılır.

**Bilinen sınırlar.** Yalnızca %0,76 karbonlu yalın çelik; önce ayrılan ferrit ve sementit, alaşım elementleri, parçanın içindeki sıcaklık farkı, sürekli soğuma (CCT), menevişleme ve sertlik modelde yoktur. Burun dolayında perlit ile beynitin birlikte oluşması çizilmez: ürün 550 °C'de birden değişir.
