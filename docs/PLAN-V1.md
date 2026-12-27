# Vision Lab V1 · plán po v1.2.6

Pořadí vyjadřuje priority. Čísla verzí jsou cíle, termíny a přijetí jednotlivých experimentů závisejí na výsledcích. Rozpracované funkce zůstávají vypnuté. Vydáváme z main po malých samostatně vratných změnách.

## Výchozí stav a první měření

- [Vstupy modelů](ADAPTERY.md#rozlišení-vstupu) mají 15 profilů, z toho 11 s výběrem velikosti. Změna vstupu ovlivňuje práci sítě a velikost dlaždice. Delší strana náhledu ovlivňuje zobrazení a množství dat ze zdroje. Zvětšením malého vstupu se ztracené detaily nevrátí.
- Laboratoř už umí volit backend podle měření. Kamera má ruční volbu, zálohy, zkoušku na kresbě a report. Společná diagnostika Fast Retinex bez vah nenahrazuje měření konkrétního modelu.
- První série na S24 Ultra a A52s 5G použije MobileIE-6Ch při 192, 256 a 384 px, stejný náhled 640 px, zadní kameru a stejný limit FPS. Zaznamenat prohlížeč, verzi aplikace, napájení, rozměry zdroje a aktivní filtry. Nejprve kresba, pak statická scéna v šeru, pohyb a návrat z pozadí. Pro kontrolu pevného vstupu zopakovat s MobileIE LOL-v1. Při chybě otestovat výchozí velikost a oddělit nedostupnost backendu od selhání konkrétního grafu.

## V1.3.0 · správce výkonu

1. **Společný záznam měření.** Kamera a laboratoř sdílejí formát, ale mají vlastní volbu, historii a ruční přepnutí. Klíč tvoří režim, SHA-256, verze adaptéru a runtime, tvar, přesnost, nastavení filtrů, náhled, vlákna a možnosti prohlížeče. Změna klíče vyžaduje nové měření. Migrovat starší nastavení bez ztráty ručních voleb. Importovat pouze validované, verzované JSON s limitem velikosti. Cizí výsledky slouží pro srovnání. Přidat export, omezenou lokální historii, smazání i reset jednotlivého profilu.
2. **Automatika kamery.** Na výslovný pokyn přehrát stejný vstup přes CPU, WebGPU a WebNN postupně. Oddělit inicializaci a zahřátí od opakování. Ověřit rozměry, konečnost a odchylku vůči referenci CPU. WebNN s potvrzeným CPU může vyhrát. Náhradní běh na CPU nesmí získat skóre WebNN. U smíšeného průchodu uvést, co runtime skutečně potvrdil. Přerušení nesmí přepsat předchozí profil. Ruční režim má přednost. Při chybě respektovat nastavený řetězec záloh a nabídnout nový pokus.
3. **Režimy.** Automaticky použije ověřený výsledek pro daný vstup. Maximální výkon hodnotí propustnost, vyvážený p95 stáří obrazu a stabilitu při zvoleném FPS. Úsporný nejprve sníží frekvenci zpracování se souhlasem uživatele. Nepřisuzovat režimu úsporu energie bez měření. Ruční režim drží zvolené rozměry. Pro WebNN zkusit preferenci výkonu či spotřeby jen při podpoře daného API. Ověřit i ignorovanou volbu. Žádné tvrzení o využití NPU jen podle požadavku.
4. **Přesnost a výdrž.** FP16 porovnat s FP32 jen na podporovaných grafech. Měřit průměrnou a maximální chybu, přepaly a posun barev na tmavé rampě, světlech a scéně se šumem. Prahy stanovit pro každou rodinu před výběrem vítěze. Testy 10/30/60/300 s s grafem FPS, p50 a p95 latence, stáří výsledku a počtu vynechaných snímků podle důvodu. Porovnat první a poslední čtvrtinu po zahřátí. Pokles popsat bez spekulací o teplotě. Pozastavení karty vyznačit jako mezeru.
5. **Přejímka.** Tři opakování na každém cílovém zařízení, prohodit pořadí backendů. Při rozdílu v rámci rozptylu ponechat funkční volbu. Vynutit ztrátu kontextu, pomalý snímek, zamítnutí oprávnění a zrušení testu. Žádné cyklické přepínání, druhý stream ani starý výsledek po změně velikosti. Začít společným formátem a testem shody, až potom zapojit výběr do živé kamery.

## V1.4.0 · export, fronta a video

- **Obnova BigTIFF.** Po souhlasu ověřit kvótu OPFS a odhad dočasného i cílového místa. Uložit otisk zdroje, model, verzi, nastavení, geometrii překryvů a kontrolní součty bloků. Potvrdit blok až po zápisu. Po obnovení ověřit poslední blok a navázat pouze na shodný vstup. Nabídnout odstranění pracovních dat. Simulovat pád před zápisem, po něm i při finalizaci, nedostatek místa a změnu modelu. Dekódované pixely deterministické CPU úlohy musí souhlasit s nepřerušeným exportem.
- **Fronta.** Zachovat současný výběr až 50 souborů. Přidat složku tam, kde to prohlížeč umožní. Jedna aktivní paměťově náročná úloha, odhad paměti před startem, pozastavení, opakování jediné chyby, řešení kolizí názvů bez přepsání originálů. Ověřit poškozený soubor uprostřed dávky a odvolání práv.
- **Video.** Současný limit 256 MiB a 5 minut ponechat do ověření průběžného zápisu. Začít původním 1080p, poté 4K. Oddělit rozměr výstupu od vstupu modelu, překrývat dlaždice a omezit fronty dekodéru i enkodéru. Zachovat časová razítka a zvuk, testovat proměnlivou frekvenci, otočené video a klip bez zvuku. Cíl je odchylka synchronizace do jednoho snímku na začátku i konci. Při nemožnosti výstupu nabídnout menší variantu předem. U existující stabilizace a odšumování ověřit střihy, duchy a švy při změně jasu.

## V1.5.0 · astro a noční fotografie

1. Zachovat existující rychlý náhled kamery, experimentální RAW/DNG/HDR a skládání již zarovnaných FITS (až 64 × 8 Mpx). Oddělit lineární 16bitový zdroj, pracovní plovoucí akumulátor a 8bitový náhled pro model. Testovat rampu, saturaci a metadata.
2. Ověřit shodu rozměrů, snímače, expozic a Bayerovy masky. Kalibrovat bias, dark a normalizovaný flat bez dvojího odečtu biasu. Maskovat vadné pixely. Detekovat rozmazání a hvězdy, odhadnout posun a rotaci, zaznamenat důvod odmítnutí a umožnit ruční kontrolu.
3. Zavést sigma-clipping s minimálním počtem vzorků, mapu pokrytí a průběžný zmenšený náhled. Na syntetickém poli s odlehlými hodnotami cílit na medián chyby zarovnání pod 0,5 px. U HDR z různých expozic testovat pohyb a přepaly. Původní lineární výsledek uložit odděleně od tónování a AI.

## V1.6.0 · adaptéry s více vstupy a výstupy

Každý kandidát vyžaduje ověření konkrétního exportu, licence, otisku, vstupů a významu výstupů. Nejprve referenční výpočet autorů, poté podporované tvary, číselná shoda, paměť a zkouška v prohlížeči. Tabulka je seznam otázek k ověření.

| Kandidát | Co ověřit před povolením |
|---|---|
| RetinexNet | Význam složek osvětlení a odrazivosti a pořadí jejich složení |
| Learning to See in the Dark | Bayerova maska, černá a bílá úroveň, expoziční poměr a barevný převod |
| FastLLVE | Potřebné sousední snímky, latence, střih a začátek či konec klipu |
| BRVE | RAW video, pořadí kanálů, rozsah podpory snímačů a pracovní paměť |
| 2-Shots in the Dark | Požadavky na dvojici expozic, registraci, pohyb a šum |
| GLOW-FM | Dostupný export, opakovatelnost a možné domyšlené detaily. Pouze označený experiment mimo vědecký výstup |

Neznámý otisk nesmí převzít cizí adaptér. Otestovat záměnu vstupů, nesprávný typ, neplatný tvar i chybějící metadata. Zachovat omezení pro vlastní TFLite. Bez modelových vah a objektových detektorů v distribuci.

## Podmínky vydání a návratu

- Pro každý krok spustit kontroly z [produkčního auditu](PRODUKCE.md), testy bez vah a dotčené profily s místními vahami. Ověřit čistou instalaci i aktualizaci offline kopie, znovunačtení knihovny, ukončení pracovníků a absenci přenosu snímků.
- Evidovat zvlášť CI a fyzické testy na S24 Ultra, A52s 5G, Windows 11, iPhonu se Safari a Macu se Safari. Chybějící zařízení označit jako neověřené. K reportu stačí verze, anonymní konfigurace, rozměry a výsledky bez médií.
- Po úspěchu CI porovnat manifest nasazeného webu a obsah ZIP s otestovaným sestavením. Při regresi vrátit konkrétní změnu novým commitem na main a vydat opravenou verzi. Nepřepisovat historii ani staré archivy. Zachovat čitelnost dřívějších profilů a možnost vymazat jen neplatnou volbu.
