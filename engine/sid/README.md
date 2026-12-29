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

Použij zapisovatelný přímý ByteBuffer ve formátu RGBA8888 od aktuální pozice, nejvýše 640 × 640 px, delší strana sítě 16 až 512 px. Funkce mění RGB přímo v bufferu a zachovává alfu i výplň řádků. Vstup YUV nejdřív převeď. Sdílený pracovní prostor je chráněný synchronizací metod. Jde o výpočet na CPU se čtyřprvkovými vektory, bez přístupu k NPU. Webová kamera JNI nenačítá.

### Měření na telefonu

Na počítači s již připojeným telefonem přes bezdrátové ADB spusť při odpojeném napájení `python scripts/android_power.py pokus.json --seconds 900`. Porovnej stejně dlouhé běhy se stejnou scénou a jasem. Skript ukládá jen vybraná pole baterie. Teplota je teplota baterie. Odhad spotřeby celého telefonu vychází z rozdílů čítače náboje a napětí. Při nabíjení, chybějících údajích nebo nerozlišitelném úbytku zůstane prázdný.
