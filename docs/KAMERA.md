# Živá kamera s nočním režimem

**[Otevřít kameru](https://krakecz.github.io/rfa/kamera/)** · [Zdroj stránky](../web/kamera/index.html) · [Ovládání](../assets/live/camera.js) · [Výpočetní vlákno](../assets/rt/camera-worker.js)

## První minuta

1. Otevři odkaz v běžném prohlížeči přes HTTPS. Po načtení vidíš ukázkovou kresbu. Při otevření se kamera nezapíná.
2. Vyber **Zero-DCE**, nech automatické rozlišení, klepni na **Spustit kameru** a povol kameru. Při prvním spuštění si web vyžádá soubor Epoch99.pth přímo z GitHubu autorů Zero-DCE. Pro pokus bez stahování modelu můžeš zvolit **Fast Retinex**.
3. Počkej na označení **Živě**. Posuň čáru až k okraji pro srovnání celého snímku. Vlevo je původní záběr z prohlížeče, vpravo jeho úprava. Šipky přepínají přední a zadní kameru, pokud to zařízení umožní.
4. Klepni na **Zmrazit**. Kamera se vypne a poslední porovnání zůstane na obrazovce. Volba **Uložit dvojici PNG** uloží oba pohledy do jediného obrázku. **Smazat snímek** odstraní dvojici ze stránky. Případná už stažená kopie zůstává v telefonu.

Pro pokus se hodí běžné oranžové víčko a list papíru ve dvou různých osvětleních. Počítej s automatickou expozicí a vyvážením bílé v telefonu. Porovnávej vždy oba pohledy ze stejného okamžiku. Jasná skvrna může být odlesk nebo zesílený šum. Náhled nedokládá vlastní svit ani přítomnost ionizujícího záření a neslouží k určení dávky.

## Volba modelu z úložiště

| Režim | Soubor | Jak začít |
| --- | --- | --- |
| Fast Retinex | Žádný | Úprava kontrastu a sytosti pomocí matice. Hluboké stíny může oříznout na černou. |
| Zero-DCE | [Epoch99.pth](https://raw.githubusercontent.com/Li-Chongyi/Zero-DCE/e0f4adc54d0f23348c4a9b84acc08fe8778d5bfd/Zero-DCE_code/snapshots/Epoch99.pth) · 320 017 B | Automatické načtení při spuštění nebo **Vybrat soubor** a otevřít místní kopii. |
| MIRNet DR | [fixed_shape.zip](https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/download/v0.1.0/fixed_shape.zip) · 138 883 205 B | **Vybrat soubor** a zvolit celý původní archiv nebo vybalený `mirnet_dr.tflite` o velikosti 37 236 000 B. Začni na 64 × 64. |

[Autoři Zero-DCE](https://github.com/Li-Chongyi/Zero-DCE#license) uvádějí nekomerční akademické využití. [Projekt MIRNet](https://github.com/swz30/MIRNet#other-implementations) odkazuje na [TFLite od Sayaka Paula](https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/tag/v0.1.0), který vychází z [implementace Soumika Rakshita](https://github.com/soumik12345/MIRNet). Jde o samostatný převod, který má vlastní zdroj. Stažení od autorů samo o sobě neuděluje oprávnění k další distribuci ani ke komerčnímu použití.

Pokud už máš podporovaný soubor Zero-DCE 512 FP32 o velikosti 336 156 B, můžeš jej dál vybrat ručně. Web tento převod nestahuje. Při zavedení modelu [ověří velikost a SHA-256](../assets/live/models.js). Z archivu čte pouze konkrétní komprimovanou položku na známém místě, ověří ji před rozbalením a ověří obsah znovu po rozbalení. Pokud prohlížeč nepodporuje `deflate-raw`, vyber rozbalený soubor.

| Ověřovaná data | SHA-256 |
| --- | --- |
| Zero-DCE Epoch99.pth | `a4395acb874f320375d9704997cef874eaaaaa26a1777ceb29a92b70f74c3612` |
| Zero-DCE FP32 pouze z úložiště | `5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1` |
| MIRNet DR | `bd9fc6274f55154a1f4d03fa01d166bfa0ce27c2cda46f0d9256e598dcb93b8b` |
| Komprimovaná položka MIRNet DR | `556342232d87eb0d4447f1f8e0b038277ad3fde29bd4e95f1fb9bf62ed335fd5` |

## Co se přenáší

Běžné síťové požadavky načítají stránku a moduly z GitHub Pages. Zero-DCE se stahuje z `raw.githubusercontent.com/Li-Chongyi/Zero-DCE` z konkrétní revize bez přesměrování. Při chybě není náhradní zdroj. Tlačítko pro stažení MIRNetu vede na vydání autora převodu na GitHubu. Prohlížeč může tyto zdroje ukládat do své mezipaměti. Web neodesílá snímky ani uživatelem vybraný soubor na server. Nežádá mikrofon, službu přístupnosti ani sdílení obrazovky. Nenahrává video.

Při vypnutí se ukončí zpracování i stopy z kamery. Ověřený soubor si stránka během relace ponechá pro změnu nastavení. Tlačítkem **Uvolnit model** odstraníš odkaz na soubor v paměti stránky. Zdroj v úložišti zůstane zachovaný. Po obnovení stránky musíš místní soubor zvolit znovu. Při skrytí stránky se živý náhled zastaví a bez tvého zásahu se znovu nespustí.

## Proč se rychlost liší

Veličina **snímků/s** se počítá z posledních nejvýše 12 dokončených náhledů. Čas výpočtu měří práci ve workeru na daném snímku. Celková prodleva zahrnuje také čekání na kameru, škálování, přenos mezi vlákny a vykreslení. Rozměr pod obrazem udává vstup výpočtu. Displej i kamera mohou mít vyšší rozlišení.

- **Zero-DCE** používá stejné váhy jako [statická ukázka](WEB.md). [WebAssembly modul](../engine/preview.c) odhadne 24 koeficientů na pixel na menším vstupu, bilineárně je přepočítá na větší rozlišení a provede osm kroků úpravy RGB na původním snímku náhledu. Křivky a předloha patří ke stejnému okamžiku. Automatika začíná na delší straně 128 px a podle času výpočtu volí 64, 128 nebo 192 px. Ruční režim umožňuje až 512 px. Výsledek při nižším rozlišení se může lišit od plného výpočtu.
- **MIRNet** zpracuje snímek v [LiteRT.js](https://ai.google.dev/edge/litert/web) na CPU. Vstupy 48, 64, 96 a 128 px jsou experimentální. V ověřené kopii v paměti se upraví vektory rozměrů a konstanty pro změny velikosti. Učené váhy ani soubor v telefonu se nemění. Plných 400 px ponechá původní graf. Snímek zachová poměr stran, doplní černé okraje a po výpočtu je odstraní. Menší velikosti ztrácejí detail a mění výsledek. Na 400 px může jeden snímek trvat i desítky sekund a spotřeba paměti výrazně vzroste.
- **Fast Retinex** je přepis matice z AiChatu v JavaScriptu bez vah. Poslouží i k ověření kamery při potížích s WebAssembly.

V prohlížeči probíhá vždy nejvýše jeden výpočet. Po zobrazení výsledku se načte nový snímek přes [requestVideoFrameCallback](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback), případně přes animační smyčku s kontrolou času videa. Při změně modelu nebo kamery se původní worker ukončí. Opožděný výsledek ze staré relace se zahodí. Kamera žádá [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) pouze o video.

## Sestavení a kontrola

```sh
python3 scripts/build.py
node tests/camera.mjs
python3 -m http.server 8080 --directory _site
```

Otevři http://localhost:8080/kamera/ na stejném zařízení. Pro jiný telefon použij zveřejněnou adresu HTTPS. [Sestavení](../scripts/runtime.py) načte z npm dva balíčky `@litertjs/core` a `@litertjs/wasm-utils` verze 2.6.0 a ověří jejich SHA-512. Do webu kopíruje pevný seznam souborů a [licenci](../vendor/LiteRT-LICENSE.txt). Změní pouze cestu importu na lokální. Při spuštění MIRNetu prohlížeč načte jednu variantu knihovny o velikosti zhruba 11 MB před kompresí. Pro lokální vývoj bez síťového stažení použij `python3 scripts/build.py --without-mirnet`. Režimy Zero-DCE a Fast Retinex zůstanou dostupné.

Rozšířený test používá lokální váhy, které nejsou součástí tohoto repozitáře.

```sh
node tests/camera.mjs /cesta/Epoch99.pth /cesta/fixed_shape.zip
```

Ověřuje odmítnutí chybného souboru, různé poměry stran, shodu 512 × 512 se statickým výpočtem Zero-DCE a čitelnost změn všech podporovaných rozměrů MIRNetu. Zkouška s virtuální kamerou v Chromiu zahrnula oba modely, import PTH, ZIP i TFLite, vypnutí při skrytí, zamítnutí přístupu a uložení dvojice. Rychlost, oprávnění a přepnutí fyzických kamer ověř na svém zařízení.

[Úvod](../README.md) · [Integrace do Androidu](INTEGRACE.md) · [Mapa souborů](SOUBORY.md)
