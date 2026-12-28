# MIRNet DR ve webové kameře

## Co měříme

Používáme [konverzi od Sayaka Paula](https://github.com/sayakpaul/MIRNet-TFLite-TRT) původního [víceúrovňového MIRNetu](https://arxiv.org/abs/2003.06792). Z archivu fixed_shape.zip čteme mirnet_dr.tflite. Původní graf má vstup 400 × 400. Menší čtverce jsou experimentální změny rozměrů v paměti. Model dostává obdélníkový snímek doplněný na čtverec. Při témže vstupu sítě větší náhled nepřidá modelu detail.

S Pythonem a balíčky tflite 2.18.0, numpy a flatbuffers spusť `python scripts/mir_cost.py cesta/k/mirnet_dr.tflite`. Skript ověří otisk a sečte 506 hustých konvolucí. Jedna MAC je násobení s přičtením. Jde o výpočet podle tvarů tenzorů bez dalších operací, přenosů a optimalizací ovladače. Z počtu MAC samotného nelze určit FPS.

| Strana v px | GMAC na snímek | TMAC/s pro 30 úprav/s | Test CPU v ms |
|---:|---:|---:|---:|
|32|6,12|0,184|135,0|
|48|13,77|0,413|284,7|
|64|24,48|0,734|501,6|
|96|55,07|1,652|1 182,6|
|128|97,90|2,937|2 174,8|
|400|956,07|28,682|neměřeno|

Poslední sloupec je orientační první série v Chromiu 158 na sdíleném linuxovém prostředí, LiteRT CPU, medián pěti výpočtů po zahřátí na kresbě. Časy kolísají se zatížením. Test nepoužívá senzor. Rozpočet 30 úprav/s je 33,33 ms na celý snímek při jednom rozpracovaném požadavku. I samotných 33 ms ve workeru ponechá velmi malou rezervu.

## Jak rozhodnout na konkrétním zařízení

1. V kameře vyber MIRNet a na stejném zařízení postupně zkus 32, 48, 64 a 96 px. Pro každý rozměr zvol ručně WebGPU, CPU a případně WebNN. Zkus dvě série v opačném pořadí při stejné teplotě a stejných filtrech.
2. V části **Porovnat výkon bez kamery** spusť měření a ulož JSON. Sleduj skutečnou cestu výpočtu, první průchod, medián, P95 a jednotlivé vzorky. Od 1.4.1 obsahuje pole mirTimings pět dvojic. runtimeMs zahrnuje vytvoření tenzoru, spuštění modelu a přečtení výstupu včetně případného čekání na GPU. otherMs měří zbytek téhož průchodu ve workeru. Mediány obou částí se počítají samostatně. Zachycení kamery, zprávy mezi vlákny a vykreslení do nich nepatří.
3. Na živé scéně porovnej počet dokončených úprav, stáří výsledku, vynechané snímky a detaily v pohybu. Počítej s případným omezením FPS zdroje, zejména při delší expozici. Plynulý přímý obraz neznamená stejně rychlé úpravy.
4. Pokud převažuje runtimeMs, zkoušej menší graf a různé backendy. [LiteRT.js](https://developers.google.com/edge/litert/web) může část výpočtu přenechat CPU. [Synchronizace mezi CPU a GPU](https://developers.google.com/edge/litert/performance/gpu) může být nákladná. Nastavení vláken ONNX na tento model TFLite nepůsobí.

## Další experimenty

- Změřit samostatně přenosy a čekání na GPU. Porovnat FP16 s původním výstupem na šumu, přepalech a obličejových detailech před případnou změnou výchozích voleb.
- Ověřit obdélníkový export bez výplně. Pro obraz 9:16 by se plocha ideálně zmenšila o 44 %. Všechny větve musí mít slučitelné rozměry a je nutné porovnat kvalitu u hran i změnu barev po odstranění výplně.
- Pokud chybí řád výkonu, porovnat menší existující model při shodném záběru. Případný režim s častým přímým obrazem a méně častou korekcí musí ukazovat obě frekvence a rušit korekci při změně scény.
