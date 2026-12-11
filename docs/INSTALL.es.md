# Guía de instalación y uso — 2.8 beta

[English](INSTALL.en.md) · [Inicio](../README.es.md)

## 1. Requisitos

- Brave, Chrome o Edge de escritorio basados en Chromium 116 o posterior, con las API de extensiones necesarias. La configuración probada por el autor es Brave en Windows 11.
- Ollama instalado y un modelo de visión local. Recomendado: Qwen3-VL 4B Instruct (descarga de aproximadamente 3,3 GB). La memoria necesaria al ejecutarlo es mayor y depende del contexto y la imagen. Una GPU compatible acelera el proceso; no se exige una RTX específica.
- Conexión a Internet para descargar el programa y el modelo. Después, Ollama puede traducir localmente sin Internet.

## 2. Instalar Ollama y el modelo

Descarga [Ollama para Windows](https://ollama.com/download/windows), instálalo y ábrelo. En PowerShell ejecuta:

```powershell
ollama pull qwen3-vl:4b-instruct
ollama list
ollama run qwen3-vl:4b-instruct
```

Cuando aparezca `>>>`, escribe `Traduce al español: こんにちは`. Si responde «Hola», la prueba de texto funciona. Escribe `/bye` para volver a PowerShell y ejecuta `ollama ps`. La columna `PROCESSOR` indica cómo se distribuye el modelo entre CPU y GPU. Si tienes NVIDIA, `nvidia-smi` muestra el uso de la tarjeta. Una prueba de texto no demuestra todavía que la traducción de imágenes funcione.

## 3. Instalar la extensión

1. En GitHub, selecciona **Code > Download ZIP** (o descarga el ZIP de una release si está disponible). Descomprime el archivo en una carpeta permanente.
2. Abre la página de extensiones: `brave://extensions/`, `chrome://extensions/` o `edge://extensions/`.
3. Activa **Modo de desarrollador** y pulsa **Cargar descomprimida**.
4. Selecciona `extension` dentro del repositorio (o la carpeta de la release que contiene `manifest.json`). No selecciones el ZIP ni la carpeta padre por error.
5. Fija la extensión a la barra mediante el icono de rompecabezas. No muevas ni borres la carpeta instalada.

## 4. Configurar Ollama

Abre Free Image Translator, selecciona **Ollama (local, sin clave)** y pulsa **Probar conexión**. Si se conecta y encuentra el modelo, continúa con la elección de idiomas. Si aparece HTTP 403, configura el permiso en Windows con el generador incluido en el ZIP.

1. En la extensión, pulsa **Configurar Ollama en Windows**. El generador muestra la dirección detectada en ese navegador y prepara los comandos.
2. Pulsa **Copiar comando**. Abre **PowerShell** desde Inicio y pega con **Ctrl+V** o con un clic derecho. Pulsa **Enter** una vez. Aunque el texto ocupe varios renglones en pantalla, se pega como una sola línea. Espera a ver **Permiso guardado. Reinicia Ollama.** El generador comprueba el permiso guardado y conserva los orígenes anteriores.
3. Junto al reloj de Windows, haz clic derecho en el icono de Ollama y elige **Salir (Quit)**. Vuelve a abrir **Ollama** desde Inicio.
4. En **Ajustes**, pulsa **Probar conexión**. Después elige los idiomas, usa **Detectar modelos instalados**, selecciona tu modelo y pulsa **Guardar configuración**.

También puedes abrir `extension/configurar-ollama.html` con doble clic en la carpeta descomprimida. En ese caso, copia el ID de Free Image Translator desde `brave://extensions/` con el modo de desarrollador activado y pégalo en el generador. En Chrome o Edge, la lista está en `chrome://extensions/` o `edge://extensions/`. Si el navegador bloquea el portapapeles, el generador selecciona el comando para que pulses **Ctrl+C**.

Si usas Ollama desde una terminal en lugar de la aplicación de la bandeja, cierra el servidor anterior y abre una **nueva** ventana de PowerShell desde Inicio. Ejecuta `ollama serve` y mantenla abierta mientras traduces.

### Formato y orden de lectura

Selecciona **Ajustes → Idioma de la interfaz** para ver los controles en español o inglés. El cambio se guarda al elegirlo. Selecciona el formato y el sentido, pulsa **Guardar configuración** y vuelve a traducir. La imagen conserva su orientación.

| Formato | Lectura sugerida |
| --- | --- |
| Automático | El modelo interpreta la composición original. |
| Manga | Derecha a izquierda en cada fila, avanzando de arriba abajo. |
| Cómic digital / webtoon | Paneles de arriba abajo. Los globos de cada panel siguen sus pistas visuales. |
| Manhua | El modelo interpreta la edición. Puedes indicar izquierda a derecha, derecha a izquierda o vertical. |

La dirección explícita tiene prioridad sobre el formato. Cada motor estima la secuencia de paneles y globos. **Leer texto** sigue esa secuencia y los globos conservan sus coordenadas. Una doble página, una composición irregular o un corte entre dos capturas pueden requerir revisión. En Ollama, con el modo privado desactivado, abre **Diagnóstico de Ollama** en un bloque para comparar la escena descrita, el original, el borrador y el resultado revisado.

### Comparar modelos locales

Empieza con `qwen3-vl:4b-instruct` (3,3 GB de descarga). Para comparar la calidad instala `ollama pull qwen3-vl:8b-instruct` (6,2 GB) y elige ese nombre en **Modelo local**. `gemma3:4b` (3,4 GB) es otra opción con visión. La memoria en ejecución también depende del contexto y de la imagen. **Detectar modelos instalados** muestra la lista local. Ejecuta `ollama ps` durante la traducción para ver el reparto entre CPU y GPU.

Prueba ambos Qwen en las mismas tres páginas con igual dirección y revisión. Compara si conservan el orden de los globos, quién hace qué, las omisiones y el tiempo total. Ollama local funciona sin suscripción ni coste por petición. La electricidad, el tiempo y la memoria los aporta tu equipo.

[Qwen 4B](https://ollama.com/library/qwen3-vl:4b-instruct) · [Qwen 8B](https://ollama.com/library/qwen3-vl:8b-instruct) · [Gemma 3](https://ollama.com/library/gemma3:4b)

## 5. Traducir

- **Traducir imagen completa:** detecta una imagen visible y procesa toda la imagen. Si está bloqueada para lectura directa, realiza capturas desplazándose por secciones; mantén la pestaña activa y no muevas ni cambies el tamaño de la ventana durante la captura. Esc permite cancelar el desplazamiento. Límite de 60 secciones.
- **Elegir región:** arrastra el ratón sobre el texto que quieras traducir. Esc cancela la selección.
- **Clic derecho > Traducir imagen completa:** selecciona una imagen concreta cuando el navegador lo permita.
- **Original:** alterna el texto original y la traducción. **Leer texto:** abre los diálogos, con transcripción original en Ollama. Si ves «por colocar», ahí encontrarás los bloques cuya posición es dudosa o cuyo texto se superpondría a otro. **Colocar/Reubicar:** marca el globo manualmente si el modelo no identificó bien su posición. **×:** cierra la capa.
- **Quitar traducción:** borra la capa si queda texto de una imagen anterior. La versión 2.7 también intenta limpiar automáticamente al cambiar la URL o la imagen detectada.
- **Modo de traducción de Ollama**. Rápido intenta leer y traducir en una sola consulta y recurre a Equilibrado si falla la validación. Ágil conserva la verificación de globos y reutiliza la descripción de la escena para traducir. Si falta la descripción o falla la validación, vuelve a usar la imagen. Equilibrado reconoce el texto antes de traducirlo. Máxima calidad añade una revisión y es la opción inicial. Al actualizar, si habías desactivado la revisión se selecciona Equilibrado.
- En los globos verticales detectados, la extensión estima el fondo bajo los caracteres con los colores cercanos. Pulsa **Original** para comparar. Si una posición es dudosa, abre **Leer texto** y pulsa **Colocar**.

El modo completo procesa una imagen por operación, no todas las imágenes de un capítulo. Algunos visores dinámicos, iframes y páginas internas no admiten la captura. Los textos que cruzan secciones pueden quedar partidos o repetidos. Verifica los resultados importantes.

**Modo privado** viene activado. Al pasar de página cancela el trabajo local y quita los resultados. También puedes pulsar **Quitar traducción**. [Detalles de privacidad](PRIVACY.md).

## 6. Gemini opcional

Si prefieres el motor en línea, desactiva **Modo privado**, crea una clave de [Google AI Studio](https://aistudio.google.com/apikey) y selecciona Gemini. Elige un modelo de visión disponible en tu proyecto, guarda y prueba. La disponibilidad y los límites gratuitos pueden cambiar; si activas facturación, pueden existir cobros. La clave se guarda durante la sesión del navegador. Las imágenes seleccionadas se envían a Google; consulta sus términos antes de utilizar contenido sensible. El uso de Ollama no requiere esta clave.

## 7. Solución de problemas

| Problema | Acción |
| --- | --- |
| Modelo no encontrado | Ejecuta `ollama list` y selecciona el nombre exacto. |
| HTTP 403 / Failed to fetch | Verifica el servidor y `OLLAMA_ORIGINS` según el paso 4. |
| Conexión correcta, pero no traduce | Revisa el registro del servidor y prueba una región pequeña. |
| Traducción lenta | Comprueba `ollama ps`; prueba un recorte pequeño o desactiva la revisión adicional. |
| Coordenadas imprecisas | Usa Leer texto y Colocar/Reubicar. |
| Texto de una página anterior | Usa Quitar traducción y recarga la página. |
| Solo parte visible | Comprueba que el lector permite desplazamiento normal y mantén la pestaña activa. |

Para consultar el registro de Ollama en Windows cuando se ejecuta desde la aplicación:

```powershell
Get-Content "$env:LOCALAPPDATA\Ollama\server.log" -Tail 30
```

Si ejecutas `ollama serve` manualmente, consulta su propia ventana. Si el problema continúa, reporta navegador/versión, modelo, sistema operativo, pasos y error; elimina claves, rutas personales e imágenes sensibles.

## 8. Actualizar o desinstalar

Para actualizar, copia los archivos de la nueva versión sobre la misma carpeta instalada, pulsa Recargar en la página de extensiones y actualiza las pestañas de lectura. Conserva el identificador para no repetir la configuración de Ollama. Para desinstalar, pulsa Quitar en el navegador y después elimina la carpeta si ya no la necesitas. Ollama y sus modelos se administran por separado.

## 9. Ayuda y donaciones

Creado por Wizz172 con la asistencia de ChatGPT (OpenAI). El proyecto es gratuito y puedes apoyarlo voluntariamente en [Ko-fi](https://ko-fi.com/wizz172).

Referencias: [Ollama FAQ](https://docs.ollama.com/faq), [documentación de instalación de extensiones de Chromium](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world), [modelo Qwen3-VL](https://ollama.com/library/qwen3-vl).


## Rendimiento

En **Traducir** elige los idiomas, el formato y el modo. En **Ajustes** encontrarás el idioma de la interfaz, el motor, los modelos y la prueba de conexión. Después de traducir con Ollama, vuelve a abrir la extensión en la misma página y pulsa **Rendimiento**.

El cronómetro empieza tras la captura. Los tiempos de las etapas incluyen los reintentos y la carga del modelo. El modo rápido combina lectura y traducción. La velocidad se calcula dividiendo los tokens generados por el tiempo de generación. La barra de GPU estima la proporción de memoria del modelo en VRAM según la última muestra disponible. No identifica una tarjeta concreta ni mide la actividad de la GPU. Un guion indica que falta la medición.

## Beta 10 · Ubicar por texto

La opción **Ajustes → Ubicar por texto · experimental** está activada inicialmente. Usa Ollama, origen Japonés o Chino, formato Manga o Automático y modo Ágil, Equilibrado o Máxima calidad. Selecciona **Guardar configuración** y vuelve a traducir. Desmarca la opción y guarda para comparar con la colocación de la Beta 09. El modo Rápido conserva su lectura conjunta.

La extensión agrupa trazos oscuros de escritura vertical, asigna coordenadas a cada grupo y envía sus recortes numerados a Ollama para que los lea. Una lectura de la página completa aporta contexto y busca texto adicional, como narración de color. Los diálogos leídos de los recortes mantienen su ubicación al traducirse. **Rendimiento → Grupos de texto leídos** cuenta los recortes con transcripción utilizable sobre los candidatos detectados. No mide la precisión del japonés. Un grupo vacío puede recuperarse durante la lectura de la página. Usa **Leer texto** si falta una ubicación.

Cada nueva traducción vuelve a detectar la imagen en modo privado. El resultado puede variar si cambian el zoom, la captura o la transcripción. No se requiere instalar otro motor ni configurar servicios adicionales.
