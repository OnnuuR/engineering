# Simülasyon notu: `npsh` (emme hattı ve kavitasyon)

Kavitasyon ve NPSH sayfasının simülasyonu (2026-12-23): üstte açık bir depo, emme borusu ve pompa; altında, aynı yatay eksende, suyun yolu boyunca mutlak basınç yükü ve suyla birlikte ısınıp yükselen buhar basıncı düzeyi.

**Neden yeni simülasyon.** `siphon` tepede buhar basıncı sınırını gösterir, ama su orada hep 20 °C'dir ve pompa yoktur. Sıcaklıkla değişen buhar basıncı, yük kaybı, pompanın istediği NPSH ve kabarcıkların doğduğu yer ile çöktüğü yer hiçbir simülasyonda yoktu.

**Karar.** Fizik `src/lib/physics/npsh.ts`, tanım `src/lib/sim/npsh.sim.ts`, görünüm `src/components/sims/npsh/`. İki kontrol de birincildir: suyun sıcaklığı (10-95 °C, adım 1) ve pompanın su yüzeyine göre yüksekliği (−4 ile 8 m, adım 0,5). Emme borusunun yük kaybı 1 m, gerekli NPSH 3 m'dir ve sabittir; ikisi de tabloda, kaydırıcının ipucunda ve formül notlarında yazar. "Gelişmiş" bölümü yoktur. Sıcaklığın adımı 1 °C'dir, çünkü gösterinin ara kareleri de kaydırıcının adımına oturur; iri adımda düzey sıçrardı.

**Model.** NPSH_a = (p_atm − p_v)/(ρg) − z − h_L; p_atm = 101 325 Pa, ρ = 1000 kg/m³, bütün basınçlar mutlak. Buhar basıncı IAPWS-IF97'nin doyma denklemidir (4. bölge); birim testi yayımlanan üç denetim değerini ve depodaki buhar tablosunu (fark %0,003'ün altında) sınar, sayfanın derleme testi aynı sayıları ayrı bir doyma denklemiyle bulur. Girişteki yük toplam yüktür: hız yükü içindedir ve sadeleşir.

Üç bölge vardır ve karar tablonun yazdığı iki ondalıkla verilir; yoksa 80 °C'de z = 1,5 m durumu (2,995 m) tabloda "3,00 m" yazarken kavitasyon sayılırdı.

| Bölge | Koşul | Çizim |
| --- | --- | --- |
| Kavitasyon yok | NPSH_a ≥ 3,00 m | vadinin dibi düzeyin üstünde |
| Çark gözünde kavitasyon | 0 ≤ NPSH_a < 3,00 m | kabarcıklar vadide, çökme yamaçta |
| Su pompaya varmadan kaynıyor | NPSH_a < 0 | çizgi girişte biter, pompa boş; NPSH_a ve pay "—" |

**Çizim.**

- Ölçek sabit, sıfır fizikseldir (mutlak vakum): 390 px'te 16,5 px/m. Gösteride (20 °C'den 90 °C'ye) düzey 390 px'te 114, 320 px'te 93 piksel yükselir.
- Uçuk mavi (`--c-static-pale`) mutlak basınç yükü, kırmızı (`--bad`) buhar basıncı düzeyi; Sifon'daki buhar basıncı sınırı da kırmızıdır. Beyaz (`--text`) ayraç NPSH_a, turuncu (`--c-dynamic`) ayraç NPSH_r: çark gözündeki düşüş hızlanmanın bedelidir. Yeşil (`--c-elevation`) z, sarı (`--warn`) çökmenin yeridir.
- İki ayraç aynı yerden, girişteki yükten aşağı sarkar: beyaz olan düzeye, turuncu olan vadinin dibine iner. Hangisi kısaysa sonuç odur.
- Düz çizgi hiçbir durumda düzeyin altına inmez; kaynayan suyun basıncı buhar basıncında kalır. Altına yalnızca kesik çizgi iner: su kaynamasaydı basıncın ineceği yer. Soğuk suda bu, sıfırın da altıdır (20 °C, 8 m: −1,67 m); çizgi oraya çizilir, eksi bir basınç hiçbir yerde yazılmaz.
- Pompadaki çökme işareti, alttaki çizgide kabarcıkların çöktüğü yerin tam üstündedir; yamacın yatay ölçeği bu yer çarkın içinde kalacak biçimde seçildi.
- Sahne durağandır; hareket düğmesi yoktur. Kilitliyken düzey, ayraçlar, kabarcıklar ve durum çizilmez.

**Yazılar.** NPSH_a, NPSH_r, "çöker" ve düzeylerin adları, çizginin, düzeylerin ve ayraçların üstüne gelmeyen en yakın boş yere konur (`labels.ts`). Sığmayan ad kısalır ("emme borusu", "boru") ya da düşer; iki NPSH değeri ve durum her durumda yazılır.

**Bilinen sınırlar.**

- Debi tektir. Gerçekte yük kaybı da gerekli NPSH de debiyle değişir; su boruda kaynarken akış da değişirdi.
- Vadinin derinliği gerekli NPSH alınır. Gerekli NPSH ise basılan yükün %3 düştüğü yerdir: ilk kabarcıklar daha önce başlar. Sayfa bunu çalışma koşulunun notunda, varsayımlarda ve "Nerede bozulur?" bölümünde söyler.
- Vadinin genişliği, yamacın biçimi, kabarcıkların sayısı ve boyu temsilîdir.
- Sabit yoğunluk emme sınırını en çok 0,17 m küçük gösterir (75 °C dolayında). Çözünmüş gaz yoktur.
