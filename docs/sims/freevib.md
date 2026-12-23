# Simülasyon notu: `freevib` (serbest titreşim)

Tek Serbestlik Dereceli Sistem ve Doğal Frekans sayfasının simülasyonu (2026-12-23): aynı tavana asılı iki özdeş kütle-yay, yanlarında boş bir yay ve iki kütlenin ortak zaman eksenindeki eğrileri.

**Neden yeni simülasyon.** `resonance` kalıcı rejimdeki zorlanmış titreşimi, boyutsuz çözer: başlangıç anı, genliği seçilen bir bırakma ve kütle, yay, yerçekimi gibi boyutlu büyüklükler onda yoktur. Buradaki konu tam olarak bırakıldıktan sonraki ilk turlardır.

**Karar.** Fizik `src/lib/physics/freevib.ts`, tanım `src/lib/sim/freevib.sim.ts`, görünüm `src/components/sims/freevib/`. Kontroller: ikinci kütlenin genliği (10-60 mm, adım 1), kütle (1-4 kg, adım 0,1), yay katsayısı (200-400 N/m, adım 10). Birinci kütlenin genliği hep 20 mm'dir. Kütle ve yay ikisinde ortaktır: tek fark çekme miktarıdır.

**Model.** m·x″ + k·x = 0; x denge konumundan ölçülür, yukarı artı (dersin ortak kuralı). Kütle A kadar aşağı çekilip durgun bırakılır: x = −A·cos ωₙt. Ağırlık denge konumunu δ = mg/k kadar kaydırır ve denklemden düşer. Yay doğrusal, kütlesiz ve iki ucundan bağlıdır; genlik çökmeyi aşınca (δ en az 24,5 mm) yay basmaya geçer, bağ kopmaz.

**Aralıkların gerekçesi.** En hızlı salınım 3,18 Hz, en yavaşı 1,13 Hz'tir: 1 saniyelik eksene en yavaşın bir turu, en hızlının üç turu sığar. En büyük çökme 196 mm'dir; tavandan en aşağı çekilmiş kütleye dek bütün sahne tek ölçekte telefona sığar.

**Çizim.** Düşeyde tek ölçek vardır ve durumla değişmez: kütlenin yeri, eğrisi ve cetvel aynı milimetreyi kullanır. Denge çizgisi ekranda sabittir, yayın alt ucunun dengedeki yeridir; δ değişince tavanın alt yüzü iner çıkar. Bu yüzden tavan dolu bir döşeme olarak çizilir. Genlikler eşitken iki eğri üst üstedir: kalın mavinin üstünde ince turuncu.

**Hareket.** Kütleler çekildikleri yerde 2,5 s tutulur, birlikte bırakılır ve 1 saniyelik hareket 4 saniyede oynar; sahnede "yavaş gösterim" yazar. Ayar değişince kütleler yeniden çekilir. Eğriler oynatmayı beklemez. Hareket azaltılmışsa kare t = 0'dadır: kütleler çekilidir, eğriler ve düğümler tamdır.

**Telefonda ana etki.** 390 ve 320 px'te 60 mm'lik genlik 60 pikseldir, 20 mm'lik genliğin üç katı.

**Renklerin anlamı.** Mavi (`--c-static`) birinci kütle, turuncu (`--c-dynamic`) ikinci kütle, yeşil (`--c-elevation`) çökme cetveli, beyaz düğümler. Kütleler numaralıdır; eğriler kalınlıklarıyla da ayrılır. Kütlenin alanı kütleyle, yay telinin kalınlığı yay katsayısıyla orantılıdır.

**Kilit.** Kapı kapalıyken ikinci kütlenin eğrisi, düğümler, periyot ölçüsü ve süre yazıları çizilmez; tabloda yalnızca genlikler ve statik çökme yazar.

**Bilinen sınırlar.** Sönüm, yayın kendi kütlesi ve doğrusal olmayan yay modelde yoktur; sayfanın Derinleş bölümünde anılır. Küçük çökmede tavan sahnenin üst yarısını kaplar; ölçek bunun için değiştirilmez.
