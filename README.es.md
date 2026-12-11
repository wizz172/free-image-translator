# Free Image Translator — Traductor de imágenes gratuito

[English](README.md) · [Guía de instalación](docs/INSTALL.es.md) · [Installation guide](docs/INSTALL.en.md)

**Traduce imágenes entre diferentes idiomas directamente en tu navegador de escritorio.** Lee mangas, cómics, webtoons y otras imágenes en tu idioma preferido. Esta rama de prueba **2.8 beta** usa inteligencia artificial local mediante Ollama y ofrece Gemini como alternativa en línea.

[![Apóyame en Ko-fi](https://img.shields.io/badge/Ap%C3%B3yame%20en-Ko--fi-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/wizz172)

## Funciones

- 24 idiomas de origen y destino, con detección automática del idioma de origen.
- Traducción de imágenes completas, incluidas imágenes largas por secciones; desplazamiento automático cuando falla el acceso directo.
- Selección manual de regiones visibles y traducción mediante clic derecho.
- Texto superpuesto, alternancia con el original, panel de lectura y colocación manual de textos sin posición fiable.
- Ollama: reconocimiento de texto, traducción con contexto de las últimas secciones de la misma imagen y revisión de calidad opcional.
- En manga y manhua con origen japonés o chino, detección local de columnas verticales y recortes numerados para mantener unido el texto de cada zona durante el reconocimiento y la traducción. Si la detección o los identificadores fallan, se utiliza el reconocimiento visual habitual.
- Limpieza de traducciones al cambiar la URL o la imagen detectada; descarte de resultados antiguos.
- Modo local sin claves ni créditos de API. Gemini es opcional y depende de la cuota y facturación de Google.

## Inicio rápido (Windows)

1. Descarga o clona el repositorio y, si corresponde, descomprime el ZIP en una carpeta permanente.
2. Instala [Ollama](https://ollama.com/download/windows) y ejecuta `ollama pull qwen3-vl:4b-instruct` en PowerShell.
3. Abre `brave://extensions/`, `chrome://extensions/` o `edge://extensions/`. Activa el modo de desarrollador, pulsa **Cargar descomprimida** y elige la carpeta `extension` que contiene `manifest.json`.
4. Abre la extensión, selecciona Ollama y los idiomas, guarda y prueba la conexión. Si aparece HTTP 403, pulsa **Configurar Ollama en Windows** y sigue los pasos del generador. [Guía de instalación](docs/INSTALL.es.md).
5. En la página de lectura, pulsa **Traducir imagen completa**. Mantén la pestaña activa durante la captura por secciones.

Puedes elegir español o inglés en **Idioma de la interfaz**. **Formato de la obra** y **Sentido de lectura** se aplican al original, con independencia del idioma de destino. No requiere una clave de OpenAI.

## Compatibilidad y límites

Diseñado para navegadores de escritorio Chromium 116+ que implementen las API necesarias. El responsable del proyecto confirmó el funcionamiento de la versión 2.7 en Brave/Windows 11 con Qwen3-VL 4B y una NVIDIA RTX 5060 Laptop. No se han probado exhaustivamente otros navegadores, sistemas, GPU ni pares de idiomas. La traducción y las posiciones son aproximadas. Las imágenes largas, los visores con desplazamiento interno y el contenido dinámico pueden requerir ajustes. El modo de imagen completa traduce una imagen, no todas las del capítulo.

## Privacidad

El globo turquesa indica modo estándar. El globo violeta con gafas indica modo privado. Al pasar el puntero sobre el icono de la barra, aparece el nombre del modo.

**Modo privado** está activado de forma predeterminada. Procesa las capturas con Ollama local y descarta el texto y los trabajos privados al navegar. Para usar Gemini, desactiva el modo privado y selecciona el motor en línea. [Privacidad](docs/PRIVACY.md).

## Apoya el proyecto

La extensión es gratuita. Las donaciones son voluntarias y no desbloquean funciones. Si te resulta útil, puedes [apoyar a Wizz172 en Ko-fi](https://ko-fi.com/wizz172), reportar errores o compartir el proyecto.

## Créditos

Creado por **Wizz172 con la asistencia de ChatGPT (OpenAI)**. Wizz172 propuso el proyecto, lo probó en páginas reales y orientó las mejoras. ChatGPT colaboró en la programación, la depuración y la documentación. Es un proyecto independiente, no un producto oficial de OpenAI, Ollama ni Google.

## Próximos pasos

- Estudio de viabilidad y prototipo para Android (aún no disponible).
- Mejor reconocimiento de texto, posicionamiento, contexto y caché de traducciones.
- Más idiomas de interfaz, pruebas de compatibilidad y distribución simplificada.

Consulta [los cambios](CHANGELOG.md) y [la licencia](LICENSE). Utiliza el programa únicamente con contenido al que tengas derecho de acceso y procesamiento.
