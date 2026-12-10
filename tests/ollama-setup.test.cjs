const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname,'../extension/configurar-ollama.js'),'utf8');
const id = 'abcdefghijklmnop'.repeat(2);
const origin = 'chrome-extension://' + id;

function open({installed=false, locale='es', writeText}={}) {
  const elements = {};
  for (const key of ['address','language','commands','copy','feedback','validation','address-help']) {
    elements[key] = {value:'', textContent:'', addEventListener(name,cb){this[name]=cb;},
      setAttribute(name,value){this[name]=value;}, focus(){this.focused=true;}, select(){this.selected=true;}};
  }
  const document = {documentElement:{},getElementById:id=>elements[id],querySelectorAll:()=>[]};
  vm.runInNewContext(source, {
    document, URLSearchParams, chrome:{runtime:{id}},
    location:{protocol:installed ? 'chrome-extension:' : 'file:',search:'?lang='+locale},
    navigator:{language:'es',clipboard:writeText && {writeText}}
  });
  return {elements,document};
}

test('The installed generator uses the current browser ID and copies the visible script', async()=>{
  let copied;
  const {elements,document} = open({installed:true,locale:'en',writeText:async value=>{copied=value;}});
  assert.equal(elements.address.value,origin);
  assert.equal(elements.address.readOnly,true);
  assert.equal(elements.copy.disabled,false);
  assert.equal(document.documentElement.lang,'en');
  await elements.copy.click();
  assert.equal(copied,elements.commands.value);
  assert.doesNotMatch(copied,/[\r\n\x00-\x1f]/);
  assert.match(copied,/Permission saved/);
  assert.ok(copied.includes("$origin = '"+origin+"'"));
  assert.match(copied,/\[Environment\]::SetEnvironmentVariable\(\$name, \(\$origins -join ','\), 'User'\)/);
  assert.match(elements.feedback.textContent,/copied/);
});

test('The file generator starts blank and accepts a pasted ID or exact origin in either language',()=>{
  const {elements} = open();
  assert.equal(elements.address.value,'');
  assert.equal(elements.copy.disabled,true);
  for (const value of [id,origin,'  '+origin+'/  ']) {
    elements.address.value=value;elements.address.input();
    assert.equal(elements.copy.disabled,false);
    assert.ok(elements.commands.value.includes(origin));
  }
  elements.language.value='en';elements.language.change();
  assert.match(elements['address-help'].textContent,/Developer mode/);
  assert.ok(elements.commands.value.includes(origin));
});

test('An incomplete or unrelated address clears stale commands and disables copying',()=>{
  const {elements} = open();
  for (const value of ['a'.repeat(31),'z'.repeat(32),'chrome-extension://*','https://example.org',origin+'/popup.html',id+"'",id+'\n'+id]) {
    elements.address.value=id;elements.address.input();
    elements.address.value=value;elements.address.input();
    assert.equal(elements.address['aria-invalid'],'true');
    assert.equal(elements.copy.disabled,true);
    assert.equal(elements.commands.value,'');
  }
});

test('If clipboard access is unavailable, the commands can be copied manually',async()=>{
  for (const writeText of [undefined,async()=>{throw Error('clipboard unavailable');}]) {
    const {elements} = open({installed:true,writeText});
    await elements.copy.click();
    assert.ok(elements.commands.focused && elements.commands.selected);
    assert.match(elements.feedback.textContent,/Ctrl\+C/);
  }
});

test('A clipboard refusal can still copy the complete selection using the browser copy command',async()=>{
  const {document,elements} = open({installed:true,writeText:async()=>{throw Error('blocked');}});
  let copied;
  document.execCommand = name=>{
    assert.equal(name,'copy');
    assert.ok(elements.commands.focused && elements.commands.selected);
    copied = elements.commands.value;
    return true;
  };
  await elements.copy.click();
  assert.equal(copied,elements.commands.value);
  assert.match(elements.feedback.textContent,/Comando copiado/);
});

test('A delayed clipboard refusal cannot select or report success for a different address',async()=>{
  let refuse;
  const {elements} = open({writeText:()=>new Promise((_resolve,reject)=>{refuse=reject;})});
  elements.address.value=id;
  elements.address.input();
  const pending=elements.copy.click();
  elements.address.value='';
  elements.address.input();
  refuse(Error('blocked'));
  await pending;
  assert.equal(elements.feedback.textContent,'');
  assert.ok(!elements.commands.selected);
});

test('Windows PowerShell 5.1 parses one pasted line and verifies an idempotent user setting',
  {skip:process.platform!=='win32'},()=>{
    const {spawnSync}=require('node:child_process');
    const {randomUUID}=require('node:crypto');
    const variable='FIT_SETUP_TEST_'+randomUUID().replaceAll('-','');
    const previous='chrome-extension://'+'b'.repeat(32);
    const {elements}=open({installed:true});
    // Exercise the actual generated command against a disposable registry value.
    const command=elements.commands.value.replace("'OLLAMA_ORIGINS'","'"+variable+"'");
    assert.ok(command.includes(variable));
    assert.doesNotMatch(command,/[\r\n]/);
    const code=[
      "$ErrorActionPreference='Stop'",
      "if ($PSVersionTable.PSVersion.ToString(2) -ne '5.1') { throw 'Expected Windows PowerShell 5.1' }",
      'try {',
      command,
      "if ([Environment]::GetEnvironmentVariable('"+variable+"','User') -ne '"+origin+"') { throw 'Fresh setup failed' }",
      "[Environment]::SetEnvironmentVariable('"+variable+"','"+previous+"','User')",
      command,
      command,
      "if ([Environment]::GetEnvironmentVariable('"+variable+"','User') -ne '"+previous+","+origin+"') { throw 'Existing origins changed or duplicated' }",
      "} finally { [Environment]::SetEnvironmentVariable('"+variable+"',$null,'User') }"
    ].join('\r\n');
    const run=spawnSync('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',code],
      {encoding:'utf8',timeout:60000});
    assert.ifError(run.error);
    assert.equal(run.status,0,run.stderr);
    assert.equal(run.stdout.split('Permiso guardado. Reinicia Ollama.').length-1,3);
  });
