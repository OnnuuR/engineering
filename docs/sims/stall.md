# Simülasyon notu: `stall` (iplikli kanatta perdövites)

Perdövites ve Kritik Hücum Açısı sayfasının simülasyonu (2026-12-23): üst yüzüne on yün iplik yapıştırılmış simetrik kanat, taşıma oku, ağırlık çizgisi ve taşıma katsayısı eğrisi.

**Neden yeni simülasyon.** `airfoil` sürtünmesiz akıştır: ayrılmayı bilmez, aralığı bu yüzden 10°'de biter. `boundarylayer` ayrılmayı düz levhada hesaplar, taşımayı bilmez. `airfoil`dan yalnızca simetrik kanadın dış çizgisi alınır.

**Görüntü.** İplik, akış yapışıkken yüzeye yatar, kopunca kalkar ve çırpınır. Açı büyüdükçe kalkış firar kenarından buruna yürür: 12°'de 1, 15°'de 3, 16°'da 5, 18°'de 8, 20°'de 9 iplik ayaktadır. Tek bir taşıma oku 1000 N/m'lik ağırlık çizgisine yetişir ya da yetişmez. Eğride nokta, kritik açının çizgisinin solunda ya da sağındadır.

**Karar.** Fizik `src/lib/physics/stall.ts`, tanım `src/lib/sim/stall.sim.ts`, görünüm `src/components/sims/stall/`. Kontroller: hücum açısı α (0-20°, adım 1) ve serbest akım hızı V (30-50 m/s, adım 1). Açılış 18° ve 38 m/s'dir; gösteri 12°'ye iner, yedi iplik yatar ve taşıma 921'den 1076 N/m'ye çıkar. Gösteri 14°'de bitmez: gerçek kanatta akış geri yapışmakta gecikebilir (histerezis), 12° pay bırakır.

**Model.** Veter 1 m, hava 1,2 kg/m³, ağırlık 1000 N/m; akış iki boyutlu ve durağan.

- Taşıma katsayısı Kirchhoff bağıntısıdır: c_l = 2πα·[(1 + √(x_a/c))/2]². Birim testi iki ucunu bilinen sonuçlarla karşılaştırır: yapışık akışta ince kanat (2πα), burunda kopan akışta Kirchhoff-Rayleigh levhası (πα/2).
- Ayrılma noktası Beddoes-Leishman modelinin üstel biçimidir: α ≤ 15° için x_a/c = 1 − 0,3·e^((α − 15)/3), sonrası için 0,04 + 0,66·e^((15 − α)/2,3). Katsayılar temsilîdir.
- x_a yalnızca açıya bağlıdır. Hızdan bağımsızlığı varsayımdır, sonuç değil; sayfa bunu çekirdekte ve varsayımlarda söyler.
- Perdövites hızı, ağırlığı taşıyan en küçük hızdır: kritik açıda 34,7 m/s. Birim testi onu bütün açıları deneyerek ikinci bir yoldan bulur.

**Aralıkların gerekçesi.** Kritik açının iki yanı görünsün diye açı 20°'ye çıkar; 20°'nin ötesi levha gibi davranan bütünüyle kopmuş akıştır, model orada savunulamaz. Hız 30 m/s'den başlar: 34 m/s ve altında hiçbir açı ağırlığı taşımaz, 35 m/s'de yalnızca 14° ve 15° taşır.

**Ölçek.** Ok, hava oku ve eğri tek ve sabit ölçektedir; okun tam ölçeği 2100 N/m'dir (en büyük taşıma 2081 N/m). Kanat çeyrek veter noktası çevresinde döner, okun kuyruğu orada durur. Gösteride ayrılma noktası 390 px telefonda 150, 320 px'te 120 pikselden çok kaçar. Taşımadaki %17'lik artış telefonda yaklaşık 12 pikseldir; ölçek bunun için büyütülmez, sonucu ağırlık çizgisi okutur.

**Renklerin anlamı.** Yeşil (`--c-elevation`) yatan iplik, sarı (`--warn`) kalkan iplik, ayrılma noktası, kopuk bölge ve kritik açının ötesi; pembe (`--c-mark`) taşıma (Kanat sayfasındaki ok gibi), turuncu (`--c-dynamic`) hava hızı. Renkten bağımsız işaretler: ipliğin yatık ya da ayakta oluşu, okun ağırlık çizgisini geçip geçmediği.

**Hareket.** Yalnızca iplikler kıpırdar; biçimleri zamanın ve ipliğin sırasının belirlenimli bir işlevidir. "İplikleri durdur" düğmesi, hareket azaltma tercihi ve kilit kareyi durdurur.

**Kilit.** Kapı kapalıyken açılıştaki kanat ve iplikler çizilir (sorunun verisi budur); taşıma oku, eğri, nokta ve kritik açı çizilmez, okumalar "—" yazar.

**Bilinen sınırlar.** Çırpınma ve kopuk bölgenin biçimi şemadır. Ok her açıda çeyrek veterde durur; kopmuş akışta kuvvetin yeri geriye kayar, model bunu hesaplamaz. Sürükleme, dinamik perdövites, histerezis, burunda birden başlayan ayrılma ve Reynolds sayısının etkisi yoktur. Kanadın kalınlığı taşımaya katılmaz: 4°'de c_l 0,44'tür, `airfoil`un simetrik kanadı 0,48 verir.
