# AiChat Vision Lab V1

[Otevřít laboratoř](https://krakecz.github.io/rfa/#labTools) · [Formáty, modely a limity](WEB.md)

[Noční studio V1](KAMERA.md#noční-studio-v1) přidává živé filtry, histogram a průměrování série z kamery. Dvě úpravy stejné fotky porovnáš pomocí tlačítka **Připnout výsledek vlevo**. Ukládá pouze zobrazovanou kopii do 512 px, bez změny vstupu a exportu. **Vrátit vstup** ji uvolní. Rychlý náhled FITS se zapíná před výpočtem.

## 1. Stabilita a výkon

### Modely v tomto prohlížeči

1. Vyber režim a otevři soubor od autora. Otevři **Místní knihovna modelů → Uložit model**. U Zero-DCE lze přímo uložit ověřený originál. U Real-ESRGAN je knihovna v části zvětšení.
2. Po návratu zvol stejný režim a **Načíst**. Zero-DCE před stažením zkontroluje uloženou kopii automaticky. Vlastní modely otevíráš ručně. Název souboru sám o sobě neurčuje architekturu.
3. **Smazat kopii** odebere model z knihovny i pro ostatní režimy. Model v právě otevřené kartě může dál běžet. Uvolni jej nebo kartu zavři. Originál si ponech.

[Knihovna](../assets/live/library.js) používá IndexedDB. Seznam čte jen metadata, při ukládání zapisuje data a metadata v jedné transakci. Shodný SHA-256 zabere jednu položku i při přejmenování. Před načtením se znovu ověří obsah a spustí se kontroly režimu. Otisk vlastního souboru nezaručuje jeho původ. Na sdíleném zařízení mohou kopie číst další uživatelé stejného profilu prohlížeče. Úložiště patří webovému původu, na GitHub Pages ho může sdílet více webů stejného vlastníka. Citlivé modely načítej jen do paměti nebo použij vlastní oddělený původ.

[Ovládání obrazu](../assets/live/controls.js) si automaticky pamatuje sílu, jas, digitální expozici, kontrast, gama a volby normalizace v localStorage. U vlastních TFLite a Astro ONNX rozhoduje otisk. U pevně daných modelů rozhoduje režim. Fotky a video sdílejí nastavení, kamera a zvětšení mají samostatné hodnoty. **Obnovit nastavení obrazu** obnoví aktuální profil. Smazání dat webu odstraní profily, knihovnu i offline verzi. V soukromém okně nebo při nedostatku místa nemusí data přetrvat.

### Offline balíček V1

V [laboratoři](https://krakecz.github.io/rfa/#labTools) zvol **Offline balíček · V1 → Uložit do prohlížeče nebo aktualizovat** a nech kartu otevřenou, dokud neuvidíš číslo verze. Přenos má zhruba 114 MB. Pro aktualizaci je potřeba místo i na druhou kopii. Vybrané modely ulož zvlášť. V režimu letadlo otevři stejnou adresu v novém panelu a spusť Fast Retinex nebo uložený model. Před cestou ověř i spuštění z plochy, protože prohlížeč může oddělit data instalované aplikace. **Odstranit balíček** ponechá modely v knihovně.

[Sestavení](../scripts/build.py) připraví seznam cest a otisků. [Instalátor](../assets/lab/offline.js) přepne na novou verzi po kontrole všech souborů. [Service worker](../web/offline-worker.js) zkusí nejdřív síť a při výpadku použije lokální kopii. Po vydání nové verze aktualizuj balíček ručně. Součástí jsou statické ukázky, web i výpočetní knihovny. Fotky, videa ani váhy se do něj nepřidávají. Offline služba neobnovuje rozpracovaný výpočet.

Pro přenos na jiný počítač otevři [Vydání](https://github.com/KrakeCZ/rfa/releases) a v části **Assets** stáhni **AiChat-Vision-Lab-V1.zip**. Obsahuje sestavenou aplikaci včetně výpočetních knihoven. Automatické archivy **Source code** obsahují zdrojové soubory. [ZIP z Pages](https://krakecz.github.io/rfa/AiChat-Vision-Lab-V1.zip) sleduje každé úspěšné nasazení a může být novější než poslední vydání.

Pro soubor v telefonu zvol **Stáhnout ZIP**. Přímé stažení vyžaduje síť a je nezávislé na místním uložení webu. Volba **Po uložení do prohlížeče stáhnout také ZIP** spustí stažení po ověření instalace. Pokud ho prohlížeč zablokuje, použij přímý odkaz. Umístění a dialog pro uložení řídí prohlížeč.

Přenosnou kopii webu vygeneruješ příkazem `python scripts/build.py --offline-zip`. Rozbal `AiChat-Vision-Lab-V1.zip` do samostatné složky a v ní spusť `python spustit.py` (Python 3.9+, na Windows také `py spustit.py`). Server zpřístupní jen obsah aplikace na tomto počítači a zapne izolaci pro vlákna ONNX. Ukončíš ho pomocí Ctrl+C. Otevři http://127.0.0.1:8080/ na stejném zařízení. Samotné otevření HTML ze souborového systému nestačí. Pro jiné zařízení použij HTTPS.

### Dávka fotografií a vyvolání RAW

Vyber model včetně vah. Otevři **Dávkové zpracování fotografií**, vyber nejvýše 50 souborů a zvol **Zpracovat dávku**. Zpracování přebírá volbu pro celou fotku a video. Každý snímek se dekóduje samostatně, zpracuje v původní velikosti a přidá do ZIPu jako očíslovaný PNG. Chybný soubor se přeskočí. Výstupy do 256 MiB zůstanou v paměti až do stažení nebo zavření výsledku. Zastavení zahodí rozpracovanou dávku. Jeden vstup smí mít do 128 MiB. Zvětšování a BigTIFF zůstávají jednotlivými úlohami.

Sekce **RAW, DNG a HDR** připraví jednu fotku pro běžný postup včetně řetězení a zvětšení. [LibRaw WASM 1.1.1](https://github.com/colorhythm/libraw-wasm/tree/main/packages/libraw.wasm) vyvolává podporované soubory v samostatném vlákně s vyvážením bílé z kamery, lineárním 16bitovým RGB a vypnutým automatickým zesvětlením. [Zdroj a licence](https://github.com/colorhythm/libraw-wasm/tree/main/packages/libraw.wasm/LibRaw) doplňují oznámení v assets/raw. Podpora závisí na fotoaparátu a kompresi. Limit pro RAW a HDR je 26 Mpx a 16 384 px na straně.

Radiance RGBE (.hdr) podporuje pořadí −Y +X, plochá data a moderní RLE. Po změně expozice se hodnoty komprimují funkcí x/(1+x). Do modelu vstupuje 8bitové sRGB. Mezivýsledek se nezachovává. Výstup PNG je SDR. Skládání více expozic, Ultra HDR JPEG a export HDR zůstávají v plánu.

### Změř svůj model

1. Vyber režim a případně model. Pro první pokus bez vah zvol Fast Retinex. U Zero-DCE se bez místního souboru stáhnou váhy od autora. Vlastní fotografii nepotřebuješ.
2. V části **Výkon a diagnostika** zvol **Najít nejlepší výkon**. Pro Real-ESRGAN zvol po výběru ONNX **Změřit výkon zvětšení**. Nech kartu viditelnou.
3. **Rychlý náhled** řídí zmenšený obraz. **Celá fotka a video** umožňuje vlastní volbu nebo převzetí nastavení náhledu. Real-ESRGAN přebírá volbu exportu, dokud v jeho sekci nezvolíš vlastní backend. **Automaticky** použije vítěze pro aktuální model. Pro zvětšení použije vlastní měření Real-ESRGAN. Bez záznamu se použije CPU. Ruční výběr má přednost. Kamera má vlastní nastavení a měření.
4. Výsledek lze stáhnout jako JSON. Před sdílením jej zkontroluj. Obsahuje nastavení testu, časy, rozměry, údaje o dostupných rozhraních a u vlastního modelu jeho otisk. Neobsahuje fotografii, cestu k souboru ani váhy.
5. Pro porovnání dvou zařízení opakuj test třikrát se stejnou verzí modelu, prohlížečem a nastavením. Uveď napájení a teplotní podmínky. Po změně ovladačů změř výkon znovu.

### Jak číst výsledky

[Benchmark](../assets/lab/performance.js) zpracuje deterministický obrazec na CPU, WebGPU a WebNN postupně. Jeden zahřívací průchod zahrnuje inicializaci a do mediánu se nepočítá. Pět časů měří cestu od odeslání vstupu do návratu pixelů včetně kopií. Dlaždice za sekundu jsou 1000 děleno mediánem v ms. Reálné video navíc zahrnuje dekódování, změnu rozměrů, kódování i zvuk. Vstup videa se může velikostí lišit. Měření nepředpovídá dlouhodobý výkon při zahřívání.

Pro automatickou volbu musí vyjít správné rozměry a nejvyšší průměrná absolutní odchylka RGB od CPU musí být nejvýše 2 z 255. Nejpomalejší průchod smí trvat nejvýše větší z hodnot 3× medián a medián + 20 ms. Jde o první provozní prahy. Nezaručují shodu na všech obrazech. Chyba CPU znemožní srovnání. Samostatná CPU záloha se v testu zakazuje. Neúplnou akceleraci LiteRT a nepotvrzený WebNN v ONNX automatika vyřadí. Zobrazené rozhraní neprokazuje využití konkrétního čipu.

Volba zůstává v místním úložišti prohlížeče. Klíč rozlišuje model, velikost, barvy, normalizaci, údaje prohlížeče a dostupnost rozhraní. Pro vlastní TFLite a Astro se používá SHA-256, u pevně ověřovaných modelů předvolba. Po 30 dnech se záznam ignoruje. Po změně běhového prostředí LiteRT je potřeba nové měření. Pokud automaticky zvolená akcelerace selže, její doporučení se zruší. Ruční výběr se zachová. Lze jej odstranit tlačítkem **Zapomenout volbu**. Při chybě akcelerace během běžné úlohy se aktuální dlaždice opakuje podle [pořadí záloh](WEB.md#webnn-a-výběr-zařízení).

Odhad zbývajícího času vychází z dosavadního postupu po první aktualizaci. Finální zápis a kódování mohou trvat déle. Volitelný [Screen Wake Lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API) se při návratu k viditelné kartě vyžádá znovu. Prohlížeč jej může odmítnout nebo uvolnit. Zastavení a zavření stránky práci ruší.

### Kontroly vydání

Spusť z kořene repozitáře s Node 22.12+ a Python 3.12.

```sh
python scripts/build.py
node tests/zero.mjs assets/zero.wasm
node tests/camera.mjs
node tests/performance.mjs
python -m pip install playwright==1.62.0 flatbuffers==25.12.19 tflite==2.18.0 numpy==2.3.5
python -m playwright install chromium
python tests/browser.py chromium
```

[Pages](../.github/workflows/pages.yml) spouští přes `tests/camera.mjs` také `lab.mjs` a `controls.mjs`. Kontrolují limity Mpx, BigTIFF, FITS a tónové korekce. `performance.mjs` ověřuje volbu backendu, návrat na CPU, přerušení a ochranu displeje. [Matice prohlížečů](../.github/workflows/compatibility.yml) přes `tests/browser.py` spouští [knihovnu a profily](../tests/storage.py), dlaždice, [laboratoř](../tests/vision.py), vlastní TFLite a simulovanou kameru. V Chromiu na Linuxu navíc ověřuje offline start, chybnou aktualizaci, odstranění balíčku, zápis BigTIFF a video se zvukem. Publikace Pages čeká na sestavení a všech šest testů prohlížečů.

Pro nové vydání použij v hlavní větvi `main` přesný předmět commitu ve tvaru `Release v1.2.3` s novým číslem verze. Po nasazení ověří GitHub Actions otisk ZIPu z Pages a připojí soubor k vydání pro daný commit. Běžné commity nové vydání nevytvářejí.

Chromium vyžaduje FFmpeg i ffprobe v PATH. [Testy](../tests/vision.py) používají generované expozice, tón, malý klip a náhradu dialogu pro ukládání. Testují také skutečný export bajtů BigTIFF. Automatické testy bez vah nepokrývají přesnost trénovaných sítí. Skripty litert.py, mirnet.py, lowlight.py a webgpu.py vyžadují externí uživatelské soubory. Před vydáním pro konkrétní hardware ještě proveď test se skutečnými modely a fyzickou kamerou. WebKit na Linuxu ani emulace telefonu nenahrazují Safari na iOS.

## 2. Fotografie a video · návrh k ověření

[Plán V1.3 až V1.6](PLAN-V1.md) rozlišuje současné možnosti a další práci. Po zavření karty zatím nelze pokračovat v exportu.

| Pořadí | Návrh | Podmínka přijetí |
|---|---|---|
| 1 | Obnova BigTIFF. S výslovným souhlasem ukládat dokončené bloky do [OPFS](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API) ve workeru. Předem ověřit kvótu. Po zápisu a flush uložit pořadí, kontrolní součet, otisky vstupu i modelu, verzi a nastavení. | Ukončit kartu uprostřed zápisu. Po opětovném výběru zdroje a modelu přeskočit jen ověřené bloky. Porovnat výstup s nepřerušeným během. Otestovat změnu vstupu, nedostatek místa a smazání rozpracovaných dat. |
| 2 | Dávky. Vícenásobný výběr je dostupný. Složku lze vybrat při podpoře webkitdirectory. V okně Prohlédnout výběr lze změnit předvolených prvních 50 souborů. Dávka vyžaduje 1 až 50 zaškrtnutých fotografií. Jedna aktivní úloha, oddělené chyby a výstupní názvy. | Směs platných a vadných souborů, dvě shodná jména, zrušení a návrat paměti po každé fotce. Bez přepsání originálů. |
| 3 | Video 1080p a poté 4K. Dlaždice s překryvem, omezená fronta [VideoEncoder](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder), průběžný zápis kontejneru. Zachovat časová razítka i proměnnou snímkovou frekvenci. | Porovnat počet snímků, rozměry, orientaci, zvuk na začátku i konci a rozdíl synchronizace do délky jednoho snímku. Ověřit paměť po 5 minutách. |
| 4 | Rozšíření stabilizace a časového odšumování na složitější pohyb včetně střihů. Základ již běží i pro uložené video. [Optický tok](https://docs.opencv.org/4.13.0/db/d7f/tutorial_js_lucas_kanade.html) a odhad globálního pohybu, nízká důvěra vypíná prolínání. | Pohyb osob, střih a rychlé otočení bez přenosu starého obrazu. Uvést ořez a zpoždění. |
| 5 | RAW/DNG. Po prvním experimentálním dekodéru dále prověřit licenční a paměťové nároky [LibRaw](https://www.libraw.org/) ve WASM. Zachovat černou, bílou, barevnou matici, lineární 16bitový či plovoucí mezivýsledek. [HDR](https://docs.opencv.org/3.4.12/javadoc/org/opencv/photo/package-summary.html) po zarovnání a s kontrolou pohybu. | Referenční barevnice, různé expozice, pohyb a saturované oblasti. Oddělit lineární data od 8bitového náhledu a jasně označit převod do modelu. |

Běžný [createWritable](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable) může zpřístupnit změny až po uzavření souboru. Samotné zapamatování čísla dlaždice nestačí. Velké exporty mohou vyžadovat prostor pro dočasnou i konečnou kopii. Pokud kvóta nestačí, ponechat přímý zápis bez možnosti obnovy.

## 3. Výzkumná laboratoř · návrh k ověření

- Porovnání modelů provádět ze stejného původního vstupu. Propojit zoom a polohu výřezu. Vedle histogramu, přepalů a absolutní mapy rozdílů zobrazit velikost a barevný prostor. Při změně rozměrů uvést interpolaci. Odchylka od originálu sama neurčuje kvalitu. PSNR a SSIM používat s referenčním obrazem.
- FITS zatím vyžaduje zarovnané expozice. Pro automatické zarovnání prověřit detekci hvězd, párování trojúhelníků podle [Astroalign](https://astroalign.quatrope.org/), odolný odhad transformace a masky neplatných okrajů. Testovat umělé hvězdné pole s posunem, rotací a vadnými pixely. Při nejisté shodě snímek vyřadit a uvést důvod. Vědecký průměr uchovat odděleně od AI úprav.
- U snímků RTG či PET/CT ponechat originál a viditelné označení zpracované kopie. Zesvětlení a generované detaily nejsou podkladem pro diagnózu.
