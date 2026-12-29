# Jak vyzkoušet kameru na telefonu a počítači

[Otevřít kameru](https://krakecz.github.io/rfa/kamera/) · [Otevřít vlastní TFLite](https://krakecz.github.io/rfa/kamera/?mode=custom) · [Návod a parametry](KAMERA.md) · [Výsledky v GitHub Actions](https://github.com/KrakeCZ/rfa/actions/workflows/pages.yml)

## Co bylo ověřeno

V [běhu z 24. prosince 2026](https://github.com/KrakeCZ/rfa/actions/runs/51611793029) prošlo všech pět úloh. Testy ověřily výpočet v LiteRT na CPU, virtuální proud videa, ovládání kamery se simulovanými rozsahy a export výsledků. Pro aktuální revizi otevři výše uvedený seznam běhů.

| Prostředí | Rozsah testu |
| --- | --- |
| Linux, Debian 13 | V Chromiu 141, Firefoxu 153 i WebKitu 26.5 prošlo načtení vlastního TFLite, zpracování kresby, virtuální video, místní Zero-DCE 512 FP32 v předvolbě, změny nastavení i export JSON. V Chromiu navíc MIRNet DR, původní Epoch99.pth, PNG a automatické ukončení. |
| Windows | Prošly [Chrome 159](https://github.com/KrakeCZ/rfa/actions/runs/51611793029/job/159525614256) a [Edge 159](https://github.com/KrakeCZ/rfa/actions/runs/51611793029/job/159525614830). |
| macOS | [WebKit 26.5](https://github.com/KrakeCZ/rfa/actions/runs/51611793029/job/159525614561) prošel v režimu počítače a v profilu iPhonu 15. |
| Android | V Chromiu na Linuxu prošel [emulovaný profil Pixel 7](https://playwright.dev/python/docs/emulation). Ovladače fotoaparátu a rychlost konkrétního telefonu vyžadují zkoušku na zařízení. |
| iOS | Ve WebKitu na Linuxu prošel emulovaný profil iPhone 15. Stejný profil prošel také na macOS. Oprávnění, výkon a ovládání fyzické kamery v Safari na iOS vyžadují zkoušku na iPhonu. |

Testy s virtuálním zdrojem ověřují zpracování obrazu a reakce rozhraní. ISO, čas, EV a zoom se v automatických testech simulují včetně ignorovaného a zamítnutého požadavku. Emulace mění rozměry stránky a dotykové ovládání. Nespouští skutečný mobilní operační systém. Označení WebKit znamená test prohlížečového jádra.

## Ověření vlastního zařízení

1. Otevři [Fast Retinex](https://krakecz.github.io/rfa/kamera/?mode=fast) přímo v prohlížeči přes HTTPS. Povol kameru. Ověř, že po několika snímcích svítí **Živě** a snímky se mění. Nepotřebuješ model ani instalaci aplikace.
2. Rozbal **Co umí tento prohlížeč?** a zkontroluj rozsahy. Při výběru jiného objektivu se mohou změnit. Vyzkoušej obě orientace telefonu a zkontroluj, že vlevo i vpravo je stejný okamžik.
3. Vyzkoušej zoom a dostupnou korekci EV. Zkontroluj, které změny kamera potvrdila. Pro předvídatelný test zkus nehybnou barevnou krabičku a papír při tlumeném osvětlení. Zvětšení výřezem pomůže prohlédnout detail, zesvětlení může také zvýraznit šum.
4. U [Zero-DCE](https://krakecz.github.io/rfa/kamera/?mode=zero) nastav pevně 64 px. Při porovnávání telefonů zachovej stejné světlo, stejný režim barev, náhled a model. Po alespoň 30 snímcích ulož JSON. Pro vlastní model začni vždy stejnou kresbou.
5. U [MIRNetu](https://krakecz.github.io/rfa/kamera/?mode=mir) porovnej 32, 48 a 64 px. Pro každý filtr můžeš zkusit CPU a potom WebGPU. Ověř `engine` v JSON. Pokud skončily oba testy na CPU, nevypovídají o rozdílu mezi CPU a GPU.
6. Zmrazení, vypnutí i přepnutí do jiné karty má ukončit stopu kamery. Při návratu ověř, že se kamera nezapnula sama.

Pokud výsledek sdílíš, uveď systém, prohlížeč, verzi a přední či zadní kameru. Export JSON si před sdílením prohlédni. Obsahuje nastavení a otisk modelu. Snímky ani samotný model nepotřebujeme.

## Porovnání bez vlivu kamery

Vypni živý náhled a rozbal [Porovnat výkon bez kamery](https://krakecz.github.io/rfa/kamera/#benchmark). Spusť **Změřit výkon na kresbě**. Nejdřív se načte model a připraví běhové prostředí. Pak přijde jeden úvodní výpočet a pět měřených opakování. Všech šest vstupů vychází ze stejných pixelů, takže se filtr nenanáší na již jednou upravený výsledek. Zkus nejprve Zero-DCE s pevnou delší stranou 64 px. U vlastních modelů začni jedním výpočtem, teprve potom spouštěj celou sérii.

Při srovnání zařízení sleduj hlavně medián v milisekundách. Výsledky skutečného náhledu ovlivňují i kamera, světlo, doba expozice a vykreslování. Počet snímků za sekundu proto měříme jen při živém náhledu. [Význam položek JSON](KAMERA.md#jak-srovnat-dva-telefony)

## Naměřený příklad

Jedno měření na Linuxu s virtuální kamerou v Chromiu 141, výchozí RGB, síla 100 %, automatický kontrast vypnutý a náhled 640 × 360. Čas představuje medián z posledních nejvýše 30 běhů ve workeru. Snímky za sekundu vycházejí z vykreslených výsledků. Ukázka popisuje konkrétní prostředí. Z těchto hodnot nelze předpovědět výkon telefonu.

| Zpracování | Vstup | Medián výpočtu | Snímků/s |
| --- | --- | ---: | ---: |
| Fast Retinex | 640 × 360 | 2,5 ms | 20,3 |
| Zero-DCE FP32, WASM SIMD | 64 × 36 | 27,2 ms | 18,5 |
| Zero-DCE FP32, WASM SIMD | 128 × 72 | 73,7 ms | 10,1 |
| MIRNet DR, LiteRT CPU | 32 × 32 | 120,3 ms | 7,2 |
| MIRNet DR, LiteRT CPU | 64 × 64 | 498,2 ms | 2,0 |

Zmenšení vstupu MIRNetu z 64 na 32 px zkrátilo medián výpočtu přibližně čtyřikrát. Menší obraz ztrácí detail. Přes WebGPU se podařilo spustit vlastní graf i MIRNet. Na softwarovém adaptéru SwiftShader trvaly první dva výpočty MIRNetu při 32 px zhruba tři sekundy každý. Z tohoto testu nelze usuzovat na výkon fyzického GPU. Proto zůstává výchozí volbou CPU.

## Co udělá model ve tmě

Dne 26. 12. 2026 jsme do Chromia 141 na Linuxu poslali z virtuální kamery černou plochu, samotný šum a čtyři šedé pruhy. Vstup měl 640 × 360 px při 20 snímcích/s, náhled delší stranu 360 px, RGB, sílu 100 % a vypnutý automatický kontrast. Níže je jeden běh na CPU. Každé číslo jasu je průměr z výřezu 32 × 32 px uprostřed pruhu, zaokrouhlený na stupnici 0–255.

| Nastavení | Černá | Šum | Čtyři pruhy zleva | Medián výpočtu |
| --- | ---: | ---: | --- | ---: |
| Vstup do porovnání | 0 | 3 | 4 / 8 / 16 / 32 | — |
| Zero-DCE 64 | 0 | 26 | 35 / 62 / 95 / 127 | 23 ms |
| MIRNet DR 32 | 27–31 | 81–84 | 87 / 115 / 152 / 210 | 137 ms |
| MIRNet DR 64 | 25–26 | 87–89 | 84 / 114 / 155 / 213 | 566 ms |

Zero-DCE využil váhy z `zerodce_512.tflite` FP32 a odhad křivek na 64 px. Celý graf na 512 px by měl jiný výpočetní nárok. Obě velikosti MIRNetu jsou experimentální. Všechna nastavení odlišila čtyři pruhy. MIRNet vytvořil viditelnou šedou i z černé a všechny úpravy zvýšily průměrný jas čistého šumu. Jasnější skvrna proto sama o sobě nepotvrzuje skutečný detail scény.

K zopakování použij níže uvedenou instalaci pro Chromium, sestav web a předej [testu](../tests/lowlight.py) dva [ověřené místní soubory](KAMERA.md). Výpis obsahuje pro každý výřez průměr a směrodatnou odchylku jasu. Výkon závisí na zatížení a zařízení. Test nezahrnuje fyzický snímač, kouř, videohovor ani měření výdrže baterie.

```sh
python tests/lowlight.py /cesta/zerodce_512.tflite /cesta/mirnet_dr.tflite
```

## Opakování automatického testu

[Postup v GitHub Actions](../.github/workflows/compatibility.yml) sestaví web, spustí místní server a v paměti vyrobí jednoduchý [graf TFLite](../tests/browser.py) s odmocninou nad pixely. Ověří, že se jas kresby skutečně změní. Potom zpracovává generovaný videoproud. V testu se nestahují žádné váhy.

Pro lokální zkoušku s Pythonem 3.12 spusť v kořeni repozitáře následující příkazy. Pro Firefox nebo WebKit změň poslední argument v obou příkazech Playwright a testu.

```sh
python -m pip install playwright==1.62.0 flatbuffers==25.12.19 tflite==2.18.0 numpy==2.3.5
python -m playwright install --with-deps chromium
python scripts/build.py
python tests/browser.py chromium
```

Proměnná prostředí `LOCAL_ZERO` může obsahovat absolutní cestu k [ověřenému souboru](KAMERA.md) mimo repozitář. V tom případě se přidá test předvolby Zero-DCE. Pro již nainstalovaný Chrome nebo Edge jsou argumenty `chrome` a `msedge`.

### Volitelný test WebGPU

[Porovnání výpočtů](../tests/webgpu.py) vyžaduje místní ověřený soubor Zero-DCE. Test na Chromium 141 s adaptérem SwiftShader na Linuxu porovnal každý kanál na čtyřech syntetických vstupech včetně změny orientace, lichých rozměrů a opětovné změny velikosti. Maximální odchylka na stupnici 0–255 byla 1 u Zero-DCE a 0 u Fast Retinexu. Pro test s dostupným systémovým adaptérem vynech poslední argument.

```sh
python tests/webgpu.py /cesta/zerodce_512.tflite --swiftshader
```

Při místním testu na virtuální kameře dokončily výpočet přes WebGPU všechny čtyři režimy. U fotografií prošly Zero-DCE, Fast Retinex, MIRNet i vlastní TFLite. Astro ONNX s modelem Denoise při tomto testu překročilo 90 sekund a výpočet dokončila záloha na CPU. Výkon telefonu ověř přímo v jeho prohlížeči podle [návodu](KAMERA.md#jak-ověřit-webgpu).

## Technické zdroje

- [Oprávnění kamery a HTTPS](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- [W3C Image Capture](https://www.w3.org/TR/image-capture/), [možnosti konkrétní stopy](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getCapabilities), [nastavení](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/applyConstraints) a [zpětné čtení](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getSettings)
- [Načasování video snímků](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback) a [LiteRT.js na webu](https://ai.google.dev/edge/litert/web)

### Obnova při spouštění kamery a testů

Pokud výpočetní vlákno do 12 sekund nepotvrdí start, aplikace ho jednou spustí znovu. Na samotné načtení modelu má vlákno až 90 sekund. Po chybě lze test zopakovat na CPU bez přístupu ke kameře. U živého režimu náhradní pokus použije CPU a náhled 360 px.

Na otevření kamery aplikace čeká až 30 sekund. Pokud oprávnění dorazí po ukončení pokusu, aplikace opožděný přenos zavře. Seznam objektivů může zdržet otevřenou kameru nejvýše o 1,5 sekundy na pokus. Po návratu ze skryté stránky spusť kameru ručně.

Porovnání FP16 lze zastavit stejným tlačítkem, které ho spouští. Po 30 sekundách se ovládání znovu uvolní i při nečinnosti GPU. Pokud selže testovací obrázek, lze ho načíst znovu nebo vybrat vlastní fotografii.
