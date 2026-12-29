# Vision Studio V1.0 · Android ARM64

Volitelná knihovna pro přípravu vstupu SID nad viditelnou, nekomprimovanou a již oříznutou rovinou RGGB RAW16. Tentýž C++ výpočet používá web přes WASM SIMD. Neobsahuje váhy ani rozhraní QNN. Webová stránka tuto knihovnu Androidu nenačítá.

Pro Android Studio přidej tento adresář pomocí CMake add_subdirectory do NDK projektu a zařaď Sid.java do zdrojů balíčku cz.krake.vision. Při minifikaci zachovej jméno třídy a nativní metody. Volání Sid.pack přijímá dva samostatné přímé buffery v nativním pořadí bajtů, rozměry, krok řádku v bajtech, černé úrovně v řádkovém pořadí, bílou úroveň a poměr expozic. Vstup musí mít dva bajty na pixel. Výstup potřebuje 4 × šířka × výška bajtů. Výpočet spusť mimo vlákno UI. Ověř skutečnou Bayerovu masku i posun výřezu. Zabalená data RAW10/12 vyžadují nejprve rozbalení.

Na Linuxu s JAVA_HOME, ANDROID_NDK_HOME, CMake a g++ spusť z kořene projektu python tests/sid_native.py. Test ověří JNI na hostiteli a sestaví Android arm64-v8a pro API 26. Pro přegenerování webového modulu použij python scripts/sid.py se ziglang 0.13.0.
