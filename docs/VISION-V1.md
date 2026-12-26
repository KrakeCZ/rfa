# AiChat Vision Lab V1

[Otevřít laboratoř](https://krakecz.github.io/rfa/#labTools) · [Formáty, modely a limity](WEB.md)

## 1. Stabilita a výkon

### Změř svůj model

1. Vyber režim a případně model. Pro první pokus bez vah zvol Fast Retinex. U Zero-DCE se bez místního souboru stáhnou váhy od autora. Vlastní fotografii nepotřebuješ.
2. V části **Výkon a diagnostika** zvol **Najít nejlepší výkon**. Pro Real-ESRGAN zvol po výběru ONNX **Změřit výkon zvětšení**. Nech kartu viditelnou.
3. Jediná volba **Výpočet** pod modely řídí náhled, fotografii, uložené video a zvětšení. **Automaticky** použije vítěze pro aktuální model. Pro zvětšení použije vlastní měření Real-ESRGAN. Bez záznamu se použije CPU. Ruční výběr má přednost. Kamera má vlastní nastavení a měření.
4. Výsledek lze stáhnout jako JSON. Před sdílením jej zkontroluj. Obsahuje nastavení testu, časy, rozměry, údaje o dostupných rozhraních a u vlastního modelu jeho otisk. Neobsahuje fotografii, cestu k souboru ani váhy.
5. Pro porovnání dvou zařízení opakuj test třikrát se stejnou verzí modelu, prohlížečem a nastavením. Uveď napájení a teplotní podmínky. Po změně ovladačů změř výkon znovu.

### Jak číst výsledky

[Benchmark](../assets/lab/performance.js) zpracuje deterministický obrazec na CPU, WebGPU a WebNN postupně. Jeden zahřívací průchod zahrnuje inicializaci a do mediánu se nepočítá. Pět časů měří cestu od odeslání vstupu do návratu pixelů včetně kopií. Dlaždice za sekundu jsou 1000 děleno mediánem v ms. Reálné video navíc zahrnuje dekódování, změnu rozměrů, kódování i zvuk. Vstup videa se může velikostí lišit. Měření nepředpovídá dlouhodobý výkon při zahřívání.

Pro automatickou volbu musí vyjít správné rozměry a nejvyšší průměrná absolutní odchylka RGB od CPU musí být nejvýše 2 z 255. Nejpomalejší průchod smí trvat nejvýše větší z hodnot 3× medián a medián + 20 ms. Jde o první provozní prahy. Nezaručují shodu na všech obrazech. Chyba CPU znemožní srovnání. Samostatná CPU záloha se v testu zakazuje. Smíšený běh LiteRT je označen, ONNX s nepotvrzeným WebNN se automaticky nevybere. Zobrazené rozhraní neprokazuje využití konkrétního čipu.

Volba zůstává v místním úložišti prohlížeče. Klíč rozlišuje model, velikost, barvy, normalizaci, údaje prohlížeče a dostupnost rozhraní. Pro vlastní TFLite a Astro se používá SHA-256, u pevně ověřovaných modelů předvolba. Po 30 dnech se záznam ignoruje. Lze jej odstranit tlačítkem **Zapomenout volbu**. Při chybě akcelerace během běžné úlohy se aktuální dlaždice opakuje na CPU.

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

Chromium vyžaduje FFmpeg i ffprobe v PATH. [Testy](../tests/vision.py) používají generované expozice, tón, malý klip a náhradu dialogu pro ukládání. Testují také skutečný export bajtů BigTIFF. Automatické testy bez vah nepokrývají přesnost trénovaných sítí. Skripty litert.py, mirnet.py, lowlight.py a webgpu.py vyžadují externí uživatelské soubory. Před vydáním pro konkrétní hardware ještě proveď test se skutečnými modely a fyzickou kamerou. WebKit na Linuxu ani emulace telefonu nenahrazují Safari na iOS.

## 2. Fotografie a video · návrh k ověření

Následující funkce jsou plánované. V současnosti nespoléhej na pokračování po zavření karty.

| Pořadí | Návrh | Podmínka přijetí |
|---|---|---|
| 1 | Obnova BigTIFF. S výslovným souhlasem ukládat dokončené bloky do [OPFS](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API) ve workeru. Předem ověřit kvótu. Po zápisu a flush uložit pořadí, kontrolní součet, otisky vstupu i modelu, verzi a nastavení. | Ukončit kartu uprostřed zápisu. Po opětovném výběru zdroje a modelu přeskočit jen ověřené bloky. Porovnat výstup s nepřerušeným během. Otestovat změnu vstupu, nedostatek místa a smazání rozpracovaných dat. |
| 2 | Dávky. Vícenásobný výběr souborů jako základ, výběr složky podle podpory. Jedna aktivní úloha, oddělené chyby a výstupní názvy. | Směs platných a vadných souborů, dvě shodná jména, zrušení a návrat paměti po každé fotce. Bez přepsání originálů. |
| 3 | Video 1080p a poté 4K. Dlaždice s překryvem, omezená fronta [VideoEncoder](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder), průběžný zápis kontejneru. Zachovat časová razítka i proměnnou snímkovou frekvenci. | Porovnat počet snímků, rozměry, orientaci, zvuk na začátku i konci a rozdíl synchronizace do délky jednoho snímku. Ověřit paměť po 5 minutách. |
| 4 | Stabilizace a časové odšumování. [Optický tok](https://docs.opencv.org/4.13.0/db/d7f/tutorial_js_lucas_kanade.html) a odhad globálního pohybu, nízká důvěra vypíná prolínání. | Pohyb osob, střih a rychlé otočení bez přenosu starého obrazu. Uvést ořez a zpoždění. |
| 5 | RAW/DNG. Samostatně prověřit licenční a paměťové nároky [LibRaw](https://www.libraw.org/) ve WASM. Zachovat černou, bílou, barevnou matici, lineární 16bitový či plovoucí mezivýsledek. [HDR](https://docs.opencv.org/3.4.12/javadoc/org/opencv/photo/package-summary.html) po zarovnání a s kontrolou pohybu. | Referenční barevnice, různé expozice, pohyb a saturované oblasti. Oddělit lineární data od 8bitového náhledu a jasně označit převod do modelu. |

Běžný [createWritable](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable) může zpřístupnit změny až po uzavření souboru. Samotné zapamatování čísla dlaždice nestačí. Velké exporty mohou vyžadovat prostor pro dočasnou i konečnou kopii. Pokud kvóta nestačí, ponechat přímý zápis bez možnosti obnovy.

## 3. Výzkumná laboratoř · návrh k ověření

- Porovnání modelů provádět ze stejného původního vstupu. Propojit zoom a polohu výřezu. Vedle histogramu, přepalů a absolutní mapy rozdílů zobrazit velikost a barevný prostor. Při změně rozměrů uvést interpolaci. Odchylka od originálu sama neurčuje kvalitu. PSNR a SSIM používat s referenčním obrazem.
- FITS zatím vyžaduje zarovnané expozice. Pro automatické zarovnání prověřit detekci hvězd, párování trojúhelníků podle [Astroalign](https://astroalign.quatrope.org/), odolný odhad transformace a masky neplatných okrajů. Testovat umělé hvězdné pole s posunem, rotací a vadnými pixely. Při nejisté shodě snímek vyřadit a uvést důvod. Vědecký průměr uchovat odděleně od AI úprav.
- Offline PWA připravit jako volitelnou instalaci s verzovaným [CacheStorage](https://developer.mozilla.org/en-US/docs/Web/API/CacheStorage). Ukládat pouze vybrané části aplikace a runtime. Fotky, váhy ani rozpracované soubory automaticky neukládat. Testovat studený start v režimu letadlo, změnu verze, vyčerpání kvóty a úplné odstranění.
- U snímků RTG či PET/CT ponechat originál a viditelné označení zpracované kopie. Zesvětlení a generované detaily nejsou podkladem pro diagnózu.
