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

Open the extension and select **Ollama (local, sin clave)** (local, no key), the source language and the target language. Choose **Detectar modelos instalados** (Detect installed models), select `qwen3-vl:4b-instruct`, click **Guardar configuración** (Save settings) and **Probar conexión** (Test connection). This checks model discovery, not image inference.

If translation returns HTTP 403, allow the exact origin displayed below `OLLAMA_ORIGINS` in the extension. Quit Ollama completely from the Windows system tray. Replace `YOUR_EXTENSION_ID` with the actual 32-letter ID:

```powershell
$origin = 'chrome-extension://YOUR_EXTENSION_ID'
setx OLLAMA_ORIGINS $origin
$env:OLLAMA_ORIGINS = $origin
ollama serve
```

Keep PowerShell open when using `ollama serve`. If the port is already in use, quit the existing Ollama instance rather than starting a second server. `setx` persists the setting for future processes and can overwrite a custom list; preserve any other necessary trusted origins in a comma-separated list. To use the tray application later, you may need to sign out of Windows and sign in again so it inherits the change. Do not allow all origins or expose port 11434 to the internet.

### Publication format and reading order

Choose **Interface language** to switch between Spanish and English. The language selection saves immediately. Select a format and direction, click **Save settings** and translate again. The artwork keeps its orientation.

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
| Seleccionar región visible | Drag to select a visible region. |
| Revisar traducción para mayor calidad | Optional extra quality review in Ollama, enabled by default. |
| Original | Toggle original and translated overlays. |
| Leer texto | Reading panel; includes source transcription in Ollama mode. |
| Colocar / Reubicar | Manually place or reposition a translated block. |
| Quitar traducciones de esta página | Remove translations from the current page. |
| × | Close the overlay. |

Use **Traducir imagen completa** for tall manga pages and webtoons. When direct image access is unavailable, the extension scrolls and captures sections automatically. Keep the tab active; do not scroll or resize the window during capture. Esc cancels scrolling or manual region selection. Full-image capture is limited to 60 sections. Right-click an image and choose **Traducir imagen completa** to target it when supported.

One operation translates one image, not every image in a chapter. Some dynamic readers, internal scrolling containers, iframes and browser-internal pages may not support capture. Text crossing section boundaries may be duplicated or cut off. Positioning and translation accuracy are not guaranteed; use the reading panel or manual placement as needed. Version 2.7 also attempts to clear overlays on URL or detected image changes and ignores stale results.

**Private mode** is on by default. Navigating away cancels private work and clears results. You can also use **Clear translations from this page**. [Privacy details](PRIVACY.md).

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
| Old text remains after navigation | Use Quitar traducciones de esta página and refresh. |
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
