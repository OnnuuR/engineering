# Simülasyon notu: `doorcloser` (sönümlü kapı)

Sönüm Rejimleri sayfasının simülasyonu (2026-12-23): üstten görünen, iki yana açılabilen yaylı ve sönümleyicili bir kapı; yarım saniye arayla kalan izleri (yelpaze) ve açıklığının zaman eğrisi.

**Neden yeni simülasyon.** `freevib` sönümsüzdür ve düşey asılı kütleyi çizer; `resonance` kalıcı rejimi çözer, bırakılma anı onda yoktur. Buradaki konu bırakılan sistemin nasıl durduğudur: üç rejimin kapalı çözümü, öbür yana geçiş ve kapanma süresi ikisinin de ayarı değildir.

**Karar.** Fizik `src/lib/physics/doorcloser.ts`, tanım `src/lib/sim/doorcloser.sim.ts`, görünüm `src/components/sims/doorcloser/`. Kontroller: sönüm oranı ζ (0,1-3, adım 0,02) ve doğal açısal frekans ωₙ (1-3 rad/s, adım 0,1). Kapı hep 90°'den durgun bırakılır.

**Model.** J·θ″ + c·θ′ + k·θ = 0; θ kapalı konumdan ölçülür, açıldığı yan artıdır. ωₙ = √(k/J), ζ = c/(2√(kJ)); öteleyen kütlede J yerine m gelir, tanım Rezonans ve Faz sayfasınınkiyle aynıdır. Kapanma süresi, |θ|'nın 5°'nin altına son inişidir: ζ ≥ 1'de tektir, ζ < 1'de bandı aşan son tepeden sonra aranır. Birim testi kapalı çözümü, tepeleri ve kapanma süresini hareket denkleminin RK4 iziyle karşılaştırır.

**"Kritik sönüm en çabuktur" koşulludur.** Öbür yana hiç geçmeyenlerin en çabuğu ζ = 1'dir. ±5°'nin içinde kalmaya en çabuk giren ise ζ = 0,68'dir (kritiğin %60'ı kadar sürede; taşması 4,9°). Bant 5° olduğu için 0,66'da taşma bandı aşar ve süre birden uzar; birinci görev bu aralığı (0,68-0,98) buldurur. Sayfa her yerde "öbür yana geçmeden" koşulunu yazar.

**Aralıkların gerekçesi.** ζ = 0'da kapı hiç durmaz, kaydırıcı 0,1'de başlar. ζ'nın adımı 0,02'dir: gösteri (0,2'den 3'e) sıçramadan akar, 0,68 ve 1 kaydırıcıda vardır. ζ aynıyken ωₙ rejimi değiştirmez, yalnızca zamanı ölçekler; kaydırıcının ipucu, yay sertleşirken sönümleyicinin de ayarlandığını söyler. 3066 durumun hepsinde model geçerlidir; uyarı yoktur.

**Çizim.** Kapalı kanat menteşeden sağa uzanır, açıldığı yan yukarıdadır; grafikte de artı açı yukarıdadır. Telefonda grafik yelpazenin altında, geniş ekranda yanındadır: orada 90°, 0° ve −90° çizgileri kanadın ucuyla aynı yüksekliktedir. Süre ekseni 10 s, açı ekseni −90° ile 90° arasıdır; ikisi de durumla değişmez. Tam saniyelerin çizgisi ve noktası kalındır, yer oldukça ucunda saniyesi yazar.

**Renklerin anlamı.** Mavi (`--c-static`) açık yan, pembe (`--c-mark`) öbür yan, yeşil (`--c-elevation`) kapanmış sayılan ±5° ve kapanma anı, beyaz kanat ve grafikteki yeri. Kesikli eğri, aynı ωₙ ile kritik sönümlü kapıdır; ζ = 1 iken çizilmez. 0,5°'den küçük taşma pembe çizilmez, tablo onu "1°'den az" yazar; "yok" yalnızca ζ ≥ 1'e yazılır.

**Hareket.** Kanat 90°'de 2,5 s tutulur, gerçek hızıyla 10 s oynar, 1,5 s durur ve yeniden açılır. Yelpaze ve eğri oynatmayı beklemez; ayar değişince kanat 90°'ye döner. Hareket azaltılmışsa kare t = 0'dadır.

**Telefonda ana etki.** Açılışta (ζ = 0,2) kapının ucu çerçevenin 390 px'te 85, 320 px'te 77 piksel ötesine taşar; gösteri sonunda (ζ = 3) 5 s sonra hâlâ 33 ve 30 piksel berisindedir.

**Kilit.** Kapı kapalıyken yalnızca 90°'deki kanat, duvar, yeşil bölge ve boş eksenler çizilir; tablonun bütün hücreleri "—" yazar.

**Bilinen sınırlar.** Kuru sürtünme, hızın karesiyle büyüyen direnç, itilerek bırakma ve 90° dışında bir açıdan bırakma modelde yoktur; ilk üçü sayfanın "Nerede bozulur?" başlığındadır. Kapanma 10 s'yi aşınca (az ya da çok sönüm ve küçük ωₙ) kapanma çizgisi grafikte yoktur; yazısı ok ile biter, tablo kesin değeri yazar.
