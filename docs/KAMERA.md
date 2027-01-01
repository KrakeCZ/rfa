# Živá kamera s nočním režimem

**[Otevřít kameru](https://krakecz.github.io/rfa/kamera/)** · [Zdroj stránky](../web/kamera/index.html) · [Ovládání](../assets/live/camera.js) · [Výpočetní vlákno](../assets/rt/camera-worker.js)

[Kompatibilita s prohlížeči a výsledky testů](KOMPATIBILITA.md)

## Noční studio V1

[Otevřít živé úpravy](https://krakecz.github.io/rfa/kamera/#nightTools) · [Skládání snímků](https://krakecz.github.io/rfa/kamera/#series) · [Astro FITS](https://krakecz.github.io/rfa/#sky)

Na velkém displeji jsou vlevo histogram a živé úpravy, uprostřed obraz a vpravo model s nastavením. Na telefonu rozbal pod obrazem **Živé úpravy**. Při posouvání zůstává v této části malý upravený náhled. Pro rychlé porovnání s videem bez filtrů použij **Přímý obraz**. Pro monochromatický výstup vyber v části **Obraz** volbu **Y · černobíle**.

1. Začni s Fast Retinex bez vah nebo se Zero-DCE v šeru. Histogram ukazuje rozložení jasu vzorků na vstupu modelu, před úpravou. Počet vzorků v každém ze 64 sloupců je zobrazen odmocninovou stupnicí. Nejde o měření osvětlení.
2. Vyzkoušej odšumování 40 % a stabilizaci 50 %. Sleduj okraj pohybujícího se předmětu. Pokud za ním zůstává stopa, stáhni odšumování. Stabilizace kompenzuje drobné posuny výřezem na obou stranách srovnání. Neporadí si s rotací, velkým pohybem, opakujícími se vzory ani chybějící strukturou.
3. **Tlumení blikání** omezuje kolísání celkového jasu, výkon korekce je nejvýše ±18 %. **Automatický digitální zisk** zesvětlí tmavý obraz nejvýše 2× před modelem. Může zvýšit šum i přepaly. Pruhy od osvětlení mohou zůstat. Tyto volby nemění závěrku ani ISO. Hardwarové ovladače závisejí na prohlížeči a objektivu.
4. Filtry jsou zpočátku vypnuté. Hodnoty se mění u dalších zpracovaných snímků a pamatují se pro kameru v tomto prohlížeči. **Vynulovat** obnoví živé úpravy a limit rychlosti. Limit omezuje frekvenci zpracování bez fronty starých snímků. Volba modelu, ovladače výpočtu nebo grafu MIRNet může kameru znovu otevřít.
5. Na stativu vypni stabilizaci a časové odšumování. Vyber **Skládání snímků**, nastav 2 až 32 snímků a spusť sérii. Rychlý náhled lze přepínat během série. Ukládá se průměr upravených 8bitových snímků v rozlišení náhledu jako PNG. Předchozí výsledek zůstane do dokončení nové série nebo ručního smazání. Změna živých úprav, výpadek nebo přepnutí kamery zruší nedokončenou sérii. Pohyb může rozmazat obraz. Po zavření stránky se neuložené snímky ztratí.
6. Pro astrofotografie použij předem zarovnané FITS. V laboratoři před spuštěním zaškrtni rychlý náhled do 384 px. Zobrazuje jen výběr pixelů s vlastním kontrastem, drobné hvězdy mohou chybět. Uložený FITS obsahuje průměr v plném rozlišení bez této úpravy.

### Pro vývojáře

[Samostatný modul](../assets/live/night.js) nemá závislosti na DOM. Funkce `nightFilter()` vrátí procesor pro jediný proud. Přebírá RGBA, rozměry a nastavení s časem v ms a identifikátorem série. Mění RGB na místě. Vrací digitální zisk a parametry společného výřezu. Při změně geometrie, nastavení, přerušení nebo velkém skoku jasu se historie zahodí. Pohyb odhaduje hledáním posunu podle vzorků jasu. Před přimícháním předchozího výsledku se kontrolují místní rozdíly bloků a barevných kanálů. Výpočet běží před modelem ve stejném workeru. Při pomalém modelu s rozestupem alespoň 750 ms se snímky neprolínají.

[Průměrování série](../assets/live/stack-worker.js) běží ve vlastním workeru s jedním nevyřízeným snímkem a 16bitovým součtem. Při 32 snímcích je nejvyšší součet 8160. [Testy výpočtu](../tests/night.mjs) spustíš příkazem `node tests/night.mjs`. [Prohlížečové testy](../tests/night.py) ověřují i změnu nastavení, zrušení a zachování výsledku. V diagnostickém JSON najdeš volby pod `night` a poslední odhad pod `tracking`.

V Chromiu na Linuxu se Zero-DCE 64 na CPU při náhledu 360 × 200 a odšumování 100 % klesla časová směrodatná odchylka jasu ve statickém výřezu přibližně z 19,6 na 10,6 ze 255. Měření používá tři syntetické série s nezávislým šumem. Slabě kontrastní pohyb o pixel za snímek stále zanechával stopu. Výsledek závisí na senzoru, kompresi a scéně. Náhled má zpoždění a může přidat nebo potlačit detaily. Nespoléhej na něj při záchranném zásahu, navigaci nebo rozhodování o bezpečnosti.

## Zkouška v šeru

[Rychlý test v šeru](https://krakecz.github.io/rfa/kamera/?profile=lowlight) nastaví Zero-DCE 64 px, náhled 360 px, RGB, sílu 100 % a vypne automatický kontrast. Použije už vybraný ověřený model Zero-DCE nebo při spuštění stáhne původní váhy. **Vypnout šero** vrátí výpočet a náhled z 64 a 360 px na automatiku. Funguje i za chodu bez opětovného otevření kamery. Vlastní barvy, sílu a zvolený procesor zachová. Pokud jsi změnil nastavení nebo vybral 64 px ručně, tlačítko se jmenuje **Vypnout 64 px**. Jinou velikost náhledu než 360 px ponechá beze změny. Po vypnutí předvolby se z adresy odstraní parametr `profile=lowlight`. Automatika může podle výkonu opět zvolit 64 px. Konkrétní velikost nastavíš v **Rozlišení výpočtu**.

Tlačítko **Přímý obraz** zobrazí video z prohlížeče bez digitálního výřezu stránky. Výpočet pokračuje na pozadí. Přes **Porovnat** se vrátíš k oběma verzím stejného snímku. Web žádný obraz do videohovoru neposílá.

| Stav | Co znamená |
| --- | --- |
| Živě | Na obrazovce je zpracovaná dvojice. Stáří se počítá od převzetí snímku prohlížečem. Prodlevu senzoru a displeje tím nezměříš. |
| Zpoždění | Poslední dvojice zůstane vidět s upozorněním během výpočtu. Dvojice je stará alespoň 750 ms. Přepni na přímý obraz nebo zkus menší výpočet. |
| Výpadek | Prohlížeč oznámil přerušení nebo sekundu nedodal nový snímek. Náhled se zakryje a opožděné odpovědi se zahodí. Po jedné a třech sekundách bez snímku se aplikace pokusí obnovit odběr ze stejného aktivního přenosu. Pozastavené přehrávání znovu spustí. Po pěti sekundách bez snímku se uvolní kamera. |
| Zmrazeno | Porovnání je zastavené a kamera vypnutá. |

Časy kontrolujeme přibližně po 125 ms. Jde o orientační limity rozhraní. Ovladač může posílat stále stejný obraz jako nové snímky. Při zablokování hlavního vlákna se zastaví i kontrola.

Z RGB vstupu před filtrem odhadujeme podíl tmavých a světlých vzorků. Jas počítáme jako 0,299 R + 0,587 G + 0,114 B. Hranice jsou ≤ 8 a ≥ 247 na stupnici 0–255. Od 90 % po zaokrouhlení upozorníme na šum nebo přepal. Tmavá plocha může být i správně exponovaná. [Pokus s černým vstupem a šumem](KOMPATIBILITA.md#co-udělá-model-ve-tmě) ukazuje omezení této úpravy. Web nezjišťuje přítomnost osoby, překážky ani bezpečnou cestu. Používej ho k experimentům mimo nebezpečí.

V JSON najdeš čas mezi předáním snímku stránce a začátkem kreslení výsledku (`browserFrameMs`), úrovně vstupu poslední úpravy (`inputLevels`), stav porovnání (`previewState`), počet výpadků (`sourceGaps`), pokusů o obnovu (`sourceRetries`), výpadků s obnoveným přísunem snímků po pokusu (`sourceRecoveries`) a počet výsledků starých při převzetí alespoň 750 ms (`slowFrames`). Při výpadku zůstávají poslední naměřené hodnoty a `previewFps` je prázdné.

## První minuta

1. Otevři odkaz v běžném prohlížeči přes HTTPS. Po načtení vidíš ukázkovou kresbu. Při otevření se kamera nezapíná.
2. Vyber **Zero-DCE**, nech automatické rozlišení, klepni na **Spustit kameru** a povol kameru. Při prvním spuštění si web vyžádá soubor Epoch99.pth přímo z GitHubu autorů Zero-DCE. Pro pokus bez stahování modelu můžeš zvolit **Fast Retinex**.
3. Počkej na označení **Živě**. Posuň čáru až k okraji pro srovnání celého snímku. Vlevo je původní záběr z prohlížeče, vpravo jeho úprava. Šipky přepínají přední a zadní kameru, pokud to zařízení umožní.
4. Klepni na **Zmrazit**. Kamera se vypne a poslední porovnání zůstane na obrazovce. Volba **Uložit dvojici PNG** uloží oba pohledy do jediného obrázku. **Smazat snímek** odstraní dvojici ze stránky. Případná už stažená kopie zůstává v telefonu.

Pro pokus se hodí běžné oranžové víčko a list papíru ve dvou různých osvětleních. Počítej s automatickou expozicí a vyvážením bílé v telefonu. Porovnávej vždy oba pohledy ze stejného okamžiku. Jasná skvrna může být odlesk nebo zesílený šum. Náhled nedokládá vlastní svit ani přítomnost ionizujícího záření a neslouží k určení dávky.

## Volba modelu z úložiště

| Režim | Soubor | Jak začít |
| --- | --- | --- |
| [Vlastní model](https://krakecz.github.io/rfa/kamera/?mode=custom) | Místní `.tflite` do 128 MiB | Vyber důvěryhodný soubor a zkus ho nejdřív na kresbě. |
| Fast Retinex | Žádný | Úprava kontrastu a sytosti pomocí matice. Hluboké stíny může oříznout na černou. |
| Zero-DCE | [Epoch99.pth](https://raw.githubusercontent.com/Li-Chongyi/Zero-DCE/e0f4adc54d0f23348c4a9b84acc08fe8778d5bfd/Zero-DCE_code/snapshots/Epoch99.pth) · 320 017 B | Automatické načtení při spuštění nebo **Vybrat soubor** a otevřít místní kopii. |
| Zero-DCE 512 FP32 | [zerodce_512.tflite](https://huggingface.co/mlboydaisuke/zero-dce-litert/resolve/bebd79ce198baea5a9df22bc6c2ff5820dc6ab65/zerodce_512.tflite?download=true) · 336 156 B | Převod od [mlboydaisuke na Hugging Face](https://huggingface.co/mlboydaisuke/zero-dce-litert). Po stažení zvol **Vybrat soubor**. |
| MIRNet DR | [fixed_shape.zip](https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/download/v0.1.0/fixed_shape.zip) · 138 883 205 B | **Vybrat soubor** a zvolit celý původní archiv nebo vybalený `mirnet_dr.tflite` o velikosti 37 236 000 B. Začni na 64 × 64. |

[Autoři Zero-DCE](https://github.com/Li-Chongyi/Zero-DCE#license) uvádějí nekomerční akademické využití. [Projekt MIRNet](https://github.com/swz30/MIRNet#other-implementations) odkazuje na [TFLite od Sayaka Paula](https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/tag/v0.1.0), který vychází z [implementace Soumika Rakshita](https://github.com/soumik12345/MIRNet). Jde o samostatný převod, který má vlastní zdroj. Stažení od autorů samo o sobě neuděluje oprávnění k další distribuci ani ke komerčnímu použití.

Hugging Face se otevře pouze přes ruční odkaz. Předvolba **Zero-DCE** používá pro původní soubor i převod stejný optimalizovaný výpočet. Pro spuštění celého grafu v LiteRT otevři převod v režimu **Vlastní model**. Pevný vstup 512 × 512 je mnohem náročnější. Při zavedení modelu [ověří velikost a SHA-256](../assets/live/models.js). Z archivu čte pouze konkrétní komprimovanou položku na známém místě, ověří ji před rozbalením a ověří obsah znovu po rozbalení. Pokud prohlížeč nepodporuje `deflate-raw`, vyber rozbalený soubor.

| Ověřovaná data | SHA-256 |
| --- | --- |
| Zero-DCE Epoch99.pth | `a4395acb874f320375d9704997cef874eaaaaa26a1777ceb29a92b70f74c3612` |
| Zero-DCE FP32 z Hugging Face | `5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1` |
| MIRNet DR | `bd9fc6274f55154a1f4d03fa01d166bfa0ce27c2cda46f0d9256e598dcb93b8b` |
| Komprimovaná položka MIRNet DR | `556342232d87eb0d4447f1f8e0b038277ad3fde29bd4e95f1fb9bf62ed335fd5` |

## Ovládání kamery

1. Začni s [Fast Retinex](https://krakecz.github.io/rfa/kamera/?mode=fast). Po udělení oprávnění otevři **Expozice a ISO**. V části **Co umí tento prohlížeč?** uvidíš možnosti aktivní kamery. Ověř zvlášť přední a zadní objektiv.
2. **Zoom kamery** mění údaj `zoom` na zvolené stopě. Optické zvětšení není zaručeno. **Digitální výřez** přibližuje střed snímku 1× až 4× pro obě poloviny. Žádné nové detaily tím nevzniknou.
3. Pro běžnou scénu ponech automatiku a zkus malou korekci EV. Pro stabilní scénu může pomoci ruční čas expozice. Hodnota času má jednotky hlášené zařízením. Různé ovladače mohou použít různé jednotky. Vyšší ISO může zvýraznit šum, delší čas pohybovou neostrost.
4. Po puštění posuvníku web přečte hodnoty zpátky. Pokud ovladač požadavek odmítne nebo změnu nepotvrdí, objeví se zpráva. **Ověřit nastavení** načte údaje znovu a **Obnovit hodnoty** zkusí vrátit stav při otevření kamery. Nové otevření může mít jiné výchozí hodnoty.

[Ovládání](../assets/live/controls.js) používá `getCapabilities()`, `applyConstraints()` a `getSettings()`. Když chybí podporovaný rozsah, ovladač dané funkce se nezobrazí. Nastavení zdroje se týká obou polovin snímku. Úpravy obrazu a modelu platí pro pravou stranu.

### Když se otevře jen přední kamera

[Volba kamery](../assets/live/devices.js) začíná žádostí o konkrétní směr. Pokud jej ovladač nedokáže splnit, web postupně uvolní požadavky na rozměry, snímkovou frekvenci a směr. Po zamítnutí oprávnění další pokusy zastaví. Po získání přístupu ověří směr podle údajů stopy, případně odhadem z názvu. Při neshodě může zkusit až tři pojmenované objektivy požadovaného směru. Před přepnutím uvolní původní kameru. Identifikátory a názvy se neukládají do reportu.

Spusť Fast Retinex v samostatném prohlížeči. Po povolení kamery použij **Obnovit seznam** a vyber konkrétní objektiv. Ruční výběr používá přesné ID zařízení. Pokud prohlížeč žádnou zadní kameru nenabídne, web ji nemůže vynutit. Porovnej dostupné volby ve druhém prohlížeči na témže telefonu. Zaznamenej model telefonu, systém, prohlížeč a počet viditelných kamer.

Rozsahy expozice se zjišťují po spuštění videa. Při neúspěšné změně web jednou zkusí základní zápis místo rozšířených omezení a znovu přečte hodnoty. Po přerušení živého zpracování lze zkusit nový výpočet na CPU s náhledem 360 px. Tato volba sníží MIRNet na 32 px a Zero-DCE na 64 px. Vlastní pevný vstup TFLite zůstává stejný. Restart vyžaduje funkční kartu prohlížeče.

## Obraz a výkon

Pod filtrem je jedna roleta rozlišení pro Zero-DCE a MIRNet DR. Po načtení vlastního modelu otevři **Rozlišení vstupu modelu**. [Podporované profily](ADAPTERY.md#rozlišení-vstupu) nabízejí více velikostí. Změna za běhu vymění výpočetní vlákno při zachování streamu. Zkoušku na kresbě po změně spusť znovu. Fast Retinex používá přímo rozměr náhledu. Všechny režimy nabízejí volbu výpočtu a velikosti náhledu nad knihovnou. Backend se ukládá pro každý model zvlášť, velikost náhledu je společná pro kameru. Zoom, ISO a čas expozice se zjišťují až po spuštění kamery podle možností objektivu a prohlížeče.

| Volba | Chování |
| --- | --- |
| RGB | Všechny barevné kanály jdou do výpočtu. Doporučený začátek pro porovnání s tréninkem. |
| YUV z RGB | [Převod jasu](../assets/live/effects.js) spočítá Y = 0,299 R + 0,587 G + 0,114 B. Síť dostane jas v každém kanálu. Po výpočtu přidáme původní rozdíly R − Y, G − Y a B − Y. Při oříznutí barev se odstín může změnit. |
| Y | Stejný vstup jako u YUV, výstup v odstínech šedi. |
| Síla úpravy | Míchá původní a zpracovaný obraz ze stejného okamžiku. Při 0 % vidíš originál, výpočet pro měření dál běží. |
| Automatický kontrast | V každém snímku odhadne 1. a 99. percentil jasu. Zisk je omezený na 3×. Téměř jednobarevnou scénu vynechává. Může zvýraznit šum nebo způsobit kolísání. |
| Delší strana náhledu | Auto zachová nejvýše 640 px, u většího vlastního vstupu až jeho delší stranu. Volba 360 nebo 480 px sníží objem přenášených obrazových dat. Pevný rozměr vlastního grafu se nezmenší. |
| Výpočet živého náhledu | CPU je výchozí. WebGPU a WebNN lze vyzkoušet ve všech čtyřech režimech kamery. Při přerušení fungující akcelerace proběhne jeden pokus o obnovu. Při další chybě, nedostupnosti nebo vypršení limitu se po WebNN standardně zkusí WebGPU, poslední záloha je CPU. Pod volbou uvidíš skutečný způsob výpočtu. |

Web vychází z RGB pixelů videa. Nepřistupuje k RAW datům senzoru ani přímo k rovinám YUV jako Android CameraX. Označení YUV popisuje oddělení jasu od barvy ve webové úpravě. Výsledek se může lišit od Androidu. U modelu trénovaného na RGB vždy porovnej i výchozí režim.

### Ruční normalizace

V **Normalizace modelu** u vlastního TFLite a MIRNetu zapni **Ruční nastavení**. Tím dočasně přepíšeš předvolby rozsahu. Pro každý kanál platí `vstup = pixel / měřítko − posun` a `pixel = výstup × měřítko + posun`. U celočíselných tenzorů se vstup následně kvantizuje a výstup nejdřív dekvantizuje. Hodnoty zvol podle exportu.

| Rozsah sítě | Vstupní měřítko | Vstupní posun | Výstupní měřítko | Výstupní posun |
| --- | ---: | ---: | ---: | ---: |
| 0 až 1 | 255 | 0 | 255 | 0 |
| −1 až 1 | 127,5 | 1 | 127,5 | 127,5 |
| 0 až 255 | 1 | 0 | 1 | 0 |

Posuvníky fungují během živého náhledu od dalšího vstupu. Zmrazená dvojice a uložený report zachovají nastavení použité při výpočtu. Pro nový test na kresbě spusť výpočet znovu. Tlačítko ↺ vrátí jednu výchozí hodnotu. Ruční nastavení se při změně modelu vypne. Předvolba Zero-DCE má pevný rozsah 0 až 1.

<a id="vlastni-tflite"></a>
## Vlastní model

[Podporované rodiny a převody](ADAPTERY.md) · V nabídce jsou také konkrétní PT, PTH a ONNX. Níže uvedená pravidla vlastních exportů platí pro TFLite.

[Otevřít přímo režim Vlastní model](https://krakecz.github.io/rfa/kamera/?mode=custom)

1. Klepni na **Vybrat model**. Zvol svůj export nebo samostatný soubor od autora, kterému důvěřuješ. Není potřeba nic instalovat. Náhled zatím ukazuje pouze původní kresbu.
2. V části **Model v zařízení** vidíš rozměry v pořadí šířka × výška × kanály, typ a rozložení dat. Rozbal **Barvy a rozsah hodnot** a zkontroluj nastavení podle trénování. Pro běžný model s RGB v rozsahu 0 až 1 můžeš ponechat výchozí volby pro float32.
3. Klepni na **Otestovat model bez kamery**. Prohlížeč načte výpočetní knihovnu a pošle modelu [kresbu 512 × 384](../assets/pred.png). Po dokončení uvidíš **Test kresby** a vpravo skutečný výsledek. Tato zkouška o přístup ke kameře nežádá.
4. Klepni na **Spustit kameru**. Po prvním zpracovaném snímku se objeví **Živě**. Pokud prohlížeč nabídne víc videovstupů, najdeš pod ovládáním seznam **Kamera**. Ve zvětšeném náhledu ho zobrazíš návratem do běžného pohledu. Vybraná kamera musí být dostupná prohlížeči. Přepnutí obnoví výpočet a začne nové měření.
5. Zvol **Zmrazit** a ulož si dvojici PNG nebo v části s modelem vyber **Uložit výsledky měření (JSON)**. Export je k dispozici i během zpracování. Vypnutí, změna režimu nebo nový výpočet vymaže předchozí měření ze stránky. Tlačítko **Uvolnit model** odstraní výběr. Obnovením stránky se výběr také zruší.

### Porovnání Zero-DCE za šera

Vedle náhledu lze za běhu přepínat mezi uloženým nastavením, samotným Zero-DCE v RGB a dvěma variantami s gamou 1,55. **Světlejší stíny · jen jas** zpracuje jas a přidá původní barevné rozdíly před úpravou gama. Pomůže při barevném nádechu ve stínech, může utlumit sytost. Gama zvýrazní i šum. Černá bez signálu zůstane černá.

Srovnávací režimy dočasně vynechají nastavení obrazu i filtry a limit snímků Nočního studia. Volba **Moje nastavení** vrátí uložený profil. Přepnutí nemění expozici snímače. Při srovnání s Androidem použij stejný objektiv, osvětlení, expozici a model. Web odhaduje křivky na zmenšeném snímku a přenáší je na náhled. Pro opakovatelný test použij stejnou fotografii nebo po sestavení spusť `python tests/zero_controls.py cesta/k/zerodce_512_FP16_FALLBACK.tflite`.

### Jak ověřit WebNN

V **Úprava obrazu → Výpočet živého náhledu** zvol WebNN, vyber pevnou velikost a proveď zkoušku na kresbě. V protokolu porovnej požadovaný a skutečný způsob výpočtu. U MIRNetu může LiteRT využít jen částečnou akceleraci. Pokud LiteRT nepotvrdí celý graf na WebNN, pokračuje se podle volby v [Hardware a zálohy výpočtu](https://krakecz.github.io/rfa/kamera/#hwManager). [Podporované grafy a limity](WEB.md#webnn-a-výběr-zařízení)

Když výpočet přejde na zálohu, ulož protokol kamery před dalším spuštěním. `webnnPage` označuje dostupnost rozhraní na stránce a `workerSupport` patří poslednímu spuštěnému výpočetnímu vláknu. `engine` ukazuje použitou cestu včetně označení **WebNN · přes stránku**. Zkontroluj také `retryReason` a `fallbackReason`. Po volbě **Zkusit znovu WebNN** začne nové měření. Při skrytí stránky se kamera záměrně vypíná.

### Jak ověřit WebGPU

V **Úprava obrazu → Výpočet živého náhledu** zvol **Vyzkoušet WebGPU**. Při změně výpočtu nebo obnově po chybě zůstává otevřená stejná kamera se stejným nastavením. Do první nové úpravy uvidíš přímý obraz bez digitálního výřezu. Rozpracovaná série se zruší. Při přechodu na CPU se uložená volba zachová a můžeš použít **Zkusit znovu**. Samotná dostupnost rozhraní v diagnostice nestačí. Sleduj označení při zpracování a v uloženém JSON. `requestedBackend` vyjadřuje volbu, `engine` výsledek hlášený modulem a `fallbackReason` případný důvod přechodu na CPU. Volba `wasm` označuje výchozí větev CPU, která u Fast Retinexu používá JavaScript.

| Režim | Cesta přes WebGPU | Záloha |
| --- | --- | --- |
| Zero-DCE | [WGSL](../assets/live/webgpu.js) zmenší vstup, spočítá všech sedm konvolucí a použije osm křivek na snímek náhledu | WASM SIMD |
| Fast Retinex | Stejná barevná matice v jedné výpočetní úloze | JavaScript |
| MIRNet a vlastní TFLite | LiteRT může ponechat část nebo celý graf na CPU. Neurčitou akceleraci označíme jako nepotvrzenou | LiteRT na CPU |

WebGPU se zkouší ve výpočetním vlákně. Ovladač, prohlížeč, dostupná paměť a konkrétní operace mohou způsobit návrat na CPU. Rozhraní může používat i softwarový adaptér. Převody barev, kreslení a další kroky nadále mohou zatěžovat CPU. U malé sítě může přenos dat převážit nad úsporou času. Rozhoduj se podle opakovaného měření stejné velikosti. Web přímo nevolá Android NNAPI.

Zpoždění samo o sobě nemění backend. Při vytížení se vybírá nejnovější dostupný snímek. Živý výpočet má limit 30 sekund, u MIRNetu a vlastního TFLite 120 sekund. Výpadek přísunu obrazu má vlastní kratší limit. Po skrytí stránky se kamera vypne.

### Jak srovnat dva telefony

Vypni kameru a otevři [Porovnat výkon bez kamery](https://krakecz.github.io/rfa/kamera/#benchmark). Tlačítko **Změřit výkon na kresbě** funguje pro všechny čtyři režimy. MIRNet a vlastní TFLite nejdřív načti z úložiště. Zero-DCE bez vybraného souboru při spuštění stáhne originál. Kresba má vždy 512 × 384 px a nastavení rozlišení náhledu kamery na ni nemá vliv. U automatické volby Zero-DCE použije test stálých 128 px na delší straně. Na pomalém modelu použij **Vypnout** pro přerušení.

- `benchmark: true` označuje opakovaný test na kresbě. `setupMs` měří přípravu výpočetního vlákna včetně načtení a ověření modelu, pokud je potřeba. Zahrnuje případnou síťovou prodlevu. Při návratu z WebGPU na CPU uvádí přípravu posledního pokusu.
- `firstInferenceMs` je první samostatný výpočet. Při opakovaném testu patří do `samplesMs` jen pět následujících měření. Pole `medianMs` obsahuje jejich prostřední hodnotu po seřazení. Výstupem je jedna dvojice obrázků, proto je `frames` rovno 1.
- Jednorázový test na kresbě, živá kamera a série pěti měření mají rozdílný účel. Porovnávej vždy stejné druhy testů.

Měření JSON je dostupné pro všechny režimy. Zkontroluj shodu celého SHA-256 a stejný rozsah vstupu, výstupu a pořadí barev. Začni kresbou, kde výsledek neovlivní expozice, objektiv ani pohyb. Zkus několik běhů. Výsledek jediného snímku může ovlivnit první spuštění. Pro živý test použij stejnou scénu i světlo a pokud to rychlost dovolí, nech doběhnout alespoň 30 snímků.

- `samplesMs` obsahuje posledních nejvýše 30 časů ve workeru včetně převodů pixelů a samotného běhu sítě. `medianMs` je jejich medián. Načítání souboru, sestavení grafu, čekání na kameru a vykreslení do tohoto času nepatří.
- `previewFps` vychází z časů zobrazení až 12 posledních snímků. U kresby nebo po jediném snímku je hodnota `null`. `frames` počítá výsledky aktuálního výpočetního vlákna. `camera` uvádí dostupnou šířku, výšku a orientaci kamery. `preview` je velikost porovnávaného náhledu. Tvary v JSON odpovídají pořadí os exportu. U dostupných ovladačů se přidá také čas, EV, ISO nebo zoom. Snímek nese poslední údaje prohlížeče při odběru. Při změně nastavení obrazu nebo rozlišení se okno měření obnoví.
- `p95Ms` je čas, do kterého skončilo alespoň 95 % měření v okně. Porovnej ho s mediánem, abys poznal občasné dlouhé výpočty.
- `sourceCallbacks` počítá nové snímky zaznamenané stránkou během běhu daného backendu. `skippedBusy` počítá čekající snímky nahrazené novějším, `skippedRate` přeskočení kvůli nastavenému limitu a `discardedResults` výsledky zahozené při výpadku zdroje. Snímky ztracené před doručením stránce nelze takto spočítat.
- `workerSupport` ukazuje dostupnost rozhraní ve výpočetním vlákně. Úspěch modelu ani použití NPU tím nejsou potvrzené. `acceleratorRetries` a `retryReason` popisují automatickou obnovu od poslední ruční volby. Změnou backendu začíná nové měření.
- JSON se ukládá do zařízení. Obsahuje celý otisk modelu a zvolená nastavení. Neobsahuje váhy, název souboru, výrobní označení telefonu, ID kamery ani snímky. Typ telefonu a verzi prohlížeče si při porovnávání poznamenej zvlášť.

### Co připravit při exportu

| Parametr | Podpora v tomto náhledu |
| --- | --- |
| Soubor | Samostatný TFLite v3 do 128 MiB, jeden podgraf a nejvýše jedna signatura. Použij vestavěné operace podporované ve webovém LiteRT na CPU. |
| Vstup a výstup | Jeden obrázek na každé straně, stejné pevné rozměry od 4 do 1024 px na osu. Skutečná dávka musí být 1. Dynamická může být jen deklarace dávky. |
| Rozložení | NHWC `[1,H,W,C]` nebo NCHW `[1,C,H,W]`. Jednokanálová šedá nebo 3 kanály RGB či BGR. Pořadí RGB/BGR se nastavuje společně pro obě strany. |
| Typ a rozsah | `float32`, `uint8`, `int8` nezávisle pro obě strany. Rozsah před kvantizací a po dekvantizaci se vybírá samostatně z 0 až 1, −1 až 1 nebo 0 až 255. |
| Kvantizace | Pro osmibitový obraz jedna kladná škála a jeden nulový bod na tenzor. U `uint8` bez obou údajů se počítá se škálou 1 a nulovým bodem 0. U `int8` jsou údaje povinné. |

Například pro `[1,128,192,3]` a float32 v rozsahu −1 až 1 vidíš **192×128×3 · float32 · NHWC**. Pokud model vrací hodnoty od 0 do 1, nastav **Vstup** na −1 až 1 a **Výstup** na 0 až 1. Při záměně červené a modré ověř RGB/BGR v kódu pro trénování. Samotné rozměry neříkají, co jednotlivé kanály znamenají. Modely vracející koeficienty, masky místo výsledné fotografie, více výstupů nebo jiné rozlišení potřebují další úpravu.

[Čtení souboru a převody pixelů](../assets/live/custom.js) kontrolují značku TFL3, strukturu vybraných tabulek, rozměry, typy a kvantizaci. Kvůli paměti omezujeme graf na 32 768 tenzorů, 16 384 operací, 1 024 kódů operací a 33 554 432 prvků na deklarovaný tenzor. Ani malý soubor nezaručuje nízkou spotřebu paměti. Při chybě během inicializace nebo výpočtu se worker ukončí a náhled zobrazí důvod. Výpočet na jednom snímku má limit 120 sekund. Při problémech zkus export s menším pevným vstupem.

[Worker](../assets/rt/camera-worker.js) načte soubor znovu, ověří shodu s otiskem při výběru a předá obsah do [LiteRT.js](https://ai.google.dev/edge/litert/web). Tento otisk slouží ke srovnání verzí. Nepotvrzuje důvěryhodnost zdroje, licenci ani bezpečnost grafu. Předvolby Zero-DCE a MIRNet mají samostatný seznam ověřených souborů a při neshodě se na vlastní režim samy nepřepnou.

[Příprava snímku](../assets/live/camera.js) zachová poměr stran. Chybějící okraje doplníme černou před normalizací a po výpočtu je odstraníme. Pro šedý vstup se použije 0,299 R + 0,587 G + 0,114 B. Šedý výstup se zkopíruje do tří kanálů. Pro [kvantizovaný obraz](https://ai.google.dev/edge/litert/models/quantization_spec) platí `real = (q − zero_point) × scale`. Web předvyplní odhad rozsahu. Správné hodnoty určuje trénovací postup. Vlastní režim nemění rozměry grafu, takže může být výrazně pomalejší než optimalizovaná předvolba pro stejný model.

### Zadání pro AI při potížích

```text
Přečti https://github.com/KrakeCZ/rfa/blob/main/docs/KAMERA.md a porovnej přiložený export měření JSON s mým kódem pro trénování a export. Ověř počet, tvar, pořadí os, kanály, reálný rozsah a kvantizaci vstupu a výstupu. Urči přesné nastavení Vlastní model. Když údaj chybí, pojmenuj ho a navrhni místní kontrolu. Rozliš chybné barvy, změnu rozlišení a pomalý výpočet. Pro dva telefony nejdřív porovnej otisk modelu a nastavení. Navrhni test na stejné kresbě, pak na kameře. Neodesílej soubor s modelem ani snímky, nepřidávej váhy do repozitáře a neodvozuj vlastnosti modelu jen z jeho jména.
```

## Co se přenáší

Běžné síťové požadavky načítají stránku a moduly z GitHub Pages. Pokud nemáš uloženou kopii, Zero-DCE se stahuje z `raw.githubusercontent.com/Li-Chongyi/Zero-DCE` z konkrétní revize bez přesměrování. Při chybě není náhradní zdroj. Tlačítko pro stažení MIRNetu vede na vydání autora převodu na GitHubu. Prohlížeč může tyto zdroje ukládat do své mezipaměti. Web neodesílá snímky ani uživatelem vybraný soubor na server. Nežádá mikrofon, službu přístupnosti ani sdílení obrazovky. Nenahrává video.

Při vypnutí se ukončí zpracování i stopy z kamery. Vybraný soubor si stránka během relace ponechá pro změnu nastavení. Tlačítkem **Uvolnit model** odstraníš odkaz na soubor v paměti stránky. Zdroj v úložišti zůstane zachovaný. Po obnovení stránky lze model otevřít z [místní knihovny](VISION-V1.md). **Smazat kopii** odstraní uložený soubor také pro fotky. V prohlížeči zůstávají volba vzhledu a nastavení obrazu daného modelu. Nastavení kamery se ukládá odděleně od fotek. Digitální expozice v části **Obraz a výkon** mění RGB po výpočtu. Čas závěrky lze ovládat zvlášť, jen pokud jej kamera zpřístupní. Při skrytí stránky se živý náhled zastaví a bez tvého zásahu se znovu nespustí.

## Proč se rychlost liší

Veličina **úprav/s** se počítá z posledních nejvýše 12 dokončených náhledů. Čas výpočtu měří práci ve workeru na daném snímku. Celková prodleva zahrnuje také čekání na kameru, škálování, přenos mezi vlákny a vykreslení. Rozměr pod obrazem udává vstup výpočtu. Displej i kamera mohou mít vyšší rozlišení.

- **Zero-DCE** používá stejné váhy jako [statická ukázka](WEB.md). [WebAssembly modul](../engine/preview.c) odhadne 24 koeficientů na pixel na menším vstupu, bilineárně je přepočítá na větší rozlišení a provede osm kroků úpravy RGB na původním snímku náhledu. Křivky a předloha patří ke stejnému okamžiku. Automatika začíná na delší straně 128 px a podle času výpočtu volí 64, 128 nebo 192 px. Ruční režim umožňuje až 512 px. S volbou **Měnit vstup modelu podle výkonu** slouží vybraný rozměr jako strop. Zero-DCE porovnává čas od přípravy snímku po vykreslení s rozpočtem podle limitu úprav a požadované frekvence kamery (nejvýše 30 úprav/s). Po pěti zahřívacích snímcích vyžaduje 12 pomalých výsledků pro snížení nebo 90 s dostatečnou rezervou pro zvýšení. Mezi změnami čeká aspoň 20 sekund, během libovolných pěti minut provede nejvýše šest změn. Během měření stability a noční série se vstup nemění. Výsledek při nižším rozlišení se může lišit od plného výpočtu.
- **MIRNet** zpracuje snímek v [LiteRT.js](https://ai.google.dev/edge/litert/web) ve výchozím nastavení na CPU. Vstupy 32, 48, 64, 96, 128, 160, 192, 256, 320 a 384 px jsou experimentální. V ověřené kopii v paměti se upraví vektory rozměrů a konstanty pro změny velikosti. Učené váhy ani soubor v telefonu se nemění. Plných 400 px ponechá původní graf. Snímek zachová poměr stran, doplní černé okraje a po výpočtu je odstraní. Menší velikosti ztrácejí detail a mění výsledek. Na 400 px může jeden snímek trvat i desítky sekund a spotřeba paměti výrazně vzroste.
- **Fast Retinex** je přepis matice z AiChatu v JavaScriptu bez vah. Poslouží i k ověření kamery při potížích s WebAssembly.

V prohlížeči probíhá vždy nejvýše jeden výpočet. Během výpočtu se pouze zaznamená dostupnost dalšího snímku. Po zobrazení se vezme nejnovější dostupný obraz bez fronty starých snímků. Časování zajišťuje [requestVideoFrameCallback](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback), případně animační smyčka s kontrolou času videa. Při změně modelu nebo kamery se původní worker ukončí. Opožděný výsledek ze staré relace se zahodí. Kamera žádá [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) pouze o video.

## Sestavení a kontrola

```sh
python3 scripts/build.py
node tests/camera.mjs
python3 -m http.server 8080 --directory _site
```

Otevři http://localhost:8080/kamera/ na stejném zařízení. Pro jiný telefon použij zveřejněnou adresu HTTPS. [Sestavení](../scripts/runtime.py) načte z npm dva balíčky `@litertjs/core` a `@litertjs/wasm-utils` verze 2.6.0 a ověří jejich SHA-512. Do webu kopíruje pevný seznam souborů a [licenci](../vendor/LiteRT-LICENSE.txt). Změní pouze cestu importu na lokální. Při spuštění MIRNetu nebo vlastního TFLite prohlížeč načte jednu variantu knihovny o velikosti zhruba 11–13 MB před kompresí. Pro lokální vývoj bez síťového stažení použij `python3 scripts/build.py --without-mirnet`. Režimy Zero-DCE a Fast Retinex zůstanou dostupné.

Rozšířený test používá lokální váhy, které nejsou součástí tohoto repozitáře.

```sh
node tests/camera.mjs /cesta/Epoch99.pth /cesta/fixed_shape.zip
```

Test ověřuje odmítnutí chybného souboru, různé poměry stran, shodu 512 × 512 se statickým výpočtem Zero-DCE a čitelnost změn všech podporovaných rozměrů MIRNetu. Zkouška s virtuální kamerou v Chromiu zahrnula oba modely, import PTH, ZIP i TFLite, vypnutí při skrytí, zamítnutí přístupu a uložení dvojice. Rychlost, oprávnění a přepnutí fyzických kamer ověř na svém zařízení.

[Test vlastního režimu](../tests/custom.mjs) běží i v GitHub Actions bez modelových souborů. Používá zkušební metadata, testuje převody, odmítnutí nekompatibilního vstupu i shodu s popisem běhového prostředí. Pro místní kontrolu metadat a otisku vlastního souboru použij `node tests/custom.mjs /cesta/model.tflite`. Skutečný výpočet vyzkoušej v prohlížeči na kresbě.

[Úvod](../README.md) · [Integrace do Androidu](INTEGRACE.md) · [Mapa souborů](SOUBORY.md)

## Výběr výkonu

1. Vypni kameru, vyber model, jeho vstup a velikost náhledu. V části **Hardware a zálohy výpočtu** můžeš zapnout izolaci, která obnoví stránku. Před obnovou ulož práci. Pokud prohlížeč potvrdí izolaci a sdílenou paměť, lze podle počtu procesorů zvýšit limit vláken ONNX na CPU. Pro srovnání měň vždy jen jednu volbu.
2. **Porovnat a vybrat pro kameru** změří stejný vzor na CPU, WebGPU a WebNN v samostatných výpočtech bez přístupu ke kameře. Po zahřátí porovná pět měření včetně přenosu. Při kolísání časů jednou zopakuje všech pět měření daného backendu se stejnými limity. Odchylka obrazu a nepotvrzená akcelerace opakování nespustí. Výsledek porovnání uvede důvody vyřazení a označí opakované série. Pokud žádný backend nevyhoví, zůstane volba beze změny. Vyřadí nepotvrzené provedení, nestabilní časy a odchylku podle [pravidel laboratoře](VISION-V1.md). Potvrzený WebNN na CPU může vyhrát. Noční filtry, snímání a vykreslení do výsledku nevstupují. Automatická velikost Zero-DCE začíná na 128 px. Pro opakovatelnost zvol pevnou hodnotu.
3. Po porovnání se ruční výběr přepne na automatický. **Automaticky** dá přednost CPU do 5 % od nejlepšího mediánu. **Maximální výkon** použije nejnižší medián, **Vyvážený** nejkratší maximum. **Úsporný** použije automatiku a omezí zpracování na nejvýše 10 úprav/s. Bez měření se použije CPU. Ruční výběr lze kdykoli obnovit. Měření platí až 30 dní pro daný profil, odděleně od laboratoře. Volbu lze zapomenout v nápovědě. Změny nastavení přeměř před dalším spuštěním.
4. Výsledky najdeš v historii posledních 20 porovnání. Její vymazání zachová volby backendu. JSON konfigurace přenáší požadavek a preferenci spotřeby WebNN, zálohu a limit vláken. Nepřenáší výsledky mezi zařízeními. Přímé grafy Zero-DCE a Fast Retinex předávají powerPreference jako požadavek. ONNX a LiteRT volí vlastní postup. Test FP16/FP32 je samostatná aritmetická zkouška WebGPU. Přesnost modelů zůstává stejná.
5. U podporovaných kamer otevři **Expozice a ISO** a přepni na ruční režim. U času zkus nejkratší, poloviční nebo nejdelší hodnotu rozsahu. Zkontroluj potvrzenou hodnotu a pohyb v obraze. Dlouhá expozice může omezit snímkovou frekvenci.
