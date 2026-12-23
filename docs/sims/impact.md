# Simülasyon notu: `impact` (flaşlı çarpışma fotoğrafı)

Çarpışma ve Esneklik Katsayısı sayfasının simülasyonu: duran bir cisme (B) sağa giden bir cismin (A) çarpması, 1 ms arayla çekilmiş dokuz flaşta.

## Neden yeni simülasyon

Var olanların hiçbirinde iki ayrı cisim çarpışmaz, momentum da hiçbirinde bir büyüklük değildir. `workenergy` iki cismi yan yana koyar, ama aralarında bir alışveriş yoktur.

## Fikir ve görüntü

Her flaş kendi satırındadır, zaman aşağı doğru ilerler ve değme noktası bütün satırlarda aynı düşey çizgidedir. Önceki yarıda iki çizgi kapanır, sonraki yarıda e katı genişlikte açılır; ortak kütle merkezinin pembe çizgisi ise çarpmadan dümdüz geçer. Gösteri (e: 0'dan 0,8'e) bu makası açar, pembe çizgi kıpırdamaz.

Flaşların hepsini tek satırda üst üste bindiren alışılmış fotoğraf seçilmedi; iki sorunu var: vuranın sonraki izleri topun izlerinin arasına girer ve hangi iki izin aynı ana ait olduğu görünmez. Ayrılma hızı, yani e, ancak aynı andaki iki izin arasından okunur.

## Kapsam ve model

- Doğrusal, merkezi ve anlık çarpışma; dış itki ve dönme yok, e sabit. Fizik `src/lib/physics/impact.ts` içindedir ve B'nin de hareketli olduğu durumu çözer (çözümlü örnek); simülasyonda B hep durur.
- Çözüm kütle merkezinden bakılarak yazılır: her cisim geldiği yöne, hızının e katıyla döner. Birim testi bunu ikinci bir yoldan, değme süresince ilerletilen iki cisimle (açılırken 1/e² kat sertleşen yay) karşılaştırır.
- Kontroller: e (0-1, adım 0,05), vuranın kütlesi (50-400 g), vurulanın kütlesi (20-400 g, adım 10 g). A'nın hızı kontrol değildir (50 m/s): bütün hızlar onunla orantılıdır.
- Gösteri sonu: 200 g, 40 g, e = 0,8. Sopa 35, top 75 m/s; momentum 7 + 3 = 10 kg·m/s; enerji 250 J'den 235 J'ye. 40 g'ın nedeni: 50 g'da kütle merkezinin hızı ile ayrılma hızı aynı sayıya düşer, iki ayrı büyüklük tek büyüklük sanılırdı. Gerçek golf topu yaklaşık 46 g'dır; sayfa sayıların örnek olduğunu yazar.
- Vurulanın aralığı 400 g'a kadardır: geri sekme koşulu e > m_A/m_B, gösteri sonundan tek kaydırıcıyla (m_B ≥ 260 g) sağlanabilsin.

## Çizim ve renkler

- **Yatay ölçek.** Izgaranın en hızlı vurulanı (95,2 m/s) son flaşta sağ kenara değer; ölçek hiçbir kontrolle değişmez. 1 m/s, satır başına 1 mm kaymadır. Gösteri vurulanı 390 px'te 60, 320 px'te 45 piksel kaydırır.
- **Yuvarlar.** Hacimleri kütleyle orantılıdır, boyları fotoğrafın ölçeğinde değildir: yatay ölçek sahnenin genişliğini izler, yarıçap izlemez. 40 g'lık yuvar 390 px'te 25 mm'ye, 1280 px'te 10 mm'ye denk gelir. Kütle merkezi çizilen iki merkezin arasını kütlelerle böler.
- **Kütle merkezinin adı.** Pembe çizginin adı tuvalde, B'nin sağında yazar: orası çarpmaya kadar her durumda boştur. Lejant telefonda tuvalle aynı ekrana sığmaz; ad yalnızca orada kalırsa çizgi, tuvaldeki öbür pembe yazıya bakılıp toplam momentum sanılır.
- **Açıklık.** Beyaz çizgi iki yüzeyin arasıdır; sondaki ile baştakinin oranı e'dir. e = 0 iken çizgi yoktur, yuvarlar değer.
- **Momentum okları.** Uç uca eklenir: önce yalnızca vuranınki, sonra vuranınki ve onun ucundan başlayan vurulanınki. İkisi de toplamın pembe çizgisinde biter. Geri seken vuranın oku sola bakar, vurulanınki o zaman toplamdan uzundur.
- Turuncu (`--c-dynamic`) vuran, mavi (`--c-static`) vurulan, beyaz (`--text`) aralarındaki açıklık. Pembe (`--c-mark`) çarpışmanın değiştiremediği iki şeydir: ortak kütle merkezinin yolu ve toplam momentum.
- Kapı kilitliyken çarpmadan sonraki satırlar boştur, tablo "—" yazar. Kilitli kare e'ye bağlı değildir.
- Sahne durağandır, duraklatma düğmesi yoktur.

## Bilinen sınırlar

- "kg·m/s" ortak birim listesinde değildir; sayıya bağ, listedeki "kg" üzerinden kurulur.
- 320 px'te ve geniş harf aralığında tuvaldeki "toplam momentum" yazısı "momentum"a kısalır.
- Ağır vuran, hafif vurulanda kütle merkezinin çizgisi vuranınkine çok yakındır (400 g'a 20 g'da birkaç piksel).
- Değme süresi çizilmez. Golf vuruşunda bu süre bir flaş aralığının yaklaşık yarısıdır.
- Eğik ve merkez dışı çarpışma, dönme ve hıza bağlı e modelde yoktur; Derinleş'te anılır.
