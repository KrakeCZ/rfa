# Prompty pro práci s AI

Vyber jeden blok a připoj potřebné soubory cílového projektu. Omez výběr na kameru, obrazovku náhledu a sestavení. Odstraň tajné klíče, osobní údaje, logy s citlivým obsahem i soukromé záznamy. Model bez přístupu ke GitHubu potřebuje text zdrojáků. Na webu otevři konkrétní soubor a zvol **Celý soubor**.

## 1. Vysvětli mi cestu snímku

```text
Jsem začátečník. Přečti https://github.com/KrakeCZ/rfa/blob/main/docs/SOUBORY.md a tam odkazované soubory NightModePlugin, NightModePluginManager, FastRetinexPlugin, LiteIETflitePlugin a PerceptionEngine. Když nemáš přístup, vyžádej si obsah konkrétního souboru a nehádej. Vysvětli česky na jednom pixelu šedé barvy s hodnotou 10, co udělá Fast Retinex a kdy vrátí správce původní snímek. Ukaž, co se stane při změně modelu a kde vzniká zmenšený náhled. Pro každé tvrzení uveď soubor a funkci. Odliš zdrojový kód, předpoklad a doporučení. Zatím nic neměň.
```

## 2. Najdi místo pro integraci

```text
Prohlédni přiloženou cílovou aplikaci a https://github.com/KrakeCZ/rfa/blob/main/docs/INTEGRACE.md . Nejprve ověř platformu, zdroj snímků, jazyk, použité knihovny, vykreslení a životní cyklus obrazovky. Pokud některý soubor chybí, napiš přesně který. Vytvoř tabulku se sloupci současná funkce, navržená úprava, riziko a test. Vyber nejmenší změnu pro volitelný lokální filtr nad kopií jednoho obrázku. Použij stávající oprávnění. Zachovej originál, měřicí data, alarmy a exporty. Nepřenášej agenta AiChatu ani službu přístupnosti. Výstupem je plán se skutečnými cestami a postupem návratu bez úprav projektu.
```

## 3. Přidej přepínatelný filtr

```text
Podle schváleného plánu doplň do přiloženého projektu volitelný náhled Původní / Upravený. Vycházej z NightModePlugin.kt a FastRetinexPlugin.kt v https://github.com/KrakeCZ/rfa/blob/main/docs/SOUBORY.md . Filtr má být po spuštění vypnutý. Začni jediným statickým snímkem, zachovej orientaci a poměr stran. Neměň původní data ani měření. Nepřidávej síť, nová systémová oprávnění ani jiné závislosti bez zdůvodnění. Připrav malý diff a testy pro černou, šedou a tři barevné kanály. Spusť dostupné testy a sestavení. Napiš příkazy, výsledky a co ještě vyžaduje zařízení. Neprováděj push.
```

## 4. Připoj Zero-DCE nebo MIRNet

```text
Mám fungující náhled a jeden konkrétní soubor .tflite. Přečti https://github.com/KrakeCZ/rfa/blob/main/docs/ANDROID.md a LiteIETflitePlugin.kt z mapy souborů. Zjisti z dodaného souboru nebo diagnostiky skutečný počet, tvar, datový typ a kvantizaci vstupů a výstupů. Uveď původní projekt, autora případného převodu a podmínky použití. Váhy nepřidávej do repozitáře, aplikace ani vydání. Pro stažení odkazuj přímo na zdroj autorů. Z dokumentace exportu ověř pořadí barev, rozsah a zda výstup obsahuje RGB obraz nebo koeficienty. Neodvozuj to z názvu. Při chybějících údajích zastav integraci a navrhni jejich získání. Pro ověřený export navrhni adaptér pro současnou platformu s CPU, ověřením modelu, známým testovacím vstupem a uvolněním zdrojů. Až druhým krokem řeš GPU na jednom vlákně. Otestuj znovunačtení stejné cesty i návrat k originálu při chybě. Výstup nikdy nepoužívej jako měření záření.
```

## 5. Zprovozni živý náhled

```text
Přečti https://github.com/KrakeCZ/rfa/blob/main/docs/INTEGRACE.md a přiložený kód kamery. Navrhni úpravu se zpracováním jediného snímku a uchováním jen posledního čekajícího. Pro Android CameraX ošetři přesně jedno ImageProxy.close(), rotaci, cropRect, YUV stride a zrcadlení. U jiné platformy najdi odpovídající mechanismy. Drž výpočty mimo hlavní vlákno. Nesmí se míchat výsledky z různých relací ani zadržovat kamera při chybě. Navrhni test pomalého modelu, návratu z pozadí, změny orientace a přepnutí filtru. Uveď způsob měření p50, p95, počtu vynechaných snímků a paměti. Nevymýšlej čísla.
```

## 6. Prověř změnu barvy

```text
Pomoz mi vyhodnotit optický pokus s obyčejným oranžovým víčkem na modré podložce. Mám původní snímek a jeho úpravu, případně záznam se stejnou expozicí při bílém a modrém osvětlení. Zkontroluj shodu času, výřezu, rozlišení, vyvážení bílé a komprese. Porovnej odpovídající oblasti včetně šedé kontroly, popiš přepal a možné odrazy. Chybějící údaje označ jako neznámé. Odděl pozorování od hypotéz. Nepřeváděj barvy na dávku nebo aktivitu a nevyvozuj z nich, že objekt sám svítí. Navrhni jednoduchou kontrolu s běžnými předměty podle https://github.com/KrakeCZ/rfa/blob/main/docs/INTEGRACE.md .
```

[Mapa souborů](SOUBORY.md) · [Zpět na úvod](../README.md)
