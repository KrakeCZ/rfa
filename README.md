# AiChat · Noční režim

**[Otevřít interaktivní ukázku](https://krakecz.github.io/rfa/)** · [Návod pro Android](docs/ANDROID.md) · [Mapa 19 souborů](docs/SOUBORY.md) · [Integrace](docs/INTEGRACE.md) · [6 promptů pro AI](docs/PROMPTY.md)

Prohlédni si, jak se na stejné kresbě liší **Zero-DCE 512**, **MIRNet** a barevný filtr Fast Retinex. Pro čtení kódu i vyzkoušení ukázky stačí prohlížeč. Vlastní snímky zpracovává zařízení. Stránka nenahrává fotografie na server.

| Původní kresba | Zero-DCE 512 | MIRNet DR |
| --- | --- | --- |
| ![Oranžové víčko na tmavomodré podložce](assets/pred.png) | ![Stejný výřez po zesvětlení sítí Zero-DCE](assets/po.png) | ![Stejná kresba po zpracování MIRNetem](assets/mirnet.png) |

Testovací [kresba víčka](assets/target.svg) ukazuje změnu barev a kontrastu. Jasnější skvrna sama nepotvrzuje vlastní svit předmětu. Z obrazu nelze určit radioaktivitu ani dávku. K pokusu stačí obyčejné oranžové víčko, bílý papír a dvě různá osvětlení.

## Kde začít

| Co chceš udělat | Co otevřít |
| --- | --- |
| Porovnat vlastní fotku | [Ukázka v prohlížeči](https://krakecz.github.io/rfa/#ukazka) |
| Najít přepínač v AiChatu nebo importovat model | [ObjectDetector Studio a AI Result Hub](docs/ANDROID.md) |
| Porozumět třídám a najít řádky v Kotlinu | [Průvodce zdrojovým kódem](docs/SOUBORY.md) |
| Přidat náhled do vlastní aplikace | [Postup a malý příklad v Kotlinu](docs/INTEGRACE.md) |
| Zapojit AI do úprav nebo ladění | [Šest připravených zadání](docs/PROMPTY.md) |
| Opakovat kontrolu proti LiteRT | [Webový výpočet a ověření](docs/WEB.md) |

## Co je v repozitáři

- [repo/](repo/) obsahuje výběr 19 původních souborů včetně [licence](repo/LICENSE) z [KrakeCZ/aichat, c5db47f](https://github.com/KrakeCZ/aichat/commit/c5db47f1d36b7a4e8d805f8518fb4c17743ed5e4). Je to výukový výběr. Sestavení celé aplikace vyžaduje [úplný projekt](https://github.com/KrakeCZ/aichat/tree/c5db47f1d36b7a4e8d805f8518fb4c17743ed5e4/examples/llama.android) s Git LFS. Shodu souborů ověříš podle [GIT_BLOBS.txt](GIT_BLOBS.txt).
- [docs/](docs/) obsahuje návody v češtině. Web stejnou mapu kódu a prompty načítá při sestavení.
- [engine/zero.c](engine/zero.c) a [webový worker](assets/zero-worker.js) přidávají lokální ukázku konkrétního exportu Zero-DCE. Jde o výpočet pro web napsaný zvlášť. Android používá LiteRT.
- [GitHub Actions](https://github.com/KrakeCZ/rfa/actions) ověřují zdrojové soubory a sestavují statický web. V repozitáři nejsou APK, váhy modelů ani soukromá videa.

## Modely

**Zero-DCE 512** [od mlboydaisuke](https://huggingface.co/mlboydaisuke/zero-dce-litert) je jediný export, který web umí spustit. Ukázka se zobrazí bez stahování vah. Až po volbě výpočtu se prohlížeč spojí s Hugging Face pro ověřený model o velikosti 336 kB. Můžeš také vybrat soubor přímo v telefonu.

**[MIRNet na testovací kresbě](https://krakecz.github.io/rfa/#mirnet)** jsme předpočítali v LiteRT na CPU. [Reprodukovatelný test](tests/mirnet.py) obsahuje kontrolní součty modelu. MIRNet má [vlastní vydání pro TFLite](https://github.com/sayakpaul/MIRNet-TFLite-TRT/releases/tag/v0.1.0). Pro jeho vyzkoušení v Androidu postupuj podle [návodu](docs/ANDROID.md). Kompatibilitu na konkrétním telefonu ověř samostatně. Vahám a dalším knihovnám příslušejí vlastní licenční podmínky.
