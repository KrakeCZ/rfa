# Vision Studio V1.0 · vývoj

Samostatná webová aplikace pro lokální práci s obrazem. [Fotografie](https://krakecz.github.io/rfa/) · [Kamera](https://krakecz.github.io/rfa/kamera/) · [Offline](https://krakecz.github.io/rfa/#offline). Historický název ZIPu AiChat-Vision-Lab-V1.zip zachovává dostupnost starších odkazů. Po nasazení aktualizuj offline kopii na obou stránkách ze stejného původu. Modely zůstávají mimo balíček.

## Moje profily a úklid

V nastavení obrazu otevři **Moje profily**. Ulož pojmenovanou kopii aktuálních ovladačů, použij uloženou kopii, smaž ji nebo přenes jednotlivý profil pomocí JSON. Shodný název se nepřepíše. Při importu můžeš zvolit jiný název. Import uloží profil do místní databáze, změny zapne až **Použít**. Vyber stejný model a režim jako při uložení. Fotografie a video sdílejí profily, kamera má vlastní a předvolba Šero samostatnou sadu.

Kamera ukládá také úpravy Nočního studia a potvrzené ruční volby aktivního snímače. Před uložením vyčkej na potvrzení kamery. Pro obnovení ISO, času nebo zoomu použij profil při zapnuté kameře. Nekompatibilní hodnoty se přeskočí. Zkratka ISO vybírá nejvyšší dostupný krok do 8200, posuvník zachovává celý rozsah objektivu. Export neobsahuje váhy, fotografii ani identifikátor kamery.

Po skrytí stránky studio zastaví živou kameru. Uložené profily, váhy, fronta a offline instalace zůstávají pro příští návštěvu. Ikona koše v záhlaví otevře [výběr místních dat](https://krakecz.github.io/rfa/assets/cleanup.html). Nejdřív ulož výsledky a dokonči úlohy ve všech kartách. Pro úplný úklid studia zvol **Vybrat vše** a potvrď **Smazat vybrané**. Historii návštěv, oprávnění a běžnou HTTP cache spravuje prohlížeč.

## Fotografie a video

Vyber soubory nebo složku a v okně výběru označ nejvýše 50 položek. Výpočet postupuje po jedné fotografii. Pauza se uplatní mezi dlaždicemi nebo soubory. Zastavení dávku zruší. Před opakováním jednotlivé chyby ulož předchozí ZIP, nový výsledek jej v rozhraní nahradí. Každý PNG má pořadové číslo. Po dosažení limitu 512 MiB se vytvoří další samostatný ZIP. Stáhni všechny očíslované části. Až do zavření výsledku potřebuje prohlížeč prostor na všechny části. Pro jednotlivé velké exporty zůstává k dispozici [obnova BigTIFF na CPU](WEB.md#obnova-bigtiff).

### Pokračování dávky po zavření stránky

1. Na soukromém zařízení vyber fotografie a před startem zapni **Uložit dávku pro pokračování po zavření stránky**. Výchozí volba je vypnutá. Ve stejném prohlížeči a na stejné adrese lze uložit jednu dávku. Funkce vyžaduje IndexedDB a Web Locks.
2. Vyčkej na uložení vstupů. Po každé hotové fotografii se uloží PNG s pořadovým číslem. Rozpracovaná fotografie a chyby se při obnově zpracují od začátku. Návrat k poslední dlaždici uvnitř fotografie tato funkce nepodporuje.
3. Po návratu vyber stejný model, případně znovu načti jeho soubor. V části Fronta fotek zvol **Obnovit dávku a sestavit ZIP**. Obnoví se rozměry vstupu modelu, obrazové úpravy a nastavení RAW. Výpočet použije aktuální volbu akcelerace. Původní soubory ani model se nepřepisují.
4. Po kontrole ZIPu zvol **Smazat uloženou dávku**. Zastavení výpočtu ani stažení ZIPu uložená data nemaže. Prohlížeč je může odstranit při nedostatku místa. Při chybě kvóty zachovej originály a uvolni místo. Běžné dávky lze dál spouštět bez ukládání.

Kopie obsahují původní metadata fotografií. Úložiště sdílejí skripty stejného webového původu. Modelové váhy se do fronty neukládají.

U videa zachovává rychlá volba rozměry omezené modelem. Pro větší obraz vyber původní rozlišení, Full HD, 4K nebo vlastní sudé rozměry. Volby Do Full HD a Do 4K zachovají poměr stran a menší záběr nezvětší. Volby Přizpůsobit zvětšují interpolací do obdélníku Full HD nebo 4K, také na výšku. Při povoleném místním úložišti se ukládá i vlastní šířka, výška a zámek poměru stran. U vlastních rozměrů zámek odvodí výšku ze šířky. Překryvy zmírňují viditelnost hran dlaždic. Ověř krátký úsek včetně střihu a pohybu. Výstup závisí na enkodéru. Bez zápisu na disk platí limit 15 minut a 512 MiB na vstupu a odhad výstupu do 512 MiB. Výstup je v paměti. Délka hlavních stop se kontroluje s tolerancí 250 ms, přesnou synchronizaci ověř poslechem.

Pro experimentální zvětšení vyber ONNX nebo ZIP v sekci Zvětšení a v sekci Video zvol ×2, ×3 nebo ×4. x2plus počítá ×2, x4v3 a QuickSRNet Small ×4. Jiný násobek se přepočítá před spojením dlaždic. Detaily se mohou mezi snímky měnit. Výpočet jediného snímku může trvat i několik minut.

| Zvětšení | Největší vstup v paměti | Největší vstup při zápisu na disk |
| --- | --- | --- |
| ×2 | 1920 × 1080 | 3840 × 2160 |
| ×3 | 1280 × 720 | 2560 × 1440 |
| ×4 | 960 × 540 | 1920 × 1080 |

Rozměry platí i na výšku. Výstup musí mít obě strany sudé. V paměti platí limit 60 s a odhad výstupu do 512 MiB. Při průběžném zápisu rozhoduje dostupné místo, podpora kodeků a paměť zařízení.

## Astro Studio a RAW

Lineární TIFF RGB16 je vyvolaný RAW po demosaikování a vyvážení bílé bez tónování náhledu. Skládání pracuje s primárním monochromatickým nebo označeným RGB FITS, výsledný FITS je float64. Automatické zarovnání a sigma-clipping používají pracovní float32 snímky. Mapa pokrytí zobrazuje počet přijatých vzorků. Porovnej záznam posunů a ostrosti. Rotaci a posun odhadujeme z jasných bodů vůči prvnímu snímku. Slabá nebo pravidelná pole mohou vést k falešné shodě. U HDR nastav práh v jednotkách hodnot pixelů a použij statický motiv. Nasycená data se vyloučí před přepočtem na sekundu. Sigma-clipping používá medián a trojnásobek robustního odhadu odchylky, při nulovém MAD ponechá jen medián. Ulož lineární výsledek před dalšími úpravami. Volitelnou dekonvoluci prováděj před odšumováním.

## Vlastní adaptéry ONNX

Oddělený expertní režim očekává samostatný důvěryhodný graf bez externích vah, JSON a binární vstupy little-endian float32 v pořadí rozměrů grafu. Každý port musí být uveden právě jednou. Vzor pro dva vstupy a dva výstupy vyžaduje nahrazení otisku a jmen podle vlastního exportu.

```json
{
  "version": 1,
  "sha256": "0000000000000000000000000000000000000000000000000000000000000000",
  "inputs": [
    {"name":"a","shape":[1,3,128,128],"file":"a.f32"},
    {"name":"b","shape":[1,3,128,128],"file":"b.f32"}
  ],
  "outputs": [
    {"name":"sum","shape":[1,3,128,128]},
    {"name":"difference","shape":[1,3,128,128]}
  ]
}
```

Limit 128 MiB na ONNX, 16 KiB na JSON a součet 64 MiB pro vstupní a výstupní tenzory. Vnitřní spotřeba grafu může být vyšší. Po dvou minutách se pracovní vlákno ukončí. Výstupy lze uložit jednotlivě jako .f32. Přípravu senzorových dat, normalizaci, časová okna a rekonstrukci zajišťuje autor exportu. Šest výzkumných rodin v [plánu](PLAN-V1.md) zatím nemá ověřené profily autorů. Nepoužívej neznámé grafy.

## Živá kamera

[Diagnostika snímků a VideoFrame](REALTIME.md). Adaptivní režim upravuje frekvenci odesílání podle klouzavé latence přibližně po deseti úpravách. Ruční limit má přednost. Samostatnou automatiku rozlišení Zero-DCE lze vypnout pevným vstupem. Změna nastavení, přepnutí výpočtu nebo ukončení kamery přeruší měření stability. JSON obsahuje sekundové vzorky výkonu bez obrazových dat. Pro test spotřeby zaznamenej mimo aplikaci stav baterie, jas, délku, teplotu a ostatní běžící aplikace. Změna FPS sama nedokazuje přehřátí.

## Výběr fotografií

**Vybrat fotku** rozpozná JPEG, PNG, WebP, AVIF a HEIF/HEIC podle hlavičky, i když mobil předá chybnou příponu. Pro podporované RAW a DNG zachovej příponu. Vyvolání pro model používá LibRaw s výchozí expozicí. Pro ruční korekci a lineární TIFF použij panel RAW / HDR. Ve frontě a u adaptérů platí jejich vlastní limity.

U HEIF nejprve zkusí snímek načíst prohlížeč. Záložní dekodér zpracuje hlavní obrázek lokálně ve vlákně do 52 Mpx a 16 384 px na stranu. Podpora závisí na kodeku. Získáš 8bitový obraz, bez záruky zachování HDR, širokého gamutu, hloubkové mapy nebo dalších snímků. Pro kalibraci snímače používej původní Bayer DNG.

Offline balíček obsahuje samostatný modul [libheif-js 1.23.7](https://www.npmjs.com/package/libheif-js/v/1.23.7) včetně [libheif](https://github.com/strukturag/libheif) (LGPL). Zdrojové kódy a sestavení poskytují [autoři vazby JS](https://github.com/catdad-experiments/libheif-js). Licence najdeš vedle modulu v `assets/raw/libheif-js.LICENSE` a `assets/raw/libheif.LICENSE`.

## Z fotografií do FITS

Po skončení skládání nahradí průběžný náhled výsledek ve výstupním rozlišení. **Uložit FITS** zachová hodnoty float64. **Uložit zobrazený obraz jako PNG** uloží tentýž obraz, který dostane další model, s automatickým kontrastem v 8 bitech. Rozbalovací mapa ukazuje počet přijatých expozic. Stejná barva v celé ploše je normální při rovnoměrném pokrytí.

V [Astro Studiu](https://krakecz.github.io/rfa/#sky) zvol **Vybrat FITS nebo fotografie**. JPEG, HEIC/HEIF, PNG, WebP a AVIF lze kombinovat v jedné sérii stejné velikosti a orientace (SRCFMT = MIXED). Vyber tentýž záběr. Studio snímky automaticky nenatahuje ani neořezává na rozměry první fotografie. FITS, RAW/DNG, TIFF a HDR zpracuj každý formát samostatně. Jediný soubor funguje jako místní převodník. RAW a DNG se vyvolají lineárně, lze také znovu načíst vlastní lineární TIFF RGB16 ze studia. Radiance HDR se převádí před tónováním. U PNG, JPEG, HEIF, WebP a AVIF se použije inverzní křivka sRGB po převodu na 8 bitů. Výsledek těchto formátů nehodnoť jako měření toku světla.

Výchozí výstup je jasový FITS. Vstupy do 52 Mpx se při překročení limitu 8 Mpx nebo 8192 px na straně zprůměrují po čtvercových blocích. Neúplné bloky vpravo a dole se vynechají. Zkontroluj rozměry a BINNING. Maximum je 64 expozic, 256 MiB na fotografii a 320 MiB na TIFF. Ořezaný průměr zůstává do 4 Mpx, sigma-clipping do součtu 16 Mpx.

Expoziční HDR používej s původními FITS. Bias, Dark a Flat lze použít také v režimu Bayer DNG. Shoda formátu sama o sobě nedokládá shodu snímače, ISO ani teploty. Dark a hlavní snímky musí mít shodný kladný EXPTIME. Pro různé expoziční časy je nutný režim HDR bez společného darku. Vyvolaný RAW už není původní Bayerova mozaika.


### Přímý export v plném rozlišení

V Astro Studiu vyber fotografie nebo FITS se stejnými rozměry a záběrem. Pro RGB zaškrtni **Zachovat barvy**. Stiskni **Připravit FITS v plném rozlišení** a poté **Uložit FITS**. Tato volba zachová každý pixel vyvolané fotografie včetně neúplných okrajů. Soubor nevytváří náhled ani nemění vstup modelu.

- Jedna vyvolaná fotografie zachová float32 vzorky převodníku. Výstup z původních FITS používá float64. U více snímků se průměr počítá a ukládá ve float64. Fotografie se ukládají bez zmenšení. Snímek 3000 × 4000 px v RGB zabere přibližně 137 MiB, průměr série 275 MiB.
- JPEG, HEIC/HEIF, PNG, WebP a AVIF využívají 8bitové sRGB jako u běžného skládání. RAW/DNG používá lineární RGB16 z LibRaw po vyvolání a vyvážení bílé. Rozměry se mohou lišit od surové mozaiky snímače. Lze použít i lineární TIFF RGB16 ze studia a Radiance HDR.
- Do 52 Mpx a 16 384 px na stranu, nejvýše 64 souborů. Součet nekomprimovaných vstupních rovin vyvolaných fotografií je omezen na 768 MiB (4 bajty na pixel pro jas, 12 pro RGB). Pracovní pruhy omezují velikost polí pro zápis. Dekodér může stále potřebovat celý obraz v paměti a prohlížeč prostor pro vstupy i výstup. Při nedostatku paměti sniž počet expozic nebo zvol jas.
- Pro skládání více Bayer DNG, sigma-clipping, vyřazování expozic či expoziční HDR použij **Načíst a zprůměrovat**. Limit opětovného otevření ve studiu zůstává 8 Mpx pro jas a 4 Mpx pro RGB. Větší výsledky otevři v externím prohlížeči FITS.

**Zarovnání v plném rozlišení.** Zapni „Zarovnat hvězdy“. První snímek určí výřez. Každý další musí mít alespoň tři odpovídající hvězdy. Při chybě se série zastaví a studio označí snímek. Posun a rotace se měří v souřadnicích FITS, stejná transformace platí pro všechny barvy. Bilineární interpolace nezmění rozměry. U okrajů se průměrují pouze dostupné vzorky. Bez zarovnání použij nehybnou sérii. Změnu měřítka ani geometrické zkreslení tato volba neopravuje.

**Kalibrace před zarovnáním.** U nekomprimovaných 2D FITS bez Bayerovy masky vyber odpovídající kalibrační soubory ze stejného snímače. Dark musí obsahovat bias a mít stejný kladný EXPTIME jako snímek. Bez Dark se odečte samotný Bias. Flat po odečtu Bias se normalizuje průměrem kladných platných hodnot. Flat má být předem opravený o případný temný proud. Neplatné vzorky se vyřadí, bez platného měření je výsledkem NaN. Zkontroluj shodu ISO, teploty, filtru a optiky, studio tyto údaje neověřuje.

Vstupní FITS se čte po pruzích z primární části. RGB vyžaduje tři roviny označené CTYPE3 = RGB a nepodporuje kalibrační soubory. Maximální výstup je 768 MiB, tedy při float64 do 33 554 432 pixelů pro RGB. Platí také limit 16 384 px na stranu a 52 Mpx na obraz. Výstup nepřenáší původní metadata ani WCS.

### Barevné skládání fotografií

V Astro Studiu zvol Zachovat barvy. Studio použije stejnou transformaci odvozenou z jasu pro R, G i B. Počítá průměr s limitem 4 Mpx po sloučení bloků. Výsledný FITS obsahuje tři roviny float64 v pořadí RGB. Studio jej znovu otevře přes stejný výběr. Tři roviny musí mít CTYPE3 označené RGB. Jiné datové kostky, kalibrační snímky a expoziční HDR v RGB režimu nejsou podporovány. Rychlý náhled zůstává jasový. Barevný náhled po dokončení používá zvýraznění stínů. Ořezaný průměr vyžaduje jasový režim. RGB sigma-clipping při nejméně pěti platných vzorcích vyřadí celou trojici při odchylce v libovolném kanálu nad 3 × 1,4826 × MAD. Při nulovém MAD ponechá pouze shodné hodnoty. Limit je součet 16 Mpx po zmenšení. C++ / WASM SIMD lze vypnout. Záložní JavaScript sčítá v dvojité přesnosti.

### Průběžný zápis videa

V podporovaném prohlížeči zapni Průběžný zápis videa na disk. Dočasný výstup používá místní úložiště webu (OPFS). Vyžaduje odhadovanou velikost plus rezervu 10 % a 32 MiB. U běžného videa se zápisem na disk nemá aplikace pevný limit délky ani velikosti souboru. Vyžaduje známou délku, podporovaný kodek a dostatek místa. Po výběru klipu se zobrazí rozměry, délka a odhad výstupu. Skutečná velikost se může lišit. Před exportem aplikace znovu prověří kvótu. Uložení výsledku může vyžadovat místo pro další kopii.

Pro Real-ESRGAN, původní nebo vlastní velikost lze při zápisu na disk experimentálně použít až 7680 × 4320 px i na výšku. Čtyři takové obrazové plochy RGBA zabírají přibližně 506 MiB bez modelu a kodeků. Na mobilu zkus nejprve krátký klip a volbu Do 4K. U většího zdroje potřebuje prohlížeč dekódovat původní obraz i při menším výstupu. Tato nastavení nemění limity adaptérů FastLLVE a BRVE. Při nedostatku místa sniž rozměry nebo zkrať klip. Běžný režim v paměti zůstává k dispozici.

Po kontrole stop ulož soubor a počkej na dokončení stažení. Zavření výsledku odstraní místní pracovní soubor. Po přerušení může zůstat dočasná kopie. Tlačítko pro smazání nepoužívaných souborů videa vynechá výsledky uzamčené v živých kartách. Samotný pracovní soubor po pádu nestačí pro obnovu.

Volba Uložit nebo obnovit výpočet videa umožňuje zachovat vypočítané snímky v IndexedDB i po zavření stránky. Použij ji jen na soukromém zařízení. Znovu vyber stejný soubor a model, stejné nastavení a stejnou sestavu webu. Opět zaškrtni obnovu a spusť zpracování. Studio ověří obsah vstupů a kontrolní součty PNG. Časové filtry se přehrají od začátku a zvuk i video se nově zakódují. Uložené snímky přeskočí výpočet modelu. Po zaplnění 2 GiB nebo nedostatku místa pokračuje export bez dalších uložených snímků. Úspěšný export záznam odstraní. Přerušený výpočet lze smazat tlačítkem Smazat snímky pro obnovu videa. Prohlížeč může data uvolnit.

### Kontrola kompatibility DNG

V Adaptérech ONNX vyber DNG v poli pro vstupní snímky. V Astro studiu nejprve zapni kalibraci Bayer DNG. Po výběru snímků stiskni **Ověřit kompatibilitu DNG**. Soubory se čtou místně po jednom. Tlačítkem můžeš kontrolu zastavit. Při změně souborů výsledky zmizí. Bez spuštění kontroly se soubory kvůli diagnostice znovu nečtou.

Uvidíš údaje prvního snímku, kontrolu shody série a samostatné posouzení pro Astro, původní SID Sony, vlastní ONNX pro SID, trojici BRVE LLRVD a BRVE video. Rozhodují rozměry aktivní oblasti. Například u BRVE videa musejí být obě strany dělitelné čtyřmi, u trojice stačí sudé strany. V Astro se zkontrolují i vybrané Bias, Dark a Flat včetně shody expozičního času Dark. Kontrola ověřuje formát a metadata. Chybný obsah Flat, nevhodné váhy, limit délky klipu nebo nedostatek paměti může odhalit až zpracování.

### Kalibrace Bayer DNG před převodem

V Astro studiu zapni **Kalibrovat Bayer DNG**. Změna režimu vymaže výběr snímků a kalibračních souborů. Bayer DNG bez komprese i s podporovaným bezeztrátovým JPEG SOF3 nebo JPEG XL může mít do 210 Mpx a 512 MiB. Nad 52 Mpx nebo 128 MiB je nutná samostatná komprese každého pruhu nebo dlaždice do 4 194 304 pixelů a 16 MiB na blok. Nejvýše 16 384 px na stranu. Nad 128 MiB musí být adresáře TIFF a potřebné tabulky v prvních 8 MiB. Velké vstupy včetně pomocných snímků se čtou po pruzích, Flat se normalizuje přes celou aktivní oblast. Menší pomocné snímky mohou zůstat v paměti. Stejné vstupní limity platí pro původní SID Sony, samostatný sid.f32 a trojici DNG původního BRVE. Vlastní ONNX a video mají samostatné limity.

**Plná mozaika FITS.** V režimu Bayer vyber 1 až 8 DNG a případně odpovídající Bias, Dark a Flat. Vypni RGB, zarovnání, HDR a vyřazování. Tlačítko pro plnou mozaiku zachová každý pixel aktivní oblasti po kalibraci bez demosaikování a bez zmenšení. Ukládá 2D FITS v ADU, BITPIX −32, BINNING 1. U série potvrď přesnou shodu polohy na snímači. I na stativu může pohyb hvězd nebo stabilizace způsobit rozmazání. Pro zarovnání podle hvězd použij běžné skládání. Plná mozaika vyžaduje stejný snímač, ISO, výřez, Bayerovu masku, úrovně a čas. Při skládání se vstupy nad 4 194 304 pixelů nebo 8 MiB čtou po pruzích a platí limit 4 194 304 pixelů a 16 MiB na komprimovaný blok. Aplikace průměruje platné linearizované hodnoty na každém pixelu před společnou korekcí Bias, Dark a Flat. Je-li pixel neplatný ve všech snímcích nebo má chybnou kalibraci, uloží se NaN. NCOMBINE udává počet snímků, EXPTIME čas jedné expozice, EXPTOTAL součet časů bez ohledu na vynechané vzorky. První uložený řádek je dole, značka BAYERPAT uvádí masku od tohoto řádku, proto se pořadí řádků masky oproti DNG obrátí. Výstup vyžaduje přibližně 4 bajty na pixel. Při nízké kvótě dočasného úložiště se výstup sestaví z bloků Blob, které mohou zvýšit nároky na paměť. Pro otevření velké mozaiky použij externí FITS software, limity zpětného importu ve Studiu zůstaly stejné.

Při vstupu nad 60 MiB používá podporovaný prohlížeč pro plnou mozaiku dočasný soubor v úložišti webu. Jinak skládá výstup z částí Blob. Při 200 Mpx je potřeba asi 763 MiB na výsledek a místo na jeho uložení. Na telefonu s nedostatkem místa použij menší výstup přes Načíst a zprůměrovat.

| Volba | Výsledek | Příklad |
|---|---|---|
| 2 × 2, výchozí | Jedna Bayerova buňka na výstupní pixel, poloviční šířka i výška | 5632 × 3752 → 2816 × 1876 pro jas |
| 4 × 4 | Průměr čtyř kalibrovaných buněk po barvách, čtvrtinová šířka i výška | 8320 × 6000 → 2080 × 1500 pro RGB |
| 8 × 8 | Průměr šestnácti kalibrovaných buněk po barvách | 16 384 × 12 288 → 2048 × 1536 pro RGB |

Obě strany aktivní oblasti musí být dělitelné zvoleným rozměrem bloku. Horní mez pro jas je 8 Mpx a pro RGB 4 Mpx na výstupu. Změnu rozlišení provedeš ručně. FITS ukládá velikost bloku do BINNING. Neplatné vzorky se do platných hodnot nepromítají jako nuly. Pro kalibraci použij stejný snímač a stejné expoziční časy celé série.

Podporovaný experimentální vstup je klasický TIFF/DNG v obou pořadích bajtů, Bayer 2 × 2, 10/12/14/16 bitů, orientace 1, hlavní IFD nebo jeden Bayer SubIFD, proužky nebo plné dlaždice s výplní okrajů. Dlaždice mají rozměry v násobcích 16 px. Černá úroveň je společná nebo podle pozic Bayerovy masky, bílá je jedna. Kalibrační data mohou mít jiné rozložení bloků při zachování shodných parametrů snímače.

Astro zpracuje nekomprimované vzorky a vybrané bezeztrátové JPEG (Compression 7, SOF3). Každý blok musí obsahovat vlastní tabulky, jediný průchod bez podvzorkování a posunu přesnosti, prediktor 1–7, bez restartů. Počet sloupců JPEG krát počet složek se musí rovnat šířce bloku a počet řádků musí souhlasit. Pro 16 bitů používej DNG 1.1 nebo novější. Diagnostika kontroluje hlavičky, výpočet navíc přečte celý proud. Pro lineární DNG nebo jiný nepodporovaný vstup zkus běžné vyvolání RAW, pokud ho vestavěný dekodér podporuje. Stejný rozsah komprese podporují SID Sony s původními vahami, samostatný export sid.f32 a BRVE LLRVD s původními vahami. Samostatný sid.f32 vyžaduje RGGB. Vlastní ONNX a 2-Shots vyžadují nekomprimované RGGB.

**JPEG XL v Bayer DNG.** Astro včetně kalibračních snímků, SID Sony, sid.f32 a původní BRVE včetně videa přijímají i kompresi 52546 nebo 50002. Použij bezeztrátový export. Každý proužek či dlaždice musí obsahovat jediný jednokanálový proud JPEG XL s přesností DNG (10, 12, 14 či 16 bitů), do 4 194 304 pixelů a 16 MiB na blok. Podporován je holý proud nebo minimální kontejner úrovně 10 s jedním jxlc, bez dalších polí obrazu, XYB a přídavných kanálů. Nenulový JXLDistance čtečka odmítá. Samotná hlavička nezaručí, že zdroj nikdy neprošel ztrátovým zpracováním. Při potížích exportuj z původního RAW nekomprimovaný Bayer DNG.

Dekodér [Cornerstone libjxl 1.2.1](https://github.com/cornerstonejs/codecs/tree/76f76a8f0664d1d3d3ee255c69a3423703ccc100/packages/libjxl) používá WebAssembly SIMD. Sestavení ověřuje balíček kontrolním součtem a zahrnuje pouze dekodér a [licenční informace](../assets/lab/JPEG-XL-NOTICES.txt). Kontrola kompatibility čte hlavičky bez spuštění dekodéru.

DNG s LinearizationTable (50712) převede Studio před odečtením černé podle tabulky SHORT. Kódy mimo tabulku použijí její poslední hodnotu. Pro kalibraci i série musí být tabulka shodná. U BlackLevelDeltaH a BlackLevelDeltaV se ke každé pozici masky přičte podepsaná korekce sloupce a řádku v rámci ActiveArea. Studio kontroluje počet hodnot, jmenovatele a shodu korekcí v sérii. Astro zachová jednotky snímače. SID, BRVE a 2-Shots u těchto souborů normalizují podle rozdílu WhiteLevel a nejvyšší vypočtené černé v aktivní oblasti. SID použije pro tyto korekce JS. Běžné soubory bez korekcí používají dosavadní výpočet.

Pokud DNG obsahuje ActiveArea, Studio vynechá okraje snímače a pracuje s aktivní oblastí se sudou šířkou a výškou. Bayerova maska a černé úrovně začínají v jejím levém horním rohu. Kalibrační soubory musí mít stejnou polohu výřezu. Maskované okraje jsou povolené jen mimo aktivní oblast a s uvedenou černou úrovní. V Astro se limit 210 Mpx vztahuje na celý uložený rastr včetně okrajů.

Vyber hlavní snímky a podle potřeby samostatný Bias, Dark včetně biasu a Flat. Kontroluje se označení fotoaparátu, ISO, rozměry, vzor masky, úrovně a čas. Ověř také shodný fyzický snímač, nastavení optiky a teplotu. Z hlavního snímku se odečte Dark, při jeho absenci Bias nebo černá úroveň. Flat po odečtu biasu nebo černé úrovně se normalizuje pro každou ze čtyř poloh zvlášť. Neplatné a nasycené bloky se nezapočítají.

V každé buňce 2 × 2 se průměrují obě zelené hodnoty. Výstup je v hodnotách snímače bez barevné matice a vyvážení bílé. Expoziční HDR je dostupné pouze pro původní 2D FITS.

### Velké fotografie v dávce

Při dostupnosti výběru adresáře lze dávku uložit do nové podsložky jako dlaždicové BigTIFF RGB8 v původním rozlišení. Každý dokončený soubor se uzavře samostatně. Vypni automatický kontrast a ukládání fronty. Vstupy dekódované přes createImageBitmap mají strop 210 Mpx, 32 768 px na stranu a 128 MiB. Dekodér musí pojmout celý vstup. Limity RAW se nemění. Běžný režim dál vytváří PNG do ZIPů.

### RetinexNet

V režimu Vlastní model otevři Modely od autorů a převodníků. Tlačítko RetinexNet stáhne dva původní checkpointy z [projektu autorů](https://github.com/weichen582/RetinexNet/tree/fdc15ebc179209d17c77371a825df351a5be3ff5), zkontroluje SHA-256 a sestaví graf RGB 128 × 128. Pro další práci offline zvol Uložit model. Váhy nejsou součástí webu. Ověř si podmínky autorů pro zamýšlené použití. Experiment používá DecomNet a RelightNet. Velikost vstupu je 128 až 256 px po 32 px. V kameře zvol vyšší strop a zapni adaptivní vstup pro automatické snížení při zátěži. Barvy a okraje dlaždic zkontroluj na vlastní scéně.

### SID · příprava Bayerových dat

V Adaptérech ONNX zapni Learning to See in the Dark. Vyber jeden Bayer DNG. Samostatný export sid.f32 bez modelu pracuje po pruzích a vyžaduje aktivní strany dělitelné 32. Vlastní ONNX vyžaduje nekomprimovaný vstup do 72 MiB a součet tenzorů do 64 MiB. Nastav poměr cílového a zdrojového času expozice v rozmezí 1 až 300. Studio čte černou a bílou z metadat DNG. Tato cesta neodečítá kalibrační snímky.

**Přímý výpočet Sony.** Stáhni [datový soubor Sony](https://drive.google.com/file/d/1wmx7AM6XWHjHIvpErmIouQgbQoMxAymG/view) z [odkazu autorů](https://github.com/cchen156/Learning-to-See-in-the-Dark/blob/master/download_models.py). Do pole pro model vlož pouze `model.ckpt.data-00000-of-00001` (87 552 664 bajtů). Profil JSON ponech prázdný a spusť adaptér. Soubor zůstává na zařízení. Po kontrole SHA-256 přečte aplikace jen vybrané úseky a sestaví graf ONNX s druhou kontrolou otisku. Váhy nejsou součástí webu ani ZIPu. Fuji a jiné checkpointy tento postup nepodporuje.

**Bayerova maska.** SID Sony a BRVE LLRVD s původními vahami (včetně videa BRVE) přijímají RGGB, GRBG, GBRG a BGGR. V celé sérii musí být stejná maska. Podle polohy červeného vzorku se při čtení zrcadlí aktivní oblast i korekce černé do RGGB bez ořezu. Při zápisu se obnoví orientace aktivní oblasti. U BRVE se vracejí celé buňky, kanály .f32 zůstávají R, G1, G2, B v pořadí modelu. Nejde o korekci otočení podle EXIF ani o barevnou kalibraci pro jiný snímač.

**Kontrola místa a přehled exportu.** Tlačítko Ověřit kompatibilitu DNG porovná odhad velikosti podporovaných výstupů s dostupnou kvótou webu včetně rezervy 32 MiB. Skutečná kvóta se může změnit, zvlášť v soukromém režimu. Volné místo pro staženou kopii ověř v telefonu. Po dokončení FITS, samostatného sid.f32, původního SID Sony nebo BRVE RAW rozbal Poslední export a zvol Uložit přehled JSON. Čas zahrnuje přípravu výstupu v aplikaci až po zpřístupnění výsledku. Stahování, fyzická spotřeba, teplota ani využití RAM se neměří. Rozměry a kanály popisují uložená data, u čtyřkanálového RAW jsou to Bayerovy buňky. Přehled se neposílá na server. Neobsahuje názvy souborů, obrazová data, EXIF ani identifikátory zařízení.

**Průběžný zápis .f32.** V podporovaných prohlížečích lze u samostatného sid.f32, původního SID Sony a fotografie BRVE ze tří DNG zapnout dočasný zápis po pruzích. Aplikace kontroluje kvótu a pořadí pruhů. Dočasný soubor v úložišti webu nezůstane uložený jako trvalý výsledek. Po dokončení klikni na Uložit před změnou vstupů nebo zavřením karty. Počítej s místem na dočasný soubor i staženou kopii. Výpočet modelu a případný PNG stále využívají paměť. Bez podpory místního zápisu zůstává standardní výstup Blob.

**Velké snímky.** U BRVE s původními vahami se dokončené řádky ihned ukládají do částí souboru .f32. PNG zůstává orientační a má poloviční šířku i výšku. U 52 Mpx zabere samotný výstup BRVE nebo vstup sid.f32 přibližně 198 MiB, RGB výstup Sony přibližně 595 MiB. Pro velké snímky se načítají pruhy a až 32 MiB dekódovaných dlaždic na snímek. U menších může dekodér současně držet tři mozaiky BRVE, síť má další pracovní paměť a náhled potřebuje plátno. Dostupná paměť a čas výpočtu na telefonu mohou být limitující. Před spuštěním použij kontrolu kompatibility DNG. Ta ověřuje hlavičky, nikoliv celý komprimovaný proud.

SID Sony používá jádro 512 × 512 a kontext až 224 pixelů na každé straně. Když prohlížeč přes deviceMemory hlásí nejvýše 4 GiB, jádro se zmenší na 256 × 256. Maximální rozměr vstupního tenzoru tak klesne ze 480 na 352 buněk Bayer na stranu. Na pravém a spodním okraji se podle potřeby opakuje poslední Bayerova buňka. Výstup má původní rozměry. Pro Sony a samostatný sid.f32 je limit 210 Mpx, 16 384 px na stranu a 512 MiB na DNG. Nad 52 Mpx Sony vynechá PNG a nabídne pouze RGB .f32. U 200 Mpx počítej s 2,4 GB na RGB nebo 800 MB na sid.f32 či BRVE RAW. Prohlížeč nemusí tak velký soubor zvládnout. Výsledek .f32 zabere 12 bajtů na pixel. Doba, dostupná paměť a možnost vytvořit PNG závisí na zařízení. Po dvou minutách bez dokončené dlaždice se výpočet zastaví. Fotoaparát s jiným snímačem může i při správném pořadí barev dávat odlišné barvy a šum.

**Vlastní ONNX nebo příprava dat.** Obě strany musí být dělitelné 32. Bez grafu a profilu vznikne soubor sid.f32 v pořadí NHWC [1, H/2, W/2, 4], pozice vlevo nahoře, vpravo nahoře, vpravo dole a vlevo dole podle [Sony SID](https://github.com/cchen156/Learning-to-See-in-the-Dark/blob/master/test_Sony.py). Vlastní ONNX s JSON vyžaduje jeden vstup sid.f32 a jediný RGB výstup [1, H, W, 3]. Součet těchto dvou tenzorů musí být do 64 MiB.

**Ověření vývojářem.** Pro Python 3.12 s tensorflow-cpu 2.20.0, numpy 2.3.5 a onnx 1.24.0 ulož vedle datového souboru také [index](https://github.com/cchen156/Learning-to-See-in-the-Dark/blob/master/checkpoint/Sony/model.ckpt.index). Příkaz `python scripts/sony_graph.py /cesta/model.ckpt` znovu vytvoří soubor s popisem grafu bez parametrů sítě. Po sestavení webu a instalaci testovacích závislostí pro Chromium spusť `python tests/sony.py /cesta/model.ckpt`. Test porovná celý výstup včetně přechodů mezi dlaždicemi proti operacím TensorFlow se stejnými váhami. Používá syntetická data.

### Test modelů na WebGPU

V Hardware a zálohy výpočtu otevři Zero-DCE · FP16 a FP32 na GPU, stáhni odkázané soubory a vyber oba najednou. Test odmítne neznámou dvojici nebo nepotvrzenou akceleraci. JSON obsahuje první průchod, pět opakování, mediány a rozdíl v RGB. Výsledek porovnává uložené váhy při stejném vstupu, přesnost aritmetiky GPU není zaručena. Pro měření spotřeby zaznamenej na telefonu zvlášť jas, stav nabití, dobu a teplotu.

Volba Ověřit GPU buffery navíc zkusí Graph Capture po dvou zahřívacích průchodech s vymazáním výstupu před každým kontrolním vstupem. Pro živý obraz se Graph Capture zapíná samostatně v [kameře](REALTIME.md).

### Delší video a provoz na baterii

Volba stropu datového toku 8 až 32 Mb/s omezuje cílový tok obrazu při zachování rozlišení. U 4K dlouhého 15 minut lze při 16 Mb/s a rozpočtu zvuku 256 kb/s odhadnout přibližně 1,70 GiB. Skutečná velikost se může lišit. Pro tuto délku zapni zápis na disk. Po dokončení rozlišuj počet snímků za sekundu média od rychlosti zpracování. Studio zachovává časování vstupu. Nepřidává umělé mezisnímky.

V kameře ve Stabilitě živé kamery lze volitelně připojit stav baterie a nabíjení, pokud ho prohlížeč poskytuje. Údaj je v procentech celého zařízení. Rozdíl v procentních bodech se zapíše jen při průběhu bez zaznamenaného nabíjení a se všemi vzorky. Krátká měření mohou kvůli zaokrouhlení skončit nulou. Výsledek nemusí odrážet spotřebu samotného modelu.

Vývojářský test dlouhého exportu lze spustit po sestavení webu s FFmpeg a Playwright příkazem `VISION_LONG_4K=1 python tests/browser.py chromium`. Tato volba místo krátké kontroly požaduje 900 sekund a 27 000 snímků výstupu 3840 × 2160 se zvukem při 30 sn./s a cíli 16 Mb/s. Zdroj je syntetický 128 × 72, model nahrazuje identická operace. Jde o kontrolu dlaždic, časování, kodeku a disku. Vyhraď dostatek místa i času.

### FastLLVE a BRVE s původními vahami

Ve **Vlastní model → Modely od autorů a převodníků** vyber variantu v roletce. Pro FastLLVE, BRVE LLRVD nebo SID Sony otevře **Vybrat model** stažené váhy v odpovídajícím adaptéru. Dříve uložené soubory stejné rodiny načteš přes **Místní knihovnu modelů**. Stejné odkazy na váhy a autory jsou v tabulce **Modely ke stažení**. V adaptéru můžeš bez profilu JSON uložit ověřené váhy FastLLVE, BRVE LLRVD nebo SID Sony do místní knihovny. Po návratu vyber stejný adaptér a použij **Načíst**. Kopie zůstává v tomto prohlížeči do smazání nebo vyčištění úložiště. Snímky se do knihovny neukládají.

V části **Adaptéry ONNX** vyber rodinu, do pole pro model vlož odpovídající soubor .pth a **nech profil JSON prázdný**. Pro volbu **Jeden výstup ze série** přidej snímky v jednom rozlišení se jmény 01, 02, … podle času. Součet velikostí vstupních snímků je omezen na 128 MiB. Výstupem je prostřední snímek. V tomto režimu se neexportuje celý videoklip a nelze ho zvolit pro živou kameru.

| Rodina | Váhy od autorů | Vstupy | Výstup |
|---|---|---|---|
| FastLLVE | [FastLLVE_indoor.pth, FastLLVE_outdoor.pth nebo FastLLVE_smid.pth](https://drive.google.com/drive/folders/1AGgjfo6zriGJkZYLLBT6j55F4vNkdjWO) | 3, 5 nebo 7 navazujících neprůhledných PNG či JPEG, nejvýše 2 073 600 pixelů na snímek | RGB float32 a PNG v rozměrech vstupu |
| BRVE LLRVD · experiment | [BRVE_LLRVD.pth](https://drive.google.com/file/d/1D0ehgOPrCzH_DxdGciihBoEvcZ-8G5lu/view) | 3 Bayer DNG bez komprese nebo s JPEG SOF3 či JPEG XL se stejnou kalibrací, časem a ISO, do 210 Mpx a 512 MiB na snímek | RAW float32 [1,H/2,W/2,4] v pořadí R,G1,G2,B a orientační PNG |

BRVE normalizuje podle černé a bílé úrovně v DNG. Přímý režim s původními vahami používá pořadí RGGB. Vlastní grafy s profilem JSON zachovávají dřívější pořadí RGBG. Výchozí náhled BRVE průměruje zelené kanály a používá gama 2,2 bez vyvážení bílé a matice barev konkrétního snímače. Nejde o kalibrovaný sRGB výstup. Kvůli rozdílům výsledků binární sítě mezi výpočetními prostředími porovnej výsledek s originálem.

Váhy se ověřují přes SHA-256. Studio kopíruje jen známé rozsahy bajtů do předem připravené struktury ONNX, ověří otisk celého grafu a standardně ho spouští na CPU přes WASM. Nevyhodnocuje Python ani pickle. Větší vstupy rozděluje do překrývajících se dlaždic 128 × 128 v souřadnicích tenzoru, menší doplňuje opakováním okraje. Při skládání zeslabuje okraje dlaždic. FastLLVE odhaduje tabulku barev pro každou dlaždici zvlášť. Výsledek se může lišit od výpočtu vcelku, zejména na hranách a v barvách. Začni malými snímky. Limity rozměrů nezaručují dostupnou paměť ani rychlost zařízení.

#### Barvy BRVE z DNG

Volba **BRVE · barvy z profilu DNG pro PNG a video** zachová původní hodnoty .f32. Pro PNG bere informace z prostředního snímku, u videa drží profil a bílou z prvního snímku po celou dobu. Bílá pochází z AsShotNeutral nebo z AsShotWhiteXY přes ColorMatrix, AnalogBalance a odpovídající CameraCalibration. Pokud vybraný profil obsahuje ForwardMatrix, převod nejprve odstraní individuální korekce snímače, vyváží kanály a převede je do XYZ D50. Součty řádků musí odpovídat bílé D50 s odchylkou menší než 0,01. Jinak se volitelný převod zastaví. Bez ForwardMatrix zůstává původní převod přes inverzi matice. Obě cesty používají Bradfordovu adaptaci na D65 a přenosovou funkci sRGB. Tlačítko Ověřit kompatibilitu DNG zobrazí zdrojový soubor, použitou matici a způsob určení bílé. Chybný profil neblokuje běžný RAW ani FITS. Pro dvojici matic vybírá D65 bez interpolace. Chybějící nebo neplatnou matici ohlásí. Jde o aproximaci bez úplného zpracování profilu DNG a bez fyzického ověření barevným terčem.

#### Kontrola WebGPU u původních vah

Adaptéry FastLLVE, BRVE, 2-Shots, GLOW-FM-S a SID Sony používají ve výchozím stavu CPU. Pro WebGPU vyber původní váhy a stiskni **Otestovat WebGPU proti CPU**. Test porovná jednu syntetickou dlaždici s limitem 1/255 a nevytvoří soubor. Platí jen pro vybrané váhy a režim v aktuální stránce, u FastLLVE také pro velikost okna. Test jednoho vzorku nezaručuje přesnost každého snímku. Vlastní profily JSON zůstávají na CPU.

Export nespouští kontrolní inferenci. Při chybě výpočtu na GPU zpracuje CPU aktuální dlaždici a zbytek úlohy. Dokončené snímky zůstávají v enkodéru. Pád vlákna nebo dvě minuty bez odezvy ukončí úlohu bez automatického opakování. V takovém případě nelze dokončení rozpracovaného souboru zaručit.

**BRVE LLRVD** v základním režimu rekonstrukce používá při zapnutém WebGPU dva výpočetní grafy. CPU/WASM zpracuje časové okno a binární vrstvy. Z prostředního snímku předá 24 kanálů příznaků a 4 kanály RAW. WebGPU provede výstupní konvoluci 3 × 3, přičtení vstupu, převod rozsahu a změnu pořadí os. Rekonstrukce sousedních snímků se vynechá. Předání příznaků používá stejné pole až do dokončení rekonstrukce. Ušetří tím jednu kopii 1,75 MiB v JavaScriptu na dlaždici 128 × 128 px. Přenos do GPU zůstává. Pro každou dlaždici se aktualizuje obsah stejného vstupního bufferu WebGPU. U všech tří variant BRVE se pro stejný výstupní tvar opakovaně používá také výstupní buffer a buffer pro čtení na CPU. Po skončení úlohy se buffery uvolní. Stav **WebGPU + CPU · rekonstrukce na GPU** označuje tuto kombinaci. Přenosy dat mohou převážit nad úsporou výpočtu. CPU zůstává výchozí.

Pro BRVE lze po zapnutí WebGPU zvolit také **poslední blok dekodéru**. Tento experiment předá do grafu WebGPU dvě sady po 24 kanálech prostředního snímku a čtyři kanály RAW. Zahrnuje výpočet kanálové pozornosti, binární konvoluci a výstupní rekonstrukci. Některé operace může ONNX Runtime provést na CPU. Dřívější vrstvy zůstávají na CPU. Přenos vstupních dat na dlaždici roste z 1,75 na 3,25 MiB. Porovnej oba režimy se stejnou sérií a nastavením.

**Po spojení snímků** je volitelný hybridní režim BRVE pro snímek i video. CPU zpracuje trojici až po výstup fusion a vybere prostřední snímek. Na WebGPU přejde 24 kanálů příznaků a 4 kanály RAW (1,75 MiB na dlaždici). Následující část stage2 a rekonstrukce už sousední snímky nepotřebují. Výchozí volba se nemění.

Před použitím spusť samostatný test. Původní graf na CPU připraví pět výstupů RAW. Po jeho uvolnění se stejná data zpracují přesně stejným rozdělením grafu jako při exportu. Test zahrnuje periodický vzorek, šum v šeru, rovnoměrnou plochu, šum v plném rozsahu a střídání nul a jedniček. Každá z 327 680 hodnot musí být konečná a v toleranci 1/255. Test nepokrývá všechny scény. Při exportu se reference nepočítá. Při chybě WebGPU výpočet pokračuje na CPU od aktuální dlaždice.

V Chromiu se softwarovým WebGPU SwiftShader a původními vahami LLRVD byla největší odchylka pěti vzorků přibližně 0,0003965. Při přesunu i předchozí části na GPU překročil první vzorek limit (0,0110). Test celého grafu bez oprav dosáhl na témže vzorku 0,01417. Jde o shodu čísel s CPU, výkon ani vizuální kvalitu na telefonu toto měření neurčuje.

**Dvě úrovně dekodéru** a oba režimy **Celý graf** jsou dostupné pouze pro diagnostiku.

U rekonstrukce a posledního bloku se volba podrobného porovnání vztahuje pouze na samostatný test.

Při podrobném testu vytvoří CPU původní výstup i vstup dekodéru v jednom průchodu. Náhrada finální dlaždice kvůli překročení limitu se počítá jako neúspěšný test.

Při testu celého grafu s poskytovatelem WebGPU na SwiftShaderu jsme u vstupu `frames[i] = (i % 199) / 1000` našli v encoder_level3.2 první rozdíl znaménka mezi dvanácti sledovanými aktivacemi. Výstup Sign přešel z −1 na +1. Takové rozdíly se mohou v dalších vrstvách zesílit.

**Celý graf s opravami CPU** předává všech 13 364 uzlů v osmi částech poskytovateli WebGPU. Na každé dlaždici se souběžné větve sítě propojí přes původní mezivýstupy včetně všech tří snímků. Předem se na CPU spočítá referenční RAW a 12 kontrolních tenzorů. Pokud se některá složka kontrolního tenzoru liší o více než 1/255, do dalšího výpočtu vstoupí odpovídající tenzor z CPU. Jde o pracovní mez pro omezení šíření odchylek. Vnitřní hodnoty mají různé rozsahy. Rozhodující je samostatná kontrola každé výstupní dlaždice RAW s limitem 1/255. Stav uvádí počet nahrazených mezivýsledků zvlášť.

Šest výstupů mezi částmi grafu vede k osmi ze 120 binárních aktivací. U každé větve porovnáváme jednotlivé kanály s prahem odpovídajícím záporné hodnotě posunu z ověřených vah. Rovnost, kladný a záporný výsledek rozlišujeme i při rozdílu menším než 1/255. Změnu znaménka na tomto vstupu opravujeme výměnou celého příslušného tenzoru za referenci ještě před binarizací. Počet takto opravených dlaždic je součástí výsledku. Ostatní binární vrstvy mohou nadále měnit znaménko. Proto zůstává povinná kontrola výsledného RAW.

Pro ověření prahů spusť `python tests/brve_thresholds.py cesta/brve.pth` s balíčky numpy, onnx a onnxruntime. Test porovná výpočet podle prahu s osmi původními operacemi Sign v ONNX na CPU. Sdílené vstupy dvou větví používají dvě samostatné sady prahů. Na GPU kontroluje přenos a případy přesně na prahu také `tests/video_gpu.py`.

Pokud jsou dostupné sdílené buffery WebGPU, mezivýsledky zůstávají na zařízení. Pro každou dlaždici se na GPU přenese 12 referenčních tenzorů o celkové velikosti 27,66 MiB. Shader porovná hodnoty, včetně hraniční hodnoty zaokrouhlené na float32. Před další částí se přečte jedno stavové slovo na tenzor, celkem 48 bajtů. Při neshodě se reference zkopíruje na zařízení do vstupu další části. Finální RAW se stále čte celý. Tyto objemy nezahrnují vnitřní přenosy ONNX Runtime. Bez podpory sdílení se kontrola provádí v JavaScriptu.

Při opravách na GPU obsahuje stejné stavové slovo i počet pozic, na kterých se změnilo znaménko. Pozice společná dvěma větvím se započítá jen jednou, i když se překročí oba prahy. Rozhraní uvádí také první část s takovou změnou. Počet pozic se vztahuje pouze ke sledovaným výstupům. Při opravách se stále nahrazuje celý dotčený tenzor.

**Celý graf bez oprav CPU** slouží k měření skutečné odchylky bez průběžných zásahů. Ve Studiu vyber BRVE, zaškrtni WebGPU, vyber tento rozsah a spusť samostatný test. CPU nejdřív spočítá tři referenční výstupy RAW a uvolní relaci. Osm částí BRVE běží přes poskytovatele WebGPU se sdílenými buffery. Mezi částmi aplikace neposílá referenční tenzory ani nečte kontrolní slova. Vnitřní práci ovladače a ONNX Runtime toto měření nerozlišuje.

Test používá opakující se vzorek, tmavý vstup s reprodukovatelným šumem a konstantní plochu. Každý vstup představuje tři snímky. U každého výsledku se porovná 65 536 hodnot RAW s CPU. Výsledkem je trojice maximálních absolutních odchylek a celkový počet hodnot nad 1/255. Jediná hodnota nad mezí znamená neúspěch. Neplatné hodnoty nebo chybějící výstup test ukončí chybou. Oba testy celého grafu zůstávají oddělené od exportu i při úspěchu.

Po sestavení webu lze spustit `python tests/brve_staged.py cesta/brve.pth --independent`. Bez přepínače se spustí test s opravami. V prohlížeči se limit bez pokroku obnoví po každé části. Pro test bez oprav činí pět minut, pro test s opravami dvě minuty. Test může trvat několik minut i na jediné dlaždici.

Generátor uloží konstantní meze −1 a +1 přímo v přesnosti float32 a odstraní zbytečné převody konstant int64. Jednotlivé části se sestaví z ověřeného plného grafu. Každá má vlastní kontrolní otisk. Uložené původní váhy zůstávají stejné.

#### Souvislé video

Vyber **Výstup adaptéru → Souvislé video** a po výběru vstupu stiskni **Vytvořit video**. Začni krátkou ukázkou. Prohlížeč potřebuje WebCodecs. Výpočet běží lokálně v samostatném vlákně na CPU. Každý snímek se dostane do středu okna právě jednou. Na hranicích se opakuje krajní snímek.

- FastLLVE používá jeden klip, okno 3, 5 nebo 7 snímků a nejvýše Full HD. Zachová časování a kopíruje hlavní zvukovou stopu bez překódování. Pokud zvuk nelze uložit s dostupným videokodekem, export skončí chybou.
- BRVE LLRVD používá okno 3 snímků ze série Bayer DNG bez komprese nebo s JPEG SOF3 či JPEG XL se stejnou kalibrací, ISO a expozicí. Pořadí je číselné podle názvu. Každý DNG může mít až 128 MiB, aktivní oblast nejvýše 7680 × 4320 nebo na výšku, obě strany musí být dělitelné čtyřmi. Nastav 1–60 FPS. Výsledkem je orientační video bez zvuku s poloviční šířkou a výškou a stejným barevným převodem jako PNG.

V paměti platí pro oba režimy limit 15 minut a odhad výstupu do 512 MiB. Vstupní klip FastLLVE má v tomto režimu limit 512 MiB. Pro delší záznamy zapni v adaptéru u volby Souvislé video průběžný zápis na disk. Prohlížeč musí podporovat OPFS, zápis do souboru a zámky. Studio kontroluje místo před spuštěním i při zápisu. Hotový soubor stáhni před dalším výpočtem nebo zavřením stránky. Po pádu můžeš v sekci Video odstranit nepoužívané dočasné soubory. Zastavení zahodí rozpracovaný výstup. Před stažením Studio kontroluje počet snímků, délku a případnou synchronizaci zvuku. Rychlost exportu závisí na zařízení a počtu dlaždic. Nejde o živou kameru.

#### Reprodukce časových modelů

Při exportu videa FastLLVE a BRVE se součty a váhy překryvů ukládají jen pro pás vysoký nejvýše 128 řádků. Hotové řádky se průběžně zapisují do obrazu pro enkodér. Například u BRVE s DNG 4000 × 3000 px a výstupem 2000 × 1500 px klesá velikost těchto dvou polí z 57,2 na 4,9 MiB. V paměti zůstává i časové okno vstupů, model, výstupní obraz a data kodeku. Při zápisu na disk se zakódované video průběžně ukládá po blocích do dočasného souboru. Export samostatného souboru float32 si zachovává celý výsledek.

FastLLVE na WebGPU znovu používá vstupní buffer při shodném tvaru tenzoru. Každá dlaždice přepíše data. Při změně tvaru se buffer nahradí.

Export ověříš po sestavení webu příkazem `python tests/sequence_video.py /cesta/k/vaham`. Test používá indoor.pth a brve.pth, Playwright s Chromiem, FFmpeg s libx264 a ffprobe. Kontroluje dekódované snímky, zvukovou stopu a pořadí syntetických DNG. Pro volitelný test nastav CHECK_DNG_COLOR=1 a CHECK_GPU=1. Pro samostatnou kontrolu BRVE nastav VIDEO_FAMILY=brve. CHECK_DECODER=1 společně s CHECK_GPU=1 zapne rozšířený dekodér. CHECK_DISK=1 ověří průběžný zápis. SWIFTSHADER=1 zvolí softwarové WebGPU pro ověření správnosti.

Zdrojové revize jsou [FastLLVE 6ac2629](https://github.com/Wenhao-Li-777/FastLLVE/tree/6ac2629aaafbab87789df2410bb783871dca6b68) a [BRVE 9a79224](https://github.com/ying-fu/BRVE/tree/9a79224b7ccdb5105b47ac887ed7ce272d828e66). Ulož je vedle sebe jako FastLLVE a BRVE do pracovního adresáře mimo projekt a přidej tam příslušné soubory pod názvy indoor.pth, outdoor.pth, smid.pth a brve.pth. Nepřidávej váhy do repozitáře. Popis změn a licence obsahuje [soubor s licencemi](../assets/temporal-licenses.txt).

Použij Python 3.12, torch 2.8.0+cpu, numpy 2.3.5, onnx 1.24.0 a onnxruntime 1.23.2. Spusť z kořene projektu `python scripts/sequence_graphs.py /cesta/k/adresari`. Po sestavení webu vyžaduje `python tests/temporal.py /cesta/k/adresari` také Pillow, g++, Chromium a závislosti testu browser.py. Kontrola používá syntetické vstupy, skutečné váhy, původní C++ interpolaci FastLLVE a referenční výpočet PyTorch. Pokrývá jednu dlaždici na model. Skládání dlaždic se testuje zvlášť v tests/studio.mjs.

### BRVE · test delšího úseku na CPU

V adaptérech zvol BRVE, Souvislé video a původní váhy LLRVD bez profilu JSON. Rozbal **BRVE · test delšího úseku na CPU**. Vyber 3, 5, 7, 10, 25 nebo 50 snímků. Na telefonu začni třemi. Bez DNG se použije reprodukovatelný syntetický šum. S DNG se změří středový výřez 128 × 128 ze zabalených kanálů RAW prvních N číselně seřazených souborů. U malých snímků se zopakuje okraj. Tlačítko Změřit úsek BRVE nespouští export a neuděluje souhlas s WebGPU. Výsledek neobsahuje snímky. Zastavení ukončí pracovní vlákno.

Délka úseku a FPS výstupu jsou nezávislé. V [konfiguraci LLRVD](https://github.com/ying-fu/BRVE/blob/9a79224b7ccdb5105b47ac887ed7ce272d828e66/configs/BRVE_LLRVD.py) je clip_length=50 a frame_freq=10. V [kódu autorů](https://github.com/ying-fu/BRVE/blob/9a79224b7ccdb5105b47ac887ed7ce272d828e66/mmedit/models/restorers/brve.py) první číslo řídí rozdělení videa, druhé zápis ukázky přes VideoWriter. Rychlost snímače ani výpočtu tím není určena. Studio zachovává samostatnou volbu 1–60 FPS pro video z DNG.

Test vychází z [BNNVD.forward](https://github.com/ying-fu/BRVE/blob/9a79224b7ccdb5105b47ac887ed7ce272d828e66/mmedit/models/backbones/bnnvd.py). Každý krok stage1 spočítá jeden výstup a přenese dvě mapy příznaků do dalšího kroku. Po N−2 krocích se použijí i poslední dvě mapy. Při 50 snímcích proběhne 48 kroků. Pro vstupní a závěrečné vrstvy používáme dávky po třech. Neúplná dávka se doplní opakováním posledního vstupu nebo nulami na nevyužitých pozicích výstupní části. Tyto pozice se nepoužijí v časovém výpočtu ani ve výsledku. Vstupní a výstupní RAW dohromady zaberou při 50 snímcích 25 MiB. Další paměť zabírají váhy, mezivýsledky, DNG a ONNX Runtime. Čas v aplikaci zahrnuje výpočet a sestavení výsledných dlaždic po inicializaci relací. Nezahrnuje čtení souborů ani kódování videa.

Po sestavení spusť `python tests/brve_clip.py /cesta/k/adresari 50` se stejnými zdroji a vahami jako u testu brve_reference.py. Test používá jiný generátor šumu než rozhraní, shodný vstup pro PyTorch a WASM. Při porovnání 50 snímků na jednom syntetickém vzorku v Chromiu 158 a PyTorchi 2.8.0+cpu bylo maximum absolutní odchylky 0,006156 a průměr 0,000421. Z 3 276 800 hodnot bylo 27 nad 1/255. To je srovnání různých implementací, oddělené od kontroly hybridu proti WASM. Dlouhý režim je určen pouze pro měření. Běžný export stále používá trojici kolem každého snímku.

### BRVE · shoda výpočtů a kvalita obrazu

[Článek BRVE, CVPR 2024, tabulka 2](https://openaccess.thecvf.com/content/CVPR2024/papers/Zhang_Binarized_Low-light_Raw_Video_Enhancement_CVPR_2024_paper.pdf) uvádí na LLRVD PSNR 37,07 dB, SSIM 0,9581 a ST-RRED 0,0455. Autoři hodnotí obnovu obrazu vůči referenčním záběrům a časové zkreslení videa. Pro reprodukci jsou potřeba párová data a [konfigurace autorů](https://github.com/ying-fu/BRVE/blob/9a79224b7ccdb5105b47ac887ed7ce272d828e66/configs/BRVE_LLRVD.py). Zde měříme pouze rozdíl mezi implementacemi. Z těchto hodnot nelze odvodit skóre Studia na LLRVD ani stabilitu videa.

Po sestavení webu spusť `python tests/brve_reference.py /cesta/k/adresari`. V adresáři mají být `brve.pth` a zdroje `BRVE/` ve výše uvedené revizi. Test kontroluje otisky pomocí stejného načítání jako generátor grafu. Kromě závislostí generátoru potřebuje SciPy >= 1.10, Playwright a Chromium s WebGPU. Volitelně nastav cestu CHROMIUM a pro softwarovou simulaci SWIFTSHADER=1. Test se spouští ručně mimo export. Váhy se neukládají do repozitáře.

Test zachytí pět vstupů skutečné diagnostiky a prostřední výstupní snímky. Vstup má tři snímky po 128 × 128 × 4 hodnotách. Stejné vstupy zpracuje generátor autorů v PyTorchi na CPU přes adaptér Studio Raw, dvakrát s jedním vláknem a jednou se dvěma. Každý řádek JSON porovnává jednu dvojici na jednom vzorku. PSNR používá jednotkový rozsah a RMSE z celého RAW bez ořezu hodnot. SSIM se průměruje přes čtyři kanály a vnitřní plochu s Gaussovým oknem 11 × 11, sigma 1,5, bez vyplnění okrajů. Při nulové chybě je PSNR uvedeno jako řetězec `inf`.

Interní mez 1/255 platí pro maximální absolutní rozdíl mezi hybridním režimem a WASM. Při překročení test skončí chybou. Srovnání s PyTorchem a mezi počty vláken se vykazuje samostatně. Mez není standardem autorů ani zárukou neviditelnosti rozdílu v RAW.

Příklad měření pro sestavení `e08c3b9a2c`, Chromium 158, SwiftShader, PyTorch 2.8.0+cpu. Sloupce shrnují pět syntetických vstupů a 327 680 hodnot RAW. Nejhorší výsledek jednotlivých metrik může pocházet z jiného vzorku.

| Dvojice | Největší rozdíl | Nejnižší PSNR mezi výstupy | Nejnižší SSIM mezi výstupy | Hodnot nad 1/255 |
|---|---:|---:|---:|---:|
| WASM a hybrid po spojení snímků | 0,0003965 | 105,81 dB | 0,99999996 | 0 |
| PyTorch 1 vlákno a WASM | 0,030646 | 46,31 dB | 0,997279 | 33 094 |
| PyTorch 1 vlákno a hybrid | 0,030646 | 46,31 dB | 0,997279 | 33 095 |
| PyTorch 1 a 2 vlákna | 0,032156 | 46,50 dB | 0,998599 | 28 261 |

Při opakování s jedním vláknem byly oba výstupy PyTorche ve všech pěti případech shodné. Výsledky platí pro tuto konfiguraci. Rozdíly při změně počtu vláken ukazují citlivost samotného modelu na způsob výpočtu. Neprokazují konkrétní příčinu každé odchylky.

Pro další ověření je důležitý také kontext. Konfigurace autorů pracuje s úseky do 50 snímků a dlaždicemi do 256 × 256 s překryvem 32. [Testovací kód](https://github.com/ying-fu/BRVE/blob/9a79224b7ccdb5105b47ac887ed7ce272d828e66/mmedit/models/restorers/brve.py) průměruje překryvy. Studio vybírá prostřední snímek z trojice a používá vážené překryvy. Pro měření kvality na LLRVD je potřeba tyto rozdíly vykázat samostatně.

### 2-Shots in the Dark a GLOW-FM-S · experiment

V roletce **Vlastní model → Modely od autorů a převodníků** vyber variantu. Odkazy ke stažení jsou také v [tabulce modelů](https://krakecz.github.io/rfa/#modely). Původní váhy otevři přes **Vybrat model**, profil JSON nech prázdný. V adaptéru přidej snímek a spusť výpočet. Pro opakované použití ulož váhy do místní knihovny. Soubory a sestavený graf se kontrolují přes SHA-256. Výpočet běží lokálně přes ONNX Runtime Web na CPU.

| Volba | Soubory od autorů | Vstup a výstup |
|---|---|---|
| 2-Shots · SID/ELD | Z [pretrained_ckpts.zip](https://drive.google.com/drive/folders/1Hz4rzV8578lHCTzQkwCHE2nrphQy1QYG) rozbal sid_eld_net_final.pth | 1 DNG RGGB, poměr expozic 1–300, RAW a orientační PNG |
| 2-Shots · LRID | Ze stejného archivu rozbal lrid_net_final.pth | 1 DNG RGGB, poměr 1–16, RAW a orientační PNG |
| GLOW-FM-S | Označ najednou [glow_fm_dll_s.ckpt](https://github.com/arm-research/AAIR-GLOW-FM/releases/download/v1.0.0/glow_fm_dll_s.ckpt) a [diffusion_pytorch_model.safetensors](https://huggingface.co/madebyollin/taesd3/resolve/d58dcaccd2b36fcb7a6b9e93c1cc507acab5a778/diffusion_pytorch_model.safetensors?download=true) | 1 neprůhledný PNG nebo JPEG do 2 073 600 pixelů, RGB float32 a PNG |

**2-Shots** při inferenci zpracuje jeden nekomprimovaný Bayer DNG se sudými rozměry do 16 Mpx. Poměr je cílová expozice dělená skutečnou. Začni hodnotou 1. Studio použije černou a bílou úroveň z DNG, převede kanály na R,G1,B,G2 a zpracuje dlaždice 128 × 128. SID/ELD před sítí ořízne hodnoty na 0–1, LRID zachová přesahy. Výstup .f32 je [1,H/2,W/2,4] v pořadí R,G1,G2,B. Náhled používá stejnou aproximaci jako BRVE. Chybí korekce prostorového průběhu temného signálu konkrétního snímače a korekce podle referenční expozice. Kvalitu na jiných snímačích ověř na vlastních datech.

**GLOW-FM-S** používá TAESD3 pro zakódování i dekódování, jeden krok bez přidaného šumu a výpočet pozornosti podle CPU varianty SDPA. Oba soubory se ukládají do knihovny společně. Pro tento graf je vypnuta optimalizace ONNX kvůli chybějícímu vstupu po slučování uzlů. Generativní model může domýšlet detaily. Nepoužívej jej pro měření. Dlaždice 256 × 256 mají překryv alespoň 32 pixelů, na okraji se opakuje poslední pixel. Barvy a detaily se mohou lišit od zpracování celého obrazu najednou. Začni obrázkem 256 × 256.

#### Reprodukce testů

V pracovním adresáři mimo repozitář připrav [IVRL/2-Shots](https://github.com/IVRL/2-Shots-in-the-Dark/tree/ceffe1dccf8b87ba22ffad5f958374cbf356204d) ve složce shots a [Arm GLOW-FM](https://github.com/arm-research/AAIR-GLOW-FM/tree/9fd6341e5139bd0e0fe409e03c07de64965372e1) ve složce glow. Oba soubory .pth ulož do pracovního adresáře pod původními názvy, váhy GLOW a TAESD3 jako glow.ckpt a tae.safetensors. K prostředí pro časové modely přidej diffusers 0.35.2, einops 0.8.1 a safetensors 0.8.0. Testováno s onnxruntime 1.32.0. Z kořene Studia spusť následující příkazy se skutečnou cestou k pracovnímu adresáři.

```sh
python scripts/sequence_graphs.py /cesta/k/adresari --shots
python scripts/glow_graph.py /cesta/k/adresari/glow /cesta/k/adresari/glow.ckpt /cesta/k/adresari/tae.safetensors
python scripts/build.py
python tests/research.py /cesta/k/adresari
```

Test v Chromiu porovnává jednu dlaždici na variantu s PyTorchem se skutečnými vahami na syntetických datech. Kontroluje uložení a načtení po obnovení stránky, export PNG a číselnou shodu .f32. Samostatné testy bez vah kontrolují skládání dlaždic. Vlastní ONNX s JSON zachovává původní rozhraní popsané níže.

### Výzkumné vstupy a vlastní koncové grafy

V Adaptérech ONNX vyber rodinu a očíslované soubory 01, 02, … ve stejném rozlišení. Pořadí je lexikografické. Bez grafu a JSON vznikne pouze vstupní soubor float32. Pro výpočet je nutný vlastní důvěryhodný ONNX se všemi kroky modelu. Použij běžný profil verze 1 s SHA-256, polem `family` podle tabulky, jedním vstupem s `file` ve tvaru `family.f32` (například `brve.f32`) a jediným výstupem [1,H,W,3]. Názvy portů a číselné rozměry musí odpovídat grafu.

| family | Vstup | Požadavky na vlastní export |
|---|---|---|
| fastllve | [1,T,H,W,3] | 3 až 15 RGB snímků, liché T. Interpolace LUT a výběr prostředního snímku uvnitř grafu |
| brve | [1,T,H/2,W/2,4] | Liché T od 3 do 15. RGGB DNG jako u SID, poměr 1, pořadí R,G1,B,G2, stejná identita a expozice. Graf převádí střed okna na RGB |
| two-shots | [1,2,H,W,3] | Dvě předem zarovnané RGB expozice. Kalibraci a pořadí expozic musí respektovat export |
| glow-fm | [1,H,W,3] | Sampler a případný šum uvnitř grafu. Generativní výstup nesmí být interpretován jako vědecké měření |

RGB soubory jsou neprůhledné PNG, JPEG nebo HEIF v rozsahu 0 až 1. Vstup a výstup dohromady do 64 MiB. Rozhraní jsou konvence studia pro vlastní exporty. S profilem JSON načítej výhradně vlastní ONNX. Testy přípravy dat nedokládají shodu s původními sítěmi.

#### Proměnlivá velikost a kontrola výsledku

U SID a čtyř rodin výše lze zapsat délku série, výšku a šířku jako řetězec `"*"`. Adaptér za něj dosadí skutečné rozměry dat. Počet kanálů a dávka jsou pevné. Pevná čísla v profilu i v grafu musí souhlasit. Snímky se automaticky nenatahují. Obecné vstupy .f32 dál vyžadují číselné rozměry.

Pro vlastní FastLLVE s proměnnou délkou série a rozlišením může profil vypadat takto. Doplň skutečný otisk a názvy portů svého exportu.

```json
{
  "version": 1,
  "family": "fastllve",
  "sha256": "<64 hexadecimálních znaků>",
  "inputs": [{"name": "x", "file": "fastllve.f32", "shape": [1, "*", "*", "*", 3]}],
  "outputs": [{"name": "y", "shape": [1, "*", "*", 3]}]
}
```

Po výpočtu zůstane dostupný původní výstup .f32. Pro náhled a stažení PNG se očekává RGB v rozsahu 0–1 v pořadí NHWC bez další gama korekce. PNG zaokrouhluje na 8 bitů a hlásí počet hodnot mimo rozsah. Při chybě tvorby PNG lze stále uložit tenzor. Test Chromium v `tests/batch.py` prochází výpočet v ONNX Runtime, stažení tenzoru a kontrolu pixelů PNG pomocí malých kontrolních grafů bez trénovaných vah.


### BRVE LLRVD s JPEG a HEIF · experiment

V Adaptérech vyber BRVE a původní PTH, nech profil JSON prázdný a zvol **Jeden výstup ze série**. Vyber jediný JPEG či HEIF nebo tři stejně velké záběry se stejnou expozicí pojmenované podle pořadí. Každý smí mít do 42 MiB a 16 Mpx včetně zarovnání. Jedna fotka se použije třikrát bez výhody časové informace. U trojice je výsledkem prostřední snímek podle čísel v názvech.

Studio přibližně linearizuje dekódované sRGB a vzorkuje mozaiku RGGB. Liché rozměry doplní opakováním posledního řádku nebo sloupce. PNG má poloviční rozměry zaokrouhlené nahoru. Čtyřkanálový výstup brve-jpeg-experiment ve formátu .f32 není původní RAW. Kompresi, přepaly ani zpracování fotoaparátem nelze tímto převodem vrátit. Profil barev DNG se nepoužije. Výstup není vhodný pro měření. Pro **Souvislé video** zvol alespoň dvě číslované fotky JPEG či HEIF stejné velikosti. Soubory se řadí číselně podle názvu. S DNG je nelze míchat. Okraje se opakují do násobku čtyř před vytvořením mozaiky. Výstup má poloviční rozměry po doplnění a je bez zvuku. Výpočet postupně dekóduje fotky pro okno tří snímků. První a poslední snímek doplní chybějícího souseda. Každá fotka se ve videu objeví jednou. Pro delší záznamy zapni průběžný zápis na disk.

Samostatný test CPU používá středový výřez z prvních 3, 5, 7, 10, 25 nebo 50 fotografií JPEG či HEIF. Zvolená délka testu nemění exportní okno ani FPS.

### Ověření společného výpočtu BRVE

Po sestavení spusť `python tests/brve_shared.py cesta/brve.pth` s Playwrightem a Chromiem. Pro dvě syntetické série se skutečnými vahami test porovná každou hodnotu referenčního RAW s původním modelem a každý mezivýsledek pro GPU s původním odděleným grafem. Vyžaduje přesnou shodu v rámci stejného běhu WASM. Tolerance 1/255 se používá až pro výstup z WebGPU.

### Diagnostika binárních aktivací BRVE

Po sestavení spusť `python tests/brve_sign.py cesta/brve.pth` s balíčky onnx a playwright a s instalací Chromia. Test sestaví z ověřeného souboru LLRVD počáteční část grafu. Pro opakování bez optimalizací grafu WebGPU nastav `BRVE_DISABLE_FUSION=1`. Test změří největší absolutní rozdíl a počet změn znaménka před prvními šesti binárními aktivacemi na stejném tmavém syntetickém vstupu. Výpis obsahuje i první odlišnou dvojici. Výsledek závisí na zařízení a optimalizacích grafu. Tolerance 1/255 platí pro výstupní RAW, vnitřní hodnoty mohou mít jiný rozsah.

Pro integrační test nastav `CHECK_GPU=1 VIDEO_FAMILY=brve CHECK_VERIFY=1` a spusť `python tests/sequence_video.py cesta_ke_složce_s_vahami`. Pro test režimu po spojení snímků použij `CHECK_GPU=1 VIDEO_FAMILY=brve CHECK_DECODER=fusion` bez CHECK_VERIFY. Přidáním `CHECK_DECODER=1` zahrneš poslední blok. Volba `CHECK_DECODER=full` otestuje experimentální režim celého grafu. Je paměťově náročná a může vést k ukončení karty. Při návratu na CPU test akcelerace neprojde. Samotné předání celého grafu poskytovateli WebGPU nedokládá provedení všech operací na GPU.

#### Výpočet a diagnostika

V kameře lze volitelně připravit FP16 nebo Graph Capture tlačítkem **Ověřit a připravit WebGPU**. Kamera se otevře až po stisknutí **Spustit kameru**. Příprava drží ověřený výpočet v paměti do spuštění nebo zastavení. Běžné spuštění ani obnova po chybě nespouští syntetické testy. Automatická volba používá uložená měření.

Při skládání fotografie, dávky nebo videa lze během výpočtu připravit jednu další dlaždici. Pořadí skládání a překryvy zůstávají stejné. Real-ESRGAN s pevnou sítí ×4 produkuje čtyřnásobné dlaždice i pro menší cíle. Zápis BigTIFF a ukládání snímků pro obnovu videa mají nejvýše jeden rozpracovaný zápis. Před dokončením se čeká na zápis a kontrolují se chyby.

## Hromadný import a zvětšení

U SwinIR-L i RealBasicVSR může na CPU trvat už první dlaždice několik minut. Na zařízeních se sdílenou pamětí lze po zapnutí izolace stránky v nastavení hardwaru vybrat limit 2 nebo 4 vláken pro ONNX. Výchozí je jedno vlákno. RealBasicVSR používá zvolený limit při exportu na CPU, včetně návratu z WebGPU. Více vláken může zvýšit spotřebu a na některých zařízeních nemusí pomoci. Izolaci měň před zahájením práce, protože stránka se znovu načte.

Při běžném exportu má jedna dlaždice SwinIR-L na CPU limit 10 minut. RealBasicVSR zastaví úlohu po 5 minutách bez zprávy o postupu. Tlačítko **Zastavit** zůstává dostupné. Časové limity ostatních sítí a oddělených benchmarků se nemění.

Volitelný test po sestavení spustíš příkazem `python tests/upscale_exports.py /cesta/k/vaham firefox 4`. Potřebuješ FFmpeg, FFprobe, závislosti testu prohlížečů a oba níže uvedené soubory vah. Bez posledního argumentu běží test na jednom vlákně bez izolace. Ověří skutečný PNG a tři snímky videa se zvukem AAC.

V části [Modely](https://krakecz.github.io/rfa/#modely) zvol **Vybrat složku** včetně podsložek nebo **Vybrat soubory**. Prohlížeč musí přístup ke složce podporovat. Náhled ukáže rozpoznané modely podle režimu, duplicity a přeskočené soubory. Zruš zaškrtnutí položek, které nechceš ukládat, a potvrď výběr. Před potvrzením se nic nezapisuje. Každý model má samostatnou transakci. Při zastavení se aktuální zápis může dokončit, hotové kopie zůstanou v knihovně.

- Aplikace čte soubory postupně a porovnává otisk SHA-256. U vlastních obrazových TFLite kontroluje strukturu a rozměry. Cizí PTH a ONNX bez známého otisku se přeskočí. Pro GLOW-FM-S přidej také TAESD3. Oba soubory tvoří jednu položku.
- V příslušném režimu otevři **Místní knihovna modelů → Načíst**. Kopie jsou v IndexedDB konkrétního prohlížeče a webu. Smazáním dat webu o ně přijdeš. Váhy se na server neposílají.
- [SwinIR-L ×4](https://github.com/JingyunLiang/SwinIR) používá [ONNX od Heliosoph](https://huggingface.co/Heliosoph/swinir-onnx). V sekci Zvětšení načti soubor swinir_realsr_x4.onnx. Model přijímá 64 × 64 RGB a vrací 256 × 256 RGB. Lze použít i pro jednotlivé snímky videa.
- [RealBasicVSR ×4](https://github.com/ckkelvinchan/RealBasicVSR) je experimentální video adaptér. Otevři odkaz **Adaptér · video** v katalogu, vyber [RealBasicVSR_x4.pth](https://huggingface.co/akhaliq/RealBasicVSR_x4) a videoklip. JSON nech prázdný. Limit delší strany se vztahuje na vstup před zvětšením. Nad 60 sekund použij zápis na disk. Začni krátkou ukázkou.
- Adaptér používá EMA váhy, jeden průchod čištění, SPyNet a obousměrný přenos příznaků přes tři snímky. Vypočítá prostřední snímek, krajní doplní opakováním. Dlaždice 64 px se překrývají, výstup se skládá po pásech. Omezený časový kontext a okraje mohou změnit výsledek oproti referenčnímu běhu nad celým klipem. Kontrola GPU je samostatná.
- Šablonu grafu bez vah lze obnovit pomocí `python scripts/realbasicvsr.py RealBasicVSR_x4.pth` s NumPy a ONNX 1.24.0. Generátor používá architekturu [MMEditing v0.16.0](https://github.com/open-mmlab/mmediting/tree/v0.16.0/mmedit/models/backbones/sr_backbones). Prohlížeč pouze kopíruje pevné rozsahy z ověřeného souboru a ověří sestavený graf.

### BRVE · cílené opravy na GPU s referencí CPU

V adaptérech zvol BRVE LLRVD, původní PTH bez JSON, zapni WebGPU a vyber **Cílené opravy na GPU s referencí CPU · pouze test**. Spusť samostatné porovnání s CPU. Pracuje se syntetickou dlaždicí, fotografie ani video se nepoužijí. Tento test nepovoluje export.

Na sledovaných výstupech porovnává shader hodnoty vůči známým prahům. Změnu mezi zápornou hodnotou, nulou a kladnou hodnotou opraví přímo v bufferu. Pokud některá původní odchylka dosáhne hranice 1/255, zkopíruje celý referenční tenzor. Nečíselné a nekonečné hodnoty test zastaví. Konečný RAW musí samostatně projít tolerancí 1/255 bez náhrady výsledku.

Počet cílených oprav nezahrnuje tenzory nahrazené celé. Vynechané kopie udávají objem celých bufferů, které by se při stejných detekovaných změnách kopírovaly uvnitř GPU. Metrika nezahrnuje nahrávání reference, jednotlivé zápisy shaderu ani čas. CPU stále počítá celý referenční graf. Test nepokrývá všechny binární aktivace.

Po sestavení lze spustit původní kontrolu příkazem `python tests/brve_staged.py cesta/brve.pth` a cílenou variantu přidáním `--local`. Vyžadují Playwright a Chromium s WebGPU. Volba `SWIFTSHADER=1` slouží k softwarovému ověření, nikoli k měření výkonu telefonu. Čítače ve výpisu se sčítají přes tři vzorky.

### BRVE · dokáže GPU předpovědět změnu znaménka?

Po sestavení spusť `python tests/brve_margin.py cesta/brve.pth > margin.json`. Vyžaduje Python s balíčky onnx a playwright, Node.js, Chromium s WebGPU a původní váhy LLRVD. Cestu k Chromiu lze zadat přes `CHROMIUM`. Pro softwarový test nastav `SWIFTSHADER=1`. Pro kontrolu bez optimalizací grafu WebGPU nastav také `BRVE_DISABLE_FUSION=1`. Souhrn jde na standardní chybový výstup. JSON obsahuje výsledky po vrstvách. Žádné váhy ani obrázky se neukládají.

Test používá stejných prvních šest vstupů operace Sign jako `brve_sign.py`. Pro každou počáteční hodnotu generátoru (seed) zkouší dvě trojice snímků 128 × 128 × 4, jednu s hodnotami do 0,02 a druhou do 1. Na výstupech WebGPU vyznačí shader všechny pozice, kde absolutní hodnota nepřekračuje zvolenou hranici. GPU při výběru nemá přístup k referenci. Test ověří každý příznak proti hodnotě stažené z GPU. Na samostatném výpočtu WASM pak vyhodnotí rozdíly znaménka včetně přechodů do nuly a z nuly. Kontroluje i přesnou hranici, obě nuly a neplatné hodnoty.

- `flagged` je počet pozic vybraných ke kontrole.
- `caught` a `missed` počítají zachycené a přehlédnuté rozdíly znaménka oproti WASM.
- `false_positive` jsou vybrané pozice se shodným znaménkem.
- `first_layer` počítá zachycené rozdíly vůči všem rozdílům v první odlišné sledované vrstvě každého vstupu. Neurčuje příčinu změny.

Hranice se vztahují k vnitřním aktivacím. Tolerance 1/255 pro konečný RAW zůstává samostatná. Test nepouští celý graf, nic neopravuje a není součástí exportu. Dokončení měření neznamená, že je detektor spolehlivý. Test zahrnuje čtení dat z GPU a porovnání s CPU. Nelze z něj odvodit rychlost exportu.

Měření s BRVE LLRVD v Chromiu 158 na softwarovém WebGPU SwiftShader zahrnulo 103 809 024 pozic v každé konfiguraci. Pásmo ±0,000001 bylo zvoleno po první sérii (seedy 1–4), před ověřením na druhé sérii (5–8).

| Optimalizace WebGPU | Seedy | Vybrané pozice | Zachyceno celkem | Přehlédnuto | Zachyceno v první odlišné vrstvě |
|---|---|---:|---:|---:|---:|
| Výchozí | 1–4 | 93 | 6 z 11 | 5 | 5 z 5 |
| Výchozí | 5–8 | 101 | 3 ze 3 | 0 | 3 ze 3 |
| Vypnuté | 1–4 | 93 | 5 z 9 | 4 | 5 z 5 |
| Vypnuté | 5–8 | 100 | 3 ze 3 | 0 | 3 ze 3 |

Ani široké pásmo ±0,001 nezachytilo ve výchozím režimu tři rozdíly v pozdějších vrstvách. Samotná blízkost nule proto nestačí jako podmínka pro vypnutí referenčního výpočtu. Další experiment má prověřit, zda kontrola vybraných pozic před každou operací Sign zabrání šíření odchylek. Tyto výsledky nelze přenášet na fyzické GPU bez měření.

### P1 · BRVE LLRVD od prvního Sign až po výstup RAW

Po sestavení webu s lokálními závislostmi použij Python 3.10+, onnx, Playwright, Chromium a Node.js. Pro softwarové měření nastav `SWIFTSHADER=1`. Proměnná `CHROMIUM` může obsahovat cestu k prohlížeči. Spouštěj postupně, test potřebuje několik GiB paměti. Původní váhy musí projít kontrolou aplikace. Test neposílá váhy na veřejný server.

```sh
python tests/brve_all.py BRVE_LLRVD.pth tapped --samples sign
python tests/brve_all.py BRVE_LLRVD.pth scaled --samples sign
python tests/brve_all.py BRVE_LLRVD.pth guard --samples sign
python tests/brve_all.py BRVE_LLRVD.pth wide
```

Každý vstup obsahuje tři syntetické snímky 128 × 128 × 4. Vzor `sign` opakuje hodnoty 0 až 0,198 po 0,001, `dark` a `bright` používají stejnou pseudonáhodnou posloupnost se seedem 3 násobenou 0,02 nebo 1. Vstup `flat` je konstantní 0,01. Jde o shodu implementací se skutečnými vahami. K posouzení kvality na scénách s pohybem je třeba samostatné měření na skutečných sekvencích.

Test porovnává výstup neupraveného grafu WASM s verzí WASM rozšířenou o 120 měřicích bodů. Vyžaduje nulovou číselnou odchylku RAW. Samostatně měří variantu WebGPU. Kontroluje umístění výstupů v GPU bufferech, rozměry, konečnost hodnot a 73 506 816 pozic aktivací. Dalších 120 operací Sign patří vahám. Umístění výstupů samo nedokládá, na kterém zařízení proběhla každá operace.

- `tapped` zachová výpočet a přidá výstupy před Sign.
- `scaled` nejprve sečte součiny znamének, potom použije měřítko výstupního kanálu a nakonec případný posun. Obě varianty dostávají jen snímky, WASM slouží k porovnání.
- `guard` a `wide` použijí před každým Sign hodnotu z WASM v místech, kde absolutní hodnota na WebGPU nepřekročí 0,000001 nebo 0,001. Ostatní větve grafu původní hodnotu zachovají. Obě varianty předávají všech 120 referenčních tenzorů float32 (280,4 MiB na trojici) a navíc čtou měřicí body zpět.

Výpis JSON udává pro každou odlišnou vrstvu pořadí od 1 a počet změn znaménka včetně přechodů přes nulu. U `wide` se měří až po výběru reference. U zbývajících režimů jde o hodnoty před případným výběrem a třetí číslo udává rozdíly mimo ±0,000001. Dřívější opravy už ovlivňují další vrstvy. `cpuMs` měří původní WASM. `gpuMs` zahrnuje běh měřeného grafu a čtení RAW, vynechává inicializaci, samostatný výpočet reference a následné čtení aktivací. Časy nelze použít jako rychlost exportu.

Test končí chybou při překročení maxima 1/255 v jediné z 65 536 výstupních hodnot, u `guard` také při přehlédnuté změně a u `wide` při jakémkoli zbývajícím rozdílu znaménka. Zamítnuté varianty slouží k reprodukci problému.

#### Měření v Chromiu 158 se SwiftShaderem

| Varianta | Vstup | Největší rozdíl RAW | Hodnoty nad 1/255 |
|---|---|---:|---:|
| guard | sign | 0,0129931 | 4 822 |
| wide | sign | 8,94 × 10⁻⁸ | 0 |
| wide | dark | 3,07 × 10⁻⁸ | 0 |
| wide | flat | 5,31 × 10⁻⁸ | 0 |
| wide | bright | 6,26 × 10⁻⁷ | 0 |
| scaled | sign | 0,0141164 | 4 803 |
| tapped | sign | 0,0141712 | 4 846 |

První odlišnost u `tapped`, `scaled` i `guard` nastala ve 12. aktivaci na jediné pozici. Při úzkém pásmu ležela mimo oblast opravy. Tyto tři varianty jsme zamítli po prvním vstupu. Výsledky instrumentovaného grafu nelze zaměňovat s odchylkou běžného hybridního exportu.

Při širším pásmu se shodla všechna znaménka na 294 027 264 pozicích čtyř vstupů. Jde o výsledek s úplnou referencí WASM, nikoli o důkaz obecné platnosti pásma. Běh měřeného grafu trval 85,4 až 98,5 s na trojici na softwarovém adaptéru. Nejde o měření na Adrenu.

**Stav P1.** Máme kontrolu celého grafu a funkční diagnostickou opravu pro uvedené vzorky. Export zůstává hybridní bez tohoto měření. Před odstraněním CPU reference je nutné ověřit lokální přepočet nejistých hodnot počínaje vstupem 12. aktivace, zkontrolovat přiřazení operací na fyzickém GPU a zopakovat srovnání RAW na nezávislých sekvencích včetně delších klipů. Vyžadujeme také měření času a paměti oproti hybridnímu exportu na stejném zařízení.

### BRVE · oprava vybraných vstupů všech 120 aktivací

V adaptérech zvol BRVE LLRVD, původní PTH bez JSON a WebGPU. V rozsahu WebGPU vyber **120 aktivací · vybrané opravy s CPU · pouze test** a spusť porovnání s CPU. Použije se syntetický vzor `sign` bez fotografií. Na paměťově omezených zařízeních může prohlížeč test ukončit. Test nepovoluje export, neukládá snímky a nemění běžný hybridní výpočet.

Na vzoru `sign` se před 12. aktivací sešly odchylky dvou větví (2,146 a 2,027 miliontiny). CPU a WebGPU tak na jedné pozici skončily na opačných stranách nuly. Samotné vypnutí optimalizací grafu WebGPU tuto změnu neodstranilo. Při lokálním kontrolním zásahu v části grafu stačilo nahradit tento jediný vstup Sign, aby ve 13. aktivaci zmizely všechny tři rozdíly znaménka. Pozice ani její hodnota se do aplikace neukládají.

Nová varianta vyhledá na straně WASM v každé aktivaci hodnoty s absolutní velikostí do 0,0001 včetně. Při prázdném výběru použije nejbližší pozici k nule kvůli kompatibilitě s neprázdnými tenzory. Do grafu WebGPU předá dvojice index int32 a hodnota float32. Operace ScatterElements zasáhne jen před Sign. Spojitá větev DACA zůstává beze změny. Tato podmínka je empirická a může minout odchylku na jiném zařízení. Proto se vždy kontroluje také celý výstup RAW vůči původnímu WASM.

Limit 32 MiB se týká součtu dat oprav, nikoli celkové paměti. Původní varianta #132 vyžadovala dva běhy na CPU a předávala všech 120 výstupů WASM do JavaScriptu. Aktuální způsob ověření popisuje následující oddíl. Umístění každé dílčí operace ani fyzický objem přenosu ovladače se neměří. Výsledný RAW se nenahrazuje referencí. Chybná čísla, neúplná data nebo překročení 1/255 test odmítne.

Po sestavení spusť `python tests/brve_staged.py BRVE_LLRVD.pth --sparse` pro čtyři syntetické vstupy. Předpis pro složení grafů bez vah se reprodukuje přes `python scripts/brve_sparse.py BRVE_LLRVD.pth`. V prohlížeči se kontroluje otisk sestavených grafů.

Chromium 158 se SwiftShaderem, skutečné váhy LLRVD, syntetické vstupy. Celkem 0 z 262 144 hodnot RAW mimo toleranci. Maxima odpovídají výše uvedeným maximům režimu `wide`. Tento test samostatně nečte zpět znaménka všech aktivací.

| Vstup | Největší rozdíl RAW | Data oprav v bajtech |
|---|---:|---:|
| sign | 8,94 × 10⁻⁸ | 9 225 024 |
| dark | 3,07 × 10⁻⁸ | 9 271 344 |
| flat | 5,31 × 10⁻⁸ | 9 238 504 |
| bright | 6,26 × 10⁻⁷ | 9 209 808 |

Pro srovnání, plná reference `wide` předá grafu 294 027 264 bajtů opravných dat na vzorek. Menší logický objem dat nedokládá zrychlení inference ani snížení celkové paměti ve stejném poměru.

### BRVE · výběr oprav uvnitř WASM

Volba **120 aktivací · vybrané opravy s CPU · pouze test** provádí výběr přímo v grafu WASM. NonZero získá pozice, Gather příslušné hodnoty. Jsou-li mimo pásmo všechny hodnoty vrstvy, ArgMin dodá nejbližší pozici. Neplatné hodnoty se záměrně zahrnou do výběru, aby je kontrola v JavaScriptu odmítla. Kontrolují se i meze indexů, jejich pořadí, délky, součet velikostí aktivací a rozpočet oprav.

Pro pevný syntetický vzor aplikace kontroluje SHA-256 všech bajtů výsledného RAW float32 proti otisku původního grafu WASM. Při shodě stačí jeden běh CPU. Při neshodě (například odlišném zaokrouhlení na zařízení) provede také původní graf a vyžaduje přesnou číselnou shodu obou RAW. Výsledek WebGPU vždy prochází samostatnou kontrolou všech 65 536 hodnot vůči ověřenému RAW s maximální odchylkou 1/255. Rozhraní zobrazuje počet běhů CPU. Běžný export tento kód nevolá.

Pro reprodukci použij `python tests/brve_staged.py BRVE_LLRVD.pth --sparse`. Test vypíše otisk z původního modelu a pro každý výslovně předaný vstup vynutí druhou referenci i při shodě otisku. Otisk se při změně výsledků nesmí bez prověření přepsat.

Na vzoru sign v Chromiu 158 se původní a nový výběr shodly ve všech indexech i hodnotách. Výstupy měřeného grafu WASM včetně RAW mají 9 487 648 bajtů oproti 294 289 408 bajtům v #132. Data oprav předávaná dál mají v obou případech 9 225 024 bajtů. Jde o součet velikostí výstupních tenzorů, nikoli o celkovou paměť procesu, fyzické přenosy nebo zrychlení. Graf stále počítá síť i na CPU.

Regrese se skutečnými vahami LLRVD v Chromiu 158 se SwiftShaderem potvrdila pro sign, dark, flat a bright stejná maxima odchylky i stejné objemy oprav jako u #132. Žádná z 262 144 hodnot nepřekročila 1/255. Samostatný běh přes worker aplikace pro pevný vstup sign použil jeden běh CPU s maximem 8,94 × 10⁻⁸. Pokus o export v tomto režimu byl odmítnut.

### BRVE · pořadí součtů v prvních jedenácti binárních konvolucích

Lokální test pro ověřené váhy LLRVD používá sestavený web, Python 3.10+, ONNX, Playwright a Chromium s WebGPU. Volitelně nastav cestu `CHROMIUM` a pro softwarovou reprodukci `SWIFTSHADER=1`. Žádný model se neukládá do repozitáře.

```sh
python tests/brve_conv.py BRVE_LLRVD.pth
python tests/brve_conv.py BRVE_LLRVD.pth --gpu-inputs
```

První příkaz předá stejná data z WASM dvěma shaderům. Druhý používá aktivace, váhy a případný posun z relace ONNX WebGPU. Každou konvoluci opakuje izolovaně. Výstup shaderu se nepoužívá jako vstup následující vrstvy. Přenos přes hostitele slouží pouze k testování přesnosti. Umístění mezivýsledků Sign a Conv v GPU bufferech nepotvrzuje akceleraci všech ostatních operací. Test nezpracovává finální RAW ani neměří rychlost exportu.

Oba shadery procházejí vstupní kanály, řádky a sloupce jádra 3 × 3 ve stejném pořadí. Varianta `serial` sčítá průběžně. Varianta `blocked` začíná každých 128 členů nový mezisoučet, postupně je přičítá a případný posun přidá nakonec. Rozměr bloku vychází z měření a odpovídá výchozímu [MLAS_SGEMM_STRIDEK](https://github.com/microsoft/onnxruntime/blob/v1.31.1/onnxruntime/core/mlas/lib/mlasi.h) v použité verzi. Tato volba nemusí fungovat s jinými tvary, zařízeními nebo optimalizacemi.

Výpis uvádí počet číselně odlišných prvků a maximum absolutní chyby vůči výstupu Conv ve WASM. Pole `changes` uvádí rozdíly vstupních aktivací, vah a posunů v tomto pořadí. Při neúplném měření nebo libovolném číselném rozdílu blokové varianty se test ukončí chybou. Tato přísná kontrola mezivýsledků je oddělená od tolerance RAW 1/255.

Chromium 158, SwiftShader, ONNX Runtime Web 1.31.1, původní váhy a čtyři syntetické vstupy sign, dark, flat a bright. Každý režim kontroloval 31 850 496 hodnot.

| Vstupy | Odlišné výsledky serial | Odlišné výsledky blocked |
|---|---:|---:|
| WASM | 25 163 096 | 0 |
| Relace WebGPU | 25 164 898 | 14 757 |

Při shodných vstupech prošlo všech 44 kombinací vrstvy a vzorku. Druhý příkaz byl podle očekávání zamítnut. První rozdíl znaménka na vstupu konvoluce nastal u dark ve vrstvě 2 a u bright ve vrstvě 3. Váhy i posuny souhlasily. U sign a flat nebyla v blokové variantě žádná odchylka. Dalším krokem je zapojit výstup prvního bloku do skutečné návaznosti vrstev a prověřit spojitou větev před druhou aktivací. Zkouška nedokládá shodu kompletního modelu ani funkčnost na fyzickém Adrenu. Export se nemění.

### Firefox v GitHub Actions

Po vypršení společného limitu při přípravě prostředí v bězích #132 a #133 má úloha Firefoxu rozpočet 35 minut, z toho nejvýše 20 minut na instalaci prohlížeče včetně závislostí a nejvýše 12 minut na test aplikace. Publikace Pages stále vyžaduje úspěch všech prohlížečů.

### BRVE · propojení prvních jedenácti binárních konvolucí

```sh
python tests/brve_conv.py BRVE_LLRVD.pth --chain native
python tests/brve_conv.py BRVE_LLRVD.pth --chain blocked
```

Obě varianty používají stejných jedenáct částí grafu. Přenášejí se i data z vedlejších větví a pozornosti DACA. V režimu `native` dostane další část výstup původní konvoluce z relace ONNX WebGPU. V režimu `blocked` dostane výstup vlastního WGSL shaderu s bloky po 128 členech. Původní konvoluce se i zde počítá pro srovnání. Žádná větev nepřebírá opravná data z referenčního běhu WASM.

Každý řádek porovnává výstupy s nerozděleným referenčním grafem z předchozího testu. Pro `native` rozhoduje pole `nativeDifferent`, pro `blocked` pole `blocked.different`. Počet odlišných vstupních znamének udává `changes[0]`. I jediná číselná odchylka výstupu zvoleného režimu způsobí neúspěšné ukončení. Měření používá přenosy přes hostitele mezi částmi grafu, proto neslouží k odhadu rychlosti ani jako důkaz běhu celého modelu na GPU.

Měření na stejné čtveřici vzorků v Chromium 158 přes SwiftShader s původními vahami LLRVD. Každý režim zahrnoval 44 kombinací vrstvy a vzorku a 31 850 496 výstupních hodnot konvolucí.

| Režim | Změny vstupních znamének | Odlišné výsledky zvolených konvolucí | Největší absolutní odchylka |
|---|---:|---:|---:|
| native | 95 | 25 895 224 | 0,850554 |
| blocked | 1 | 216 | 0,203813 |

V režimu native se všech 44 řádků měření shodovalo s uloženými výsledky nerozdělené relace `--gpu-inputs` z #134. Když se blokové součty počítaly jen izolovaně nad těmito vstupy, zůstalo 14 757 různých hodnot. Při předávání blokových výsledků dál klesl jejich počet na 216. U dark zmizelo všech 94 změn znaménka i všech 14 541 odlišných hodnot. Vzorky sign a flat se také shodovaly. U bright zůstala jedna změna znaménka před třetí konvolucí a všech 216 rozdílů v jejím výstupu.

Oba příkazy proto v tomto prostředí správně skončily s chybou přesnosti. Dalším místem ke kontrole je spojitá větev před třetím Sign u bright. Jde o mezivýsledky, nikoli odchylky pixelů výsledného RAW. Test je volitelný a nemění běžný export ani toleranci 1/255.

#### Kontrola vstupní konvoluce před binárními vrstvami

```sh
python tests/brve_conv.py BRVE_LLRVD.pth --chain stem
```

U vzorku bright se před třetím Sign na indexu 1 144 955 v doplňkovém lokálním měření lišilo znaménko. Referenční hodnota byla přibližně +0,00000533, bloková varianta −0,00000183. Už výstup počáteční konvoluce se na této pozici lišil. Režim stem proto přepočítá na WebGPU také vstupní konvoluci se čtyřmi kanály a 36 členy na výstup. Přeskupení kanálů a násobení koeficientem 48,75 provádí JavaScript podle ověřeného grafu LLRVD. Následuje původní LeakyReLU a propojený režim blocked. Hodnoty z WASM slouží pouze ke kontrole.

Na stejných čtyřech syntetických vzorcích prošlo všech 4 718 592 výsledků vstupní konvoluce a 31 850 496 výsledků jedenácti binárních konvolucí bez číselné odchylky. Souhlasila i vstupní znaménka, váhy a posuny. Test nekontroluje shodu všech spojitých mezivýsledků. Výsledek platí pro tento začátek grafu na SwiftShaderu. Zbývá ověřit další vrstvy, finální RAW a fyzické GPU včetně odlišného zaokrouhlování násobení a sčítání. Běžný export se nemění.

### BRVE · reprodukce tmavých vstupů a pozornost DACA

Po sestavení webu použij stejné lokální prostředí a ověřené váhy jako výše.

```sh
python tests/brve_conv.py BRVE_LLRVD.pth --chain stem --seed 7231
python tests/brve_conv.py BRVE_LLRVD.pth --chain daca --seed 7231
```

Volba `--seed` nastavuje počáteční stav generátoru pro dark a bright v propojených režimech. Přípustný rozsah je 0 až 4 294 967 295, výchozí hodnota 3. Vzorky sign a flat jsou pevné. První příkaz slouží jako kontrola původní cesty, která u dark 7231 nesplnila podmínku shody. Na indexu 661 213 na vstupu páté binární konvoluce se změnilo znaménko. V odděleném pokusu tato změna zmizela po nahrazení výstupů prvních čtyř větví DACA hodnotami z WASM.

Druhý příkaz počítá koeficienty DACA samostatným shaderem z dat relace WebGPU. Do další části grafu posílá vlastní výsledek bez oprav z WASM. Nahrazuje osm větví za konvolucemi 1–4, 6–8 a 10. V každé zpracuje tři statistiky v pořadí vyžadovaném vahami modelu. Průměr absolutních hodnot počítá ve čtyřech souběžných součtech, průměr hodnot a součet čtverců odchylek postupně. Následuje konvoluce přes sousední kanály a sigmoid.

Pole `attention.different` a `attention.max` uvádějí počet a největší velikost numerických rozdílů koeficientů vůči WASM. Tyto údaje jsou informativní. Úspěch testu vyžaduje všech osm měření na každý vzorek a přesnou shodu vstupní konvoluce, operandů a výsledků jedenácti binárních konvolucí. Původní výpočet v grafu stále běží, data procházejí hostitelem. Test neposuzuje rychlost, celý graf, výstupní RAW ani fyzické Adreno. Běžný export a tolerance 1/255 se nemění.

Koeficienty racionální aproximace sigmoidy vycházejí z [MLAS v ONNX Runtime 1.31.1](https://github.com/microsoft/onnxruntime/blob/v1.31.1/onnxruntime/core/mlas/lib/logistic.cpp). Ověření v Chromium 158 přes SwiftShader s původními vahami LLRVD zahrnulo čtyři vzorky příkazu s parametrem 7231 a šest dalších tmavých vzorků. Pro opakování doplňkových měření nastav postupně 3, 17, 42, 2027, 65535 a 99991 a vyhodnoť jen řádky dark. V lokální doplňkové zkoušce se vynechalo izolované porovnání serial.

| Vstup | Změny znamének | Odlišné výsledky binárních konvolucí |
|---|---:|---:|
| dark 7231 před úpravou (stem, původní měření) | 14 | 4 269 |
| dark 7231 s DACA | 0 | 0 |
| Dalších šest dark s DACA dohromady | 0 | 0 |
| bright 7231 a flat s DACA | 0 | 0 |
| sign s DACA | 40 | 5 393 |

Kontrola DACA tedy jako celek správně skončila chybou. Původní režim stem ve zvláštním kontrolním běhu u sign prošel. U varianty daca pro sign vznikla první změna znaménka na vstupu šesté konvoluce. V oddělených kontrolách zůstala i po použití referenčních koeficientů pozornosti a po odebrání dodatečných výstupů z referenčního grafu. Přesná příčina zůstává otevřená. Nulový počet rozdílů konvolucí u ostatních vzorků neznamená shodu všech koeficientů pozornosti.

### BRVE · pořadí sčítání v AveragePool

```sh
python tests/brve_conv.py BRVE_LLRVD.pth --chain pool --seed 7231
```

Varianta pool zachovává test DACA a ve dvou sestupných větvích rozkládá průměrování 2 × 2 na svislé dvojice 2 × 1 a následné vodorovné dvojice 1 × 2. V oddělené zkoušce vstupu tvaru 3 × 24 × 128 × 128 ve SwiftShaderu se původní WebGPU a WASM lišily na 132 467 z 294 912 výstupů, po rozdělení na žádném. Jde o výsledek pro dané tvary a implementace.

Chromium 158, SwiftShader, váhy LLRVD. Na čtveřici sign, dark, flat a bright s parametrem 7231 a na dalších šesti vzorcích dark (3, 17, 42, 2027, 65535, 99991) se shodovala vstupní konvoluce, operandy i výsledky prvních jedenácti binárních konvolucí. U sign tak zmizelo všech 5 393 rozdílů předchozího režimu. Celkem bylo porovnáno 91 422 720 výsledků konvolucí. U 694 z 10 080 koeficientů DACA zůstaly drobné rozdíly, nejvýše 1,79 × 10⁻⁷. Doplňkové měření šesti dark vynechalo izolovanou variantu serial.

### BRVE · celý graf po částech

```sh
python tests/brve_chain.py BRVE_LLRVD.pth --sample sign
python tests/brve_chain.py BRVE_LLRVD.pth --sample dark --seed 7231
```

Volitelná diagnostika pro vývojové prostředí s WebGPU. Předpoklady jsou stejné jako u brve_conv.py. Používá pouze lokální váhy a syntetická data. Test skládá vstupní konvoluci, všech 120 binárních konvolucí (3 × 3 a 5 × 5), 76 větví DACA a sedm rozdělených operací AveragePool. Zbytek zpracuje po částech ONNX Runtime Web s požadovaným WebGPU. Výstupy přenáší přes hostitele, po každé části uvolní relaci. Přítomnost výstupu v GPU bufferu nedokazuje provedení všech operací na GPU. Tento režim neslouží k měření výkonu.

Původní graf ve WASM počítá samostatnou referenci až pro závěrečné porovnání. Žádné referenční hodnoty neopravují testovaný výpočet. Kontroluje se 120 vrstev, celkem 73 506 816 vstupních pozic a 65 536 konečných RAW hodnot. Pro kontrolu znamének se navíc spustí graf WASM s vyvedenými aktivacemi. Jeho RAW musí být číselně shodný s nezměněným grafem. Test odmítne neúplný běh, změněné znaménko, neplatný RAW i jedinou odchylku větší než 1/255. Běžný export se nemění.

Výsledky na stejném softwarovém adaptéru. Oba příkazy záměrně vracejí nenulový kód, pokud přetrvávají uvedené rozdíly.

| Vzorek | První změna znaménka (vrstva od 1, index od 0) | Změny znamének celkem | RAW nad 1/255 | Největší rozdíl RAW | Průměrná absolutní chyba |
|---|---|---:|---:|---:|---:|
| sign | 14, index 267 753 | 1 714 773 | 4 744 | 0,013624 | 0,001639 |
| dark 7231 | 15, index 182 712 | 1 732 243 | 0 | 0,002540 | 0,000326 |

Samostatná výměna 44 projekcí 1 × 1 v lokálním pokusu na sign nezměnila počet změn znamének ani chybu RAW. Do testu nebyla zařazena. Tyto výsledky popisují pouze experimentální graf. Nelze z nich vyvozovat odchylku běžného hybridního exportu ani rychlost mobilní GPU.

V kontrolním pokusu s prvními patnácti vrstvami se pouze pro určení příčiny dosadily referenční koeficienty DACA. V dark 7231 tím změna v 15. vrstvě zmizela. Ve vzorku sign zůstaly dvě změny ve 14. a šest v 15. vrstvě. Samotná úprava pozornosti proto k uzavření přesnosti nestačí. Diagnostika brve_chain.py toto dosazení nepoužívá.

### BRVE · vliv optimalizace grafu na přesnost

Následující příkazy porovnávají samostatné běhy. Každý vypíše JSON a při změně znaménka nebo překročení limitu skončí chybou. Pro druhý vstup nahraď `--sample sign` volbou `--sample dark`. Vstup sign je pevný, seed řídí generátor pro dark.

```sh
python tests/brve_chain.py BRVE_LLRVD.pth --sample sign --seed 7231 --optimization default
python tests/brve_chain.py BRVE_LLRVD.pth --sample sign --seed 7231 --optimization down
python tests/brve_chain.py BRVE_LLRVD.pth --sample sign --seed 7231 --optimization disabled
python tests/brve_chain.py BRVE_LLRVD.pth --sample sign --seed 7231 --optimization keep5
```

Volba mění pouze nastavení `graphOptimizationLevel` v relacích ONNX Runtime Web pro kandidáta. Výchozí režim default odpovídá předchozímu testu. Režim down vypíná optimalizace v celých segmentech 6, 10, 31, 34, 103 a 107 obsahujících AveragePool ve větvích down12 a down23. Režim disabled je vypíná ve všech 121 segmentech včetně výstupního. Režim keep5 ponechá výchozí nastavení pouze v pátém segmentu, kde se u dark při plošném vypnutí poprvé změnilo znaménko. Referenční WASM i vlastní shadery zůstávají stejné.

Chromium 158, SwiftShader, váhy LLRVD. Každý běh porovnává 73 506 816 znamének a 65 536 hodnot RAW. Tabulka uvádí první postiženou binární vrstvu od 1. Výsledky default a disabled pocházejí z předchozích měření stejných vstupů.

| Vstup | Režim | První změna | Změny znamének | RAW nad 1/255 | Největší rozdíl RAW | Průměrná absolutní chyba |
|---|---|---:|---:|---:|---:|---:|
| sign | default | 14 | 1 714 773 | 4 744 | 0,013624 | 0,001639 |
| sign | disabled | 88 | 418 602 | 278 | 0,007656 | 0,000870 |
| sign | down | 14 | 1 723 321 | 4 702 | 0,014191 | 0,001642 |
| sign | keep5 | 14 | 1 717 324 | 4 606 | 0,014285 | 0,001630 |
| dark 7231 | default | 15 | 1 732 243 | 0 | 0,002540 | 0,000326 |
| dark 7231 | disabled | 5 | 2 039 618 | 0 | 0,003323 | 0,000341 |
| dark 7231 | down | 26 | 1 667 034 | 0 | 0,002336 | 0,000324 |
| dark 7231 | keep5 | 5 | 2 042 385 | 0 | 0,003363 | 0,000337 |

Všechny kombinace byly zamítnuty. Ponechání optimalizací v pátém segmentu u dark neodstranilo změnu na indexu 661 213. Číslo první změny samo neurčuje místo vzniku odchylky. U sign režim down sice mírně snížil počet překročení limitu, ale zvětšil maximální i průměrnou chybu. Režimy se nevybírají podle vstupu při exportu. Test neměří rychlost telefonu.

[Optimalizace ONNX Runtime](https://onnxruntime.ai/docs/performance/model-optimizations/graph-optimizations.html) a [pravidla vyhodnocování WGSL](https://www.w3.org/TR/2025/CRD-WGSL-20251015/#reassociation-fusion) popisují různé úrovně změn výpočtu. Tyto pokusy neurčují konkrétní sloučenou operaci ani nezaručují shodu na jiném zařízení.

### BRVE · dělení při výpočtu výběrového rozptylu v DACA

Výsledky v předchozí tabulce platí pro původní shader v commitu `801eb99`. Nový diagnostický shader určuje počet pixelů z poměru délek vstupu a výstupu. Vstup obsahuje jednu mapu pro každou kombinaci snímku a kanálu, výstup jeden koeficient pro každou takovou mapu. Obě varianty dělí součet čtverců odchylek stejnou matematickou hodnotou N − 1. Změnil se způsob získání dělitele. V kontrolním běhu s prvními 13 větvemi DACA se při stejných vstupech shodovaly součty čtverců s WASM. Při konstantním děliteli se lišily už podíly. Přesnou instrukci překladače jsme neověřovali.

```sh
python tests/brve_daca.py BRVE_LLRVD.pth --sample sign
python tests/brve_daca.py BRVE_LLRVD.pth --sample dark --seed 7231
python tests/brve_chain.py BRVE_LLRVD.pth --sample sign --optimization disabled --seed 7231 --dynamic-variance
python tests/brve_chain.py BRVE_LLRVD.pth --sample dark --optimization disabled --seed 7231 --dynamic-variance
```

První dva příkazy záměrně izolují výpočet pozornosti. Referenční graf WASM vrátí hodnoty před Sign a očekávané koeficienty. Obě varianty WGSL dostanou totožné vstupy. Kontrola vyžaduje všech 76 větví a přesnou shodu všech 11 664 koeficientů dynamické varianty. Pro tento test je nutné držet v paměti velké mezivýsledky. Poslední dva příkazy kontrolují samostatný průchod celým grafem bez dosazování referenčních hodnot do výpočtu.

Chromium 158, SwiftShader, váhy LLRVD. Počty odlišných koeficientů vůči WASM na vzorek.

| Vstup | Konstantní dělitel | Dynamický dělitel |
|---|---:|---:|
| sign | 458 | 0 |
| dark 7231 | 184 | 0 |
| dark 3 | 182 | 0 |
| dark 42 | 169 | 0 |
| dark 65535 | 196 | 0 |

Celkem se při konstantním děliteli lišilo 1 189 z 58 320 koeficientů, při dynamickém žádný. Bez `--dynamic-variance` používá celý graf původní konstantní dělitel. V běžném exportu se nic nemění.

#### Prvních pět vrstev před Sign

```sh
python tests/brve_prefix.py BRVE_LLRVD.pth --seed 7231
python tests/brve_prefix.py BRVE_LLRVD.pth --seed 7231 --optimization disabled
```

Oba příkazy používají dynamický dělitel. Kandidát počítá samostatně, až poté test vyhodnotí zkrácenou referenci WASM. Pátý segment dostává dodatečný výstup pro kontrolu. Samotné přidání výstupu může ovlivnit optimalizace. Na dark 7231 se s výchozími optimalizacemi shodovalo všech 5 898 240 sledovaných hodnot. Při vypnutých optimalizacích se ve druhé vrstvě lišilo 136 062 hodnot, ale teprve v páté došlo ke změně znaménka na indexu 661 213 (od nuly). Reference měla −7,45058 × 10⁻⁹ a kandidát +2,23517 × 10⁻⁸. Druhý příkaz proto skončil chybou. Test vyžaduje přesnou shodu před Sign a nehodnotí konečný RAW.

#### Celý graf s dynamickým dělitelem

Pro výchozí optimalizace nahraď v příkazech pro brve_chain.py volbu `--optimization disabled` volbou `--optimization default`. Všech 120 binárních vrstev se kontroluje proti WASM. Každý vzorek má 65 536 výstupních hodnot RAW.

| Vstup | Optimalizace | První změna | Změny znamének | RAW nad 1/255 | Největší rozdíl RAW | Průměrná absolutní chyba |
|---|---|---:|---:|---:|---:|---:|
| sign | disabled | 83 | 605 208 | 824 | 0,011318 | 0,001067 |
| dark 7231 | disabled | 5 | 2 039 869 | 0 | 0,002917 | 0,000339 |
| sign | default | 14 | 1 714 327 | 4 823 | 0,013553 | 0,001639 |
| dark 7231 | default | 15 | 1 722 836 | 0 | 0,002715 | 0,000326 |

Všechny čtyři běhy skončily zamítnutím kvůli změnám znamének. Na sign při vypnutých optimalizacích vzrostl počet překročení limitu z 278 na 824 a s výchozími optimalizacemi ze 4 744 na 4 823. Přesná shoda izolované DACA nestačí ke shodě celého grafu. Při souběhu několika náročných diagnostik spadly testovací karty Chromia. Tyto neúplné pokusy jsou vyloučeny, tabulka zahrnuje jen dokončené průchody. Rychlost ani numerická shoda na fyzickém Adrenu zde nebyly měřeny.

### BRVE · pořadí výpočtu binárních vah

Při lokálním sledování druhé vrstvy na vstupu dark 7231 s dynamickým dělitelem DACA a vypnutými optimalizacemi se s WASM shodoval první vstup před Sign, jeho znaménka i pozornost. Odlišných bylo už 1 407 z 5 184 binarizovaných vah první konvoluce a 221 192 hodnot na jejím výstupu, ještě před násobením koeficienty DACA a PReLU. Zdrojem této konkrétní odchylky byla příprava vah. Při výchozích optimalizacích se v tomto pokusu váhy shodovaly.

Volba `--ordered-weights` předává v testovacích segmentech původní hodnoty jader z lokálního modelu. Shader WGSL počítá průměry absolutních hodnot nejprve po šířce, poté po výšce a nakonec přes vstupní kanály. Pořadí odpovídá měřenému chování WASM pro tvary jader LLRVD. Pro 5 × 5 se při redukci výšky přičte k prvnímu prvku součet dalších čtyř. U kanálů se po prvním prvku přičítají skupiny čtyř a poslední tři jednotlivě. Shader zachovává zaokrouhlení mezivýsledku Sub před Add. Zdrojové váhy se nemění. Jiný překladač může výpočet zaokrouhlit odlišně.

```sh
python tests/brve_weights.py BRVE_LLRVD.pth
python tests/brve_prefix.py BRVE_LLRVD.pth --optimization disabled --seed 7231 --ordered-weights
python tests/brve_chain.py BRVE_LLRVD.pth --sample dark --seed 7231 --optimization disabled --dynamic-variance --ordered-weights
python tests/brve_chain.py BRVE_LLRVD.pth --sample sign --seed 7231 --optimization disabled --dynamic-variance --ordered-weights
```

První příkaz porovnává připravené váhy všech 120 vrstev. Druhý porovnává hodnoty před Sign v prvních pěti vrstvách. Referenční výsledky neslouží k opravě kandidáta. U celého grafu se stále kontrolují všechna znaménka a mez 1/255 pro RAW. Bez přepínače zůstává původní příprava vah. Diagnostika nadále přenáší mezivýsledky přes hostitele.

Chromium 158, SwiftShader, váhy LLRVD. Samostatný test porovnal 4 344 768 vah ve 120 vrstvách bez rozdílu. Na dark 7231 se s vypnutými optimalizacemi a dynamickým dělitelem shodovalo všech 5 898 240 hodnot před Sign v prvních pěti vrstvách. Původní změna na indexu 661 213 v páté vrstvě zmizela. Přesná příprava vah sama nestačila pro celý graf.

### BRVE · pořadí posunu v projekcích

V lokálním kontrolním pokusu na vstupu sign se v bloku down12 porovnalo šest pořadí součtu. Vypočítala se konvoluce 1 × 1 bez posunu. Při přičtení posunu a potom reziduální větve se od WASM lišilo 124 002 hodnot. Po přičtení reziduální větve a potom posunu se shodovalo všech 589 824 hodnot. Přidání výstupu samotné projekce do referenčního grafu měnilo jeho výsledek, proto je pro rozhodnutí o přesnosti důležitá kontrola celého původního grafu.

Volba `--residual-first` přesune posun až za reziduální součet ve 44 projekcích segmentovaného kandidáta. Originální graf zůstává stejný. Pro přímé srovnání spusť předchozí dva příkazy pro celý graf znovu s tímto přepínačem.

### BRVE · interpolace a kontrola celé sekvence vrstev

Na kontrolním vstupu 1 × 3 × 32 × 32 (LCG 7231, hodnoty v rozsahu −0,5 až 0,5) se při dvojnásobném lineárním zvětšení s režimem half_pixel lišilo 4 177 z 12 288 výstupů WebGPU od WASM. Při samostatném vyhodnocení přepsaného uzlu v ONNX ReferenceEvaluator se shodovalo všech 12 288 hodnot. Jde o přesnou číselnou shodu, ne o počet viditelných změn.

Volba `--ordered-resize` nahradí sedm zvětšení v pevném testovacím grafu čtyřmi váženými členy s daným pořadím součtu. Na posledním pixelu rozdělí váhu mezi dva shodné sousedy. Tato forma používá více dočasných tenzorů. Zrychlení z ní nelze vyvozovat.

```sh
for sample in sign dark; do
  python tests/brve_chain.py BRVE_LLRVD.pth --sample "$sample" --seed 7231 \
    --optimization disabled --dynamic-variance --ordered-weights \
    --residual-first --ordered-resize
done
```

Každý řádek porovnává 73 506 816 znamének ve 120 vrstvách a 65 536 výstupních hodnot RAW s referencí WASM. Nastavení se přidávají postupně. Všechny běhy mají vypnuté optimalizace grafu a dynamický dělitel DACA.

| Úprava | Vstup | První změna ve vrstvě | Změny znamének | RAW nad 1/255 | Největší rozdíl RAW |
|---|---|---:|---:|---:|---:|
| Pořadí vah | sign | 14 | 1 714 327 | 4 823 | 0,013553 |
| Pořadí vah | dark | 15 | 1 722 836 | 0 | 0,002715 |
| Navíc reziduum před posunem | sign | – | 0 | 0 | 8,20 × 10⁻⁸ |
| Navíc reziduum před posunem | dark | 26 | 1 667 145 | 0 | 0,002336 |
| Navíc uspořádaná interpolace | sign | – | 0 | 0 | 8,20 × 10⁻⁸ |
| Navíc uspořádaná interpolace | dark | 32 | 1 665 884 | 0 | 0,002499 |

Vstup sign prošel i bez přepisu interpolace. Na dark se po přepisu objevila první změna znaménka na indexu 75 124 ve vrstvě 32. Maximální odchylka RAW mírně vzrostla. Test na dark proto správně končí neúspěchem kvůli změnám znamének, i když RAW splnil limit. Další kontrola má porovnat mezivýsledky před tímto bodem.

Tyto výsledky platí pro Chromium 158 se SwiftShaderem na uvedených vstupech. Kandidát nepřebírá opravy z reference, ale mezivýsledky procházejí pamětí hostitele. Test nedokládá provedení všech operací na fyzickém GPU ani výkon na Adrenu. Přepínače jsou jen pro diagnostiku. Běžný export, váhy a tolerance zůstávají stejné.

### Vision Studio V1.0 · provozní změny P1

- Automatický kontrast dlaždicové fotografie používá jeden histogram pro celý obraz. Nad 2 097 152 pixelů probíhá sběr histogramu a úprava ve dvou průchodech s nejvýše 8 MiB na jedno načtení RGBA. Limit se týká načítaného pásu, plátno s výsledkem zůstává v plném rozlišení. Test porovnává výstup po jednotlivých bajtech.
- BRVE používá stávající CPU nebo hybridní cestu. Opakované odkazy na stejný snímek v časovém okně se normalizují jednou. Pro trojici totožných vstupů 128 × 128 × 4 klesl počet odečtů vzorků ze 196 608 na 65 536. Odlišné snímky se zpracují každý zvlášť. Experimentální celý graf WebGPU zůstává mimo export. Limit RAW zůstává 1/255.
- Pro BRVE a FastLLVE používá video pomocný obraz do 128 řádků, pro RealBasicVSR do 256. Při šířce 3840 px zabírá pomocné RGBA pro BRVE 1,875 MiB oproti 31,64 MiB pro 2160 řádků. Jde o velikost jedné alokace. FastLLVE v sériovém exportu recykluje také výstupní a čtecí buffer WebGPU. Při chybě zápisu se i nadále uvolní model.
- Kamera znovu ověří stav stopy po načtení seznamu objektivů. Ukončenou stopu uvolní a použije zbývající pokusy o připojení.

Lokální integrace s původními vahami po sestavení webu vyžaduje Chromium, Playwright, FFmpeg a adresář s brve.pth a indoor.pth. Proměnná CHECK_BANDS ověří i spodní část videa FastLLVE přes hranici 128 řádků.

```sh
VIDEO_FAMILY=brve python tests/sequence_video.py /cesta/k/vaham
VIDEO_FAMILY=brve CHECK_GPU=1 python tests/sequence_video.py /cesta/k/vaham
VIDEO_FAMILY=fastllve CHECK_BANDS=1 python tests/sequence_video.py /cesta/k/vaham
VIDEO_FAMILY=fastllve CHECK_GPU=1 python tests/sequence_video.py /cesta/k/vaham
```

Test videa v prohlížeči zvlášť ověřil 300 snímků 3840 × 2160 a 1 860 snímků 128 × 72 se zvukem. Používá průchozí zpracování dlaždic. Tato zkouška měří funkčnost kodeku a exportu. Rychlost sítí na fyzickém Adrenu a dlouhodobá teplota telefonu vyžadují měření na zařízení.

Na SwiftShaderu v Chromiu 158 překročil FastLLVE s oknem sedmi snímků při souběhu s dalšími testy 240 sekund. V samostatném běhu s čekáním do 600 sekund dokončil všech šest snímků 96 × 64 na WebGPU se zvukem AAC. BRVE dokončilo čtyři snímky 64 × 48 na CPU i v hybridu. Kontrola CPU před změnami a po nich dala stejný otisk dekódovaných jasových hodnot. Modely nejsou součástí webu ani automatických testů v GitHub Actions.
