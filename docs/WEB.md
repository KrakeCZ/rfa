# AiChat Vision Lab V1

[Výkon, metodika a plán dalších etap](VISION-V1.md)

Tato stránka popisuje fotografie, FITS a uložená videa. Pro živý obraz otevři [kameru](https://krakecz.github.io/rfa/kamera/) a [její dokumentaci](KAMERA.md).

První dvojice snímků je předpočítaná. Kresba [target.svg](../assets/target.svg) je testovací obraz. Její verzi [pred.png](../assets/pred.png) ve velikosti 512 × 384 jsme vycentrovali do čtverce 512 × 512 s černým okolím, zpracovali sítí a uložili stejný výřez jako [po.png](../assets/po.png). Přetažením čáry porovnáváš jeden vstup s jeho výsledkem. Tlačítkem výpočtu můžeš pokus opakovat.

## Vyzkoušej vlastní fotografii

1. Na [stránce s fotkou](https://krakecz.github.io/rfa/#foto) klepni na **Vybrat fotku**. Zvol JPEG, PNG, WebP nebo AVIF do 256 MiB. Pod výběrem se zobrazí stav a rozměry načtené fotky. Pokud se nový soubor nepodaří otevřít, zůstane předchozí obraz. Stejný soubor lze vybrat znovu. Doporučujeme PNG, pokud je zdroj bezztrátový. Před sdílením vždy zkontroluj, zda se v obraze nenacházejí osobní údaje.
2. Pod porovnáním vyber režim a případně [stáhni model od poskytovatele](https://krakecz.github.io/rfa/#modely). Fast Retinex nepotřebuje váhy. Zero-DCE si může stáhnout ověřený soubor od autora. U velkých fotografií se výpočet spustí až po stisknutí tlačítka.
3. **Rychlý náhled** ve výchozím stavu platí pro náhled, plné rozlišení, Real-ESRGAN a uložené video. Volba **Automaticky** bere uložené měření daného modelu a bez něj použije CPU. Pro zvětšování se vyhodnocuje samostatné měření Real-ESRGAN. V roletě **Celá fotka a video** můžeš zvolit jiný výpočet pro celou fotku, video a Real-ESRGAN. Náhled se dál řídí hlavní volbou. K propojení se vrať přes **Stejně jako náhled**. Real-ESRGAN má navíc vlastní volbu **Stejně jako celá fotka**, automatiku i ruční výběr. Ruční výběry se pamatují podle modelu, u vlastního TFLite a Astro ONNX podle otisku. [Živá kamera](KAMERA.md) zůstává samostatná.
4. **Originální kvalita** je výchozí pro každou nově vloženou fotku. Rozměry pod tlačítkem odpovídají právě používanému vstupu po dekódování. Stiskni **Zpracovat fotku**. Zmenšené porovnání nahoře i velký výsledek dole nyní vycházejí ze stejného výpočtu. Uložení PNG na obou místech stáhne stejný soubor. Při přímém zápisu BigTIFF je výsledkem soubor na disku bez náhledu.
5. **Rychlý náhled** je výchozí na testovací kresbě. Používá nejvýše 512 px na delší straně a menší fotografie nezvětšuje. **Uložit náhled PNG** uloží rozměry uvedené pod tlačítkem náhledu. Pouhé přepnutí zpět na originální kvalitu zachová vstup. Změnu vstupu provede až tlačítko **Použít náhled jako vstup**.
6. V **Obraz a model** vyzkoušej RGB, odvozený jas YUV nebo černobílý režim. U MIRNetu DR volíš velikost dlaždice přímo pod výběrem modelu. Dostupné strany jsou 32, 48, 64, 96, 128, 160, 192, 256, 320, 384 a 400 px. Kamera si pamatuje vlastní volbu. U vlastního modelu volba **Rozlišení vstupu modelu** řídí také dlaždice, video a měření. [Nabídka velikostí](ADAPTERY.md#rozlišení-vstupu) závisí na otisku souboru. U ověřeného mirnet_dr.tflite můžeš přepnout do režimu MIRNet bez nového importu. Při 400 px se používá původní graf a spotřeba paměti stoupá. Vlastní model používá [stejné podmínky jako kamera](KAMERA.md#vlastní-model). Rychlý náhled reaguje na změnu síly, jasu, digitální expozice, kontrastu a gama okamžitě. Plnou fotku po změně nastavení zpracuj znovu.

Originální kvalita znamená zachování počtu pixelů. Výsledek je osmibitové RGB a použití modelu mění obsah. Původní komprese, hloubka RAW a EXIF se nepřenášejí. Chybí podpora DICOM, měření fyzikálních hodnot i diagnostická validace. Zesvětlení může zesílit šum, potlačit detail nebo vytvořit věrohodný artefakt. U RTG či PET/CT posuzuje originální data radiolog.

## Celá fotka a další model

Pod [fotografií](https://krakecz.github.io/rfa/#foto) vyber **Originální kvalita** a spusť zpracování. Rychlý náhled můžeš přeskočit. Web uloží osmibitové PNG v rozměrech vstupu do 64 milionů pixelů a nejvýše 16 384 px na straně. Na telefonu začni menší fotkou. Prohlížeč může mít nižší limit paměti nebo plátna. Průhlednost se sloučí s černým pozadím.

[Plán dlaždic](../assets/lab/tiles.js) nechá sousední vstupy překrýt přibližně o čtvrtinu šířky a výšky. Kraj doplní opakováním posledního pixelu. Nejdřív prolne sloupce do řádku, potom řádky do výstupu. Kontrast se nastaví jednou pro celou fotku. Model s globálním zpracováním může i tak vytvořit rozdíly mezi oblastmi. [Worker](../assets/lab/session.js) načte model jednou na úlohu, počítá po jedné dlaždici a po chybě akcelerace zopakuje rozpracovanou dlaždici na CPU.

1. Zvol třeba Zero-DCE a zpracuj celou fotku.
2. Ulož mezivýsledek. Klepni pod ním na **Použít výsledek jako vstup**, vyber další model a spusť nový výpočet. Pro rychlý pokus existuje také **Použít náhled jako vstup**, který přebírá nejvýše 512 px na delší straně.
3. **Vrátit originál** vrací první vstup. Nový import nebo zavření stránky zahodí předchozí pracovní obraz.

### Real-ESRGAN a QuickSRNet

V katalogu vyber [x2plus](https://huggingface.co/swyrocks/unfade-realesrgan-x2plus-onnx) pro nativní ×2 nebo [QuickSRNet Small](https://huggingface.co/qualcomm/QuickSRNetSmall) pro ×4. QuickSRNet načti jako celý ZIP ONNX float v0.70.0. Síť a data se čtou až po ověření otisku archivu. Modely mají společnou místní knihovnu a oddělené výsledky ručního měření. Výstup videa nastav samostatně. Menší násobek nezaručuje kratší běh.

V [sekci zvětšení](https://krakecz.github.io/rfa/#more) otevři odkaz na [ONNX převod od Heliosoph](https://huggingface.co/Heliosoph/realesrgan-onnx/tree/488e5dda07333179f229a6205d92135eea4c25e9), stáhni soubor a vyber ho ze zařízení. [Původní projekt](https://github.com/xinntao/Real-ESRGAN) a převod mají vlastní podmínky. Web kontroluje SHA-256 souboru před spuštěním. Váhy se na Pages nekopírují.

Model realesr-general-x4v3 zpracuje RGB dlaždice 128 × 128 v rozsahu 0 až 1 a vrací 512 × 512. Nativní režim 4× vytvoří 16krát více pixelů. Při volbě 2×, 3×, 5×, 6×, 7×, 8×, 16×, 24× a 32× prohlížeč po jednom průchodu sítí přepočítá velikost s vyhlazováním. Vyšší číslo nepřidává další pozorované detaily. Drobné struktury vzniklé dopočtem mohou být smyšlené. Pro kontrolu vždy uchovej originál.

**Podle Mpx · PNG** určuje horní mez počtu pixelů. **Využít maximum PNG** použije 64 Mpx. Obě volby vypnou přímý zápis a respektují také 16 384 px na straně a zvětšení do 32×. Rozměry se zaokrouhlují dolů. Pokud by se některá strana nezvětšila, zvol vyšší cíl nebo menší vstup. Například fotka 4 000 × 3 000 px se při 3× dostane na 108 Mpx. Cíl 48 Mpx vytvoří PNG 8 000 × 6 000 px. Před spuštěním zkontroluj odhad. U 64 Mpx zabere samotný RGBA obraz 256 MB a další paměť potřebuje model, vstup i export.

**Obraz pro Real-ESRGAN** má vlastní sílu a korekce. Při zpracování dalších modelů použij **Obraz a model**. Posuvník expozice násobí hodnoty RGB faktorem 2 na zvolenou mocninu EV. Kontrast má střed v polovině rozsahu, potom se přičte jas, omezí rozsah a aplikuje gama. Síla přimíchá originál. Automatický kontrast počítá u celé fotky jeden histogram po spojení dlaždic. Přímý zápis BigTIFF vyžaduje vypnutí automatického kontrastu. Ruční korekce fungují i na dlaždicích.

U ověřeného převodu x4v3 mají vstup i výstup stejné [symbolické názvy rozměrů ONNX](https://onnx.ai/onnx/repo-docs/ShapeAnnotationSemantics.html), přestože se velikost mění ze 128 na 512. Na WebGPU to vedlo k pokusu o opakované použití příliš malé paměti a následnému přechodu na CPU. Po kontrole otisku i přesného konce souboru upravujeme v paměti pro WebGPU a WebNN pouze názvy výstupních rozměrů. Zdrojový soubor a parametry sítě zůstávají beze změny. Worker kontroluje rozměry výstupu a u WebGPU také umístění výstupní paměti.

Porovnání stejné testovací dlaždice na CPU a WebGPU s lokálním souborem po sestavení webu a instalaci testovacích závislostí spustíš příkazem níže. Přepínač `--swiftshader` lze přidat pro kontrolu správnosti na softwarovém adaptéru. Test odmítne zálohu CPU.

```sh
python tests/webgpu.py --sr /cesta/realesr-general-x4v3.onnx
```

### Velké fotografie a přímý zápis

Výběr CPU, WebGPU nebo experimentálního WebNN je ve výchozím stavu společný. Při chybě akcelerace se rozpracovaná dlaždice nebo snímek zopakuje na další dostupné záloze. Zbytek úlohy pokračuje na úspěšném backendu. Pod výsledkem najdeš informaci o záloze. Požadavek na WebNN nezaručuje využití NPU.

- Vstup může mít až 210 Mpx a 32 768 px na delší straně. Prohlížeč musí rozbalit zdrojovou fotku. Už samotných 200 Mpx v RGBA zabere asi 800 MB a některé telefony takový vstup odmítnou. Zkontroluj rozměry vedle nadpisu.
- Nad limitem PNG se automaticky použije [BigTIFF](https://libtiff.gitlab.io/libtiff/specification/bigtiff.html). Lze ho zvolit i ručně pro menší výsledek. Vyžaduje [přímý zápis](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker), například v desktopovém Chrome nebo Edge. Vypni automatický kontrast a zvol nový soubor .tif. Otevřeš ho například pomocí libtiff nebo Python tifffile. Řetězení a náhled výsledku jsou dostupné u PNG.
- [Export](../assets/lab/large.js) zapisuje osmibitové RGB bez komprese po dlaždicích včetně okrajové výplně. Předem ověř volné místo podle zobrazené velikosti. U 200 Mpx při 4× počítej přibližně s 10 GB, při 24× s 350 GB. Zpracování může trvat hodiny. Nezavírej kartu.
- BigTIFF a přepočítané velikosti Real-ESRGAN využívají střed každé překrývající se dlaždice. Okraje poskytují kontext pro model. U 128px vstupu je střed 96 × 96 px. Limit je 250 000 dlaždic, pro PNG s prolínáním 12 000. U některých modelů mohou být spoje viditelné.

### Video

V [sekci videa](https://krakecz.github.io/rfa/#movie) vyber místní klip do 15 minut a 512 MiB. Začni několika sekundami s Fast Retinexem. Výběr modelu, barev, kontrastu, síly a výpočtu je stejný jako u fotky. [Převod](../assets/lab/video.js) používá WebCodecs a [Mediabunny 1.66.8](https://github.com/Vanilagy/mediabunny/tree/v1.66.8) pod [MPL 2.0](https://krakecz.github.io/rfa/assets/media/LICENSE.txt). Modul se načte při prvním použití z Pages. Není potřeba kamera ani mikrofon.

Zpracovává se hlavní obrazová stopa po snímcích do vstupního rozměru modelu, nejvýš 512 px na stranu. V roletě **Delší strana videa** můžeš omezit výstup na 480, 360, 256 nebo 128 px. Menší zdroj se nezvětšuje. Rozměry se zaokrouhlí dolů na sudá čísla. Výstup MP4 nebo WebM se vybírá podle dostupných kodeků. Hlavní zvuk se podle možností kopíruje nebo znovu kóduje. Po exportu se ověří přítomnost stop a délka zvuku s tolerancí 250 ms. Další stopy a popisná metadata se nepřenášejí. Výstup vzniká v RAM, ponech kartu otevřenou. Při potížích zkus kratší klip nebo jiný prohlížeč.

### FITS

[Čtečka a skládání](../assets/lab/fits.js) zvládají 1 až 64 předem zarovnaných expozic stejné velikosti do 8 Mpx, 72 MiB a 8192 px na stranu. Podpora zahrnuje nekomprimovaný 2D primární obraz s BITPIX 8, 16, 32, −32 a −64, BSCALE, BZERO a celočíselný BLANK. Rozšíření, datové kostky, automatická registrace a kalibrace se nezpracovávají. Používej stejnou fotometrickou stupnici a srovnatelné časy expozice.

Výpočet zachovává pořadí dat FITS, vynechá chybějící a nekonečné hodnoty a průběžně průměruje každou pozici. **Uložit FITS** uloží lineární průměr float64 s novou minimální hlavičkou bez původních údajů WCS. Ulož ho před spuštěním další úlohy. Zobrazení obrátí svislou osu a zvýrazní stíny funkcí asinh mezi odhady percentilů 0,5 a 99,9. Do dalších modelů přechází osmibitová verze. [Specifikace FITS](https://fits.gsfc.nasa.gov/fits_standard.html)

### WebNN a výběr zařízení

[Hardware a zálohy výpočtu](https://krakecz.github.io/rfa/#hwManager) sdílí laboratoř i kamera. Pořadí WebNN → WebGPU → CPU můžeš změnit na WebNN → CPU. Ruční volby WebGPU a CPU si své chování ponechají. Měření jednotlivých backendů v laboratoři probíhá bez přepnutí na zálohu. Kamera v protokolu rozlišuje požadovaný a použitý backend i důvod přepnutí.

- **Rychlý test zařízení** používá Fast Retinex bez vah a bez kamery. CPU zde měří barevnou matici v JavaScriptu. Každý backend dostane stejnou kresbu. Měří se pět průchodů po zahřátí včetně přenosu. Odchylka je nejvyšší průměrná absolutní chyba RGB z pěti průchodů proti CPU. Test nepřepisuje výběr modelu.
- **Procesor**. Ověřujeme načtení SIMD modulu Zero-DCE, možnost sdílené paměti, relaxed SIMD a JSPI. Konkrétní instrukce jako NEON nebo AVX vybírá běhové prostředí. [ONNX Runtime](https://onnxruntime.ai/docs/tutorials/web/env-flags-and-session-options.html) potřebuje pro více vláken izolovanou stránku a podporu sdílené paměti. Na Pages zapni **Zapnout izolaci a obnovit**. Stávající offline worker přidává COOP a COEP pro aplikaci a COEP pro její výpočetní workery. Stažení celé offline kopie je samostatné. Znovu otevři ostatní karty aplikace. Vypnutí se provádí stejným tlačítkem. Odebráním offline balíčku se zruší i tato volba. V rozbaleném ZIPu použij `python spustit.py`. V diagnostice od verze 1.3.1 zkontroluj zvlášť izolaci a sdílenou paměť stránky i výpočetního vlákna. JSON uvádí verzi, limit vláken a přítomnost řídícího service workeru. Výchozí limit je jedno vlákno. Vyšší limit platí jen pro ONNX na CPU. Po změně znovu změř model.
- **GPU**. Dostupnost rozhraní, získání adaptéru, shader-f16 a podskupiny jsou samostatné údaje. Diagnostika nevynucuje nižší přesnost. Software může emulovat GPU.
- **WebNN**. [Volbu zařízení provádí prohlížeč](https://www.w3.org/TR/webnn/). U ONNX kontrolujeme [výstup v MLTensoru](https://onnxruntime.ai/docs/tutorials/web/ep-webnn.html) a neřadíme nejistou delegaci mezi automatická doporučení. Celý graf na NPU nelze z těchto údajů prokázat.
- **Srovnání telefonů**. Ulož JSON z testu zařízení, potom měř stejný soubor modelu se stejnou velikostí vstupu na kresbě v kameře. U živého obrazu zvlášť porovnej medián, 95. percentil, stáří výsledku a počet úprav za sekundu. Poznamenej si prohlížeč a úsporný režim.

V laboratoři je výchozí automatická volba, v kameře CPU. Přímé grafy žádají akcelerovaný kontext WebNN a pro starší implementace uvádějí preferenci NPU. [Graf pro Fast Retinex a Zero-DCE](../assets/live/webnn.js) používá MLGraphBuilder, TFLite a MIRNet vyžadují pro WebNN [LiteRT s JSPI](https://github.com/google-ai-edge/LiteRT/blob/main/litert/js/packages/core/README.md) a relaxed SIMD. ONNX používá ONNX Runtime s možností rozdělení mezi WebNN a WASM. Označení WebNN u přímého grafu potvrzuje úspěch rozhraní. Nepotvrzuje konkrétní čip. U ONNX rozhraní vypisujeme jako požadavek, protože jednotlivé operace mohou běžet na CPU.

#### Jak číst výsledek od verze 1.2.4

**Požadavek ve WebNN** se uloží pro další úlohu v laboratoři i kameře. Pro přímé grafy zkusí automatika nejdřív NPU. Při nepodporované volbě zkusí GPU a pak výchozí kontext prohlížeče. Pokud první graf selže při sestavení nebo ohlásí jen CPU, zkusí se při prvním snímku také graf s preferencí GPU. Funkční graf na CPU zůstane dostupný, pokud druhá cesta nepomůže. U LiteRT a ONNX automatika žádá NPU. Volbou GPU lze porovnat druhou cestu ručně. [Standard WebNN](https://www.w3.org/TR/webnn/#api-ml) umožňuje vyjádřit preferenci akcelerace. Prohlížeč může konkrétní požadavek na zařízení ignorovat.

1. V JSON ověř `features.nnWindow` a `features.nnWorker`. Pokud obojí hlásí `absent` na HTTPS, daný prohlížeč rozhraní webu neposkytuje. Nativní aplikace může mít jiné možnosti. Počet vláken ONNX tuto dostupnost nezmění. Pole `checks` obsahuje zkoušky malé konvoluce s požadavkem na NPU, GPU a CPU včetně ověření výsledku. Po šesti sekundách se diagnostika WebNN označí jako nedokončená. Měření Fast Retinexu pokračuje nezávisle.
2. Pokud ve vlákně chybí úplné API nebo nelze vytvořit kontext a stránka API má, [lokální kanál](../assets/live/nn-window.js) umožní provést přímý graf na stránce. Platí jen pro Fast Retinex a ověřené Zero-DCE. Další přenos může zvýšit latenci. Zamítnutí přístupu se respektuje.
3. [Ztráta kontextu](https://www.w3.org/TR/webnn/#dom-mlcontext-lost) zneplatní graf a tenzory. U přímých grafů se aplikace jednou pokusí obnovit výpočet. Při exportu znovu zpracuje původní dlaždici či snímek, v živé kameře použije nový snímek. Při dalším selhání platí nastavené zálohy. Přísný benchmark v laboratoři nepřipustí žádnou takovou záměnu.
4. Vývojáři mohou po sestavení spustit `python tests/webnn.py` s volitelným `--zero cesta/k/Epoch99.pth`. Test vyžaduje Chromium s experimentálním WebNN a závislosti testů prohlížeče. Simuluje chybějící API ve vlákně a zruší dva skutečné kontexty nad testovacím proudem.

Každý graf může mít jinou podporu. `request` v řádku měření označuje požadavek. `devices` obsahuje pouze typy zveřejněné přes volitelné [MLGraph.devices](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/modules/ml/webnn/ml_graph.idl). Prázdný seznam znamená, že zařízení nešlo zjistit. U LiteRT čte [upravený zavaděč JSPI](../scripts/runtime.py) tuto vlastnost při sestavení. Pokud některá část údaj neposkytne, zařízení zůstává neurčené. ONNX tuto informaci neposkytuje přes naše rozhraní. Od verze 1.2.5 může potvrzený graf **WebNN · CPU** vyhrát stejně jako WebGPU nebo přímý výpočet na CPU. Rozhoduje nejnižší medián po kontrole přesnosti a stability. Nepotvrzenou delegaci a samostatnou zálohu automatika dál vyřadí. Dříve uložené volby zůstávají platné. Pro nové porovnání spusť měření v laboratoři znovu.

Na Windows zkus aktuální Edge nebo Chrome. Na macOS, iOS i Androidu vyzkoušej stejný postup. Pokud WebNN chybí nebo výpočet selže, aplikace nejprve zkusí WebGPU a při jeho selhání CPU. Pro srovnání můžeš samostatně zvolit WebGPU. Potřebná podpora v pracovním vlákně, ovladače a kodeky se liší podle platformy. [Dokumentace Microsoftu](https://learn.microsoft.com/en-us/windows/ai/directml/webnn-overview) · [WebNN](https://webnn.io/en/learn/get-started/installation)

## Astro ONNX

V [režimu pro fotky](https://krakecz.github.io/rfa/#astro) přijímá [worker](../assets/rt/astro-worker.js) jen šest obrazových souborů z [Cosmic Clarity](https://github.com/setiastro/cosmicclarity/releases/tag/Linux) se známým SHA-256. Volbu **Astro ONNX** lze zkusit i na testovací kresbě. Prohlížeč načte běhové prostředí až po ověření souboru a spuštění. [Sestavení](../scripts/astro.py) ověřuje balík ONNX Runtime Web 1.31.1 přes SHA-512 a přidá licenci i upozornění třetích stran. CPU používá jedno vlákno WebAssembly. Volba [WebGPU](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html) načte místní variantu ONNX Runtime s podporou GPU (přibližně 29 MB před kompresí) a požádá o výstup v paměti GPU. Při chybě nebo po 90 sekundách web zkusí stejný soubor jednou na CPU. Zejména u softwarového adaptéru může být rychlejší zvolit CPU rovnou. Samotný název poskytovatele nezaručuje provedení každé operace na GPU.

Vstup a výstup jsou RGB float32 v rozsahu 0 až 1 s tvarem [1,3,256,256]. Obrázek doplníme černým okrajem a po výpočtu ho opět odstraníme. Prohlížeč ukazuje samotný výstup sítě. Od postupu autora se může lišit příprava dat, práce s jasem i skládání dlaždic. Soubor superres_2x vrací 256 × 256, samotný graf rozměry nezdvojnásobí. Detektor stop vrací jedno skóre pro každý vstup a web jej jako obraz odmítne. Pro astrometrii či fotometrii zachovej původní data.

## Co se děje s vlastní fotkou

1. [app.js](../assets/app.js) dekóduje místní soubor přes ImageBitmap nebo místní adresu blob. Pro porovnání používá plátno s delší stranou do 512 px. Dlaždice pro plnou fotku čte přímo ze vstupu. Průhledné oblasti skládá na černou.
2. **Fast Retinex** vypočte v JavaScriptu, přes WebNN nebo ve WGSL stejnou kombinaci kontrastu a sytosti jako matice ve [zdrojovém filtru](SOUBORY.md). Zaokrouhlení nebo správa barev v zařízení mohou způsobit odchylku.
3. **Zero-DCE** spustí [worker](../assets/zero-worker.js) až na vyžádání. Podle nastavení použije WebNN ve společném workeru, WebAssembly nebo [WebGPU](../assets/live/webgpu.js). Stáhne [Epoch99.pth](https://raw.githubusercontent.com/Li-Chongyi/Zero-DCE/e0f4adc54d0f23348c4a9b84acc08fe8778d5bfd/Zero-DCE_code/snapshots/Epoch99.pth) z GitHubu autorů nebo přečte vybraný místní soubor. Kontroluje velikost a [SHA-256](KAMERA.md). Při neshodě se výpočet zastaví. Podmínky použití uvádějí [autoři Zero-DCE](https://github.com/Li-Chongyi/Zero-DCE#license).
4. Výpočet pracuje v paměti v prohlížeči. Skript neposílá obrázek, jméno souboru ani výstup na server. Při běžném otevření webu vidí GitHub Pages obvyklé síťové údaje požadavku. Při stažení vah je uvidí i poskytovatel modelu. Lze použít místní soubor. Na stránce nejsou analytické skripty.
5. Ovládání **Zastavit** ukončí worker. Při selhání se výsledek nepřepne na jiný filtr. Pokud prohlížeč nepodporuje WebAssembly SIMD, funguje stále předpočítaná ukázka a barevná matice.

## Proč je v repozitáři C

[zero.c](../engine/zero.c) provádí sedm konvolucí, navazující propojení vrstev, aproximaci tanh a osm úprav každého barevného kanálu. Vstup dělí na 64 dlaždic po 64 × 64 px. Okolí široké 7 bodů pokryje sedm konvolucí 3 × 3. Na vnější hraně obrazu se u každé vrstvy doplňují nuly. Vstup se při výpočtu nepřepisuje. Váhy s absolutní hodnotou menší než 10⁻³⁰ se vynulují kvůli pomalé aritmetice s velmi malými čísly.

[Společný čtecí modul](../assets/live/models.js) pro původní PyTorch formát čte pouze ověřený soubor `Epoch99.pth` o velikosti 320 017 B. Z 14 předem známých oblastí v něm přečte parametry sedmi vrstev. Nespouští Python ani dekódování pickle. V paměti prohodí pořadí rozměrů filtrů z OIHW na OHWI a připraví data pro WebAssembly. Tento pracovní blok je jen pro daný výpočet. Na server se neodesílá. Všech 79 416 parametrů FP32 se po změně pořadí přesně shodovalo s dříve otestovaným místním exportem. Převod [zerodce_512.tflite](https://huggingface.co/mlboydaisuke/zero-dce-litert/resolve/bebd79ce198baea5a9df22bc6c2ff5820dc6ab65/zerodce_512.tflite?download=true) (FP32, 336 156 B) zveřejnil [mlboydaisuke na Hugging Face](https://huggingface.co/mlboydaisuke/zero-dce-litert). Stáhni jej ručně a klepni na **Vybrat model**. Stránka bez tvého klepnutí Hugging Face nekontaktuje. Při automatickém načtení používá jen GitHub autorů.

Rozložení vah v souboru je pevně dané pro ověřený formát. Při změně exportu nestačí přepsat kontrolní součet. Je třeba ověřit graf, uložení všech parametrů, vstup, výstup a zopakovat porovnání. MIRNet vyžaduje vlastní implementaci nebo obecný interpret.

## Reprodukce testů

V kořeni repozitáře spusť s Pythonem 3.11 nebo vyšším a Node.js 22 nebo vyšším následující příkazy. Sestavení stáhne ověřené balíčky LiteRT.js a ONNX Runtime Web. Pro základní verzi bez LiteRT a ONNX přidej k prvnímu příkazu přepínač `--without-mirnet`.

```sh
python3 scripts/build.py
node tests/zero.mjs assets/zero.wasm
python3 -m http.server 8080 --directory _site
```

Otevři http://localhost:8080/ . Otevření souboru dvojklikem může blokovat požadavky na zdrojáky nebo výpočet ve workeru.

Přiložený modul byl sestaven pomocí `zig cc` ze Zig 0.14.1. Pro překlad se systémovým Clangem a wasm-ld použij `sh scripts/wasm.sh /tmp/zero.wasm`. Alternativně nastav `CC` na cestu ke skriptu, který volá `zig cc "$@"`. Pro kontrolu s původními vahami spusť tyto příkazy. Soubor ulož mimo repozitář.

```sh
curl -f 'https://raw.githubusercontent.com/Li-Chongyi/Zero-DCE/e0f4adc54d0f23348c4a9b84acc08fe8778d5bfd/Zero-DCE_code/snapshots/Epoch99.pth' -o /tmp/Epoch99.pth
node tests/camera.mjs /tmp/Epoch99.pth
```

Pokud už máš místní soubor `zerodce_512.tflite` se [známým SHA-256](KAMERA.md), můžeš navíc porovnat výpočet s LiteRT. Následující příkazy předpokládají jeho umístění v `/tmp`.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install ai-edge-litert==2.5.0 numpy
python tests/litert.py /tmp/zerodce_512.tflite assets/zero.wasm
```

[Test](../tests/litert.py) kontroluje SHA-256, tvar, typ, konečná čísla a rozdíly všech 786 432 kanálových hodnot každého snímku. Porovnává zaokrouhlené hodnoty 0 až 255 na CPU. V lokální zkoušce s LiteRT 2.5.0 a dodaným modulem vyšly tyto výsledky.

| Číselný vstup 512 × 512 | Počet odlišných hodnot | Nejvyšší absolutní rozdíl |
| --- | ---: | ---: |
| Barevný přechod | 7 | 1 |
| Tmavá náhodná data | 8 | 1 |
| Náhodná data v plném rozsahu | 6 | 1 |

Tyto testy ověřují shodu dvou výpočtů za daných podmínek. Nevypovídají o kvalitě rekonstrukce slabého světla, Androidu na konkrétním telefonu ani o fyzikálním původu světla.

[Mapa kódu](SOUBORY.md) · [Zpět na úvod](../README.md)

## MIRNet

Pro záložku [MIRNet](https://krakecz.github.io/rfa/#mirnet) jsme zpracovali tutéž kresbu pomocí `fixed_shape/mirnet_dr.tflite` z [vydání v0.1.0](https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/tag/v0.1.0) v LiteRT 2.5.0 na CPU. Prohlížeč zobrazí hotový výsledek, takže k porovnání nepotřebuje archiv se třemi modely. U vlastní fotografie můžeš spustit skutečný výpočet. Vyber soubor a rozlišení. Ověřený model se zpracuje stejně jako v kameře.

[Ověřovací skript](../tests/mirnet.py) zachová poměr stran. Vybere nejbližší pixely do velikosti 400 × 300, nahoře a dole doplní černý pruh o výšce 50 px, vydělí RGB hodnoty 255 a předá síti jeden obrázek. Výsledek po odstranění pruhů násobí 255, zaokrouhlí a ořízne. Web pro zobrazení přizpůsobí výřez velikosti původní kresby.

Ve výřezu vycházely před převodem hodnoty přibližně od −0,766 do 2,475. Celkem 59 966 ze 360 000 hodnot jednotlivých barevných kanálů leželo mimo interval 0 až 1. Při převodu na displej se proto ořízlo asi **16,7 % hodnot kanálů**. To může smazat rozdíly v jasných a tmavých místech. Číslo platí pro tuto kresbu, zvolený model a popsaný postup. Prvních 1 000 hodnot včetně černého okraje přitom bylo v rozsahu 0,087 až 0,201. Krátký vzorek tedy celý výstup nevystihuje.

Obě sítě pracovaly s odlišným rozlišením. Ukázka slouží k porovnání vzhledu. Pro porovnání přesnosti by bylo potřeba stejné zadání a referenční dobře exponovaný snímek.

Pro zopakování použij stejné prostředí jako výše. Následující příkaz ke stažení je volitelný a získá přibližně 139 MB z veřejného vydání autora převodu Sayaka Paula.

```sh
python -m pip install Pillow
curl -fL 'https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/download/v0.1.0/fixed_shape.zip' -o /tmp/fixed_shape.zip
python tests/mirnet.py /tmp/fixed_shape.zip
```

Skript zkontroluje SHA-256 archivu i vybraného modelu a porovná svůj výsledek se zveřejněným obrázkem. Vstupní obrázek si můžeš prohlédnout v [původním rozlišení](../assets/pred.png) a výstup v [rozlišení po ořezu](../assets/mirnet.png).

## Obnova BigTIFF

1. Vyber originální kvalitu a CPU pro export. Vypni automatický kontrast. U menší fotky zaškrtni přímý zápis BigTIFF. Otevři **Obnova BigTIFF · CPU** a povol uchování dlaždic. Vyber nový cílový soubor. Volba vyžaduje přímý zápis, OPFS, Web Locks a Web Crypto.
2. Vedle místa na cílovém disku počítej přibližně s další velikostí výstupu v prohlížeči. Při zahájení nové úlohy aplikace kontroluje odhad kvóty. Prohlížeč může data později odstranit. Stejný web v témže profilu má přístup k uloženým pixelům. U citlivých snímků ponech obnovu vypnutou.
3. Po zastavení nebo chybě otevři stejnou verzi na téže adrese ve stejném profilu prohlížeče, nastav shodný vstup, váhy, velikost, zpracování i hardware. Znovu povol obnovu. Vyber nový cíl. Aplikace zkontroluje otisk dekódovaných pixelů po blocích, otisk modelu, nastavení a geometrii. Cílový TIFF zapíše od začátku. Výpočet přeskočí pouze u ověřených RGB dlaždic. Poškozené dopočítá.
4. Existuje jediná pracovní sada. Při neshodě zůstane zachovaná. Po úspěšném zavření souboru se automaticky smaže. Kdykoliv mimo výpočet lze použít **Smazat pracovní data BigTIFF**. Tím se nesmaže knihovna modelů ani hotové exporty.
