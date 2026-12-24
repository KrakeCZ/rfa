# První pokus v AiChatu

Pokud chceš rovnou spustit [kameru v mobilním prohlížeči](https://krakecz.github.io/rfa/kamera/), stačí [tento návod](KAMERA.md).

Přímo na [webu](https://krakecz.github.io/rfa/) můžeš porovnat obrázky bez instalace a oprávnění. Následující postup popisuje Android podle zdrojů AiChatu v [revizi c5db47f](https://github.com/KrakeCZ/aichat/commit/c5db47f1d36b7a4e8d805f8518fb4c17743ed5e4). Ovládání v jiných verzích se může lišit. Kombinaci APK a modelů jsme na telefonu nezkoušeli.

## 1. Otevři studio

Použij svou instalaci AiChatu nebo si prohlédni [vývojové vydání v0.0.01](https://github.com/KrakeCZ/aichat/releases/tag/v0.0.01) s balíčkem [app-debug.apk, přibližně 701 MB](https://github.com/KrakeCZ/aichat/releases/download/v0.0.01/app-debug.apk). Zdrojové nastavení počítá s Androidem 13 a vyšším, arm64-v8a nebo x86_64.

1. V **Nastavení** zkontroluj **Povolit Agent Mode** a **Povolit Vision Perception (Track B)**. Ulož změny.
2. V této verzi předává standardní větev RGB snímky přes službu přístupnosti AiChatu. Volba **Povolit Službu Přístupnosti** otevře nastavení Androidu. Služba umí ovládat telefon, povol ji jen důvěryhodné instalaci. Po testu ji můžeš vypnout. Pro samostatný filtr nad vlastní kamerou ji nepotřebuješ.
3. V boční nabídce otevři **ObjectDetector Studio**. Povol kameru pro živý náhled. Klepni na **❖** vpravo dole vedle **HIDE UI**. V nabídce **HUD Layers** sjeď pod **Sky & Astronomy** do **Night Mode (Low-Light Enhancers)**.

V kódu jsou volby [Agent Mode](https://github.com/KrakeCZ/aichat/blob/c5db47f1d36b7a4e8d805f8518fb4c17743ed5e4/examples/llama.android/app/src/main/res/layout/activity_settings.xml#L1470), [Vision Perception](https://github.com/KrakeCZ/aichat/blob/c5db47f1d36b7a4e8d805f8518fb4c17743ed5e4/examples/llama.android/app/src/main/res/layout/activity_settings.xml#L2329) a [uložení nastavení](https://github.com/KrakeCZ/aichat/blob/c5db47f1d36b7a4e8d805f8518fb4c17743ed5e4/examples/llama.android/app/src/main/java/com/example/llama/SettingsActivity.kt#L8277).

## 2. Vyzkoušej filtr bez modelu

Zapni **Enable Night Mode Engine** a zvol **Fast Retinex (CPU Math)**. Vypni **Academic Night Vision Engine (YUV)**, **Dynamic Auto-Contrast** a **Manual Input Normalization**. Vypnutím a zapnutím filtru porovnej stejný záběr.

AiChat zde používá barevnou matici. Pro hodnotu kanálu `C` mezi 0 a 255 vychází po úpravě kontrastu `1,5 × C − 23,75`, poté se sytost násobí 1,3. Šedá 10 se proto ořízne na černou. Tento filtr může skrýt nejslabší detaily.

## 3. Zvol jeden model

V nabídce nočního režimu přepni na **TFLite Edge (Zero-DCE/MobileIE)**. Přes **Importovat .tflite** vyber soubor a zkontroluj označení aktivní položky. AiChat kopíruje model do interní složky `night_models`. Import detektoru objektů v hlavních nastaveních má jiný účel.

### Zero-DCE 512

[Autoři Zero-DCE](https://github.com/Li-Chongyi/Zero-DCE#license) zveřejňují `Epoch99.pth` pro PyTorch a uvádějí nekomerční akademické využití. Tento formát podporuje [webová ukázka](WEB.md). Androidí modul AiChatu potřebuje soubor `.tflite`. Přejmenování souboru nestačí. Pokud nemáš oprávnění a kompatibilní export, začni filtrem Fast Retinex. Další možností je níže uvedený MIRNet pro TFLite.

Převod pro ruční import zveřejnil [mlboydaisuke na Hugging Face](https://huggingface.co/mlboydaisuke/zero-dce-litert). U ověřeného exportu [zerodce_512.tflite](https://huggingface.co/mlboydaisuke/zero-dce-litert/resolve/bebd79ce198baea5a9df22bc6c2ff5820dc6ab65/zerodce_512.tflite?download=true) je na obou stranách `float32 [1,512,512,3]`. Čísla znamenají jeden obrázek, výšku, šířku a kanály RGB. Hodnoty jsou v rozsahu 0 až 1. Tento export vrací hotový obraz. Některé jiné varianty vracejí koeficienty křivek, které vyžadují další výpočet.

Začni s automatickým nastavením. Pro opakovatelný test zvol **Manual Input Normalization** a nastav pro vstup i výstup **Scale 255** a **Offset 0**. Před výpočtem se kanál dělí 255, po výpočtu se násobí 255. Tyto hodnoty patří k tomuto konkrétnímu exportu.

SHA-256 uvedeného exportu je `5df29ea762d9a287c80d83365d55f32b6435738f04de1fef2e17510990ae63d1`. Repozitář soubor neobsahuje. Kontrolní součet potvrzuje shodu souboru, otázku oprávnění k jeho užití řeš s autory.

### MIRNet

[MIRNet pro TFLite, vydání v0.1.0](https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/tag/v0.1.0) · [příklad převodu a inference](https://github.com/sayakpaul/MIRNet-TFLite-TRT/blob/main/MIRNet_TFLite_Fixed_Shape.ipynb)

[Autoři MIRNetu](https://github.com/swz30/MIRNet#other-implementations) uvádějí mezi dalšími implementacemi převod Sayaka Paula. Autor převodu jej nabízí jako [fixed_shape.zip](https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/download/v0.1.0/fixed_shape.zip). V příkladu pracuje s `mirnet_dr.tflite`, 400 × 400 px a převodem přes 255. Do aplikace importuj samotný soubor `.tflite`. Ověř v logu jeho skutečné rozměry a typy. Web má [předpočítaný výsledek MIRNetu](https://krakecz.github.io/rfa/#mirnet) jen pro testovací kresbu. Z výsledného obrázku nelze určit, kterou síť jeho autor použil.

V archivu jsme ověřili položku `fixed_shape/mirnet_dr.tflite` o velikosti 37 236 000 bajtů. SHA-256 souboru je `bd9fc6274f55154a1f4d03fa01d166bfa0ce27c2cda46f0d9256e598dcb93b8b`. Vstup i výstup mají typ `float32` a tvar `[1,400,400,3]`. Pro tento soubor zkus při vypnutém YUV **Manual Input Normalization** a zvol na vstupu i výstupu **Scale 255** a **Offset 0**. Podle příkladu autora je třeba výstup po vynásobení oříznout na rozsah 0 až 255. Zkontroluj světlé i tmavé plochy. [Jak dopadla zkouška v LiteRT](WEB.md#mirnet)

## 4. Plovoucí okno AI Result Hub

Po nastavení filtru opusť studio. Dlouhým stiskem tlačítka agenta rozbal lištu a podrž ikonu oka. Zkontroluj **Master Perception** a **Camera Preview**. Pro kameru zvol **Live Camera**, pro přehrávané video **Screen Detection**. Tlačítko s ikonou okna přepíná **AI Result Hub**. Sdílej jen potřebný obsah a po pokusu sdílení ukonči.

V této revizi má náhled v okně šířku 250 pixelů. Snímek může být zpožděný, proto video pozastav a počkej na aktualizaci. Pro srovnání použij původní snímek bez překryvu. Opakované snímání displeje přidá další barevné a jasové změny.

## 5. Když se náhled nemění

- Zkontroluj, že je zapnuté vnímání, zvolený správný zdroj a vypnutá samostatná větev YUV.
- V Logcatu filtruj `NightMode`. Hledej `TFLite Night Model loaded` a následně `TFLite Inference time`. Uložení souboru potvrzuje jen kopírování.
- Při hlášce `Failed to auto-reload model` zkontroluj formát a cestu. Po opakovaném načtení stejného souboru může pomoci restart aplikace. Důvod rozebírá [integrační návod](INTEGRACE.md).
- Při zatížení může správce propustit původní snímek. Proveď pokus na statickém obrázku a sleduj čas zpracování.

[Mapa souborů](SOUBORY.md) · [Prompty pro AI](PROMPTY.md) · [Zpět na úvod](../README.md)
