# s düzlemi simülasyonu (`splane`)

## Neden yeni simülasyon

İkinci mertebe simülasyonunda öğrenci ζ ve ωₙ'yi oynatır: kutup çizilmez, kararsız cevap ve sıfır yoktur. PID'de sistem kararsız olabilir, ama nedeni haritada görünmez. Burada kontrol, kutup ile sıfırın haritadaki yerinin kendisidir; cevap onlardan okunur.

## Kapsam ve model

- `G(s) = ωₙ²(1 − s/z)/((s − σ)² + ω_d²)`, `ωₙ² = σ² + ω_d²`: bir eşlenik kutup çifti, en çok bir gerçek sıfır, kararlıyken son değer 1. σ gerçek kısmın kendisidir (solda eksi); dersin ikinci mertebe sayfasıyla köprü `σ = −ζωₙ`'dir.
- Sıfırsız cevap `src/lib/physics/secondorder.ts` içinden gelir (ζ'nin eksi değerleri kararsız kutuplardır); sıfırlı cevap `y = y₀ − y₀′/z`. Birim testi onu, G'nin pay ve paydasından yazılan durum denkleminin RK4 çözümüyle karşılaştırır.
- Sıfırın yeri tersiyle (1/z) ayarlanır. Kazanç son değeri 1'de tuttuğu için sıfır merkezden geçemez: z sıfıra giderken `s/z` büyür. 1/z ise 0'dan geçer; 0 "sıfır yok" demektir. Gösteride ○ bu yüzden haritanın sol kenarından çıkar, sağ kenarından girer.
- Aralıklar: σ −3 ile +0,5 ve ω_d 1,5 ile 4 rad/s (ikisi de 0,25'lik adımla, sürüklenen × kare ağda gezer), 1/z −0,5 ile +0,5 s (0,02'lik adım: bir adım eğriyi telefonda en çok 1,5 px oynatır, gösteri sıçramaz). 8415 durum. ω_d 1,5'in altına inmez: periyot 6 saniyelik grafiğe sığmaz, × de sıfırın yazısına binerdi.
- σ ≥ 0 geçersizlik bayrağıdır (`unstable`): zaman sabiti, oturma süresi ve son değer "—" yazılır. Tam eksendeki çift de PID sayfasındaki gibi kararsız sayılır; uyarısı büyümeden söz etmez. Periyot ve ilk hareket orada da gerçektir.
- Oturma süresi, ikinci mertebe sayfasındaki gibi, ±%2 bandına son giriştir ve eğriden aranır.
- Haritanın iki ekseni de rad/s ile yazılır: eşit ölçek, merkeze uzaklığı (ωₙ) düşey eksene uzaklıkla karşılaştırılabilir kılar.

## Çizim ve renkler

- Harita bir uçurumdur: sol yarı düz yeşil ("×: söner"), sağ yarı taralı kırmızı ("×: büyür"), kenar düşey eksendir ve dişleri sağı gösterir. Hükümler "×:" ile başlar, çünkü ○ için geçerli değildir.
- Turuncu kutbun işidir: ×'ler, eksenlere inen kılavuzları, kesikli zarf ve oturma süresinin bayrağı. Mavi sıfırınkidir: ○, cevap ile sıfırsız eşinin arası (sıfırın kattığı pay) ve ters başlangıcın dibi.
- Beyaz: basamak cevabı. Soluk beyaz: aynı kutupların sıfırsız cevabı; sıfır yokken çizilmez. Pembe: son değer 1 (PID ve ikinci mertebe sayfalarında da hedef pembedir).
- Üstteki × sürüklenir. Ortak tutamacın dolu dairesi ×'i örteceği için burada içi boş bir halkadır.
- Haritadan çıkan sıfır, çıktığı kenarda ok ve değerle yazılır.
- Kilitliyken harita çizilir; eğri, eşi, mavi alan, zarf, bayrak ve sonuçlar çizilmez. Tablodaki ad "İlk hareket"tir: ters başlangıç adı kapının cevabını söylerdi.

Ana etki: gösteride eğrinin başı 390 px'te 75 px, 320 px'te 73 px aşağıya döner; dip sıfır çizgisinin 23 ve 22 px altındadır.

## Bilinen sınırlar

- Eksenler sabittir (−1,3 ile 3,3 ve 0-6 s). Kararlı bütün durumlar ve eksendeki salınım içindedir; büyüyen cevap kırpılır, uzun oturma süresi sağ kenarda okla yazılır.
- Zarf, eğrinin gerçek sınırıdır ama boyu (e^(σt)'nin çarpanı) sıfırın yerine de bağlıdır; yalnızca üssü kutbundur. Lejant ve metin üsten söz eder.
- Tek kutup, gerçek kutup çifti ve ikiden çok kutup çizilmez; baskın kutup "Nerede bozulur?" başlığındadır.
- rad/s sıfırın yeri için de yazılır; 1/z'nin birimi s'dir.
