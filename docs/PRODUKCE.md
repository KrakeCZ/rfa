# Kontrola nasazení Vision Lab · 26. 12. 2026

**Verdikt pro veřejnou laboratoř** – po úspěšných testech konkrétního commitu lze zveřejnit experimentální verzi. Pro garantovanou akceleraci na telefonu a dlouhé úlohy chybí měření na skutečných zařízeních. WebNN zůstává experimentální.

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

[Další etapy a podmínky vydání](VISION-V1.md) zahrnují mimo jiné pokračování od uložené dlaždice, dávky, RAW a časové zpracování. Tyto funkce zatím nejsou připravené pro produkci.

## Doplnění 27. 12. 2026

Přímé stažení přenosného ZIPu i volitelné stažení po instalaci do prohlížeče prošlo v Chromiu. Testy kontrolují i přítomnost LibRaw a nepřítomnost modelů v archivu. Dialog pro výběr cílové složky ovládá prohlížeč.

První verze dávek a vyvolání snímků je dostupná v [laboratoři](VISION-V1.md). Na CPU byly samostatně vyzkoušeny MIRNet DR, Zero-DCE, DPRNet 512 a Astro ONNX Deep Denoise. Každý zpracoval syntetické Bayer DNG 128 × 96, Radiance RGBE 96 × 64 a PNG 59 × 40. U každé dávky se ověřilo rozbalení ZIPu a dekódování všech PNG. Automatický test navíc ověřuje přeskočení vadného souboru a dvě stejná jména. Dosud chybí srovnání barev s referenčním vyvoláním skutečných RAW ze zařízení, zkouška velkých dávek na telefonech a podpora skládání HDR expozic.
