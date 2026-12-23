# İkinci mertebe simülasyonu (`secondorder`)

## Neden yeni simülasyon

PID simülasyonunun da basamak cevabı vardır, ama öğrenci orada üç kazancı oynatır: her kazanç sönüm oranını ve doğal açısal frekansı birlikte değiştirir, ikisinin ayrı işi okunmaz. Rezonans ise ζ'yi kalıcı rejimde kullanır. Burada iki kaydırıcı doğrudan ζ ve ωₙ'dir.

## Kapsam ve model

- `y″ + 2ζωₙ·y′ + ωₙ²·y = ωₙ²·r`, durgun başlangıç; kapalı çözüm `src/lib/physics/secondorder.ts` içindedir ve başka sayfalara da açıktır. y başlangıçtan sapma, r basamaktır, kazanç 1'dir; simgeler dersin öbür sayfalarıyla ortaktır. Birim testi kapalı çözümü RK4 ile karşılaştırır.
- Örnek, "1 m yüksel" denen drone'dur. Yalnızca düşey hareket eder, motorları doymaz. 1,20 m'deki ip işarettir: drone ona çarpmaz, lejant da bunu söyler.
- Aşım son değere göredir; kazanç 1 olduğundan PID sayfasının hedefe göre aşımıyla aynı şeydir. Oturma süresi, son değerin ±%2 bandına son giriştir ve eğriden aranır; `4/(ζωₙ)` yalnızca Derinleş'te, kaba kural olarak geçer.
- Aralıklar: ωₙ 1-3 rad/s, ζ 0,10-1,50; 2929 durumun hepsinde model geçerlidir, uyarı yoktur. ωₙ 3 rad/s'de kesilir: en büyük ivme 9 m/s² (itki ağırlığın 1,92 katı), aşağı yöndeki en büyük ivme 6,7 m/s²'dir; pervanenin aşağı itmesi gerekmez.
- ωₙ 0,02'lik adımla artar: 0,25'lik adımda gösteri dört sıçramayla biterdi, izin sıkışması görünmezdi.
- "yok" yalnızca ζ ≥ 1 iken yazılır. ζ = 0,95'te aşım %0,01'dir; tablo ve tuval "%0" yazar.

## Çizim ve renkler

- Beyaz: drone'un izi; drone izin ucunda, 8. saniyededir. Drone'un ortası izin üstündedir.
- Kırmızı: ip ve izin ipi geçen parçası. Tepe ipi geçmiyorsa kırmızı parça da yoktur.
- Pembe: hedef, ±%2 bandı ve hedeften tepeye çıkan aşım çubuğu. PID ve birinci mertebe sayfalarında da hedef ve ondan sapma pembedir. Aşım ipten değil hedeften ölçülür.
- Turuncu: oturma süresinin bayrağı (birinci mertebe sayfasında τ bayrağı da turuncudur). Süre 8 s'yi geçerse bayrak dikilmez, değer sağ kenarda okla yazılır.
- Soluk beyaz: aynı ζ ile ωₙ = 1 rad/s. Tepesi, öğrencinin izinin tepesine yatay noktalı çizgiyle bağlanır; iki tepenin aynı yükseklikte olduğu buradan okunur. ωₙ tam 1 iken çizilmez.
- Sahne durağandır; hareketi gösteri ve kaydırıcılar verir. Kilitliyken iz, tepe, bayrak ve değerler çizilmez, drone yerdedir.

Ana etki: gösteride tepe 390 px'te 53 px, 320 px'te 39 px sola kayar; %37 aşım 390 px'te 58 px yüksekliğindedir.

## Bilinen sınırlar

- Zaman ekseni sabittir (0-8 s). Küçük ωₙ ve küçük ζ'de salınımın sonu grafiğin dışında kalır; kesin süre tablodadır.
- Oturma süresi ζ'ye göre sıçramalıdır: bir salınım banda sığdığı anda süre kısalır (ζ = 0,75'ten 0,80'e, ωₙ = 2 rad/s'de 2,9 s'den 1,9 s'ye). Bu, ±%2 tanımının sonucudur.
- Kontrolcü tek döngülüdür; motorun ve ölçümün gecikmesi, doyma ve komutun türevinden gelen sıfır "Nerede bozulur?" başlığındadır.
