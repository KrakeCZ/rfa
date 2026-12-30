# Vision Studio V1.0 · Android ARM64

Volitelná knihovna pro přípravu vstupu SID nad viditelnou, nekomprimovanou a již oříznutou rovinou RGGB RAW16. Tentýž C++ výpočet používá web přes WASM SIMD. Neobsahuje váhy ani rozhraní QNN. Webová stránka tuto knihovnu Androidu nenačítá.

Pro Android Studio přidej tento adresář pomocí CMake add_subdirectory do NDK projektu a zařaď Sid.java do zdrojů balíčku cz.krake.vision. Při minifikaci zachovej jméno třídy a nativní metody. Volání Sid.pack přijímá dva samostatné přímé buffery v nativním pořadí bajtů, rozměry, krok řádku v bajtech, černé úrovně v řádkovém pořadí, bílou úroveň a poměr expozic. Vstup musí mít dva bajty na pixel. Výstup potřebuje 4 × šířka × výška bajtů. Výpočet spusť mimo vlákno UI. Ověř skutečnou Bayerovu masku i posun výřezu. Zabalená data RAW10/12 vyžadují nejprve rozbalení.

Na Linuxu s JAVA_HOME, ANDROID_NDK_HOME, CMake a g++ spusť z kořene projektu python tests/sid_native.py. Test ověří JNI na hostiteli a sestaví Android arm64-v8a pro API 26. Pro přegenerování webového modulu použij python scripts/sid.py se ziglang 0.13.0.

## Zero-DCE pro vlákno analýzy kamery

Do stejného modulu přidej Zero.java a ponech jména tříd a nativních metod při minifikaci. Knihovna vision_sid obsahuje i nativní výpočet sedmi vrstev Zero-DCE. Zero.load přijme jen původní 336156bajtový FP32 TFLite s ověřeným otiskem z nabídky studia. Váhy nejsou součástí knihovny.

```java
Zero.load(modelBytes); // jednou mimo hlavní vlákno
Zero.enhance(rgba, width, height, rowStrideBytes, 128);
```

Použij zapisovatelný přímý ByteBuffer ve formátu RGBA8888 od aktuální pozice, nejvýše 640 × 640 px, delší strana sítě 16 až 512 px. Funkce mění RGB přímo v bufferu a zachovává alfu i výplň řádků. Pro YUV použij samostatnou metodu enhanceYuv. Sdílený pracovní prostor je chráněný synchronizací metod. Jde o výpočet na CPU se čtyřprvkovými vektory, bez přístupu k NPU. Webová kamera JNI nenačítá.

### Měření na telefonu

Na počítači s již připojeným telefonem přes bezdrátové ADB spusť při odpojeném napájení `python scripts/android_power.py pokus.json --seconds 900`. Porovnej stejně dlouhé běhy se stejnou scénou a jasem. Skript ukládá jen vybraná pole baterie. Teplota je teplota baterie. Odhad spotřeby celého telefonu vychází z rozdílů čítače náboje a napětí. Při nabíjení, chybějících údajích nebo nerozlišitelném úbytku zůstane prázdný.

### Přímý vstup z kamery YUV_420_888

Pro celý nezrcadlený obraz do 640 × 640 px bez ořezu a rotace lze použít tři přímé buffery z Android Image nebo CameraX ImageProxy. Vstupy musí začínat na prvním vzorku a výstup musí mít vlastní paměť. Jas má krok 1, U a V mají společný řádkový krok a krok vzorku 1 nebo 2. Při prokládání se mohou překrývat. Výstup RGBA8888 má neprůhlednou alfu. Barevnou matici vyber podle zdroje, samotný formát YUV neurčuje rozsah ani barevný standard.

```java
// V analyzátoru CameraX. Model a výstupní buffer připrav předem.
try {
    ImageProxy.PlaneProxy[] p = image.getPlanes();
    Zero.enhanceYuv(p[0].getBuffer(), p[1].getBuffer(), p[2].getBuffer(),
        p[0].getRowStride(), p[1].getRowStride(), p[1].getPixelStride(),
        image.getWidth(), image.getHeight(), Zero.Color.BT601_LIMITED,
        rgba, image.getWidth()*4, 128);
} finally {
    image.close();
}
```

Dostupné matice jsou BT601_LIMITED, BT601_FULL a BT709_LIMITED. Převod zapisuje přímo do pracovního pole modelu a pro každý blok 2 × 2 používá jednu dvojici chrominančních vzorků. Kamera zůstává v odpovědnosti volající aplikace. Pro test s referenčním převodem nastav ZERO_TFLITE na cestu k ověřenému souboru FP32 a spusť python tests/sid_native.py. Test používá syntetické roviny, liché rozměry, neúplný poslední řádek výplně a různá pořadí U a V.
