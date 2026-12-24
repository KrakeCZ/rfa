# Jak přidat upravený náhled do vlastní aplikace

Začni u snímku, který už aplikace umí získat. Zjisti, jestli používá nativní Android, Flutter, web nebo jinou technologii. Návrh níže ukazuje postup pro Kotlin a CameraX. U jiné platformy zachovej stejné rozhraní mezi původním snímkem, výpočtem a náhledem.

## Nejmenší funkční verze

1. Vezmi jeden snímek z galerie a zobraz jej vedle kopie. Použij stejné měřítko, otočení a výřez. Označ oba pohledy a zachovej původní soubor.
2. Z [mapy souborů](SOUBORY.md) vezmi `NightModePlugin.kt` a `FastRetinexPlugin.kt`. Uprav balíček a importy. První soubor definuje rozhraní, druhý má implementaci pro Android Bitmap. Postačí korutiny a Android Graphics. Zbytek AiChatu k tomu nepotřebuješ.
3. Teprve po kontrole barev doplň jednu větev pro konkrétní model. `LiteIETflitePlugin.kt` přímo používá `SettingsManager` a knihovny LiteRT. Nahraď závislost na celém nastavení vlastní malou konfigurací.
4. Výsledek připoj k živému náhledu. Čas a hodnoty externího přístroje zpracovávej samostatně. Úprava RGB nemá měnit naměřené hodnoty, alarmy ani jejich záznam.

### Zkouška Fast Retinex se statickým obrázkem

Tento úryvek patří do projektu se dvěma výše uvedenými soubory. Vstupem je softwarová bitmapa `ARGB_8888`, kterou po dobu výpočtu nikdo neuvolní. Funkci volej z korutiny vázané na životní cyklus obrazovky. Náhled aktualizuj v hlavním vlákně.

```kotlin
import android.graphics.Bitmap
import com.example.llama.agent.vision.nightmode.plugins.FastRetinexPlugin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

suspend fun enhanceStill(source: Bitmap): Bitmap = withContext(Dispatchers.Default) {
    val filter = FastRetinexPlugin()
    try {
        filter.init()
        filter.process(source)
    } finally {
        filter.release()
    }
}
```

V živé kameře vytvoř filtr jednou na celou relaci. Uvolni ho po doběhnutí posledního výpočtu. Vlastnictví bitmapy musí být jasné i tehdy, když plugin vrátí stejný objekt.

## Jak číst cestu snímku v AiChatu

| Krok | Kde začít | Co ověřit |
| --- | --- | --- |
| Zdroj | `VisionSourceManager.onPerceptionFrame` | Odkud přišel snímek a kdo uvolní kopii |
| Předání | `AiAgentAccessibilityService` | Zapnutí vnímání a registrace callbacku v AiChatu |
| Nastavení | `ObjectDetectorStudioActivity` a `SettingsManager` | Identifikátor pluginu, cesta a převod hodnot |
| Výpočet | `PerceptionEngine` a `NightModePluginManager` | Kdy se spouští RGB větev a kdy projde originál |
| UI | `PerceptionEventBus` | `CameraPreviewEvent` do malého okna, `NightModePreviewEvent` pro studio |

Při aktivní akademické větvi YUV se standardní výpočet RGB v `PerceptionEngine` přeskočí. Událost pro studio může obsahovat `null` také tehdy, když se vrátila stejná bitmapa. Pro vlastní aplikaci se vyplatí vracet výslovný stav „upraveno“, „čekám na model“, „vynecháno“ nebo „chyba“.

## Přenos modelu do Androidu

- Inventura knihoven je v `libs.versions.toml` a `app/build.gradle.kts`. Zdrojová aplikace používá LiteRT 1.0.1. Verzi vybírej podle závislostí svého projektu. Před přidáním další knihovny zkontroluj duplicitní implementace TFLite.
- Vlastní konfigurace má obsahovat identitu souboru, počet vláken, pořadí barev, tvar, datový typ, měřítko a posun na obou stranách. Při importu přiděl souboru vlastní lokální název, omez velikost a před výměnou ověř jeho obsah. Původní funkční model ponech dostupný do úspěšného načtení nového.
- Ověř původ a podmínky užití [konkrétního exportu pro Android](ANDROID.md). Webový soubor Epoch99.pth do LiteRT nepatří. U vstupu NHWC má pixel pořadí RGB, u NCHW jsou barvy ve třech rovinách. Odmítni nečekaný počet kanálů, další výstupy nebo neznámou kvantizaci. Obecná přípona `.tflite` kompatibilitu nezaručuje.
- Předvídatelný přepočet je `vstup = kanál / scale − offset` a `výstup = hodnota × scale + offset`. Hlídej nenulové vstupní měřítko a konečné hodnoty. Automatika ve vzoru zkoumá nejvýše prvních 1 000 výstupních hodnot. Pro měření rozdílů zamkni rozsah a vypni automatický kontrast.
- Android ve vzoru mění velikost přímo na tvar sítě. Web zachová poměr stran a doplní černé okraje, které po výpočtu odstraní. Pro porovnání platforem použij shodný čtvercový snímek a stejný způsob zaokrouhlení.

## Živá kamera a výkon

1. [CameraX ImageAnalysis](https://developer.android.com/media/camera/camerax/analyze) nastav na `STRATEGY_KEEP_ONLY_LATEST`. Předávej vlastní kopii dat. Po dokončení práce s proxy volej `ImageProxy.close()` přesně jednou v `finally`. Při převodu respektuj `cropRect`, rotaci, zrcadlení a krok řádků i pixelů v rovinách YUV.
2. Povol jeden běžící výpočet a nejvýše jeden čekající nejnovější snímek. Používej znovu stejné buffery. Sleduj ID snímku a číslo relace. Po přepnutí zdroje, zastavení nebo otočení zahoď opožděné výsledky.
3. Nejprve ověř CPU. Pro [GPU delegáta](https://ai.google.dev/edge/litert/android/gpu) drž vytvoření, použití a uvolnění na jednom vyhrazeném vlákně. Ošetři selhání při otevření i při prvním spuštění. V případě potíží uvolni GPU, zkus CPU a viditelně označ návrat k originálu.
4. Loguj rozměry a typ tensorů, backend, ID relace, počet vynechaných snímků a latenci od převzetí po zobrazení. Pro p50 a p95 použij například 100 snímků po zahřátí. Nezapisuj obsah obrazu ani osobní cesty.

### Dvě místa, která před převzetím prověř

- `NightModePluginManager.reloadActivePlugin()` zavolá `release()`. Ve sledované revizi `LiteIETflitePlugin.releaseInternal()` vynuluje interpret, ale ponechá `currentLoadedPath`. `process()` spouští automatické načtení při změně cesty. Při stejném názvu tedy může dál procházet původní snímek. Otestuj výměnu vah pod stejným názvem, přepnutí filtru tam a zpět a obnovu po chybě. V nové implementaci kontroluj i připravenost interpretu a identitu obsahu.
- Při automatickém načtení používá zdrojový plugin `Dispatchers.IO`. Výpočet běží přes samostatný dispatcher správce. Ověř shodu vláken delegáta. Výše jde o rizika vyčtená ze zdroje, skutečný průběh na cílovém telefonu vyžaduje test.

## Jak vyhodnotit výsledek

Polož obyčejné oranžové víčko vedle bílého papíru. Telefon upevni, pokud kamera dovolí zamkni expozici, ostření i vyvážení bílé. Pořiď stejný záběr pod bílým a modrým osvětlením. Pro každou variantu porovnávej originál a jeho upravenou kopii. Přidej tmavý kontrolní snímek se zakrytou čočkou.

| Kontrola | Podmínka úspěchu |
| --- | --- |
| Vypnutý filtr | Shodné pixely vstupu a zobrazené kopie při stejném rozlišení |
| Červená, zelená, modrá a šedá | Kanály se nezamění a rozsah odpovídá modelu |
| Pomalý nebo chybějící model | Náhled nezamrzne, aplikace označí stav |
| Otočení a opětovné spuštění | Žádná stará bitmapa v nové relaci, žádná rostoucí fronta |
| Změna osvětlení | Uloženy oddělené originály, parametry kamery a popis úpravy |
| Externí přístroj | Zapnutí filtru neovlivní data z přístroje |

Barva v upraveném obraze sama neprokazuje, že objekt svítí. Zesílit se mohou také odlesky, šum a chyby komprese. Z tohoto náhledu nelze určit radioaktivitu, dávku ani druh látky. Pro optický pokus stačí běžné předměty.

[Zpět na úvod](../README.md) · [Prompty pro AI](PROMPTY.md)
