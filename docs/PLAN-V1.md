# Vision Studio V1.0 · vývojový plán

V1.0 je společný cíl. Jednotlivé etapy neurčují číslo vydání. Stav funkcí a omezení shrnuje [průvodce](STUDIO.md).

## Výchozí stav a první měření

- [Vstupy modelů](ADAPTERY.md#rozlišení-vstupu) mají 15 profilů s výběrem podporovaných velikostí. Změna vstupu ovlivňuje práci sítě a velikost dlaždice. Delší strana náhledu ovlivňuje zobrazení a množství dat ze zdroje. Zvětšením malého vstupu se ztracené detaily nevrátí.
- Laboratoř už umí volit backend podle měření. Kamera má vlastní měřenou automatiku, ruční volbu, zálohy, zkoušku na kresbě a report. Společná diagnostika Fast Retinex bez vah nenahrazuje měření konkrétního modelu.
- První série na S24 Ultra a A52s 5G použije MobileIE-6Ch při 192, 256 a 384 px, stejný náhled 640 px, zadní kameru a stejný limit FPS. Zaznamenat prohlížeč, verzi aplikace, napájení, rozměry zdroje a aktivní filtry. Nejprve kresba, pak statická scéna v šeru, pohyb a návrat z pozadí. Pro kontrolu zopakovat s MobileIE LOL-v1 při výchozích 600 × 400 px. Při chybě otestovat výchozí velikost a oddělit nedostupnost backendu od selhání konkrétního grafu.

## správce výkonu

- [Aktuální ovládání](KAMERA.md#výběr-výkonu) zahrnuje oddělené volby výpočtu, historii, přenos konfigurace hardwaru a rychlé porovnání nad vzorem. Výsledek platí pro daný vstup a prohlížeč. Při testování výkonu nechat stejný model, obraz, velikost a přesnost.
- Další ověření zahrnuje tři opakování v různém pořadí, nucenou ztrátu kontextu, návrat z pozadí a ruční volbu. Po chybě nesmí vzniknout druhý stream. Zvlášť sledovat opakované spouštění modelu v čase a změny dostupnosti WebNN.
- Test FP16/FP32 rozšířit z aritmetiky na konkrétní podporované grafy. Předem určit limity chyb pro jednotlivé rodiny, měřit průměrnou a maximální chybu, přepaly i posun barev na tmavé rampě, světlech a scéně se šumem. Do té doby neměnit přesnost automaticky.

## export, fronta a video

Je dostupné [obnovení výpočtu BigTIFF na CPU](WEB.md#obnova-bigtiff) a porovnání limitů vláken na konkrétním modelu ONNX. Chromium ověřuje simulované přerušení zápisu, opětovné načtení, shodu bajtů a ochranu pracovní sady. Před rozšířením na další backendy zbývá zkouška velkých souborů na fyzickém disku, násilné ukončení prohlížeče a výpadek při dokončování souboru. Fronta podporuje pauzu a opakování chyby. [Obnova dávky](STUDIO.md#pokračování-dávky-po-zavření-stránky) je volitelná a funguje po celých fotografiích.

- **Obnova BigTIFF.** Po souhlasu ověřit kvótu OPFS a odhad dočasného i cílového místa. Uložit otisk zdroje, model, verzi, nastavení, geometrii překryvů a kontrolní součty bloků. Potvrdit blok až po zápisu. Po obnovení ověřit poslední blok a navázat pouze na shodný vstup. Nabídnout odstranění pracovních dat. Simulovat pád před zápisem, po něm i při finalizaci, nedostatek místa a změnu modelu. Dekódované pixely deterministické CPU úlohy musí souhlasit s nepřerušeným exportem.
- **Fronta.** Zachovat současný výběr až 50 souborů. Složka a rolovatelný výběr jsou dostupné. Jedna aktivní paměťově náročná úloha, odhad paměti před startem, pozastavení, opakování jediné chyby, řešení kolizí názvů bez přepsání originálů. Ověřit poškozený soubor uprostřed dávky a odvolání práv.
- **Video.** Ověřit průběžný zápis pro další zvýšení nad 512 MiB a 15 minut. Začít původním 1080p, poté 4K. Přidat vlastní rozměry se zámkem poměru stran. Zvětšení přes Real-ESRGAN nejdřív zkusit na krátkém klipu s kontrolou blikání mezi snímky a paměťového limitu. Oddělit rozměr výstupu od vstupu modelu, překrývat dlaždice a omezit fronty dekodéru i enkodéru. Zachovat časová razítka a zvuk, testovat proměnlivou frekvenci, otočené video a klip bez zvuku. Cíl je odchylka synchronizace do jednoho snímku na začátku i konci. Při nemožnosti výstupu nabídnout menší variantu předem. U existující stabilizace a odšumování ověřit střihy, duchy a švy při změně jasu.

## astro a noční fotografie

1. Zachovat existující rychlý náhled kamery, experimentální RAW/DNG/HDR a skládání již zarovnaných FITS (až 64 × 8 Mpx). Oddělit lineární 16bitový zdroj, pracovní plovoucí akumulátor a 8bitový náhled pro model. Testovat rampu, saturaci a metadata.
2. Ověřit shodu rozměrů, snímače, expozic a Bayerovy masky. Kalibrovat bias, dark a normalizovaný flat bez dvojího odečtu biasu. Maskovat vadné pixely. Detekovat rozmazání a hvězdy, odhadnout posun a rotaci, zaznamenat důvod odmítnutí a umožnit ruční kontrolu.
3. Zavést sigma-clipping s minimálním počtem vzorků, mapu pokrytí a průběžný zmenšený náhled. Na syntetickém poli s odlehlými hodnotami cílit na medián chyby zarovnání pod 0,5 px. U HDR z různých expozic testovat pohyb a přepaly. Původní lineární výsledek uložit odděleně od tónování a AI.

4. V samostatném Astro studiu rozlišit monochromatický snímač, Bayer a převod do jednoho kanálu modelem. Zobrazit počet kanálů na vstupu i výstupu a varovat před ztrátou barvy. Do výchozího postupu zařadit případnou dekonvoluci před odšumováním. Ověřit profil hvězd a slabé detaily proti lineárnímu originálu.

## adaptéry s více vstupy a výstupy

Každý kandidát vyžaduje ověření konkrétního exportu, licence, otisku, vstupů a významu výstupů. Nejprve referenční výpočet autorů, poté podporované tvary, číselná shoda, paměť a zkouška v prohlížeči. Tabulka je seznam otázek k ověření.

| Kandidát | Co ověřit před povolením |
|---|---|
| RetinexNet | Význam složek osvětlení a odrazivosti a pořadí jejich složení |
| Learning to See in the Dark | Bayerova maska, černá a bílá úroveň, expoziční poměr a barevný převod |
| FastLLVE | Potřebné sousední snímky, latence, střih a začátek či konec klipu |
| BRVE | RAW video, pořadí kanálů, rozsah podpory snímačů a pracovní paměť |
| 2-Shots in the Dark | Původní SID/ELD a LRID na jednom DNG, otestovat kalibraci snímače. Dva RGB vstupy pro vlastní ONNX |
| GLOW-FM | Varianta S s TAESD3, ověřit detaily a hranice dlaždic na skutečných snímcích. Pouze označený experiment mimo vědecký výstup |

Neznámý otisk nesmí převzít cizí adaptér. Otestovat záměnu vstupů, nesprávný typ, neplatný tvar i chybějící metadata. Zachovat omezení pro vlastní TFLite. Bez modelových vah a objektových detektorů v distribuci.

## Závěrečná fáze po doplnění rodin

Testy 10/30/60/300 s s grafem FPS, p50 a p95 latence, stáří výsledku a počtu vynechaných snímků podle důvodu. Porovnat první a poslední čtvrtinu po zahřátí. Pozastavení karty vyznačit jako mezeru. Zvlášť testovat samostatnou kameru a souběh s přehráváním videa. Celkový úbytek baterie při souběhu nevypovídá o spotřebě jednotlivého modelu. Optimalizovat přenosy a vykreslování až po získání referenčních výsledků. Fyzické testy Apple doplnit podle dostupnosti testerů.

## Podmínky vydání a návratu

- Pro každý krok spustit kontroly z [produkčního auditu](PRODUKCE.md), testy bez vah a dotčené profily s místními vahami. Ověřit čistou instalaci i aktualizaci offline kopie, znovunačtení knihovny, ukončení pracovníků a absenci přenosu snímků.
- Evidovat zvlášť CI a fyzické testy na S24 Ultra, A52s 5G, Windows 11, iPhonu se Safari a Macu se Safari. Chybějící zařízení označit jako neověřené. K reportu stačí verze, anonymní konfigurace, rozměry a výsledky bez médií.
- Po úspěchu CI porovnat manifest nasazeného webu a obsah ZIP s otestovaným sestavením. Při regresi vrátit konkrétní změnu novým commitem na main a vydat opravenou verzi. Nepřepisovat historii ani staré archivy. Zachovat čitelnost dřívějších profilů a možnost vymazat jen neplatnou volbu.
