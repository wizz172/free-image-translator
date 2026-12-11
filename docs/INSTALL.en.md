# Installation and user guide — 2.8 beta

[Español](INSTALL.es.md) · [Home](../README.md)

## 1. Requirements

- Desktop Brave, Chrome or Edge based on Chromium 116+ with the required extension APIs. The maintainer tested Brave on Windows 11.
- Ollama and a locally installed vision model. Recommended: Qwen3-VL 4B Instruct (approximately 3.3 GB download). Runtime memory requirements are higher and depend on context and image size. A compatible GPU accelerates inference; no specific RTX card is required.
- Internet access to download the software and model. Local Ollama translation can run offline afterwards.

## 2. Install Ollama and the model

Download [Ollama for Windows](https://ollama.com/download/windows), install and start it. In PowerShell run:

```powershell
ollama pull qwen3-vl:4b-instruct
ollama list
ollama run qwen3-vl:4b-instruct
```

At the `>>>` prompt, type `Translate into Spanish: こんにちは`. A reply such as “Hola” confirms text inference. Type `/bye` to return to PowerShell and run `ollama ps`. The `PROCESSOR` column shows CPU/GPU model placement. NVIDIA users can run `nvidia-smi` to check GPU usage. A text-only test does not prove image translation works yet.

## 3. Install the browser extension

1. On GitHub, choose **Code > Download ZIP** (or download a release ZIP if available). Extract the files to a permanent directory.
2. Open `brave://extensions/`, `chrome://extensions/` or `edge://extensions/`.
3. Enable **Developer mode** and choose **Load unpacked**.
4. Select the repository's `extension` directory (or the release directory containing `manifest.json`). Do not select the ZIP itself or the wrong parent folder.
5. Pin the extension using the browser's extensions menu. Do not move or delete the installed directory.

Select **English** under **Idioma de la interfaz** to use the labels below.

## 4. Configure Ollama

Open Free Image Translator, select **Ollama (local, no key)** and click **Test connection**. If it connects and finds the model, continue with language selection. If you see HTTP 403, use the generator included in the ZIP to grant access on Windows.

1. In the extension, click **Set up Ollama on Windows**. The generator detects this browser’s extension address and prepares the commands.
2. Click **Copy command**. Open **PowerShell** from Start and paste with **Ctrl+V** or a right-click. Press **Enter** once. The command pastes as a single line even if it wraps on screen. Wait for **Permission saved. Restart Ollama.** The command checks the saved permission and preserves previously allowed origins.
3. Next to the Windows clock, right-click the Ollama icon and choose **Quit**. Open **Ollama** again from Start.
4. Open **Settings** and click **Test connection**. Then choose your languages, use **Detect installed models**, select your model and click **Save settings**.

You can also double-click `extension/configurar-ollama.html` in the extracted folder. In that case, copy the Free Image Translator ID from `brave://extensions/` with Developer mode enabled and paste it into the generator. In Chrome or Edge, the list is at `chrome://extensions/` or `edge://extensions/`. If clipboard access is blocked, the generator selects the command so you can press **Ctrl+C**.

If you normally run Ollama from a terminal instead of the tray app, stop the previous server and open a **new** PowerShell window from Start. Run `ollama serve` and leave it open while translating.

### Publication format and reading order

Choose **Settings → Interface language** to switch between Spanish and English. The language selection saves immediately. Select a format and direction, click **Save settings** and translate again. The artwork keeps its orientation.

| Format | Suggested reading order |
| --- | --- |
| Automatic | The model infers the layout from the original artwork. |
| Manga | Right to left within each tier, tiers from top to bottom. |
| Webcomic / webtoon | Down the strip, following dialogue cues within each panel. |
| Manhua | Infer the edition’s layout or choose left to right, right to left or vertical yourself. |

An explicit direction overrides the format default. Each engine estimates the panel and bubble sequence. **Read text** follows that sequence while overlays retain their original coordinates. Irregular layouts, spreads or panels split across captures may need review. With Ollama selected and private mode off, open **Ollama diagnostics** on a block to compare the scene description, source, first draft and reviewed translation.

### Compare local models

Start with `qwen3-vl:4b-instruct` (3.3 GB download). To compare quality, run `ollama pull qwen3-vl:8b-instruct` (6.2 GB) and select that name under **Local model**. `gemma3:4b` (3.4 GB) is another vision model. Runtime memory also depends on context and image size. **Detect installed models** lists local models. Run `ollama ps` during translation to check CPU/GPU placement.

Compare both Qwen sizes on the same three pages with identical reading direction and review settings. Check bubble order, who acts on whom, omissions and total time. Local inference has no per-request charge or subscription. It uses your machine’s electricity, time and memory.

[Qwen 4B](https://ollama.com/library/qwen3-vl:4b-instruct) · [Qwen 8B](https://ollama.com/library/qwen3-vl:8b-instruct) · [Gemma 3](https://ollama.com/library/gemma3:4b)

## 5. Translate images

| Spanish UI | English meaning / action |
| --- | --- |
| Idioma de origen | Source language; auto-detection is available. |
| Idioma de destino | Target language. |
| Traducir imagen completa | Translate the entire detected image. |
| Select area | Drag to select a visible region. |
| Translation mode | Fast tries a combined reading and translation, falling back to Balanced on validation failure. Agile keeps balloon verification and reuses the scene description for translation. It uses the image if the description is missing or validation fails. Balanced reads first and then translates. Maximum quality adds a review and is the default. Earlier installations with review disabled start in Balanced. |
| Original | Toggle original and translated overlays. |
| Leer texto | Reading panel; includes source transcription in Ollama mode. |
| Colocar / Reubicar | Manually place or reposition a translated block. A “to place” count on **Read text** indicates blocks with uncertain positions or insufficient space. |
| Clear translation | Remove translations from the current page. |
| × | Close the overlay. |

For detected vertical dialogue, the extension estimates the background under letter strokes using nearby colours. Use **Original** to compare. Open **Read text** to place uncertain lines manually.

Use **Traducir imagen completa** for tall manga pages and webtoons. When direct image access is unavailable, the extension scrolls and captures sections automatically. Keep the tab active; do not scroll or resize the window during capture. Esc cancels scrolling or manual region selection. Full-image capture is limited to 60 sections. Right-click an image and choose **Traducir imagen completa** to target it when supported.

One operation translates one image, not every image in a chapter. Some dynamic readers, internal scrolling containers, iframes and browser-internal pages may not support capture. Text crossing section boundaries may be duplicated or cut off. Positioning and translation accuracy are not guaranteed; use the reading panel or manual placement as needed. Version 2.7 also attempts to clear overlays on URL or detected image changes and ignores stale results.

**Private mode** is on by default. Navigating away cancels private work and clears results. You can also use **Clear translation**. [Privacy details](PRIVACY.md).

## 6. Optional Gemini backend

For online translation, turn off **Private mode**, create an API key at [Google AI Studio](https://aistudio.google.com/apikey), select Gemini and choose a vision model available to your project. Save settings and test the connection. Free-tier availability and limits can change; billing-enabled projects may incur charges. The key is stored for the browser session. Selected image content is sent to Google, so check the provider's data terms before using sensitive images. Ollama mode does not require this key.

## 7. Troubleshooting

| Problem | Action |
| --- | --- |
| Model not found | Run `ollama list` and select the exact name. |
| HTTP 403 / Failed to fetch | Check the server and authorize the extension origin as in section 4. |
| Connection succeeds but translation fails | Inspect server logs and try a smaller region. |
| Slow translation | Check `ollama ps`, try a small crop or disable extra review. |
| Inaccurate positions | Open Leer texto and use Colocar/Reubicar. |
| Old text remains after navigation | Use Clear translation and refresh. |
| Only visible area translated | Check whether the reader supports normal scrolling and keep the tab active. |

To view the Windows Ollama application server log:

```powershell
Get-Content "$env:LOCALAPPDATA\Ollama\server.log" -Tail 30
```

For manual `ollama serve`, inspect its own console instead. When reporting issues, include browser version, model, OS, reproduction steps and the error. Remove API keys, private paths and sensitive images first.

## 8. Update or uninstall

To update, replace the files in the same installed folder, reload the extension from the browser's extension page, then refresh reading tabs. Preserving the installed folder helps retain its ID and Ollama permissions. To uninstall, remove it from the browser, then delete the directory if no longer needed. Ollama and its models are managed separately.

## 9. Support and donations

Created by Wizz172 with assistance from ChatGPT (OpenAI). The extension is free; optional donations are welcome at [Ko-fi](https://ko-fi.com/wizz172).

References: [Ollama FAQ](https://docs.ollama.com/faq), [Chromium extension installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world), [Qwen3-VL model](https://ollama.com/library/qwen3-vl).


## Performance

Use **Translate** to select the languages, layout and mode. **Settings** contains the interface language, engine, models and connection test. After translating with Ollama, reopen the extension on the same page and select **Performance**.

The timer starts after capture. Stage times include retries and model loading. Fast mode combines reading and translation. Generation speed divides generated tokens by generation time. The GPU bar estimates the share of model memory in VRAM from the latest available sample. It does not measure GPU activity or identify a specific card. Missing measurements are unavailable, not zero.

## Beta 10 · Position by text

**Settings → Position by text · experimental** starts enabled. Choose local Ollama, Japanese or Chinese as source, Manga or Automatic layout, and Agile, Balanced or Maximum quality. Save settings and translate again. Turn the switch off and save to compare with Beta 09 placement. Fast keeps its combined reading path.

The extension groups dark vertical lettering locally and assigns a location to each numbered crop before Ollama reads it. A full-page pass supplies context and finds additional passages such as colored captions. **Performance → Text groups read** counts usable crop transcriptions against detected candidates. It does not measure OCR accuracy. Page reading may recover missed cells. Use **Read text** for unresolved positions.

Private mode detects the image anew on each translation. Changes to zoom, capture or recognition may affect results. No additional installation is required.
