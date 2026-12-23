# Simülasyon notu: `moody` (boru akışı ve Moody diyagramı)

Reynolds Sayısı ve Moody Diyagramı sayfasının simülasyonu (2026-12-23): boru duvarına tutulmuş bir büyüteç ve log-log Moody diyagramı.

**Neden yeni simülasyon.** Var olan akış simülasyonlarının hiçbirinde viskozite, duvar sürtünmesi ya da akışın türü yoktur; Venturi'nin "Gerçek akışkan" anahtarı kaybı farkın sabit bir oranı sayar. Buradaki konu kaybın kendisidir.

**Karar.** Fizik `src/lib/physics/moody.ts`, tanım `src/lib/sim/moody.sim.ts`, görünüm `src/components/sims/moody/`. Boru sabittir: iç çap 50 mm, boy 10 m, yatay. Kontroller: akışkan (su, yağ), kesitteki ortalama hız V (0,5-4,0 m/s, adım 0,1), duvarın pürüzü ε (0-0,30 mm, adım 0,005).

**Model.** Re = VD/ν. Laminer akışta f = 64/Re, türbülanslı akışta Colebrook bağıntısı (1/√f = 8 ile başlayan yineleme). Yük kaybı f·(L/D)·V²/(2g), basınç farkı ρg ile çarpımıdır; f Darcy katsayısıdır (Fanning katsayısının dört katı). Su: 1000 kg/m³, 1,0·10⁻⁶ m²/s; yağ: 900 kg/m³, 1,0·10⁻⁴ m²/s. Birim testi f'yi bağıntıda yerine koyarak, Haaland formülüyle (en çok %1,42 fark) ve laminer akışta hız profilini sayısal toplayarak doğrular.

**Aralıkların gerekçesi.** Yağda Re 250-2000, suda 25.000-200.000: hiçbir ayar 2300-4000 arasına düşmez. Orada tek bir f olmadığı için model değer vermez, hata verir; sayfada uyarı gerekmez.

**Büyüteç.** Pencere 0,5 mm'dir ve ölçeği sabittir (telefonda 1 mm = 400 px). Pürüz, duvarı sıkıca kaplayan ε çapında çakıllardır. Mavi alan çevrintisiz akıştır: suda viskoz alt tabaka (anma kalınlığı 5ν/u*, u* = V√(f/8); 0,18 mm'den 0,02 mm'ye), yağda pencerenin tamamı. Tabakadan taşan çakıl kırmızıdır. Tam örtülü pürüz etkisiz değildir: Colebrook'ta f, pürüz bütünüyle örtülüyken de pürüzsüz borununkinden %26'ya kadar büyüktür; sayfa bu yüzden "örtülü pürüz etkisizdir" demez.

**Diyagram.** Eksenler sabittir: Re 10²-10⁶, f 0,01-0,3. Kalın beyaz çizgi borunun kendisidir (64/Re doğrusu ve o anki ε/D eğrisi), soluk eğriler ε/D = 0, 0,001 ve 0,005. Taralı şerit geçiş bölgesidir. Yağ akarken de borunun türbülanslı eğrisi çizilir: gösteride çakıllar altı kat büyür, eğri yükselir, nokta yerinde kalır.

**Telefonda ana etki.** 390 px'te gösteri çakılları 86 piksel büyütür; aynı hızda yağdan suya geçince nokta 115 pikselden çok sıçrar (320 px'te 80).

**Renklerin anlamı.** Mavi (`--c-static`) çevrintisiz akış, gri (`--c-loss`) pürüz, kırmızı (`--bad`) pürüzün tabakadan taşan kısmı, turuncu (`--c-dynamic`) akışın noktası ve değerleri.

**Bilinen sınırlar.** Sahne durağandır. Çevrintilerin yeri ve boyu şematiktir, hesaptan gelmez. Giriş bölgesi, yerel kayıplar, dairesel olmayan kesit ve pasın iç çapı daraltması modelde yoktur; Derinleş'te anlatılır. Pürüz değerleri (çelik 0,045 mm, döküm 0,26 mm) ve yağın viskozitesi temsilîdir.
