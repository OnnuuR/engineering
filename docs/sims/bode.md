# Bode simülasyonu (`bode`)

## Neden yeni simülasyon

Rezonans simülasyonu da genlik oranını frekansa göre çizer, ama ekseni doğrusaldır ve konusu tepedir: 1/10 ile 1/100 orada aynı yere düşer. Bode diyagramının anlattığı, eşit basamağın eşit kat olmasıdır; bunun için logaritmik eksen, dB ve yanında doğrusal ölçekte iki çubuk gerekir.

## Kapsam ve model

- Birinci mertebe alçak geçiren sistemin kalıcı rejimi, n = 1 ya da 2 tane art arda: `M = (1 + (ω/ωₖ)²)^(−n/2)`, `φ = −n·arctan(ω/ωₖ)`, `ωₖ = 1/τ` (`src/lib/physics/bode.ts`). φ eksiyse çıkış geridedir; Rezonans aynı gecikmeyi artı yazar, Derinleş bunu söyler. Birim testi genliği ve fazı denklemi zamanda çözerek (RK4) ve n = 2'yi `resonance.ts`'in ζ = 1 sonucuyla yeniden bulur.
- Örnek, yalnızca kütlesiyle direnen bir duvardır: `τ = m″/(2ρc)` (dik gelen ses, kütle yasası). Aralıktaki köşeler (1-10 rad/s) metrekaresi 830-83 kg olan duvarlardır.
- İki duvar aynıdır ve birbirini etkilemez: uzaktır ve aralarında yankı yoktur. dB'ler yalnızca o zaman toplanır. 10 cm aralıkta hava yay gibi davranır: ω = 10, ωₖ = 1 rad/s iken değer −40,1 değil −25,8 dB'dir, 59 rad/s'de de rezonans doğar. Uzaklık tek başına yetmez: 30 m aralıkta yankı sürüyorsa 3,2 rad/s'de −21,0 yerine −0,9 dB çıkar. Hesap `tests/unit/bode.test.ts` içindedir. Koşulu gövde ("birbirini etkilemiyorsa") ve `walls` kontrolünün ipucu söyler.
- Kontroller: ω 0,1-100 rad/s, ωₖ 1-10 rad/s, bir ya da iki duvar. 682 durumun hepsinde model geçerlidir; uyarı yoktur.
- İki frekans kaydırıcısı logaritmiktir, dekat başına on adım. Parametre `logOmega` = log₁₀ω'dır; kaydırıcının durduğu yerlerde frekans iki anlamlı basamaklı yuvarlak sayıdır (1; 1,3; 1,6; 2; …), model de o sayıyla hesaplar: ekrandaki değerlerle elle yapılan hesap tutar. Gösterinin ara değerleri 0,01 dekatlık adımlıdır, yoksa top on sıçrayışta inerdi.
- Kontrollerin yanındaki görünen değeri ortak `ParamControls` parametreden yazar ("1,0"). `BodeView` onu kendi stilinde frekansla değiştirir (`--omega-text`, `--corner-text`); ekran okuyucu metni tanımdaki `valueText`'tir. Başka bir simülasyon da logaritmik kaydırıcı isterse bu, `NumberParam` içinde görünen değeri veren bir alana dönüşmelidir.

## Çizim ve renkler

- Merdiven: genlik ekseni iki ray ve 20 dB aralıklı beş basamaktır. Solda dB, sağda aynı yüksekliğin katı (1, 1/10, 1/100, …) ve aralarında "÷10" yazar; yatay eksende dekatların arasında "×10" yazar (sığmazsa üçü birden yazılmaz).
- Beyaz: sistemin çıkışı. Genlik eğrisi ve top, çıkış dalgası, çıkış çubuğu.
- Pembe: giriş (dersin öbür sayfalarında da giriş ya da hedef pembedir). Çıkış panelindeki soluk pembe dalga girişin aynı zaman eksenindeki eşidir; iki tepenin arası gecikmedir ve ok girişten çıkışa, sonraya bakar.
- Turuncu: zaman sabitinden gelen köşe ve köşeli yaklaşık çizim (birinci mertebe sayfasında τ bayrağı da turuncudur).
- Gri tuğla: duvar; kalınlığı τ ile orantılıdır, sıfırı sıfırdır. İki duvarın arası ölçekle çizilmez: aradaki çizgiyi kesen iki eğik çentik (`//`) duvarların uzak olduğunu söyler.
- Dalgaların yatay ekseni zamandır, sağ sonrasıdır; altında "zaman →" yazar. Adı şarttır: ortadaki duvar yüzünden resim uzayda sağa giden dalga diye okunursa, geride kalan tepenin solda olması beklenir ve ok "geride" yazısıyla çelişir. Ölçek frekansla değişir, her frekansta iki tur gösterilir: üç dekatlık aralıkta tek bir zaman ölçeği ekrana sığmaz. Frekans artınca dalga sıklaşmadığı için yazı "her frekansta 2 tur" diye sürer (dar telefonda "2 tur"), eksende her tam tur işaretlidir.
- İki çubuk tek doğrusal ölçektedir, altlarındaki cetvel 0, −6 ve −20 dB'nin yerini gösterir.
- Kilitliyken eğri, top, köşe, çıkış dalgası, çıkış çubuğu ve katlar çizilmez: kat yazıları kapının cevabını verirdi. Kare o durumda seçilen frekansı da göstermez.

Ana etki: gösteride top bir basamak iner (390 px'te 57 px, 320 px'te 53 px), çıkış çubuğu onda birine kısalır (390 px'te 23 px'ten 2 px'e, 320 px'te 16 px'ten 1,6 px'e); giriş çubuğu 390 px'te 227 px'tir.

## Bilinen sınırlar

- −40 dB'nin altında çıkış çubuğu bir pikselden kısadır ve görünmez; değeri yanında yazar. Ölçek bunun için değiştirilmez: çubuğun kaybolması anlatılan şeydir.
- Faz eğrisi çizilmez; faz tabloda, dalgaların kaymasında ve Derinleş'teki formüldedir.
- Rezonans tepesi, sıfırlar, integral alan sistemler ve kazanç modelde yoktur; tepe "Nerede bozulur?" başlığında anlatılır.
- Aralık (en çok 100 rad/s, yaklaşık 16 Hz) duyulan seslerin altındadır. Duyulan seslerle duvar hesabı çözümlü örnektedir.
