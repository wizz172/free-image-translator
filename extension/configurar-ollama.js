function extensionOrigin(value) {
  const match = /^(?:chrome-extension:\/\/)?([a-p]{32})\/?$/.exec(value.trim());
  return match ? 'chrome-extension://' + match[1] : '';
}

function powerShellCommand(value, locale) {
  const origin = extensionOrigin(value);
  if (!origin) return '';
  const done = locale === 'en' ? 'Permission saved. Restart Ollama.' : 'Permiso guardado. Reinicia Ollama.';
  const failed = locale === 'en' ? 'Could not verify the saved permission.' : 'No se pudo verificar el permiso guardado.';
  // Windows PowerShell 5.1 receives one input line, with one final Enter from the user.
  // A child scope also keeps these variables and the error preference out of their shell.
  const statements = [
    "$ErrorActionPreference = 'Stop'",
    "$name = 'OLLAMA_ORIGINS'",
    "$origin = '" + origin + "'",
    "$saved = [Environment]::GetEnvironmentVariable($name, 'User')",
    "if ([string]::IsNullOrWhiteSpace($saved)) { $saved = [Environment]::GetEnvironmentVariable($name, 'Machine') }",
    "$origins = @([string]$saved -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })",
    "if ($origins -notcontains $origin) { $origins += $origin }",
    "[Environment]::SetEnvironmentVariable($name, ($origins -join ','), 'User')",
    "$stored = [Environment]::GetEnvironmentVariable($name, 'User')",
    "if (($stored -split ',') -notcontains $origin) { throw '" + failed + "' }",
    "Write-Output '" + done + "'"
  ];
  return '& { ' + statements.join('; ') + ' }';
}

const address = document.getElementById('address');
const language = document.getElementById('language');
const commands = document.getElementById('commands');
const copy = document.getElementById('copy');
const feedback = document.getElementById('feedback');
const validation = document.getElementById('validation');
const labels = Array.from(document.querySelectorAll('[data-en]'), el => [el, el.textContent]);
const detected = location.protocol === 'chrome-extension:' && extensionOrigin(globalThis.chrome?.runtime?.id || '');
const requestedLanguage = new URLSearchParams(location.search).get('lang');
language.value = ['es','en'].includes(requestedLanguage) ? requestedLanguage : (/^en\b/i.test(navigator.language) ? 'en' : 'es');
if (detected) {
  address.value = detected;
  address.readOnly = true;
}

function text(es, en) { return language.value === 'en' ? en : es; }
function updateCommands() {
  commands.value = powerShellCommand(address.value, language.value);
  const invalid = Boolean(address.value.trim() && !commands.value);
  address.setAttribute('aria-invalid', String(invalid));
  validation.textContent = invalid ? text(
    'Revisa el ID. Debe tener 32 letras entre la a y la p. También puedes pegar la dirección chrome-extension:// seguida del ID.',
    'Check the ID. It should contain 32 letters from a to p. You can also paste chrome-extension:// followed by the ID.'
  ) : '';
  commands.placeholder = text('El comando aparecerá al introducir un ID válido.', 'The command appears when you enter a valid ID.');
  copy.disabled = !commands.value;
  feedback.textContent = '';
}
function localize() {
  document.documentElement.lang = language.value;
  document.title = text('Configurar Ollama', 'Set up Ollama') + ' · Free Image Translator';
  for (const [el, es] of labels) el.textContent = text(es, el.dataset.en);
  address.placeholder = text('Pega el ID o la dirección de la extensión', 'Paste the extension ID or address');
  document.getElementById('address-help').textContent = detected
    ? text('Dirección detectada en este navegador. Ya puedes copiar el comando.', 'Address detected in this browser. Your command is ready to copy.')
    : text('En Brave, abre brave://extensions/ y activa Modo de desarrollador. Copia el ID de Free Image Translator y pégalo aquí.',
           'In Brave, open brave://extensions/ and turn on Developer mode. Copy the Free Image Translator ID and paste it here.');
  updateCommands();
}
address.addEventListener('input', updateCommands);
language.addEventListener('change', localize);
copy.addEventListener('click', async () => {
  const value = commands.value;
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    if (commands.value !== value) return;
    commands.focus();
    commands.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch { /* Keep the command selected for Ctrl+C. */ }
    if (!copied) {
      feedback.textContent = text('El comando está seleccionado. Pulsa Ctrl+C aquí y luego pégalo en PowerShell.',
        'The command is selected. Press Ctrl+C here, then paste it into PowerShell.');
      return;
    }
  }
  if (commands.value === value) {
    feedback.textContent = text('Comando copiado. Pégalo en PowerShell y pulsa Enter una vez.',
      'Command copied. Paste it into PowerShell and press Enter once.');
  }
});
localize();
