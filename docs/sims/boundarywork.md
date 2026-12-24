# Simülasyon notu: `boundarywork` (sınır işi)

Sınır İşi sayfasının simülasyonu (2026-12-23): P-V diyagramında iki çivi, aralarındaki yol ve yolun altını döşeyen 10 kJ'lik karolar; üstte piston, altta kJ çubuğu.

**Neden yeni simülasyon.** Var olanların hiçbirinde P-V diyagramı ve öğrencinin değiştirebildiği bir yol yoktur. `carnot` pistonu ve T-s dikdörtgenini çizer; orada yol sabittir, değişen iki sıcaklık ve ısıdır.

**Karar.** Fizik `src/lib/physics/boundarywork.ts`, tanım `src/lib/sim/boundarywork.sim.ts`, görünüm `src/components/sims/boundarywork/`. Kontroller: yüksek basınçta genişleme payı f (%0-100, adım 5), bitiş hacmi V₂ (0,15-0,30 m³, adım 0,01), başlangıç basıncı P₁ (200-600 kPa, adım 50). Başlangıç hacmi 0,10 m³'te sabittir.

**Yol.** Üç parçadır: P₁'de genişle, sabit hacimde P₂'ye in, P₂'de genişle. İş W = [P₂ + f (P₁ − P₂)] (V₂ − V₁), sabit sıcaklıkta P₁ V₁ ln(V₂/V₁). Bitiş basıncı P₁ V₁ / V₂'dir: ideal gaz başlangıçtaki sıcaklığına döner, böylece uçlar yoldan bağımsız kalır. Birim testi iki formülü de bütün ızgarada sayısal P dV toplamıyla karşılaştırır. W, aralıkta 6,7 ile 120 kJ arasındadır; sabit sıcaklıktaki iş her durumda en alt yol ile en üst yolun arasındadır.

**Karolar.** Örgü sabittir (köşesi 0,10 m³ ve 0 kPa); yol değişince karolar kaymaz, kırpılır. Basıncın düştüğü hacim karonun içindeyse karo L biçimlidir. Boş karolar bu yol ile en üst yol arasındaki alandır; alanları, en üst yoldan gidip bu yoldan dönen çevrimin net işidir. Çubuk aynı işi 120 kJ'lik sabit ölçekte dizer: parçalar orada bütün karolara tamamlanır.

**Çizim.** İki eksen de sıfırdan başlar ve ölçekler sabittir; birim testi çizilen karoların piksel alanını işe karşı sınar. Bu yüzden açılışta (300 kPa) diyagramın üst yarısı boştur. Silindir diyagramla aynı hacim ölçeğindedir: kesikli çizgi pistonun başladığı, dolu piston vardığı yerdir. Sahne durağandır, sürekli animasyon yoktur. Kilitliyken yol, karolar, eğri, çubuk ve değerler çizilmez; iki çivi ve piston kapının sorusunda verildiği için durur.

**Telefonda ana etki.** Gösteri yolu 390 px'te yaklaşık 90, 320 px'te yaklaşık 80 piksel indirir, çubuğu 105 ve 80 piksel kısaltır; altı karodan ikisi kalır.

**Model varsayımları.** Süreç yavaştır, gazın basıncı her an tektir. Alan kuralı her madde içindir; ideal gaz yalnızca P₂'yi ve sabit sıcaklık eğrisini belirler. Sıcaklık yolda başlangıçtakinin üçte birine iner ya da üç katına çıkar; gazın yoğuşmadığı varsayılır. Model aralıkta her durumda geçerlidir, uyarı yoktur.

**Renklerin anlamı.** Yeşil (`--c-elevation`) iş, dersin öbür sayfalarındaki gibi; içi boş yeşil en üst yola göre eksik kalan iş. Turuncu (`--c-dynamic`) sabit sıcaklıktaki yol: gaz o yolda işi kadar ısı alır. Gri kesikli çizgi en üst yol, beyaz çizgi o anki yoldur.

**Bilinen sınırlar.** Sıkışma yönü, ısı ve iç enerji çizilmez; işaret kuralı metinde, ısı Derinleş'tedir. Adyabatik yol yoktur.
