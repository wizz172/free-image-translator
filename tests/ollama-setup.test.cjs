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
