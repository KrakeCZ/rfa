# Jak funguje ukázka na webu

První dvojice snímků je předpočítaná. Kresba [target.svg](../assets/target.svg) je testovací obraz. Její verzi [pred.png](../assets/pred.png) ve velikosti 512 × 384 jsme vycentrovali do čtverce 512 × 512 s černým okolím, zpracovali sítí a uložili stejný výřez jako [po.png](../assets/po.png). Přetažením čáry porovnáváš jeden vstup s jeho výsledkem. Tlačítkem výpočtu můžeš pokus opakovat.

## Co se děje s vlastní fotkou

1. [app.js](../assets/app.js) otevře vybraný soubor pomocí místní adresy blob, zmenší nebo zvětší delší stranu na 512 a zachová poměr stran. Průhledné oblasti skládá na černou. Nevytváří trvalou kopii. Výstup je náhled s omezeným rozlišením.
2. **Fast Retinex** vypočte v JavaScriptu stejnou kombinaci kontrastu a sytosti jako matice ve [zdrojovém filtru](SOUBORY.md). Zaokrouhlení nebo správa barev v zařízení mohou způsobit odchylku.
3. **Zero-DCE** spustí [worker](../assets/zero-worker.js) až na vyžádání. Stáhne vlastní modul WebAssembly a uvedený [model](https://huggingface.co/mlboydaisuke/zero-dce-litert/resolve/main/zerodce_512.tflite) nebo přečte uživatelem vybraný soubor. Kontroluje přesnou velikost 336 156 bajtů a SHA-256 uvedené v [návodu](ANDROID.md). Při neshodě se výpočet zastaví. Pro ruční volbu je potřeba soubor FP32.
4. Výpočet pracuje v paměti v prohlížeči. Skript neposílá obrázek, jméno souboru ani výstup na server. Při běžném otevření webu vidí GitHub Pages obvyklé síťové údaje požadavku. Při stažení vah je uvidí i poskytovatel modelu. Lze použít místní soubor. Na stránce nejsou analytické skripty.
5. Ovládání **Zastavit** ukončí worker. Při selhání se výsledek nepřepne na jiný filtr. Pokud prohlížeč nepodporuje WebAssembly SIMD, funguje stále předpočítaná ukázka a barevná matice.

## Proč je v repozitáři C

[zero.c](../engine/zero.c) provádí sedm konvolucí, navazující propojení vrstev, aproximaci tanh a osm úprav každého barevného kanálu. Vstup dělí na 64 dlaždic po 64 × 64 px. Okolí široké 7 bodů pokryje sedm konvolucí 3 × 3. Na vnější hraně obrazu se u každé vrstvy doplňují nuly. Vstup se při výpočtu nepřepisuje. Váhy s absolutní hodnotou menší než 10⁻³⁰ se vynulují kvůli pomalé aritmetice s velmi malými čísly.

Rozložení vah v souboru je pevně dané pro ověřený export. Při změně exportu nestačí přepsat kontrolní součet. Je třeba ověřit graf, uložení všech parametrů, vstup, výstup a zopakovat porovnání. MIRNet vyžaduje vlastní implementaci nebo obecný interpret.

## Reprodukce testů

V kořeni repozitáře spusť s Pythonem 3.11 nebo vyšším a Node.js 22 nebo vyšším následující příkazy. První dva nevyžadují externí balíčky.

```sh
python3 scripts/build.py
node tests/zero.mjs assets/zero.wasm
python3 -m http.server 8080 --directory _site
```

Otevři http://localhost:8080/ . Otevření souboru dvojklikem může blokovat požadavky na zdrojáky nebo výpočet ve workeru.

Přiložený modul byl sestaven pomocí `zig cc` ze Zig 0.14.1. Pro překlad se systémovým Clangem a wasm-ld použij `sh scripts/wasm.sh /tmp/zero.wasm`. Alternativně nastav `CC` na cestu ke skriptu, který volá `zig cc "$@"`. Pro porovnání chování s LiteRT spusť v odděleném prostředí následující příkazy.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install ai-edge-litert==2.5.0 numpy
curl -fL 'https://huggingface.co/mlboydaisuke/zero-dce-litert/resolve/main/zerodce_512.tflite' -o /tmp/zerodce_512.tflite
python tests/litert.py /tmp/zerodce_512.tflite assets/zero.wasm
```

[Test](../tests/litert.py) kontroluje SHA-256, tvar, typ, konečná čísla a rozdíly všech 786 432 kanálových hodnot každého snímku. Porovnává zaokrouhlené hodnoty 0 až 255 na CPU. V lokální zkoušce s LiteRT 2.5.0 a dodaným modulem vyšly tyto výsledky.

| Číselný vstup 512 × 512 | Počet odlišných hodnot | Nejvyšší absolutní rozdíl |
| --- | ---: | ---: |
| Barevný přechod | 7 | 1 |
| Tmavá náhodná data | 8 | 1 |
| Náhodná data v plném rozsahu | 6 | 1 |

Tyto testy ověřují shodu dvou výpočtů za daných podmínek. Nevypovídají o kvalitě rekonstrukce slabého světla, Androidu na konkrétním telefonu ani o fyzikálním původu světla.

[Mapa kódu](SOUBORY.md) · [Zpět na úvod](../README.md)
