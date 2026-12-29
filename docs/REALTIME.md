# Vision Lab · samostatné zpracování živého obrazu

Web má vlastní vývojový plán. Pro spuštění kamery, načtení lokálního modelu ani měření nevyžaduje instalaci AiChatu. Původní adresy, názvy exportů a uložené profily zatím zůstávají kvůli kompatibilitě.

## První krok · měření

V Nočním studiu otevři Živé úpravy. Před startem zvol Auto (bez požadavku na frekvenci, v JSON hodnota 0), 5, 10, 15, 24 (výchozí), 30 nebo 60 snímků/s. Výběr, adaptivní tempo a délku měření si prohlížeč pamatuje, pokud povoluje místní úložiště. Experiment VideoFrame zapni pro každou relaci ručně. Prohlížeč dostane měkký požadavek při výběru kamery. Poslední pokus o otevření libovolné kamery může proběhnout bez omezení. Pro test nastav limit zpracování na Podle výkonu. Po spuštění otevři Čas od snímku po plátno v části s výsledky měření.

JSON uvádí requestedCameraFps, případně camera.frameRate hlášené ovladačem a samostatný objekt pipeline. Vždy porovnávej shodný model, vstup, rozlišení náhledu, backend, efekty a scénu. Zaznamenej si také verzi prohlížeče a zařízení. Nepřenášej výsledky Fast Retinex na MIRNet.

| Pole | Co měříme |
| --- | --- |
| callbackFps | Změnu počtu oznámení zdroje mezi prvním a posledním použitým snímkem za sekundu, včetně přeskočených oznámení |
| completedFps | Dokončené úpravy za sekundu podle časů odeslání kresby na plátno |
| waitMs | Od oznámení dostupného snímku do přípravy. Při obsazeném vlákně se vybírá nejnovější dostupný obraz |
| prepareMs | Výřez, změnu velikosti, čtení pixelů, histogram a přípravu zprávy |
| workerMs | Čas hlášený výpočetním vláknem včetně souvisejících obrazových operací |
| overheadMs | Čas od předání do návratu po odečtení workerMs. Zahrnuje plánování i další práci mimo časovač vlákna. Záporné rozdíly při zaokrouhlení hodin vynecháváme |
| canvasMs | Zpracování odpovědi a odeslání kresby na obě plátna |
| totalMs | Od oznámení vstupu do zadání kresby. Nezahrnuje expozici, dekódování před oznámením, fyzické zobrazení ani navazující skládání |

Pro živé Zero-DCE a Fast Retinex na WebNN ukazuje kamera také mediány dílčích časů. V JSON je najdeš v `pipeline.webnn`. Přípravu RGB a případné zmenšení měří `packMs`, volání zápisu vstupů `writeMs`, odeslání grafu až po dokončení čtení `dispatchReadMs` a převod do RGBA `unpackMs`. Asynchronní práce ze zápisu se může projevit až při čtení. Jde o čas aplikace včetně čekání, samotný čas čipu z něj určit nelze. Příprava grafu a úpravy barev mimo WebNN zůstávají v celkovém čase vlákna.

Okno obsahuje nejvýše 60 dokončených úprav. Po výpadku, změně parametrů zpracování nebo výměně výpočetního vlákna se plní znovu. Jediný vzorek nestačí na FPS. P99 je při nejvýše 60 vzorcích stejný jako maximum. Nejde o dlouhodobý percentil. Medián a P95 vycházejí z jednotlivých časů, součet mediánů se může lišit od mediánu celku. Při zastavení zdroje ber v úvahu také previewState a sourceGaps. Starší browserFrameMs končí při přijetí odpovědi. Měření na kresbě dál používá vlastní protokol.

## Další kroky a podmínky přijetí

1. Zachovat JavaScript pro řízení a přenositelné rozhraní mezi zdrojem, adaptérem modelu a zobrazením. Udržet nejvýše jeden rozpracovaný výpočet a uvolnit prostředky při změně kamery, skrytí stránky a ztrátě zařízení.
2. Jako první experiment porovnat Fast Retinex na současné cestě a na cestě přes VideoFrame, WebGPU a WGSL. Použít jeden GPUDevice, omezit čtení na CPU a měřit i čekání na dokončení GPU. Zkontrolovat rozsah barev, orientaci, zrcadlení, výřez, sílu úpravy a oprávnění. Při nepodporované kombinaci automaticky použít dosavadní cestu.
3. Pro LiteRT a ONNX samostatně ověřit, zda lze sdílet vstupní a výstupní GPU buffery. U každého modelu porovnat s referenčním výstupem na stejných snímcích. Ověřit i obnovu po chybě a běh offline. WebNN hodnotit podle výsledku konkrétního grafu.
4. Výchozí volbu změnit až po opakovaných měřeních na fyzických zařízeních. Pro 30 úprav/s sledovat odstup dokončených úprav kolem 33,3 ms, P95 latence, podíl přeskočených vstupů a stáří zobrazeného výsledku. Zvlášť uvádět obnovování náhledu a nové výstupy modelu. Dlouhodobou stabilitu prověřit v závěrečné fázi.

Původní plán pro export, video, astro a adaptéry pokračuje v [plánu V1](PLAN-V1.md).

## Druhý krok · experiment Fast Retinex

V živé kameře vyber Fast Retinex a ručně WebGPU. Ponech RGB, sílu 100 %, neutrální tón, vypnutý automatický kontrast a vypnuté časové úpravy i digitální zisk. Přepínač VideoFrame přes WebGPU je ve výchozím stavu vypnutý. Během snímání lze přepínat obě cesty. Vyčkej na změnu stavu a dostatek vzorků. Ulož JSON pro každou cestu zvlášť. Zkontroluj engine i framePath (rgba nebo videoFrame). Pro srovnání na telefonu zopakuj měření v opačném pořadí při stejném rozlišení, scéně a osvětlení.

Pracovní vlákno importuje VideoFrame jako externí texturu. Fragmentový shader kreslí originál i výsledek vedle sebe z jednoho zdroje, se společným výřezem a zrcadlením. Po dokončení práce GPU přenese ImageBitmap do stránky. Čas vlákna zahrnuje i čekání na frontu GPU. Plátno zahrnuje rozdělení obrazu a občasné měření jasu. Pro histogram a odhad tmavých míst se čte zmenšenina s osminovými stranami nejvýše pětkrát za sekundu. Hodnoty se mohou lišit od běžného vzorkování. Skládání snímků dál čte upravené plátno. Prohlížeč může při přenosu interně kopírovat data.

Při změně barev nebo úprav se automaticky obnoví cesta RGBA. Při chybě přenosu se experiment odstaví pro danou relaci a znovu se spustí běžné WebGPU bez nového otevření kamery. Další chyby řeší stávající záloha. Vypnutím přepínače se experiment přestane používat.

Po sestavení spusť volitelný test python tests/video_gpu.py v izolovaném testovacím prostředí Chromium se SwiftShaderem. Kontroluje výřez, zrcadlení, matici na pohyblivém vzoru, změnu efektů a chybu načtení shaderu. Softwarové vykreslování slouží k ověření funkcí. O nasazení na konkrétním GPU rozhodnou měření na zařízení.

## Zkouška GPU bufferů bez trénovaných vah

V panelu Hardware a zálohy výpočtu spusť **Ověřit GPU buffery LiteRT a ONNX**. Každý režim dostane vlastní worker s limitem 45 sekund. Výsledek lze uložit do Vision-GPU.json. Test neodesílá fotografie ani nenačítá vybraný model.

- ONNX I/O používá tentýž vstupní a výstupní GPU buffer ve třech voláních. Každý běh dostane jiné hodnoty, aby se odhalil zastaralý výsledek.
- Druhý pokus navíc žádá Graph Capture. Úspěch potvrzuje správný výsledek s touto volbou. Bez trasování nelze potvrdit interní použití zachycených příkazů.
- LiteRT vyžaduje potvrzenou akceleraci grafu přes WebGPU, vstup z GPU bufferu a výstup čitelný přes GPU buffer.

Graf počítá odmocninu 18 432 hodnot FP32. Porovnáváme všechny hodnoty s Math.sqrt, maximální povolená absolutní chyba je menší než 0,002. Pole times udává milisekundy od předání tenzoru do zpřístupnění kontrolní kopie pro CPU. Zahrnuje čekání na frontu GPU, nezahrnuje kompilaci grafu ani následné porovnání. Jde o kontrolu rozhraní. Interní kopie v runtime a výkon skutečného modelu se musí měřit zvlášť. Zvolený backend kamery se nemění.

Při nesouladu JSON uvede první chybný průchod (pass), největší chybu (maxError) a případnou shodu s předchozím vstupem (matchesPrevious). V [testu na SwiftShaderu](https://github.com/KrakeCZ/rfa/actions/runs/52378893655) prošlo běžné ONNX I/O i LiteRT. Pokus s Graph Capture překročil práh chyby. Tato volba zůstává omezena na testovací graf.

## Adaptivní rozlišení náhledu

V živých úpravách lze nezávisle na tempu zapnout přizpůsobování náhledu. Výchozí stav je vypnuto. Strop určí zvolený náhled a zdroj. Cíl je nejvýše 30 úprav za sekundu, případně méně podle požadavku na kameru a limitu úprav. Po šesti po sobě jdoucích výpočtech nad 115 % časového rozpočtu klesne velikost o jeden stupeň. Po třiceti pod 55 % vzroste. Během skládání a měření stability se automatická změna pozastaví.

JSON obsahuje adaptivePreview s aktuálním limitem, stropem a cílem. Velikost plátna ukazuje preview. U Fast Retinex se mění i počet zpracovaných pixelů. U MIRNetu a vlastních modelů zůstává velikost tenzoru beze změny. Pokud už je strop pod velikostí jejich vstupu, náhled se dál nezmenší. Při změně rozměrů začíná nové měřicí okno.

## VideoFrame pro modely

V kameře zvol ručně WebGPU, RGB, vstup i výstup 0 až 1, výchozí normalizaci, sílu 100 % a neutrální korekce. Zapni VideoFrame a zkontroluj stav Aktivní. Experiment zahrnuje MIRNet, plně akcelerované RGB TFLite se shodným vstupem a výstupem FP32 a známé profily MobileIE-6Ch a Multinex včetně Nano. Při chybě se znovu připraví běžná cesta. Graph Capture je ve výchozím stavu vypnutý.

WGSL připravuje tenzor na GPU a vykresluje modelový výstup do dvojitého plátna. JavaScript čte čtyřbajtový příznak neplatných hodnot ve vykreslených pixelech. Histogram dál používá zmenšeninu originálu. Přenos ImageBitmap ani interní chování runtime nezaručují nulové kopírování. Testy porovnávají obraz s referencí, nikoli spotřebu. Pro kontrolu s původními vahami spusť po sestavení TEST_TRAINED_VIDEO=1 python tests/video_gpu.py. Test vyžaduje internet, ověřuje otisky a neukládá váhy do webu. Přeskočené stažení nebo nepodporovaný backend neposkytuje výsledek.

## Dlouhé měření na telefonu

Po první úpravě otevři Stabilitu živé kamery a zvol délku až 12 hodin. Volitelně požádej o ponechání displeje zapnutého a zapni místní minutové souhrny. Zkontroluj stav displeje, ponech stránku viditelnou a neměň nastavení. Změna cesty měření ukončí, aby se nesmíchaly různé režimy. Systém může požadavek na displej odmítnout nebo uvolnit.

Po skončení ulož úplný JSON ještě před zavřením stránky. Obsahuje počty snímků za interval a P95, P99 a maximum latence z posledních až 60 úprav. Po přerušení lze v témže prohlížeči stáhnout poslední uložený minutový souhrn, pokud bylo ukládání zapnuté a dostupné. Hodnota partial označuje chybějící závěrečný zápis. Každý nový test se zálohou přepíše minulý souhrn při prvním zápisu. Teplotu a spotřebu zaznamenej externě.

## Změna velikosti vstupu při běhu

Volitelná změna tenzoru platí pro MIRNet a rodiny se seznamem podporovaných velikostí. Vybraný rozměr je horní mez. Po pěti zahřívacích snímcích vyžaduje snížení 12 pomalých výpočtů za sebou nad 130 % rozpočtu. Návrat vyžaduje 90 rychlých vzorků s rezervou i pro větší počet pixelů. Mezi změnami uplyne nejméně 20 sekund. V každém klouzavém okně pěti minut proběhne nejvýše šest změn. Jakmile nejstarší změna z okna vypadne, regulace může znovu reagovat. Při chybě přípravy grafu se obnoví předchozí vstup. Změny jsou pozastavené při měření stability a skládání. Automatickou změnu lze vypnout a vrátit se k ruční velikosti.

### Plynulý náhled Zero-DCE

V Nočním studiu zapni **Plynulý náhled · korekční mapa RGB** a zvol limit 5 nebo 10 úprav za sekundu. Vyzkoušej kameru na 30 snímcích/s. Levá a pravá strana náhledu používají stejný aktuální snímek. Samostatný údaj Náhled měří zápisy do plátna, počitadlo úprav dokončení modelu. Rychlost displeje ani fyzického snímače z toho nelze určit.

Experiment používá rozdíl RGB mezi vstupem a dokončeným výstupem po úpravách. Jde o aproximaci, která může způsobit blikání nebo lokální rozdíly v barvě. Při pohybu zeslabí korekci podle změny pixelu. Po 300 ms ji postupně utlumí a po 450 ms či při detekci střihu ukáže originál. Výpočet běží po jednom snímku. Mapa je pouze pro náhled včetně zmrazení. Noční efekty a skládání používají standardní cestu. Vypnutím volby se vrátíš k přesným dvojicím.

V JSON sleduj `correction.canvasFps`, `correction.mapAgeMs`, počty vykreslení s mapou a bez ní (`corrected` a `original`) a `pipeline.completedFps`. Počty mapového náhledu jsou od posledního resetu. Pro srovnání spotřeby zachovej stejný jas displeje, model, rozlišení, scénu i backend a porovnej běh se zapnutou a vypnutou mapou.

### Další modely a volby WebGPU

Plynulý náhled umí také Fast Retinex, MIRNet a vlastní RGB modely se stejnou geometrií vstupu a výstupu. Oba podklady mapy se přepočítají na velikost náhledu při výpočtu modelu. Náhled si zachová aktuální detaily kamery. Přímý VideoFrame má před mapou přednost. Pro srovnání vypni vždy jednu z těchto voleb.

Volitelný Graph Capture v živé kameře platí pro MobileIE-6Ch a Multinex v přímé cestě WebGPU. Před startem zapni VideoFrame a Graph Capture. Po zahřátí se dva různé vstupy porovnají s běžným grafem při stejných GPU bufferech. Neshoda, nerozlišitelné reference nebo selhání spustí zálohu. Stav najdeš v workerSupport.graphCapture při přímém přenosu. Ověřený výstup s touto volbou sám nedokazuje interní použití zachycených příkazů. Druhá relace může zvýšit paměťové nároky.

Pro Zero-DCE lze před spuštěním vybrat WebGPU FP16/32. Na zařízení se shader-f16 a Float16Array se zkusí poloviční přesnost vah, násobení a mezivýsledků. Sčítání a aplikace křivek zůstávají FP32. Porovnání s FP32 na zkušebním obrazu 32 × 32 vyžaduje maximální rozdíl nejvýše 3 a průměr nejvýše 0,5 úrovně RGB z 255. Jinak se použije FP32. V JSON ověř workerSupport.precision. Výsledek malé kontroly nezaručuje stejnou chybu na všech scénách.

#### Životnost bufferů při Graph Capture

Při sestavení se v `scripts/astro.py` po kontrole balíčku a přesného otisku modulu WebGPU upravuje ONNX Runtime Web 1.31.1. Každý vstup a výstup zachycené relace drží jednu dodatečnou registraci GPU bufferu až do uvolnění relace. Běžný úklid po snímku tak nezneplatní uložené odkazy. Změna bufferu na stejném portu vyžaduje novou relaci. Při změně verze knihovny sestavení zastaví kontrola otisku. Nejdříve ověř chování původní knihovny a případně úpravu odstraň.

`tests/video_gpu.py` kontroluje tři měnící se vstupy před a po zahřátí, přímé zobrazení a návrat při úmyslně vadném výstupu. Pro test s vahami nastav `TEST_TRAINED_VIDEO=1` a ověř v logu u MobileIE-6Ch a obou variant Multinex stav `verified` a rozdíly proti běžné inferenci. Přeskočené stažení není úspěšný test vah. Rychlost ani přesnost na fyzickém telefonu z těchto kontrol nevyplývá.
