# Simülasyon notu: `flywheel` (volanlı pres)

Volan sayfasının simülasyonu (2026-12-23): saniyede bir vuran pres, volanının enerjisini gösteren su deposu ve bir saniyelik güç grafiği.

**Neden yeni simülasyon.** Var olanların hiçbirinde dönen bir kütlede enerji birikip boşalmaz. `workenergy` enerjiyi yol boyunca harcar, geri doldurmaz; `firstorder` ile `pid` cevabı izler, güç ve enerji ölçmez.

**Karar.** Fizik `src/lib/physics/flywheel.ts`, tanım `src/lib/sim/flywheel.sim.ts`, görünüm `src/components/sims/flywheel/`. Üç kontrol de birincildir: volanın atalet momenti I (20-100 kg·m², adım 1), vuruştan önceki hız ω_max (200-300 d/dk, adım 10), bir vuruşun işi W (1-3 kJ, adım 0,5); 4455 durum. Vuruş hep saniyede bir gelir ve 0,1 s sürer; ikisi kontrolün ipucunda ve grafiğin ekseninde yazar.

**Model.** Motorun gücü sabittir ve bir dönemde koyduğu enerji vuruşun işine eşittir: P = W/T. Vuruşun volandan aldığı ΔE = W − P·t_v = 0,9·W; ω_min = √(ω_max² − 2ΔE/I); δ = (ω_max − ω_min)/ω_ort. ω_ort iki hızın ortalaması olduğundan ΔE = I·ω_ort²·δ yaklaşıklık değil eşitliktir. Birim testi hareket denklemini ikinci bir yoldan, adım adım çözer. Kayıp yoktur. Motorun gücü yerine momenti sabit olsaydı ω_min aralığın uçlarında en çok 0,2 d/dk değişirdi (aynı test).

**Aralıkların gerekçesi.** Makine hiçbir durumda durmaz: en küçük ve en yavaş volanda en ağır vuruştan sonra da enerjinin %38'i kalır. Model bu yüzden her durumda geçerlidir, uyarı yoktur; enerjisi yetmeyen volan `speedAfter` içinde hatadır. I birer birer artar: beşer beşer artsaydı gösteri depoyu on iki sıçramayla genişletirdi.

**Çizim: musluk, depo, kova.** Benzetme ölçeklidir. Deponun eni I, derinliği ω² ile orantılıdır; suyun alanı volandaki enerjidir. Hız çentikleri bu yüzden eşit aralıklı değildir. Taralı kova vuruşun aldığı enerjidir ve suyla aynı ölçektedir: aynı işte alanı değişmez, dar depoda uzun, geniş depoda yassıdır. Musluğun suyu motorun gücüyle orantılı kalınlıktadır. Güç grafiğinde kule (vuruş) ile ince şerit (motor) eşit alandır; kulenin taralı parçası, volandan gelen enerjidir. Bütün ölçekler sabittir.

**Pres resmi ölçekli değildir.** Volanın dış yarıçapı sabittir, çemberinin kalınlığı I ile orantılıdır (sabit yarıçapta kütle gibi). Vuruşun sıklığı ile volanın devri arasındaki dişli oranı ve kavrama çizilmez.

**Hareket.** Dört kat yavaştır: bir dönem ekranda dört saniye, vuruş 0,4 saniyedir; volan modeldeki hızının dörtte biriyle, saat yönünün tersine döner. Lejantın son satırı bunu söyler. Ayar değişince saat baştan başlamaz. Hareket azaltılmışsa kare vuruşun sonundadır: kova boş, su en alt seviyede.

**Telefonda ana etki.** 390 ve 320 px'te gösteri (I = 20'den 80'e) deponun enini dört katına çıkarır, seviyenin inişini 36 pikselden 9 piksele indirir.

**Renklerin anlamı.** Mavi (`--c-static`) volan ve su, turuncu (`--c-dynamic`) vuruş ve volandan aldığı, yeşil (`--c-elevation`) motor ve verdiği. Üç parçada da aynıdır.

**Kilit.** Kapının cevabı motorun gücüdür. Kapı kapalıyken motorun şeridi, musluk, kova, vuruşun sonundaki hız ve δ çizilmez; şeridin yerinde "motor: ?" yazar, kule tek parça taranır. Soruda yazan vuruş (20 kW) ile seçilen volan ve hız görünür. Tablonun bütün satırları "—" yazar.

**Bilinen sınırlar.** Gücü yetmeyen motor (her vuruşta biraz daha yavaşlayan volan) çizilmez; kapının geri bildiriminde ve yanılgı kartında anlatılır. Kayıplar, asenkron motorun kayması, milin burulması ve çemberin gerilmesi modelde yoktur; sayfanın Derinleş bölümünde anılır. "kg·m²" ortak birim listesinde (`src/lib/units.ts`) yoktur; sayıyla bağını "kg" yazımı kurar.
