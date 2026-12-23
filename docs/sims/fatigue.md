# Simülasyon notu: `fatigue` (yorulma ve S-N eğrisi)

Yorulma ve S-N Eğrisi sayfasının simülasyonu (2026-12-23): her gerilme genliğinin bir fitil olarak çizildiği S-N diyagramı ve altında aynı ömürleri doğrusal ölçekte gösteren şerit.

**Neden yeni simülasyon.** Çevrim sayısı, ömür ve logaritmik çevrim ekseni var olan simülasyonların hiçbirinde yoktur.

**Karar.** Fizik `src/lib/physics/fatigue.ts`, tanım `src/lib/sim/fatigue.sim.ts`, görünüm `src/components/sims/fatigue/`. Kontroller: gerilme genliği (çelikte 200-390, alüminyumda 95-220 MPa, adım 1) ve malzeme. Adım 5 MPa olsaydı gösteri 350'den 315 MPa'ya yalnızca yedi sıçramayla inerdi; 1 MPa'da fitil kesintisiz uzar.

**Model.** Tam değişken (ortalaması sıfır), sabit genlikli gerilme; cilalı numune. Eğik bölüm N = N₁·(σ₁/σ_a)^k üs yasasıdır. Üs seçilmez, eğrinin 10³ çevrimde 0,9·σ_ç'den geçmesinden çıkar.

| | σ_ç | σ_akma | Bilinen nokta | Üs |
| --- | --- | --- | --- | --- |
| Çelik | 600 MPa | 400 MPa | 300 MPa, 10⁶ çevrim (dayanma sınırı) | 11,75 |
| Alüminyum (6061-T6 benzeri) | 310 MPa | 276 MPa | 97 MPa, 5·10⁸ çevrim | 12,42 |

Değerler ders kitaplarında yaygın olanlardır ve hakem onayı bekler. Çelikte σ_a ≤ 300 MPa ise ömür sonsuzdur; tablo, çizim ve özet "bitmez" yazar. Alüminyumda sınır yoktur, tablo "yok" yazar.

**Aralıkların gerekçesi.** Kaydırıcı iki malzemede de akma dayanımının altında biter: sayfanın konusu akmanın altındaki kırılmadır ve model orada geçerlidir. Bu yüzden uyarı ve geçerlilik bildirimi yoktur. Aralıklar 200-220 MPa'da örtüşür: aynı genlikte çeliğin fitili bitmez, alüminyumunki biter. Malzeme değişince genlik yeni aralığa oturur; bu hiçbir genlikten görev tamamlamaz.

**Süre.** Mil 3000 d/dk döner ve her tur bir çevrimdir. Kapı süreyi dakikayla sorar (54, 60, 188 dk); çizim ve tablo dakika, saat ya da gün yazar. "bin çevrim" ve "gün" ortak birim listesinde değildir; içerikte satır sonunda sayıdan ayrılabilirler.

**Çizim.**

- Çevrim ekseni 10⁴-10⁹, genlik ekseni 0-420 MPa'dır; şerit 600 bin çevrimdir. Eksenler hiçbir durumla değişmez.
- Fitilin ucundaki kıvılcım kırılmadır. Sağ kenardan çıkan ok, fitilin çizimin dışında sürdüğünü söyler: diyagramda bitmeyen fitil, şeritte ayrıca 600 binden uzun ömür. İkisini satırın yazısı ayırır ("bitmez" ya da süre).
- İlk fitil (çelik, 350 MPa) malzeme değişince de yerinde kalır; başlangıç durumu tanımdaki `START` sabitidir ve sayfanın `sim.defaults` değeriyle aynı olduğunu derleme testi denetler.
- Öbür malzemenin eğrisi soluk ve kesiklidir: düzlüğün varlığı ile yokluğu tek karede görünür.
- S-N eğrisi çelikte akma dayanımında, alüminyumda eksenin başında (10⁴ çevrim) başlar; akmanın üstü çizilmez.
- İnce gri çizgiler öbür genliklerin fitilleridir (20 MPa arayla) ve kılavuz çizgisinin yerini tutar; uçları eğrinin üstündedir.
- Kilitliyken yalnızca eksenler ve ilk fitil çizilir; tablo "—" yazar.

**Telefonda ana etki.** 390 px'te gösteri fitilin ucunu logaritmik eksende yaklaşık 30, şeritte 180 pikselden çok sağa taşır; 320 px'te şeritteki fark 135 pikselden çoktur.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) şimdiki fitil, mavi (`--c-static`) ilk fitil, beyaz (`--text`) S-N eğrisi, gri öbür malzeme ve ince fitiller, kırmızı kesik çizgi (`--bad`) akma dayanımı.

**Bilinen sınırlar.** Ortalama gerilme (Goodman), çentik, yüzey pürüzü, paslanma, değişen genlik ve ömrün saçılması çizimde yoktur; sayfada yalnızca anılır. Düzlük 10⁹'a dek sürer; çok yüksek çevrimde kırılan çok dayanımlı çelikler modelin dışındadır. 5·10⁸ çevrimin ötesinde alüminyumun eğrisi aynı yasayla uzatılır.
