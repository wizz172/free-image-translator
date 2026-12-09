# Privacy / Privacidad

## English

The extension captures selected content from the active tab after user action. Full-image mode may scroll and capture multiple sections. It uses `activeTab` and `scripting` for the page, `contextMenus` for image actions, `storage` for preferences and the Gemini session key, and `offscreen` for its translation worker. It requests host access to the local Ollama server and the Google Gemini API. It does not include analytics or an OpenAI API integration in version 2.7.0.

Local mode sends image data and recognized text to `http://127.0.0.1:11434`. Use only locally installed models. Do not expose Ollama publicly. Optional Gemini mode sends the selected content to Google and uses your API key; Google's terms govern remote processing and retention. Free-tier data may be used for product improvement depending on provider terms. The extension stores settings locally and the Gemini key in session storage; never share your key. Donations are optional external links in the documentation. GitHub and Ko-fi have their own privacy policies.

This describes the bundled extension code, not the behavior of external services, the browser, or installed models. Do not process sensitive or unauthorized content.

## Español

La extensión captura contenido seleccionado de la pestaña activa después de una acción del usuario. El modo de imagen completa puede desplazarse y capturar secciones. Utiliza `activeTab` y `scripting` para la página, `contextMenus` para las acciones sobre imágenes, `storage` para preferencias y la clave de sesión de Gemini, y `offscreen` para el motor de traducción. Solicita acceso al servidor local de Ollama y a la API de Gemini. La versión 2.7.0 no incluye analítica ni integración con la API de OpenAI.

El modo local envía imágenes y texto reconocido a `http://127.0.0.1:11434`. Usa únicamente modelos instalados localmente y no expongas Ollama a Internet. El modo Gemini opcional envía contenido seleccionado a Google y utiliza tu clave; las condiciones de Google rigen el procesamiento remoto y la retención. Según sus condiciones, los datos del nivel gratuito pueden utilizarse para mejorar productos. Las preferencias se guardan localmente y la clave de Gemini en el almacenamiento de sesión. No compartas claves. Las donaciones son enlaces externos voluntarios en la documentación. GitHub y Ko-fi tienen sus propias políticas.

Estas notas describen el código incluido, no el comportamiento de servicios externos, del navegador ni de los modelos instalados. No proceses contenido sensible o no autorizado.
