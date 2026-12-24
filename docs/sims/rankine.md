# Simülasyon notu: `rankine` (Rankine çevrimi)

Rankine Çevrimi sayfasının simülasyonu (2026-12-23): T-s diyagramında doyma kubbesi ve çevrim, dört elemanlı şema, Rankine ve Carnot verim çubukları.

**Neden yeni simülasyon.** Faz değişimi, buhar tablosu ve sürekli akışlı elemanlar var olan simülasyonların hiçbirinde yoktur; `carnot` ideal gazlı bir pistonu ve dikdörtgen bir çevrimi çizer.

**Karar.** Fizik `src/lib/physics/rankine.ts`, tanım `src/lib/sim/rankine.sim.ts`, görünüm `src/components/sims/rankine/`. Kontroller: kondenser basıncı P_k (5-75 kPa, adım 5), türbin girişindeki sıcaklık T₃ (350-550 °C, adım 10), kazan basıncı P_b (3-14 MPa, adım 1).

**Aralıkların gerekçesi.** T₃ en az 350 °C'dir: 14 MPa'da su 337 °C'de kaynar, giriş her durumda kızgındır. P_b ≥ 3 MPa, T₃ ≤ 550 °C ve P_k ≤ 75 kPa iken türbin çıkışı her durumda ıslaktır (x₄ en çok 0,99); kızgın çıkışı model hata ile reddeder. P_b 14 MPa'da kesilir: 15 MPa ve 350 °C'de giriş doymaya çok yakındır, basınç artışı verimi düşürmeye başlar ve "basınç verimi artırır" cümlesi yanlış olurdu.

**Buhar tablosu.** `src/data/steam-table.json`, IAPWS-IF97'den PyPI'daki `iapws` 1.5.5 paketiyle `scripts/generate-steam-table.py` tarafından üretilir. Kaydırıcıların her adımı tablonun düğümüdür; düğümler arasında doğrusal ara değer bulunur (doymada basıncın logaritmasında). Birim testi ders kitabı noktalarını ve düğüm dışı noktaları %0,5 içinde sınar, üç çevrimi de paketin kendi izentropik pompası ve türbiniyle karşılaştırır.

**Çizim.** Enerji oklarının kalınlığı orantılıdır (3500 kJ/kg 44 piksel), ölçek sabittir. Pompanın oku bu ölçekte 0,04-0,2 pikseldir; görünsün diye 1 piksel çizilir ve sayfanın varsayımlarında yazar. Sıcaklık ekseni 0 °C'den başlar: çevrimin içi net iştir, altındaki alan atılan ısının tamamı değildir. 1 ile 2 aynı noktadadır (pompa suyu en çok yaklaşık 0,4 °C ısıtır). Kilitliyken çevrim, enerji okları, çubuklar ve değerler çizilmez.

**Telefonda ana etki.** 390 px'te türbinin oku yaklaşık 12, pompanınki 1 pikseldir; gösteri kondenser çizgisini 12 pikselden, verim çubuğunu 20 pikselden çok oynatır.

**Pompa payı.** Pompa işinin türbin işine oranı 3 MPa'da en çok %0,43, bütün ızgarada en çok %1,85'tir. "%1'den az" bu yüzden yalnızca kapının sorduğu 3 MPa için yazılır.

**Model varsayımları.** İzentropik pompa ve türbin, basınç kaybı yok, kondenserden doymuş sıvı çıkar, pompa işi v·ΔP'dir (izentropik işten farkı 0,05 kJ/kg'dan az).

**Renklerin anlamı.** Turuncu (`--c-dynamic`) alınan ısı, mavi (`--c-static`) atılan ısı, yeşil (`--c-elevation`) iş, gri (`--c-loss`) doyma kubbesi ve Carnot verimi. Kuruluk derecesi 0,90'ın altındayken kırmızı (`--bad`) yazılır; bu bir model sınırı değil tasarım ölçütüdür, bu yüzden geçerlilik uyarısı kullanılmaz.

**Bilinen sınırlar.** Ara ısıtma, ara buhar alma, türbin verimi ve basınç kaybı modelde yoktur; sayfada yalnızca anılır.
