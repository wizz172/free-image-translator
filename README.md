# Free Image Translator

[Español](README.es.md) · [Installation guide](docs/INSTALL.en.md) · [Guía de instalación](docs/INSTALL.es.md)

**Free, multilingual image translation in your desktop browser.** Read manga, comics, webtoons and other images in your preferred language. This **2.8 beta** branch uses local AI through Ollama, with an optional online Gemini backend.

[![Support on Ko-fi](https://img.shields.io/badge/Support%20on-Ko--fi-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/wizz172)

## Features

- 24 selectable source and target languages, plus automatic source-language detection.
- Full-image translation, including tall images split into sections; automatic scrolling when direct image access fails.
- Manual selection of a visible region and right-click image translation.
- On-image translations, original/translation toggle, reading panel and manual placement of uncertain text boxes.
- Ollama: OCR followed by translation, context from recent sections of the same image, and optional quality review.
- For Japanese or Chinese manga and manhua, local vertical-text detection and numbered crops keep each region together through recognition and translation. Ordinary visual recognition is used when detection or crop identifiers fail.
- Removes overlays when the URL or detected image changes, and discards stale translation results.
- Local mode requires no API key or paid API credits. Gemini is optional and subject to Google's quota and billing rules.

## Quick start (Windows)

1. Download or clone this repository, then extract it to a permanent folder if needed.
2. Install [Ollama](https://ollama.com/download/windows) and run `ollama pull qwen3-vl:4b-instruct` in PowerShell.
3. Open `brave://extensions/`, `chrome://extensions/`, or `edge://extensions/`. Enable Developer mode, choose **Load unpacked**, and select the `extension` folder containing `manifest.json`.
4. Open the extension, select Ollama and your languages, save settings and test the connection. If HTTP 403 occurs, click **Set up Ollama on Windows** and follow the generator’s steps. [Installation guide](docs/INSTALL.en.md).
5. On a page with an image, choose **Traducir imagen completa** (Translate full image). Keep the tab active while capturing sections.

Choose English or Spanish under **Interface language**. **Publication format** and **Reading direction** describe the original artwork independently of the translation language. No OpenAI API key is needed.

## Compatibility and limitations

Designed for desktop Chromium 116+ with the required extension APIs. The maintainer confirmed version 2.7 working on Brave/Windows 11 with Qwen3-VL 4B and an NVIDIA RTX 5060 Laptop GPU. Other browsers, operating systems, GPUs and language pairs have not been comprehensively tested. Translations and positions are approximate; long images, internal scrolling containers and dynamic readers may need manual adjustment. Full-image mode translates one image, not every image in a chapter. See the [guide](docs/INSTALL.en.md) for details.

## Privacy

The turquoise speech bubble indicates standard mode. The violet bubble with sunglasses indicates private mode. Hover over the toolbar icon to read the current mode.

**Private mode** is on by default. It processes captures using local Ollama and discards text and private jobs when you navigate away. To use Gemini, disable private mode and select the online engine. [Privacy details](docs/PRIVACY.md).

## Support the project

The extension is free. Donations are optional and do not unlock features. If you find it useful, you can [support Wizz172 on Ko-fi](https://ko-fi.com/wizz172), report a bug, or share the project.

## Credits

Created by **Wizz172 with the assistance of ChatGPT (OpenAI)**. Wizz172 proposed the original project, tested it on real websites and guided its improvements. ChatGPT assisted with implementation, debugging and documentation. This is an independent community project, not an official OpenAI, Ollama or Google product.

## Roadmap

- Android feasibility and prototype (not available yet).
- Better OCR and text positioning; improved translation context and caching.
- More interface languages, broader compatibility testing and easier distribution.

See [CHANGELOG.md](CHANGELOG.md) and [LICENSE](LICENSE). Use the software only on content you have permission to access and process.
