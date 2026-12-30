# Obrazové modely ve Vision Lab V1

V [laboratoři](https://krakecz.github.io/rfa/#foto) nebo [kameře](https://krakecz.github.io/rfa/kamera/?mode=custom) otevři **Vlastní model → Modely od autorů a převodníků**. Vyber profil, stáhni soubor a přes **Vybrat model** ho otevři. Začni kresbou bez kamery a výchozím RGB v rozsahu 0 až 1. Kamera a laboratoř mají vlastní nastavení pro každý otisk. Model lze v místní knihovně uložit jen jednou a načíst v obou režimech. Před odpojením ulož také web a výpočetní knihovny.

## Ověřené vstupy

| Rodina a původ | Soubor nebo varianta | Výchozí rozměr výpočtu |
|---|---|---|
| [MobileIE](https://github.com/AVC2-UESTC/MobileIE) | lolv1.tflite | 600 × 400 |
| [CPGA-Net](https://github.com/Shyandram/CPGA-Net-Pytorch) · [převod LiteRT](https://huggingface.co/litert-community/CPGA-Net-LowLight-LiteRT) | cpga_fp16.tflite | 256 × 256 |
| [SCI](https://github.com/vis-opt-group/SCI) | easy, medium, difficult z CVPR/weights | 256 × 256 |
| [Multinex-Nano](https://github.com/IIT-Bombay-MDM/multinex_for_low_light) | LOL-v1, LOL-v2 real, LOL-v2 synthetic | 256 × 256 |
| [Multinex](https://github.com/IIT-Bombay-MDM/multinex_for_low_light) | tři stejnojmenné varianty hlavní sítě | 192 × 192 |
| [MobileIE-6Ch](https://github.com/w-xb/MobileIE-6Ch) | result/model_best.pt | 192 × 192 |
| [Zero-DCE++](https://github.com/Li-Chongyi/Zero-DCE_extension) | Epoch99.pth z verze ++, měřítko 12 | 384 × 384 |
| [HVI-CIDNet](https://github.com/Fediory/HVI-CIDNet) · [převod ONNX](https://github.com/Choise-ieee/HVI-CIDNet-cpp-onnx) | Generalization, alpha_s, alpha_i i gamma mají hodnotu 1 | 192 × 192 |
| [Retinexformer](https://github.com/caiyuanhao1998/Retinexformer) · [váhy autora](https://huggingface.co/CaiYuanhao/Retinexformer) | LOL_v1.pth | 128 × 128 |

Výběr souboru je místní. Stažení kontaktuje příslušného hostitele. Ověř podmínky autorů a převodníků pro zamýšlené použití. Pro shodu souborů slouží [seznam URL a SHA-256](../assets/rt/profiles.js). Nezaměňuj původní Zero-DCE a Zero-DCE++, oba soubory se jmenují Epoch99.pth.

Vlastní TFLite nadále přijímá jeden obrazový vstup a výstup do 1024 px na stranu. Pro PT, PTH a ONNX jsou podporovány výhradně uvedené soubory. Prohlížeč kontroluje otisk i uvnitř výpočetního vlákna. U dvanácti checkpointů čte jen číselné rozsahy z ověřených pozic. Doplní je do předem připravené struktury ONNX, znovu ověří celý výsledný graf a až poté ho spustí. Neprovádí Python ani načítání pickle. Šablony mají všechny pozice parametrů vynulované. Váhy si uživatel obstarává samostatně. HVI na CPU používá přímo ověřený ONNX se čtyřmi vstupy. Pro akceleraci přebírá z ověřeného souboru celou část s parametry a kontroluje také otisk upraveného grafu. Astro ONNX a Real-ESRGAN si ponechávají samostatné předvolby.

## Rozlišení vstupu

Po otevření souboru v režimu **Vlastní model** zvol **Rozlišení vstupu modelu**. Vyšší hodnota zvyšuje nároky na paměť. Přechod z 192 na 384 px znamená čtyřnásobek pixelů. Nejdřív porovnej kresbu. Při chybě vrať položku označenou „výchozí“. Kamera a laboratoř si ukládají rozměr zvlášť podle SHA-256. Po změně rozměru zopakuj měření výkonu.

| Profil | Rozměry vstupu v px (u čtverce délka strany) |
|---|---|
| MobileIE · LOL-v1 | 192 × 128, 240 × 160, 288 × 192, 384 × 256, 480 × 320, 600 × 400 |
| CPGA-Net | 128, 160, 192, 224, 256 |
| MobileIE-6Ch, SCI, Multinex a Multinex-Nano | 128, 160, 192, 224, 256, 320, 384, 448, 512 |
| Retinexformer · LOL-v1 | 128, 160, 192 |
| HVI-CIDNet · Generalization | 128, 160, 192, 224, 256 |
| Zero-DCE++ | 144, 192, 240, 288, 336, 384, 432, 480 |

Zero-DCE++ zmenšuje vstup faktorem 12. Pro ostatní rozměry ani jiné převody stejné rodiny podporu nepředpokládáme. Vlastní TFLite mimo katalog zůstávají na původních rozměrech. MIRNet DR má samostatnou předvolbu.

MobileIE a CPGA-Net používají pracovní kopii TFLite po kontrole SHA-256. MobileIE zachovává poměr 3∶2 i okraje. CPGA-Net upravuje také konstanty pro výřezy, změnu tvaru, globální maximum a průměry. Menší vstup může omezit detaily. Pro srovnání použij původních 600 × 400 nebo 256 × 256.

HVI používá dynamické rozměry už v grafu. Retinexformer vyžaduje také kontrolu a přepočet 51 konstant pro rozměry a plochy uvnitř sítě. U statických grafů s podporou změny rozlišení pracovní kopie ONNX dostane po kontrole otisku grafu a přesné koncové struktury nové H a W na vstupu i výstupu. Pracovní vlákno kontroluje nabídku velikostí i skutečný tvar výsledku. Původní soubor a knihovna se nemění. Kontrolu všech šablon bez vah spustí `node tests/camera.mjs`. Po sestavení lze spustit `python tests/input_sizes.py cesta/k/model_best.pt` a připojit další soubory z tabulky jako argumenty. Test spouští dostupné varianty na CPU v Chromiu. Pro oba katalogové modely LiteRT a MobileIE-6Ch navíc ověří virtuální kameru a samostatnou volbu laboratoře.

Číselnou shodu při stejném rozlišení na syntetickém obrazu ověří `python tests/lite_sizes.py mobile.tflite cpga.tflite` s oběma katalogovými soubory a balíčky ai-edge-litert, tflite a numpy.

## Volba režimu

- Pro pohyb na telefonu zkus nejprve SCI, MobileIE a Multinex-Nano. Porovnej stáří výsledku a rychlost na téže scéně. WebNN může delegovat část výpočtu na CPU. Neověřená akcelerace nevyhrává měření.
- Retinexformer, HVI a větší Multinex nejprve vyzkoušej na fotografii. Dlaždice zachovají velikost snímku. U sítí s globálními statistikami může vzniknout odlišný jas sousedních oblastí.
- U videa lze před výpočtem zapnout časové odšumování, stabilizaci s ořezem nebo obojí. Používají čas média a stejný pohybový filtr jako kamera. Při ztrátě sledování se historie nepřimíchá.
- RAW a DNG mají volitelné měkké omezení jasů v lineárních datech před převodem na 8bitové RGB. Platí také pro dávky. HDR zachovává vlastní převod.
- U předem zarovnaných 2D FITS můžeš od tří expozic do 4 Mpx vynechat nejnižší a nejvyšší hodnotu každého pixelu. S méně než třemi platnými vzorky se používá běžný průměr. Náhled při načítání ukazuje průběžný průměr. Výsledný FITS obsahuje ořezaný průměr a značku COMBINE. Původní režim do 8 Mpx zůstává výchozí. Krátké jevy se mohou ztratit, proto uchovej originály.

## Výzkumné modely

[Adaptéry ve Studiu](STUDIO.md) podporují původní váhy Sony SID, FastLLVE (Indoor, Outdoor, SMID) a experimentálně BRVE LLRVD. FastLLVE a BRVE umožňují vybrat prostřední snímek nebo souvislé video s posuvným oknem. 2-Shots in the Dark podporuje původní SID/ELD a LRID na jednom DNG. Pro GLOW-FM-S vyber společně CKPT a TAESD3. Oba režimy jsou experimentální. Vlastní koncové grafy s JSON zůstávají podporované. Generativní zpracování může vytvářet nové detaily.

## Reprodukce pro vývojáře

Běžné sestavení přes scripts/build.py pracuje bez vah a bez PyTorche. Pro nezávislé ověření lze do složky mimo Git připravit soubory s názvy a otisky dle slovníku files v [generátoru](../scripts/adapters.py). Zdrojové soubory stáhni ze stejných revizí jako příslušné váhy. Všechny vstupy se ověřují SHA-256.

- HVI-CIDNet Generalization z katalogu ulož jako `hvi.onnx`. Referencí pro porovnání je původní ONNX.
- Multinex používá soubory basicsr/models/archs/Multinex_arch.py a MultinexNano_arch.py s lomítky nahrazenými podtržítky. Konfigurace Options/Multinex_LOL-v1.yaml a Options/MultinexNano_LOLv1.yaml ulož bez cesty s příponou .yml.
- Z MobileIE-6Ch ulož model/lle_6channel.py jako model_lle_6channel.py a model/utils_IWO.py jako utils.py.
- SCI používá CVPR/model.py jako CVPR_model.py. Zero-DCE++ používá Zero-DCE++/model.py jako Zero-DCE++_model.py.
- Retinexformer používá [RetinexFormer_arch.py](https://github.com/caiyuanhao1998/Retinexformer/blob/3b985f9be3e5c0204fd83f559e4aea7b643237c1/basicsr/models/archs/RetinexFormer_arch.py) jako ret.py.

Použité prostředí zahrnuje Python 3.12, torch 2.16.0 CPU, onnx 1.24.0, onnxruntime 1.32.0, NumPy, einops, Pillow a PyYAML. Spusť v izolovaném prostředí po kontrole zdrojů.

```sh
python scripts/adapters.py /path/to/inputs
cmp /path/to/inputs/recipes.js assets/rt/recipes.js
node tests/families.mjs /path/to/inputs/*.pt /path/to/inputs/*.pth /path/to/inputs/hvi.onnx
python tests/webgpu.py --family /path/to/inputs/CVPR_weights_medium.pt --swiftshader
```

Od v1.1.1 probíhá převod konstant na float32 už při přípravě grafu. Tím u SCI, Multinexu, HVI a Retinexformeru odpadá požadavek na převod z float64 v prohlížeči. Po aktualizaci zopakuj měření pro používaný model. Ruční nastavení zůstávají zachována.

Poslední příkaz vyžaduje sestavený web, Playwright a Chromium. Porovnává RGB z CPU a WebGPU pro stejnou kresbu. Při přechodu na CPU v testu WebGPU skončí chybou. S volbou `--swiftshader` jde o softwarovou kontrolu správnosti. Pro měření na skutečném GPU ji vynech.

Generátor ověřuje každou rekonstrukci proti plnému binárnímu grafu a porovnává CPU výstup s PyTorchem na černém, tmavém a náhodném vstupu s absolutní tolerancí 1/255. Změna verze exportéru může změnit serializaci. Pro vydání znovu ověř všechny profily i na skutečném zařízení.
