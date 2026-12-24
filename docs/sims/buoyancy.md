# Simülasyon notu: `buoyancy` (sandaldan suya indirilen cisim)

Kaldırma Kuvveti sayfasının simülasyonu (2026-12-24): su dolu bir kapta oyuncak bir sandal, sandaldaki cismi suya indiren bir vinç ve cismin iki yerde yerini aldığı suyu gösteren iki ölçü kabı. Akılda kalacak kare: aynı kaya, iki farklı su hacmi.

**Neden yeni simülasyon.** `hydrostatic` suyun kabın tabanına uyguladığı kuvveti gösterir; suyun içinde cisim yoktur. Batan hacim, yüzme, dibe çökme ve cisimle birlikte değişen su düzeyi hiçbir simülasyonda yoktu.

**Karar.** Fizik `src/lib/physics/buoyancy.ts`, tanım `src/lib/sim/buoyancy.sim.ts`, görünüm `src/components/sims/buoyancy/`. Üç kontrol birincildir: cismin sandaldan suya yolu (%0-100, adım 1), yoğunluğu (200-3000 kg/m³, adım 100) ve hacmi (1-4 L, adım 0,5). Suyun yoğunluğu (tatlı 1000, deniz 1025 kg/m³) "Gelişmiş" altındadır.

Cismin yeri "sandalda / suda" seçimi değil bir yoldur. Gösteri yalnızca sayısal bir parametreyi oynatabilir; iki değerli bir kaydırıcıda kaya sıçrardı. Yol iki şey daha kazandırır: cisim tamamen battıktan sonra daha derine indirilince kaldırma okunun değişmediği görülür, su da kaya sandaldan kalkınca 51 mm alçalıp suya girince 19 mm yükselir; "suya giren cisim suyu yükseltir" sezgisinin nerede doğru olduğu buradan okunur.

**Model.** F_k = ρ·g·V_b. V_b cismin yüzünden suyun altında kalan hacimdir: cisim sandaldayken sandalın fazladan batan kısmı, sudayken cismin kendi batan kısmı. Boş sandalın payı (1,5 kg) sabittir ve hiçbir farka girmez.

| Yolun payı | Cisim | Ağırlığı taşıyan |
| --- | --- | --- |
| %0 | sandalda | su (sandalın aracılığıyla) |
| %1-15 | sandalda, ip gerilir | su ve ip |
| %16-60 | ipte, suyun dışında | ip |
| %61-99 | ipte, suya iner; sudan yoğunsa boyuna göre %74-84'ten sonra tamamen suda | su ve ip |
| %100 | bırakılmış | su; dibe çöktüyse kalanını kabın tabanı |

- Su düzeyi, yerinden edilen hacmin 0,16 m²'lik tabana bölümüdür. Kaya (3 L, 2700 kg/m³): sandaldayken 8,1 L, dipteyken 3 L; su 31,9 mm alçalır. 2000 kg/m³'te 18,8, 1500'de 9,4 mm; sudan yoğun olmayan cisimde sıfırdır.
- Birim testi kaldırmayı iki yatay yüzün basınç farkından, su düzeyini kaptaki suyun değişmeyen hacminden yeniden bulur. İkincisi, cisim suya girerken sandalın da suyla yükselmesi gerektiğini gösterdi.
- Yolun %60'ından sonra cisim suya girdikçe su yükselir; batan derinlik bu yüzden alt yüzün indiği yoldan a/D kadar hızlı artar (a cismin, D kabın kenarı).
- Bütün aralıkta sandal su almaz (en az 20 mm pay), tabana değmez ve dipteki cisim suyun altında kalır.

**Çizim.**

- Ölçek sabittir ve kap, sandal, cisim, ölçü kapları aynı ölçektedir. Her parçanın sayfaya dik boyu 40 cm sayılır: çizilen alan hacimle orantılıdır. Taralı alan her yerde V_b'dir; sandalın taralı dilimi ya da cismin taralı kısmı, ölçü kabındaki parlak suyla aynı alandadır.
- Soldaki ölçü kabı cisim sandaldayken, sağdaki suya bırakılınca yerini aldığı sudur. O anki hacim parlak, öbürü soluktur. Yüzen cisimde iki kap eşittir; birinci görevin ölçütü budur.
- İki ok aynı sabit ölçektedir; en uzunu 4 L'lik, 3000 kg/m³'lük cismin ağırlığıdır (117,7 N). Ağırlık cismin ortasından aşağı iner. Kaldırma cisim sandaldayken sandalın altını, sudayken cismin kendisini iter. İpin ve tabanın taşıdığı kuvvet yazıyla verilir, okla değil: sayfanın iki kuvveti öne çıksın.
- Gösteride ölçü kabındaki su 390 px'te 88, 320 px'te 67 piksel; sandal 31 ve 23, su düzeyi 17 ve 13 piksel yer değiştirir.
- Sahne durağandır, hareket düğmesi yoktur. Kilitliyken oklar, kesikli çizgi, tarama, ölçü kapları ve durum satırı çizilmez; tablo "—" yazar.

**Renklerin anlamı.** Mavi (`--c-static`) su ve suyun itişi, kaldırma F_k; Hidrostatik'te suyun kuvveti de mavidir. Beyaz (`--text`) ağırlık W, yine Hidrostatik'teki gibi. Uçuk mavi (`--c-static-pale`) tarama. Sarı (`--warn`) cisim sandaldayken suyun düzeyi. Turuncu (`--c-dynamic`) yalnızca sandalın gövdesidir. Cisim, yoğunluğu arttıkça açık griye döner.

**Yazılar.** Kuvvetlerin yazısı okun ya da cismin yanındaki en yakın boş yere konur (`labels.ts`). 320 px'te harf aralığı açılınca yalnızca değer kalır; cetvelin sığmayan sayıları, "sandal", "vinç" ve "başta" yazıları düşer.

**Bilinen sınırlar.**

- Cisim düz yüzer çizilir. Gerçekte yoğunluğu suyunkinin yaklaşık 0,2 ile 0,8 katı arasında olan kare kesitli bir kütük yan yatar; batan hacmi değişmez. Kararlılık (metasantr) modelde yoktur.
- Dipteki cismin altına su girdiği varsayılır; çamura gömülen cisim Derinleş'te anlatılır.
- Yoğunluğun adımı 100 kg/m³'tür: buz (917) kaydırıcıda 900'dür, sayfa ikisini de yazar.
- Sürtünme, suyun çalkalanması ve cismin suya çarpması yoktur; her durum dengedir.
