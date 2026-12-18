# ADR-0003: İki katmanlı sayfa ve içerikten hesaplanan süre

Tarih: 2026-12-18. Durum: kabul edildi.

## Bağlam

İki kavram sayfası da tek uzun akıştı. Başlıktaki süre elle yazılmış bir sayıydı (`estimated_minutes`) ve içerik değişince eskiyordu. Sayfaya yeni bir kart, bir görev ya da bir formül eklemek hiçbir şeyi kırmıyordu; sayfa yalnızca sessizce uzuyordu. Hidrostatik Basınç sayfasının çekirdeği hesaplandığında 695 s (12 dk), Bernoulli sayfasınınki 779 s (13 dk) çıktı; ikisi de hedef olan 8 dakikanın çok üstündeydi.

Öğrencinin ilk işi kavramı öğrenmektir. Yanılgı kartları, gerçek dünya örnekleri, türetim ve çözümlü örnek değerlidir, ama kavramı öğrenmek için okunması gerekmez. Bu kayıt, sayfayı çekirdek ve kapalı kapılara bölen, süreyi içerikten hesaplayan ve süre bütçesini aşan sayfayı derlemeyen kararı toplar. README'de "Kavram sayfası nasıl davranır" ve "İki katman: ne nereye gider" başlıkları yazarın bilmesi gerekeni anlatır.

## Karar

| Konu | Karar |
| --- | --- |
| Katmanlar | Çekirdek her zaman açıktır: tahmin kapısı ve simülasyon, görevler, "Ne oluyor?", çekirdek formüller, quiz, "Akılda kalsın". Derinleş beş kapalı kapıdır: yanılgılar, gerçek dünya, çözümlü örnek ve "Sıra sende", türetim ve sınırlar, kaynaklar |
| Kapı | Yerel `<details>`; bölümün eski kimliğini ve başlığını korur, özetinde içerikten hesaplanan tanıtım satırı vardır. Açık kapılar yalnızca o geçmiş kaydının `history.state` alanında tutulur |
| Formül | İlk formül her zaman çekirdektedir. Öbürleri, yazar `depth: true` yazmadıkça çekirdektedir; derinleş formülleri "Türetim" kapısında türetimden önce görünür |
| Süre | Tek saf modül (`src/lib/content/reading-time.ts`): çekirdek ve derinleş için ayrı hesap, her katkının dökümüyle. Dakikada 160 sözcük, etkileşimler için sabit süreler |
| Bütçe | Çekirdek en çok 480 s, derinleş en çok 720 s; ham saniyelerle karşılaştırılır. Aşım, içerik hatası olarak derlemeyi durdurur; taslakta yalnızca uyarıdır |
| Gizlenen metin | İpuçları ve hazır ayar açıklamaları süreye girmez; bu yüzden görev ve "Sıra sende" ipuçları en çok 35, hazır ayar açıklamaları en çok 25 sözcüktür |
| Quiz | Yalnızca çekirdeğin öğrettiğini sorar. Bu bir yazar kuralıdır, derleme denetlemez |
| Gösterim | Sayfa başında "N dk" ve "derinleş +M dk" (`#derinles` bağlantısı), "Derinleş" başlığında aynı "+M dk"; ders ve konu listeleri ile JSON-LD `timeRequired` çekirdek süreyi kullanır. `estimated_minutes` şemadan kalktı |

## Kararların gerekçeleri

**Süre yazılmaz, hesaplanır.** Elle yazılan sayı hiçbir şeye bağlı değildi. Hesap içeriğin kendisinden çıkar ve her katkı adıyla görünür: bütçe aşılınca ileti dosyayı, aşımı ve üç en büyük katkıyı söyler ("Görev az-su-buyuk-kuvvet 127,1 s"), yani yazar neyi kısaltacağını bilir. Bütçe ham saniyelerle karşılaştırılır: dakikaya yuvarlanmış sayı farkı saklar (421 s de 480 s de "8 dk" görünür). Ara hesap milisaniye tamsayısıyla yapılır; sınırda kayan nokta artığı kalmaz.

**Sayılan ve sayılmayan.** Sözcük, boşlukla ayrılmış ve en az bir harf ya da rakam taşıyan parçadır. Formülün LaTeX'i sözcük değildir, yalnızca içindeki `\text{…}` sayılır; canlı değer tek sözcüktür. Çekirdekte sayılanlar: açılış cümlesi, tahmin kapısı (soru, seçenekler, en uzun geri bildirim), her görevin kısa adı, hedefi, tahmin sorusu, açıklaması ve onayı, gövde, çekirdek formüller, quiz maddeleri, kendi kelimelerinle yönergesi, "Akılda kalsın". Derinleşte: yanılgı ve gerçek dünya kartları, çözümlü örnek, "Sıra sende", derinleş formülleri, türetim, varsayımlar, "Nerede bozulur?". Kaynaklar ve hakem notu sayılmaz. İpuçları ve hazır ayar açıklamaları istenince açılır; sınırsız bırakılsalardı metin sayılmayan yere kayardı. Bu yüzden doğrulayıcı onları sözcükle sınırlar.

**Sabit süreler.** Okumaya ek olarak her etkileşimin bir bedeli vardır: tahmin kapısı 15 s ve gösterinin süresi, görev 60 s (tahmin sorusuyla 75 s), çekirdek formül 10 s, seçmeli quiz maddesi 15 s, sayısal madde 40 s, kendi kelimelerinle alanı 30 s. Derinleşte her derinleş formülü, türetim adımı ve formüllü çözümlü örnek adımı 10 s, "Sıra sende" alanı 60 s. Etkileşim sözcükten pahalıdır: Hidrostatik'in `az-su-buyuk-kuvvet` görevi 122,3 s sürer ve bunun 75 s'si sabittir.

**Kapı için yerel `<details>`.** Klavye, ekran okuyucu ve JavaScript'siz çalışma hazır gelir. Başlığın kimliği ve düzeyi değişmez, kapı bölümün eski kimliğini taşır; mevcut bağlantılar bozulmaz. Tanıtım satırı da hesaplanır: ilk öğenin adı ve kalanların sayısı ("Pascal fıçısı ve tank havalandırma borusu · +3"); türetim kapısında derinleş formüllerinin adı da başa gelir.

**Kapının durumu geçmiş kaydındadır.** Yenilemede ve geri-ileri gezintisinde açık kapılar tarayıcı kaydırma konumunu geri yüklemeden ve ilk boyamadan önce açılır; sayfa bir saniye içinde ayrıştırılırsa ilk kare kapıyı açık ve öğrenciyi okuduğu yerin yakınında gösterir, sayfanın başı bir an bile görünmez. Bunu son kapının ardındaki küçük bir satır içi betik ayrıştırma sırasında yapar; sayfa betiği (modül) ilk boyamadan sonra çalışabildiği için orada açmak, telefonda önce sayfanın başını gösterip sonra bir ekran sıçratıyordu. Kayıttaki kimliklerden biri bu sayfanın bir kapısıysa başlıktaki bir betik boyamayı ayrıştırma bitene dek bekletir (`<link rel="expect" blocking="render">`, hedefi bilerek sayfada yok): tarayıcı eski konumu ayrıştırma bitince geri yükler, daha erken boyanan bir kare telefonda yine sayfanın başını gösteriyordu. Kapılar şablonda kimlikleri elle yazılarak çizilir; `Door` yalnızca `DOOR_IDS`ten türetilen `DoorId` kimliğini kabul eder ve betiğe aynı `DOOR_IDS` listesi yazılır; kayıtta kapı olmayan kimlikler, yeni ziyaret ve kapılar kapalıyken boyama beklemez. Bekleme en çok bir saniyedir: betik bağlantıyı bir saniye sonra kaldırır. Süre iki durumda dolar: HTML yavaş gelir ya da yüklü bir cihazda ayrıştırma bir saniyeden uzun sürer. O zaman sayfa boş kalmaz, ama bedeli yalnızca geç açılan kapı değildir: öğrenci ayrıştırma bitene dek sayfanın başını kapı kapalıyken görür, sonra görünüm bir kez eski konuma, kapı açıkken sıçrar. Sayfa yerleşirken kayma (sonradan giderildi): laboratuvar ve quiz canlanırken, betiğin açtığı düğmeler belirirken sayfa boy değiştiriyor, tarayıcı konumu birkaç yüz piksel daha kaydırıyordu; geç geri yüklemede de yumuşak kaydırma ayarı konumu baştan kaydırıyordu. Şimdi düğmeler yerlerinde ve kapalı çizilir, ada yuvaları hazır olana dek ayrılan yükseklikte tutulup bir kez bırakılır (`src/lib/layout/hold.ts`), yumuşak kaydırma yalnızca yüklemeden sonra geçerlidir. Chrome yenilemede eski konumu yükleme bitince bir kez daha piksel olarak uygular; yuvalar o an tutuluyorsa bu konum yanlıştır. Sayfa betiği ilk geri yükleme olmuşsa ve bir yuva tutuluyorsa bu yükleme için tarayıcının geri yüklemesini kapatır (`history.scrollRestoration`, yükleme bitince eski hâline döner); konumu betik tutmaz. Ada 5 s içinde gelmezse yuva bırakılır; ada sonra gelince yuvanın boy farkı ada yerleşene dek ölçülür ve yuva okurun üstündeyse o kadar kaydırılır (o süre boyunca tarayıcının kaydırma sabitlemesi kapalıdır, fark iki kez kapatılmaz). Safari'de denenmedi (kaydırma sabitlemesi yoktur; bırakmadaki boy farkını orada betik kaydırır). Kayıttaki başka anahtarlar korunur. Yeni ziyaret kapalı başlar. Kapıya, kapının içindeki öğeye ya da kapının kendisine giden bağlantıya tıklanınca betik kapıyı açar ve kaydırmayı tarayıcıya bırakır. Tıklama dışındaki parça gezintisinde (adres çubuğu, `location.hash`, parçalar arasında geri-ileri) tarayıcı kaydırmaya kapı kapalıyken başlar; betik kapıyı `hashchange` ile açınca çapa kaydırmasını bir kez yeniden yapar, kapı tıklamadaki yere iner. Kapının kendisine giden bağlantıyı Chromium açmaz (parça çapası `<details>` öğesinin içindeki bir öğeyse açar), kapalı kapılar sayfanın sonuna yakındır ve sayfa sonunda hedef üste gelemezdi; bu yüzden betik kapıyı her tarayıcıda açar. Yazdırırken bütün kapılar açılır, sonra eski durum geri gelir.

**Quizdeki yanılgı etiketi ve görevin açtığı kart bağlantıdır.** Yanlış cevaptan sonraki "Yaygın yanılgı" etiketi yanılgı kartına, tamamlanan görevin "Gerçek dünyada gör" bağlantısı gerçek dünya kartına götürür. Kartın kimliği `yanilgi-<kimlik>` ve `uygulama-<kimlik>`dir. Görevi artık var olmayan kart sıradan bir karttır.

## Reddedilen seçenekler

- **Tek bir derinlik bloğu.** Beş kapı yerine tek "Derinleş" kapısı, öğrenciye yanılgıyı okumak için türetimi de açtırırdı; kapılar öğrencinin merak ettiğini ayrı ayrı açmasına izin verir.
- **Kapıların ziyaretler arasında hatırlanması.** Hatırlanan kapı, geri dönen öğrenciye çekirdeğin değil geçmişte açtığı derinliğin gösterildiği bir sayfa verirdi ve sayfaya ziyaretler arası bir durum eklerdi; yalnızca aynı geçmiş kaydındaki durum tutulur.
- **Elle yazılan dakika.** Elle yazılan sayı içerikle birlikte güncellenmez; bu işin çıkış noktasıydı. Hesaplanan sayı içerik her değiştiğinde değişir.
- **İyimser zaman sabitleri.** Okuma hızını yüksek, etkileşim sürelerini kısa seçmek bütçeye daha çok içerik sığdırırdı, ama başlıktaki "8 dk" çoğu öğrenci için tutmazdı. Sabitler bu yüzden yavaş sayılmayacak bir hızda (160 sözcük/dakika) ve etkileşimler için gerçekçi sürelerle seçildi.
- **"Ek görevler" çekmecesi.** Çekirdekten çıkan görevleri sayfada ayrı bir çekmecede tutmak, derinleş katmanına süre bütçesi dışında bir yer açardı ve ikinci bir görev düzeni gerektirirdi. Çekirdeğe sığmayan görev bu işte sayfadan kaldırıldı (aşağıda).

## Kabul edilen sınırlar

**JavaScript olmadan kapının içine giden bağlantı.** Sayfa JavaScript olmadan okunur ve her kapı dokunuşla ya da klavyeyle açılır. Kapının içindeki bir öğeye giden bağlantı, `<details>` öğesini parça çapası için kendiliğinden açan tarayıcılarda (Chromium) hedefe iner; açmayan tarayıcıda en iyi ihtimalle kapıya iner. Betik bu boşluğu JavaScript açıkken kapatır, kapalıyken kapatamaz. Bu sürümde değiştirilmedi.

**Süre sabitleri ölçülmedi.** Sayı, dakikada 160 sözcük okuyan ve her etkileşimi bir kez, takılmadan yapan bir öğrencinin tahminidir. 160 sözcük/dakika ve 10, 15, 30, 40, 60 s'lik sabitler kullanım verisinden ya da gözlemden ayarlanmadı; derlemenin bütçeyi yargılaması bir ölçü değil, tutarlı bir cetvel sağlar. Başlıktaki dakika bu yüzden bir vaat değil, aynı yöntemle karşılaştırılabilir bir tahmindir. Çekirdek bütçesi sıkıdır: Hidrostatik'in çekirdeği 479,1 s (0,9 s payla), Bernoulli'nin 473,2 s (6,8 s payla). Çekirdeğe eklenen her cümle bütçeyi aşabilir. Gerçek kullanım verisiyle ayarlama bu işin dışındadır.

**Gizlenen metin sınırı sözcük sayısıdır, içerik kalitesi değil.** İpucu ya da hazır ayar açıklaması sınır içinde kalıp yine de çekirdeğin söylemediği bir şeyi söyleyebilir; bunu derleme değil yazar ve hakem tutar.

## Kaldırılan içerik

Çekirdeği bütçeye sığdırmak için aşağıdakiler sayfalardan kaldırıldı. Kimlikler, ileride bir ek görev özelliği yapılırsa aday olsunlar diye yazılır; bugün hiçbir yerde kullanılmazlar.

| Sayfa | Görev | Quiz maddesi | Yanılgı | Alan |
| --- | --- | --- | --- | --- |
| Hidrostatik Basınç (sürüm 3) | `yarim-kuvvet` (`su-kulesi` kartını açardı) | `q2` | | |
| Bernoulli Denklemi (sürüm 2) | `vakum` (`karburator` kartını açardı), `kavitasyon` (`kavitasyon` kartını açardı) | `q3`, `q4` | `equal-transit-time` (yalnızca Bernoulli sayfasının listesinden; `src/content/misconceptions/equal-transit-time.yaml` dosyası kaldı ve kanat kartı konuyu kendi cümlesiyle anlatır) | "Sıra sende" `mach` alanı (`v2` ve `dp` kaldı) |

Kartlar kaldı; kaldırılan görevleri açan kartlar (`su-kulesi`, `karburator`, `kavitasyon`) artık sıradan, baştan açık kartlardır. Bernoulli'nin `head` ve `stagnation` formülleri silinmedi, `depth: true` ile derinleşe alındı. Tekrar kartları (flashcard) kaldırılmadı. Quiz şeması en az dört madde istiyordu, bu iş onu üçe indirdi (Hidrostatik'te `q2` gidince üç madde kaldı); her yanılgı yine bir maddeyle sınanır.

## Sonuçlar

- Hidrostatik Basınç: çekirdek 479,1 s (8 dk), derinleş 419,8 s (+7 dk). Bernoulli: çekirdek 473,2 s (8 dk), derinleş 511,6 s (+9 dk). İkisi de bütçenin altındadır.
- Yeni kavram sayfası aynı bütçeyle derlenir. Çekirdeği taşan sayfa derlenmez ve iletide nereyi kısaltacağını görür; ayrıntı README'de.
- Uçtan uca testlerin listesi 828'den 806'ya indi (`playwright test --list`; atlananlar dahil): dört test (iki projede sekiz) kaldırılan içerikle gitti, yirmi dört test mobil projeden çıktı (yalnızca içerik, dosya ya da öznitelik okuyan testler `@cihazdan-bagimsiz` etiketiyle yalnızca masaüstünde koşar), kapı testleri eklendi (yenilemenin ilk karesi iki projede; geri-ileri, kayıttaki başka anahtarlar, parça gezinmesi ve yazdırma yalnızca masaüstünde) ve içerikle eşleşmeyen kayıt testi ikiye ayrıldı. Üç parçalı CI bölünmesi sürüyor; ölçülen parça süreleri yaklaşık 5,9, 3,8 ve 4,0 dakikadır. Birinci parça 6 dakikalık çizgiye yakındır; üçüncü sayfa eklenmeden önce yeniden ölçülmelidir. Sonradan: ADR-0004 ile liste 247 teste indi ve uçtan uca testler iki parçada koşar.
- Kapı içindeki içeriğe bakan her test önce `openDoors(page)` ile kapıları açar. Sayfa bütününü ölçen taramalardan axe ve %200 yazıdaki okunabilirlik denetimi kapılar kapalı ve açıkken ayrı sınanır. Yana taşma (360 ve 320 px, %130 ve %150 yazı) ile genişletilmiş metin aralığı denetimleri yalnızca kapılar açıkken ölçer: kapalı kapının yalnızca özeti çizilir ve özet açık kapıda da aynı yerde durur, açık sayfa kapalı sayfanın her kutusunu içerir.
