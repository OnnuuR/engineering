# Simülasyon notu: `planetary` (planet dişli takımı)

Planet Dişli Sistemleri sayfasının simülasyonu (2026-12-23): güneş, planet, çember ve kol; planete boyalı ok ve kolun dolanmasında bıraktığı izler.

**Neden yeni simülasyon.** `involute` yalnızca milleri sabit iki dişliyi döndürür. Mili de dolanan bir dişli, iç dişli ve üç üyeden birini tutma seçimi hiçbir simülasyonda yoktur.

**Karar.** Fizik `src/lib/physics/planetary.ts`, tanım `src/lib/sim/planetary.sim.ts`, görünüm `src/components/sims/planetary/`. Üç kontrol de birincildir: tutulan üye (çember, kol, güneş), girişin turu (0-4, adım 0,01) ve güneşin diş sayısı (18-54, adım 2). Çember hep 90 dişlidir; planetin dişi (90 − z_g)/2 olduğundan güneşinki çifttir. Giriş güneştir, güneş tutuluyken koldur; çıkış koldur, kol ya da güneş tutuluyken çemberdir. "Gelişmiş" bölümü yoktur.

**Zaman kontrol değildir.** Hareketi girişin turu ilerletir, her durumun tek bir karesi vardır; duraklatma düğmesi bu yüzden yoktur. Adım 0,01 turdur, çünkü gösterinin ara kareleri de kaydırıcının adımına oturur; iri adımda planet sıçrardı.

**Model.** (ω_g − ω_k)/(ω_ç − ω_k) = −z_ç/z_g ve ω_p = ω_k − (ω_g − ω_k)·z_g/z_p. Turlar aynı bağıntılara uyar; saat yönünün tersi artıdır. Birim testi aynı sonucu diş oranı kullanmadan, iki değme noktasında yüzey hızlarının eşitliğinden de bulur. 30, 30 ve 90 dişte: çember tutulu i = 4,00; kol tutulu −3,00; güneş tutulu 0,75. Kayma, diş boşluğu ve kayıp yoktur.

**Çizim.**

- Kolun son dolanmasında geçtiği çeyrekler soluk iz olarak kalır; planetin şu an durduğu çeyrek ayrıca çizilmez. Güneş ve planet eşit dişliyken ok üstte yukarı, solda aşağı, altta yukarı, sağda aşağı bakar: yarım dolanmada bir tam tur.
- Yeşil yay (`--c-elevation`) kolun turu, pembe yay (`--c-mark`) planetin kola göre turudur. Pembe yay kolun kesikli uzantısından başlar ve okun ucunun baktığı yerde biter: kolun açısı ile yayın toplamı okun açısıdır. Bir tur ve fazlası kapalı halkadır, kaç tur olduğunu sayaç söyler.
- Turuncu (`--c-dynamic`) güneş, mavi (`--c-static`) planet, gri (`--muted`) çember. Güneşin ve çemberin kavisli oklarının boyu sabittir, yalnızca yönü söyler. Taralı üye tutulan üyedir.
- Dişlerin sayısı kesin, biçimi şematiktir (20° eğimli düz yanlar). Dişler her durumda birbirinin boşluğuna oturur; birim testi bunu çizilen köşelerden okur.
- Ölçek çemberden gelir ve hiçbir kontrolle değişmez: 390 px'te 3,2 px/modül; planetin çapı 58-116 px, eşit dişlerde okun boyu 60 px.
- Kilitliyken iz, yay, dönme oku ve sayı çizilmez; yalnızca adlar ve tutulan üye yazılır.

**Yazılan toplam.** Planetin kola göre turu, yazılan (iki basamağa yuvarlanmış) toplam ile yazılan kol turunun farkıdır. İkisi ayrı ayrı yuvarlansaydı ekrandaki toplam kimi durumda son basamakta bir şaşardı.

**Bilinen sınırlar.** Tek planet çizilir; gerçek kutuda birkaç planet yükü paylaşır. Hiçbir üyenin tutulmadığı takım (diferansiyel) ve milinde iki ayrı dişli taşıyan planet modelde yoktur; Derinleş'te anılır. Moment ve kayıp hesaplanmaz.
