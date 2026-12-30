# Vision Studio V1.0 · vývoj

Samostatné studio pro fotografie, živou kameru, video a astronomická data v prohlížeči. [Průvodce studiem](docs/STUDIO.md) · [Měření živého obrazu](docs/REALTIME.md) · [Astro Studio](https://krakecz.github.io/rfa/#sky) · [Fronta fotografií](https://krakecz.github.io/rfa/#batch) · [Video](https://krakecz.github.io/rfa/#movie)

Studio nabízí [obnovu uložené dávky po zavření karty](docs/STUDIO.md#pokračování-dávky-po-zavření-stránky), pozastavení dávky a opakování chyby, dlaždicové video do 4K, krátké zvětšení ×4, lineární TIFF RGB16, kalibrace a zarovnání FITS, vlastní vícetenzorové adaptéry ONNX a časované měření kamery. [VideoFrame](docs/REALTIME.md) je volitelný experiment pro Fast Retinex, MIRNet a vybrané RGB modely. Stabilitu kamery lze měřit až 12 hodin. Podpora kodeků a akcelerace závisí na zařízení. Označení V1.0 je cíl vývoje. Sestavení rozlišujeme pomocí otisku webu a commitu. Starší číslované tagy zůstávají v historii. Pro kompatibilitu zůstává původní jméno souboru ZIP.

**[Spustit aplikaci](https://krakecz.github.io/rfa/)** · [Uložit do telefonu pro práci bez sítě](https://krakecz.github.io/rfa/#offline) · [Vydání](https://github.com/KrakeCZ/rfa/releases) · **[Stáhnout aktuální offline ZIP](https://krakecz.github.io/rfa/AiChat-Vision-Lab-V1.zip)**

Pro aktuální sestavení stáhni ZIP z odkazu výše. GitHub Releases obsahují starší vydání. Archivy **Source code** a **Code → Download ZIP** slouží vývojářům. [Návod ke spuštění](docs/VISION-V1.md#offline-balíček-v1) · [ZIP aktuálního webu](https://krakecz.github.io/rfa/AiChat-Vision-Lab-V1.zip)

[Dávky, RAW a HDR](docs/VISION-V1.md#dávka-fotografií-a-vyvolání-raw) · [Měření výkonu, diagnostika a další etapy](docs/VISION-V1.md) · [Audit nasazení a omezení](docs/PRODUKCE.md)

**[Spustit živou kameru](https://krakecz.github.io/rfa/kamera/)** · [Návod ke kameře](docs/KAMERA.md) · **[Otevřít interaktivní ukázku](https://krakecz.github.io/rfa/)** · [Návod pro Android](docs/ANDROID.md) · [Mapa 19 souborů](docs/SOUBORY.md) · [Integrace](docs/INTEGRACE.md) · [6 promptů pro AI](docs/PROMPTY.md)

Prohlédni si, jak se na stejné kresbě liší **Zero-DCE 512**, **MIRNet** a barevný filtr Fast Retinex. Pro čtení kódu i vyzkoušení ukázky stačí prohlížeč. Vlastní snímky zpracovává zařízení. Stránka nenahrává fotografie na server.

| Původní kresba | Zero-DCE 512 | MIRNet DR |
| --- | --- | --- |
| ![Oranžové víčko na tmavomodré podložce](assets/pred.png) | ![Stejný výřez po zesvětlení sítí Zero-DCE](assets/po.png) | ![Stejná kresba po zpracování MIRNetem](assets/mirnet.png) |

Testovací [kresba víčka](assets/target.svg) ukazuje změnu barev a kontrastu. Jasnější skvrna sama nepotvrzuje vlastní svit předmětu. Z obrazu nelze určit radioaktivitu ani dávku. K pokusu stačí obyčejné oranžové víčko, bílý papír a dvě různá osvětlení.

## Výkon a obnova BigTIFF

Kamera při čekání na první výsledek zobrazí přímý obraz. Při pomalém výpočtu ponechá poslední dvojici s označením stáří. [Měření MIRNetu a postup pro telefon](docs/MIRNET.md).

Ve [fotografické laboratoři](https://krakecz.github.io/rfa/#performanceBox) vyber například MobileIE-6Ch a zapni izolaci. V části **Výkon a diagnostika** zvol **Porovnat vlákna CPU · ONNX**. Při stejné velikosti vstupu změříš dostupné limity 1, 2 a 4 v oddělených workerech. Výsledek a jednotlivé časy lze stáhnout v JSON. Test nemění nastavení. Pro Real-ESRGAN je tlačítko přímo u zvětšení.

Pro dlouhý export na CPU lze zapnout [obnovu BigTIFF](docs/WEB.md#obnova-bigtiff). Vyžaduje místo na místní kopii dlaždic a podporu přímého zápisu. Volba je ve výchozím stavu vypnutá.

Při otevření archivu MIRNet ověříme SHA-256 komprimované položky i rozbaleného modelu. Po úspěchu zůstane pro další výpočty a případné uložení do knihovny jen ověřený soubor `mirnet_dr.tflite` (37,2 MB). Každý nový výpočetní worker ověří jeho obsah před použitím. Původní ZIP na disku se nemění.

V [nastavení hardwaru](https://krakecz.github.io/rfa/kamera/#hwManager) můžeš zapnout izolaci stránky. Ulož rozdělanou práci, stránka se obnoví. Zkontroluj sdílenou paměť a zkus u stejného ONNX modelu 1, 2 a podle podpory 4 vlákna. Počet vláken je limit pro ONNX na CPU. V [kameře](https://krakecz.github.io/rfa/kamera/) použij **Porovnat a vybrat pro kameru** po volbě modelu a velikosti. Rychlý test hardwaru měří jen Fast Retinex.

[Podrobný postup](docs/KAMERA.md#výběr-výkonu) · [Další etapy](docs/PLAN-V1.md). V dávkách můžeš procházet soubory v samostatném okně a v podporovaných prohlížečích vybrat složku. Uživatelé offline kopie ji mohou [aktualizovat](https://krakecz.github.io/rfa/#offline) bez mazání knihovny.

## Noční studio V1

[Otestovat hardware](https://krakecz.github.io/rfa/#hwManager) · [Nastavit zálohy v kameře](https://krakecz.github.io/rfa/kamera/#hwManager) · [Jak číst výsledky](docs/WEB.md#webnn-a-výběr-zařízení)

Bez modelu můžeš změřit Fast Retinex na CPU, WebGPU a WebNN. Při selhání WebNN se standardně zkusí WebGPU a potom CPU. Pro měření ONNX s více vlákny rozbal offline ZIP, spusť v jeho složce `python spustit.py` (Python 3.9+) a otevři http://127.0.0.1:8080/.

[Živá kamera s histogramem](https://krakecz.github.io/rfa/kamera/#nightTools) · [Série 2 až 32 snímků](https://krakecz.github.io/rfa/kamera/#series) · [Skládání FITS](https://krakecz.github.io/rfa/#sky) · [Návod, testy a zdrojové moduly](docs/KAMERA.md#noční-studio-v1)

V Živých úpravách lze zapnout [adaptivní rozlišení náhledu](docs/REALTIME.md#adaptivní-rozlišení-náhledu). V panelu Hardware otestuješ předání GPU bufferů pro LiteRT a ONNX na malém grafu bez vah. Za chodu nastav odšumování, stabilizaci, tlumení blikání, digitální zisk a limit rychlosti. Ze stativu si vyzkoušej průměrování upravených náhledů do PNG. Ve fotolaboratoři zvol **Připnout výsledek vlevo** a přepni model. Vpravo se zpracuje stejný vstup. Připnutý náhled se při změně fotky uvolní. Model může zesílit šum a zakrýt detaily. Při zásahu ani navigaci na něj nespoléhej.

**[15 profilů pro noční snímky](docs/ADAPTERY.md)** · V laboratoři nebo kameře zvol **Vlastní model → Modely od autorů a převodníků**. Po stažení vyber soubor. Pro první zkoušku doporučujeme MobileIE, SCI nebo Multinex-Nano.

## Místní modely a offline provoz

**MIRNet DR** má v laboratoři i kameře 11 velikostí od 32 do 400 px. Rozměr dlaždice a rozměr výsledné fotografie jsou dvě různé volby. Fotka i video začínají na 128 px, kamera na 64 px. Obě volby se ukládají samostatně.

V režimu vybraného modelu otevři **Místní knihovna modelů** a ulož si kopii v prohlížeči. Pro fotku a video se obnoví společné nastavení jasu, expozice, kontrastu a gama. Živá kamera má vlastní nastavení. Na [stránce laboratoře](https://krakecz.github.io/rfa/#labTools) můžeš připravit i **Offline balíček · V1**. [Návod, soukromí a sestavení přenosné verze](docs/VISION-V1.md).

## Fotografie a astro modely

**[Vybrat fotku](https://krakecz.github.io/rfa/)** · [Tabulka modelů ke stažení](https://krakecz.github.io/rfa/#modely) · [Návod, testy a omezení](docs/WEB.md)

Porovnej stejnou fotku v Zero-DCE, MIRNetu, Fast Retinexu a vlastním TFLite. Pro DPRNet 512 a Zero-DCE FP16 zvol Vlastní model. V režimu Astro ONNX můžeš vyzkoušet šest ověřených obrazových sítí Cosmic Clarity. Vlastní fotografie začíná v režimu **Originální kvalita** s rozměry vstupu. **Rychlý náhled** má delší stranu do 512 px. V části **Kde zpracovat obraz** zvol výpočet zvlášť pro rychlý náhled a pro celou fotku s videem. Zvětšení má vlastní volbu u Real-ESRGAN. Pro měření a lékařské hodnocení zachovej původní data.

**[Vision Studio V1.0 · vývoj](https://krakecz.github.io/rfa/#labTools)** umí celou fotku do 210 Mpx s překryvem dlaždic (PNG do 64 Mpx, větší výstup přímo do BigTIFF), řetězení modelů, Real-ESRGAN x2plus ×2, x4v3 ×4, SwinIR-L ×4 a QuickSRNet Small ×4 s volbou výstupu 2× až 8×, 16×, 24×, 32× nebo podle Mpx, video s hlavní zvukovou stopou a průměrování zarovnaných FITS. V nastavení fotky a kamery můžeš kromě WebGPU zkusit experimentální WebNN. [Návod a limity](docs/WEB.md#celá-fotka-a-další-model)

## Vyzkoušej svůj model bez instalace

**[Otevřít vlastní TFLite](https://krakecz.github.io/rfa/kamera/?mode=custom)** · [Rozměry, barvy a návod k porovnání telefonů](docs/KAMERA.md#vlastni-tflite)

Vyber místní soubor `.tflite` do 128 MiB. Začni na stejné kresbě bez zapnutí kamery nebo spusť živý obraz. Pokud prohlížeč zpřístupní víc kamer, můžeš mezi nimi přepínat. Výsledek si ulož jako dvojici PNG a časy výpočtu jako JSON. Web nikam neposílá model ani záběry.

Model musí přijmout jeden obraz a vrátit jeden obraz téže velikosti. Podporujeme pevné rozměry od 4 do 1024 px na osu, RGB, BGR a šedou v NHWC nebo NCHW s typy float32, uint8 nebo int8. Ověř rozsah hodnot podle trénování. Používej vlastní exporty nebo důvěryhodné zdroje. SHA-256 v tomto režimu slouží k porovnání souborů.

## Vyzkoušej kameru v mobilu

**[Rychlý test v šeru](https://krakecz.github.io/rfa/kamera/?profile=lowlight)** zapne předvolbu Zero-DCE 64 px. Kameru spouštíš ručně. Tlačítko **Vypnout šero** vrátí automatické rozlišení i během snímání. **Přímý obraz** ukáže video bez čekání na výpočet. [Test černé, šumu a šedých ploch](docs/KOMPATIBILITA.md#co-udělá-model-ve-tmě) ukazuje, proč může zesvětlený obraz klamat.

Klepni na [Živá kamera](https://krakecz.github.io/rfa/kamera/), zvol **Zero-DCE** a stiskni **Spustit kameru**. Po povolení kamery porovnej posuvníkem dva pohledy na stejný snímek. Tlačítko **Zmrazit** uvolní kameru a umožní uložení dvojice PNG. Pro **MIRNet** vyber místní model nebo původní archiv podle [návodu](docs/KAMERA.md). Obraz zůstává v prohlížeči.

### Ovládání v šeru

Web se otevírá ve tmavém režimu. Slunce v záhlaví přepne obě stránky na světlou verzi. Pod živým obrazem najdeš zoom a dostupná nastavení expozice. Když kamera vlastní zoom nenabídne, můžeš zvětšit střed obrazu výřezem.

V části **Obraz** vyzkoušej RGB, úpravu jasu Y se zachováním barev nebo černobílý náhled. Jas počítáme z RGB obrazu prohlížeče. U MIRNetu zkus pro rychlost 32 px. Vlastní model i MIRNet nabízejí ruční nastavení rozsahu. [WebGPU se zálohou na CPU](docs/KAMERA.md#jak-ověřit-webgpu) můžeš vyzkoušet u všech režimů kamery a fotografií včetně Astro ONNX. Výsledky si můžeš porovnat v JSON pro všechny čtyři režimy.

**[Porovnat výkon bez kamery](https://krakecz.github.io/rfa/kamera/#benchmark)** · **[Kompatibilita, měření a postup pro telefony](docs/KOMPATIBILITA.md)** · [Automatické testy prohlížečů](https://github.com/KrakeCZ/rfa/actions/workflows/pages.yml)

## Kde začít

| Co chceš udělat | Co otevřít |
| --- | --- |
| Porovnat vlastní fotku | [Ukázka v prohlížeči](https://krakecz.github.io/rfa/#ukazka) |
| Najít přepínač v AiChatu nebo importovat model | [ObjectDetector Studio a AI Result Hub](docs/ANDROID.md) |
| Porozumět třídám a najít řádky v Kotlinu | [Průvodce zdrojovým kódem](docs/SOUBORY.md) |
| Přidat náhled do vlastní aplikace | [Postup a malý příklad v Kotlinu](docs/INTEGRACE.md) |
| Zapojit AI do úprav nebo ladění | [Šest připravených zadání](docs/PROMPTY.md) |
| Opakovat kontrolu proti LiteRT | [Webový výpočet a ověření](docs/WEB.md) |

## Co je v repozitáři

- [repo/](repo/) obsahuje výběr 19 původních souborů včetně [licence](repo/LICENSE) z [KrakeCZ/aichat, c5db47f](https://github.com/KrakeCZ/aichat/commit/c5db47f1d36b7a4e8d805f8518fb4c17743ed5e4). Je to výukový výběr. Sestavení celé aplikace vyžaduje [úplný projekt](https://github.com/KrakeCZ/aichat/tree/c5db47f1d36b7a4e8d805f8518fb4c17743ed5e4/examples/llama.android) s Git LFS. Shodu souborů ověříš podle [GIT_BLOBS.txt](GIT_BLOBS.txt).
- [docs/](docs/) obsahuje návody v češtině. Web stejnou mapu kódu a prompty načítá při sestavení.
- [engine/zero.c](engine/zero.c) a [webový worker](assets/zero-worker.js) přidávají lokální ukázku konkrétního exportu Zero-DCE. Jde o výpočet pro web napsaný zvlášť. Android používá LiteRT.
- [GitHub Actions](https://github.com/KrakeCZ/rfa/actions) ověřují zdrojové soubory a sestavují statický web. V repozitáři nejsou APK, váhy modelů ani soukromá videa.

## Modely

**Zero-DCE** · Prohlížeč pro fotku i kameru načte [Epoch99.pth](https://raw.githubusercontent.com/Li-Chongyi/Zero-DCE/e0f4adc54d0f23348c4a9b84acc08fe8778d5bfd/Zero-DCE_code/snapshots/Epoch99.pth) přímo z [projektu autorů](https://github.com/Li-Chongyi/Zero-DCE) až po spuštění výpočtu. Stačí 320 kB. Můžeš také vybrat soubor z telefonu. Autoři uvádějí [nekomerční využití a akademický výzkum](https://github.com/Li-Chongyi/Zero-DCE#license). Před použitím mimo tento rámec si vyjasni oprávnění s autory.

**Zero-DCE pro TFLite** · [zerodce_512.tflite](https://huggingface.co/mlboydaisuke/zero-dce-litert/resolve/bebd79ce198baea5a9df22bc6c2ff5820dc6ab65/zerodce_512.tflite?download=true) (FP32, 336 kB) zveřejnil [mlboydaisuke na Hugging Face](https://huggingface.co/mlboydaisuke/zero-dce-litert). Soubor stáhni ručně a vyber v předvolbě Zero-DCE, ve Vlastní model nebo v Androidu. Ověř podmínky původního projektu i převodu.

**MIRNet DR** · [Původní projekt MIRNet](https://github.com/swz30/MIRNet#other-implementations) odkazuje v části *Other Implementations* na převod Sayaka Paula. Pro [kameru](docs/KAMERA.md) zvol jeho [vydání TFLite v0.1.0](https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/tag/v0.1.0) a načti soubor ze svého zařízení. Jde o samostatnou implementaci. [Testovací obrázek](https://krakecz.github.io/rfa/#mirnet) už je zpracovaný. [Výpočet lze zopakovat](tests/mirnet.py).

**Původ a licence** · RFA neposkytuje váhy. U předvoleb Zero-DCE a MIRNet se ověřuje [velikost a SHA-256](assets/live/models.js). [Sestavení webu](scripts/build.py) odmítne běžné modelové soubory a archivy. Větší soubory WebAssembly na Pages patří ke knihovnám [LiteRT.js](vendor/LiteRT-LICENSE.txt) a [ONNX Runtime Web](scripts/astro.py). Licence zdrojů AiChatu se na externí modely nevztahuje. Před integrací ověř podmínky konkrétních vah a implementace. [Fast Retinex](docs/ANDROID.md) funguje bez modelu.

[Modely a hromadný import](https://krakecz.github.io/rfa/#modely) umožňují vložit celou složku nebo více souborů a uložit výběr do místních knihoven. [Postup a omezení](docs/STUDIO.md) zahrnují také experimentální RealBasicVSR ×4 s tří­snímkovým oknem pro video.
