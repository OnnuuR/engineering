# Simülasyon notu: `boundarylayer` (levhada sınır tabaka ve ayrılma)

Sınır Tabaka ve Akış Ayrılması sayfasının simülasyonu (2026-12-23): aynı havada, aynı basınç yokuşunda iki levha; birinde sınır tabaka laminer, öbüründe ön kenardaki zımpara şeridiyle baştan türbülanslı.

**Neden yeni simülasyon.** `airfoil` sürtünmesiz akıştır: yüzeyin dibindeki yavaş akışkanı ve ayrılmayı bilmez. `walljet` ayrılma yerini hesaplamaz. Yüzeye dik hız dağılımını çizen bir simülasyon yoktu.

**Görüntü.** Levha boyunca beş hız tarağı durur; dişler hız okudur, en alttaki kalın ok yüzeyin dibidir (kalınlığın onda biri). Yokuş dikleşince bu ok tarak tarak kısalır, ayrılma noktasında bir noktaya iner, ötesinde ters döner. Her ayrılma noktasından altta duran basınç tepesine bir çizgi iner: akış oraya kadar tırmanmıştır.

**Karar.** Fizik `src/lib/physics/boundarylayer.ts`, tanım `src/lib/sim/boundarylayer.sim.ts`, görünüm `src/components/sims/boundarylayer/`. Kontroller: yokuşun dikliği k (dış hızın levhanın sonuna dek azalan payı, %0-60, adım %1) ve serbest akım hızı V (4-7 m/s, adım 0,5). k'nin adımı %1'dir: gösteride ayrılma noktaları küçük adımlarla yürür ve "yalnız laminer ayrılsın" görevini her hızda en az on altı değer tamamlar.

**Model.** Levha 1 m, hava ρ = 1,2 kg/m³, ν = 1,5·10⁻⁵ m²/s. Dış hız U = V(1 − kx/L) doğrusal azalır, basınç artışı ½ρ(V² − U²)'dir.

- Laminer ayrılma Thwaites yöntemiyle: λ = −0,09, yani dış hız %12,3 azalınca; V ve ν'den bağımsızdır. Birim testi tabaka denklemlerini doğrudan da çözer ve ayrılmayı aynı yerde (0,12) bulur.
- Türbülanslı ayrılma Stratford bağıntısıyla (katsayı 0,35, basınç eğrisi dışbükey), tabaka ön kenardan türbülanslı sayılarak: levhada dış hız %26-29 azalınca. Yaklaşıktır, ekranda "≈" ile yazılır. Head yöntemi aynı akışta, ölçütüne göre (H = 1,8-2,4) %30-44 verir. Sıra kesindir: bütün ızgarada türbülanslı nokta laminerinkinin en az 2,1 katı ilerdedir.
- Hız profili iki uç arasında geçiştir. Basınç sabitken laminerde sin(πη/2), türbülanslıda η^(1/7); ayrılmada iki tabakada da sin²(πη/2). İlki Blasius'a, sonuncusu Falkner-Skan ayrılma profiline 0,04'ten yakındır (birim testi). Laminerde geçişin payı Thwaites'in duvar kesmesidir; türbülanslıda Stratford oranının 1'den farkıdır, bu bir seçimdir.
- Ayrılma noktasından sonraki profil şemadır: geri akış 6 cm içinde sınırına yaklaşır, dış hızın üçte birini aşmaz. Oraya sayı yazılmaz.

**Aralıkların gerekçesi.** V en çok 7 m/s'dir: levhanın sonunda Re 467 000, pürüzsüz levhadaki geçişin (5·10⁵) altındadır. %60'ta laminer nokta 0,21 m'dedir, ilk iki tarağın arasında; daha dik yokuş onu ön kenara sıkıştırırdı.

**Ölçek.** Hız okları iki şeritte ve her durumda aynı ölçektedir; tepe Pa ile orantılıdır ve tam ölçeği 25 Pa'dır (en büyük artış 24,7 Pa). Şeritlerin düşey ölçeği ayrı ayrı büyütülmüştür: tarakların boyu, basınç sabitkenki kalınlıkla (laminerde √x, türbülanslıda x^0,8) orantılıdır, yokuş dikleşince değişmez. Yokuş yokken levhanın sonundaki ölçü gerçek kalınlığı yazar. 390 px telefonda gösteri sonunda iki ayrılma noktasının arası 60 pikselden, 320 px'te 48 pikselden çoktur.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) hız, pembe (`--c-mark`) geri akış, sarı (`--warn`) ayrılma noktası ve tepedeki yeri, mavi (`--c-static`) basınç artışı, kum rengi zımpara. Renkten bağımsız işaretler: geri akan ok ters yöne bakar, ayrılma noktası çizgiyle tepeye bağlıdır. Türbülanslı tabakanın dalgalı kenarı şematiktir.

**Kilit.** Kapı kapalıyken k ne olursa olsun düz levha çizilir; ayrılma noktaları, tırmanılan basınç ve dış hızın azalan payı tabloda "—" yazar.

**Bilinen sınırlar.** Basınç dağılımı verilmiş sayılır: ayrılan akışın yokuşu yatıştırması hesaplanmaz. Laminer ayrılma baloncuğu, geçişin yeri ve eğri yüzey yoktur. En yavaş havada laminer şeridin en alttaki oku telefonda birkaç pikseldir; ölçek bunun için değiştirilmez.
