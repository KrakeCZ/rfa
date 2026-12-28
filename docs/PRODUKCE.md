# Kontrola nasazení Vision Lab · 28. 12. 2026

**Verdikt pro veřejnou laboratoř** – po úspěšných testech konkrétního commitu lze zveřejnit experimentální verzi. Pro garantovanou akceleraci na telefonu a dlouhé úlohy chybí měření na skutečných zařízeních. WebNN zůstává experimentální.

## Kontrola historie před opravou nastavení

| Commit | Běh | Výsledek |
| --- | --- | --- |
| 237ff17 | [42](https://github.com/KrakeCZ/rfa/actions/runs/52287810382) | Úspěch |
| bc47d53 | [43](https://github.com/KrakeCZ/rfa/actions/runs/52294125673) | Úspěch |
| 7e7f644 | [44](https://github.com/KrakeCZ/rfa/actions/runs/52330864010) | macOS WebKit zrušen, publikace přeskočena |
| b804d4c | [45](https://github.com/KrakeCZ/rfa/actions/runs/52356344046) | Úspěch včetně Pages a vydání, změna runneru |

[Změny studia](https://github.com/KrakeCZ/rfa/compare/bc47d53...7e7f644) zahrnují měření v `assets/live/pipeline.js`, experiment Fast Retinex v `assets/live/video-gpu.js`, frontu, video, Astro a adaptéry. [Následná oprava](https://github.com/KrakeCZ/rfa/compare/7e7f644...b804d4c) upravila pouze workflow. Dřívější lokální identifikátory 1d1c59b a d111248 GitHub nerozpoznal. Shodu každého řádku těchto lokálních změn nelze doložit.

## Vision Studio V1.0 · dříve zaznamenaná lokální kontrola

- Krátké syntetické video přes Fast Retinex a dlaždice prošlo ve 1920 × 1080 i 3840 × 2160. Ve tří­snímkovém klipu 128 × 72 byla ověřena konverze Real-ESRGAN ×4 na 512 × 288. VP9 a Opus ověřeny přes ffprobe. Dlouhé 4K záznamy a proměnlivá frekvence vyžadují další kontrolu.
- Samostatný test `tests/studio.py` vyžaduje Python onnx. Kontroluje TIFF RGB16 ze syntetického DNG, dvě operace na dvojici vstupů ONNX, stažení obou výstupů, pozastavení a pokračování dávky a desetisekundový průběh kamery. `tests/studio.mjs` ověřuje matematiku na umělých datech.
- Zatím chybí fyzická měření na telefonech, delší stabilita a odběr, ověření dalších rodin modelů, kalibrace na skutečných hvězdných polích a přímé sdílení GPU bufferů pro neuronové sítě. [Rozsah a omezení](STUDIO.md).

## Ověření v1.3.0

Na místním HTTP serveru bez izolačních hlaviček se v Chromiu 158 po zapnutí izolace zpřístupnila sdílená paměť. Pro MobileIE-6Ch na CPU jsme v seznamu cílů prohlížeče viděli vedle výpočetního workeru jeden další worker ONNX při limitu 2 a tři při limitu 4. Po instalaci offline kopie izolace přežila výpadek sítě a šla vypnout i offline. Softwarový adaptér nehlásil shader-f16. Srovnání FP16 na podporovaném zařízení a ověření fyzické závěrky zbývá.

Automatika kamery je dostupná na vyžádání. Okno dávky podporuje i výběr složky podle možností prohlížeče. Výsledky staršího auditu níže platí pro tehdejší testované konfigurace.

## Co je v hlavní větvi

Při kontrole byla na GitHubu jediná větev `main`. Proti výchozí revizi [e818f64](https://github.com/KrakeCZ/rfa/commit/e818f64) neměla žádná z pěti záloh žádný commit navíc. Čtyři různé revize byly o 13, 11, 10 a 8 commitů starší. Dvě zálohy měly stejnou revizi. Vývoj s místní knihovnou, nastavením obrazu, škálováním a offline režimem je v historii přes [35c78a6](https://github.com/KrakeCZ/rfa/commit/35c78a6).

Při porovnání cest souborů, identifikátorů ovládacích prvků a hodnot rolet ze záloh se zobrazeným webem nechyběla žádná původní položka. Kontrola zahrnovala pět režimů fotky a čtyři režimy kamery. Dostupnost každé volby na fyzickém přístroji závisí i na zvoleném souboru, objektivu a možnostech ovladače.

## Zjištění a opravy

| Zjištění | Oprava a způsob ověření |
| --- | --- |
| LiteRT používal pouze standardní a kompatibilní sestavení. | Web i offline balíček obsahují [variantu JSPI](https://github.com/google-ai-edge/LiteRT/blob/main/litert/js/packages/core/README.md). Pro MIRNet a vlastní TFLite se kontrolují JSPI, relaxed SIMD a dostupnost WebNN ve výpočetním vlákně. WebGPU může použít běžné sestavení i bez JSPI. |
| LiteRT může vrátit neúplně akcelerovaný graf i při výpočtu pouze na CPU. | Nepotvrzenou akceleraci vyřazujeme z automatického výběru. Totéž platí pro ONNX s požadavkem na WebNN. Ani úspěšné rozhraní neidentifikuje fyzický čip. |
| Volba uživatele a skutečný průběh se lišily. | Pod volbami je plán. U výsledku je hlášení modulu včetně případné zálohy. Kamera přidává do JSON důvod návratu na CPU. Ruční nastavení zůstává. Po selhání automaticky vybraného zařízení se zruší jeho doporučení pro daný profil. |
| Opakování téhož výpočtu po přechodu na CPU mohlo znovu spustit CPU. | Testy simulují chybu uprostřed úlohy, opakování dané dlaždice a konečné selhání CPU. Při ukončení celého procesu prohlížečem nelze obnovit rozpracovanou úlohu. |
| Odhad velikosti PNG neukazoval limit počtu dlaždic. | Plán předem používá stejný výpočet jako zpracování. Při 3000 × 4000 px a MIRNet DR 128 px je to 1 302 dlaždic, při 32 px se překročí limit 12 000. Menší dlaždice šetří paměť modelu, ale mohou výrazně prodloužit práci. |
| Publikace mohla předběhnout testy prohlížečů. | [Pages](../.github/workflows/pages.yml) vyžaduje sestavení a šest úspěšných úloh z [testů kompatibility](../.github/workflows/compatibility.yml). Při chybě zůstane nasazená předchozí verze. |

## Rozsah místní zkoušky

- Chromium na Linuxu, počítač a emulace Pixelu 7. Kontrola místní knihovny, přepínání profilů, návratu po chybě aktualizace, spuštění bez sítě, FITS, BigTIFF a WebM se zvukem.
- MIRNet DR na CPU prošel pro všech 11 stran 32, 48, 64, 96, 128, 160, 192, 256, 320, 384 a 400 px. V kameře a na fotce má jedinou roletu. U jiných grafů TFLite platí rozměr určený souborem.
- WebGPU přes softwarový adaptér SwiftShader. Zkouška MIRNet DR při 32 px, srovnání Zero-DCE a Fast Retinexu s CPU, srovnání Real-ESRGAN 128 → 512 px s CPU. U Real-ESRGAN byla průměrná absolutní odchylka RGB pod 0,001 z 255. Na vstupu 59 × 40 px prošly PNG při 3× až 7× a cíl 0,111 Mpx dal 404 × 274 px.
- WebNN bez dostupného rozhraní a se simulovaným zamítnutím vytvoření kontextu pro NPU. Ověřen návrat na CPU. Úspěšný výpočet na hardwarové NPU zůstává neověřený.
- Z 18 různých místních modelů dokončilo 13 náhled na kresbě přes CPU. Jeden překročil limit tenzoru, dva měly dynamické rozměry, jeden nevyhověl požadavku jediného obrazového vstupu a výstupu a jeden detektor vracel skóre. Jde o kontrolu proveditelnosti, kvalitu výstupu je třeba hodnotit zvlášť.
- Fast Retinex se simulovanou velikostí displeje Pixel 7 dokončil 88 dlaždic po přechodu z nedostupného WebNN na CPU. Ověřený PNG měl 3000 × 4000 px včetně správných hodnot na hranách a ve spojích dlaždic.
- Testy v CI používají syntetická data. Soukromé modely, fotografie a videa do repozitáře ani offline balíčku nepatří.

## Kontrola před širším nasazením

1. V [Actions](https://github.com/KrakeCZ/rfa/actions/workflows/pages.yml) ověř shodu revize s hlavní větví a výsledek publikace. Porovnej označení webu v patičce fotky a kamery. Uložený [offline balíček](https://krakecz.github.io/rfa/#offline) aktualizuj přes tlačítko a ověř v nové kartě bez sítě. Číslo balíčku zahrnuje i další soubory, takže se liší od označení webu. Data webu kvůli aktualizaci nemaž.
2. Po změně LiteRT spusť nové měření. Bez něj používá automatika CPU. Otestuj stejný model a velikost na cílovém Androidu, iOS a počítači, každý třikrát. Ulož verzi webu a prohlížeče, požadované rozhraní, skutečný výsledek, časy a případnou chybu. [Postup pro zařízení](KOMPATIBILITA.md).
3. Na telefonu ověř přepnutí objektivu, zoom, čas a ISO, deset minut obrazu, návrat z pozadí, plnou fotografii 12 Mpx a delší video se zvukem. Zkontroluj rozměry, synchronizaci, možnost zastavení a stabilitu po zahřátí. Pro 50 a 200 Mpx ověř zvlášť dekódování vstupu, paměť a možnost přímého zápisu. Limity souboru nezaručují dostatek RAM.
4. Při opakovaném pádu ulož diagnostiku bez snímků a porovnej identický vstup na CPU a WebGPU. Při regresi webu vrať změnu opravným commitem na hlavní větvi a znovu spusť celou kontrolu.

Dávky vybraných souborů, experimentální RAW a časové filtry videa jsou dostupné. CPU BigTIFF podporuje obnovu. U videa lze zachovat původní rozlišení do 4K. Viz [plán a přejímací testy](PLAN-V1.md).

## Doplnění 27. 12. 2026

Přímé stažení přenosného ZIPu i volitelné stažení po instalaci do prohlížeče prošlo v Chromiu. Testy kontrolují i přítomnost LibRaw a nepřítomnost modelů v archivu. Dialog pro výběr cílové složky ovládá prohlížeč.

První verze dávek a vyvolání snímků je dostupná v [laboratoři](VISION-V1.md). Na CPU byly samostatně vyzkoušeny MIRNet DR, Zero-DCE, DPRNet 512 a Astro ONNX Deep Denoise. Každý zpracoval syntetické Bayer DNG 128 × 96, Radiance RGBE 96 × 64 a PNG 59 × 40. U každé dávky se ověřilo rozbalení ZIPu a dekódování všech PNG. Automatický test navíc ověřuje přeskočení vadného souboru a dvě stejná jména. Dosud chybí srovnání barev s referenčním vyvoláním skutečných RAW ze zařízení, zkouška velkých dávek na telefonech a podpora skládání HDR expozic.

## Zkouška V1.2 na Linuxu, 27. prosince 2026

Chromium 158 s experimentálním WebNN, testovací kresba kamery, dva samostatné běhy. Každé číslo je medián pěti výpočtů po zahřátí v ms. Sloupce s časy obsahují první a druhý běh. Odchylka je největší rozdíl jednoho kanálu RGB ze zobrazených snímků na stupnici 0 až 255.

| Model | CPU | WebNN | Největší rozdíl |
| --- | ---: | ---: | ---: |
| MobileIE, 600 × 400 | 105,3 / 105,5 | 42,8 / 48,8 | 0 |
| SCI medium, 256 × 256 | 10,5 / 7,3 | 7,5 / 6,9 | 1 |
| Zero-DCE, delší strana 64 px | 33,5 / 33,2 | 35,9 / 24,3 | 1 |
| MIRNet DR, 64 × 64 | 495,0 / 508,7 | 571,9 / 440,7 | 7 |

Prostředí neprokazuje použití fyzické NPU. U SCI může ONNX Runtime část operací ponechat na CPU. Pořadí Zero-DCE a MIRNetu se mezi běhy změnilo. Výsledky nelze přenést na jiný telefon ani na živé FPS. Samostatný pokus bez WebNN ověřil přepnutí SCI a MobileIE na softwarové WebGPU. Při výpadku obou rozhraní dokončil Real-ESRGAN na CPU export PNG 3× až 7× i s cílovým počtem pixelů.

Pro test na vlastním zařízení ulož JSON z [diagnostiky](https://krakecz.github.io/rfa/kamera/#hwManager) a z [měření modelu](https://krakecz.github.io/rfa/kamera/#benchmark). Druhý protokol rozlišuje požadovaný backend, použitý backend a příčinu změny. V poli `hardwarePolicy` znamená `gpu` mezikrok WebGPU po chybě WebNN a `threads` nastavený strop pro ONNX na CPU. Nastavení odpovídá okamžiku spuštění úlohy.
