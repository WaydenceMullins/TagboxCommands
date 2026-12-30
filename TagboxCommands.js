// ==UserScript==
// @name         TagboxCommands
// @namespace    https://github.com/WaydenceMullins/TagboxCommands
// @version      0.2
// @description  Alias and remove commands for e621
// @author       Waydence
// @supportURL   https://github.com/WaydenceMullins/TagboxCommands
// @homepageURL  https://e621.net/forum_topics/62454
// @icon         https://cdn.jsdelivr.net/gh/WaydenceMullins/TagboxCommands@main/icon64.png
// @match        https://e621.net/*
// @match        https://e926.net/*
// @updateURL    https://github.com/WaydenceMullins/TagboxCommands/releases/latest/download/TagboxCommands.js
// @downloadURL  https://github.com/WaydenceMullins/TagboxCommands/releases/latest/download/TagboxCommands.js
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_addValueChangeListener
// @tag          e6
// ==/UserScript==
'use strict';

const cfgDefns = [ // array with default config and its layout in the GUI
 {'id':'cssAliases', 'type': 'checkbox', 'val':true, 'label':'CSS aliases', 'alt':'Load alias definitions from custom CSS'},
 {'id':'quadClickToCss', 'type':'checkbox', 'val':false, 'label':'Quad click opens CSS', 'alt':'OFF: quad click on tagbox opens this GUI'},
 {'id':'runOnKeybind', 'type':'checkbox', 'val':true, 'label':'Run on keybind', 'alt':'OFF: run on every tagbox text input'},
 {'id':'keybind', 'type':'keybind', 'val':' ', 'label':'Keybind', 'alt':'Run commands when this key is pressed'},
 {'id':'runDelay', 'type':'input', 'val':0, 'label':'Delay', 'alt':'Wait this long for input to stop before running commands'},
 {'id':'rmChr', 'type':'input', 'val':'-', 'label':'Remove', 'alt':'Customizable remove prefix. Only affects tagbox, alias definitions still use "-".'},
 {'id':'nondestructiveRm', 'type': 'checkbox', 'val':true, 'label':'Nondestructive remove', 'alt':'Instead of removing tag immediately, wrap it in underscores and leave removal to E6'},
 {'id':'savedAliases', 'val': '##basic alias\nloatvi -> looking_at_viewer\n\n##alias with multiple antecedents\nthrquavie\nthquvi tqv -> three-quarter_view\n\n##partial alias\nbro > brown_\n\n##alias with substitution\n*.pen* -> $1_penetrating_$2'},
], csrfToken = document.head.children["csrf-token"]?.attributes.content.value, cssPath = '/users/custom_style.css', focusCssAliasPath = '/users/settings?find=e+d+i+t+++t+c+++css';

let cmdRunTimeout, rmChEsc, re_tagsWithRmChr, re_dispEvt, re_poolSet, re_sortGroupLine, re_undoRm, tcCfg, aliasRules, subAlRules, cfgElms = {}, cssUpdOnLoad = GM_getValue("lastCssUpd"), cssHref = document.querySelector(`link[href^="${cssPath}?md5="]`)?.attributes.href.textContent, curPostId = document.querySelector('meta[name="post-id"]')?.getAttribute('content')||0;
SetCfg();

unsafeWindow.tcLog = unsafeWindow.logTc = ()=>{console.log(aliasRules, subAlRules, tcCfg)};

if (location.pathname === '/users/settings') document.body.querySelector('settings-entry[group="customization"] settings-save button')?.addEventListener('click', ()=>GM_setValue("lastCssUpd", Date.now()));
GM_addValueChangeListener("lastCssUpd", ()=>window.addEventListener('focus', ()=>setTimeout(SetCfg,500),{once: true})); // on CSS save, aliases will be reloaded second after window was focused
GM_addValueChangeListener("tcCfg", FillDialogCfgValues); // reload settings when they've been updated

function CheckCfg(){for (const def of cfgDefns) if (typeof tcCfg[def.id] !== typeof def.val) tcCfg[def.id] = def.val} // check cfg for invalid/missing values and reset them

function FillDialogCfgValues(){
 SetCfg();
 for (const def of cfgDefns) cfgElms[def.id].type==='checkbox' ? cfgElms[def.id].checked=tcCfg[def.id] : cfgElms[def.id].type.startsWith('text') ? cfgElms[def.id].value=tcCfg[def.id] : tcCfg[def.id]===' ' ? cfgElms[def.id].innerText='Space' : cfgElms[def.id].innerText=tcCfg[def.id];
}

function SetCfg(){
 tcCfg = GM_getValue("tcCfg", {});
 CheckCfg();

 rmChEsc = RegExp.escape(tcCfg.rmChr);
 re_tagsWithRmChr = new RegExp(`(?<!\\S)${rmChEsc}(\\S+)${tcCfg.runOnKeybind ? '' : '(?=\\s)'}`, 'g');
 re_dispEvt = new RegExp(`(?<!\\S)${rmChEsc}?{ *([^\\s@]+) *(.*) *@(.*)}\\??(?!\\S)`, 'g'); // dispatch event syntax
 re_poolSet = new RegExp(`(?<!\\S)(${rmChEsc}?)(?:(set)|(pool)):(\\d+)(?!\\S)`,'g');
 re_sortGroupLine = new RegExp(`(.* +|^ *)${rmChEsc}?(?:SortTags|(SortGroupTags))( *$| +.*)`,'g');
 re_undoRm = new RegExp(`(?<!\\S)${rmChEsc}?UndoRm(?!\\S)|(?<!\\S)_(\\S+)_(?!\\S)`, 'g');

 aliasRules = [];
 subAlRules = {};

 aliasRules = aliasRules.concat(ParseAliases(tcCfg.savedAliases, false));

 aliasRules = aliasRules.concat(ParseAliases(decodeURIComponent(location.search.replaceAll('+'," ")).match(/(?<=\S+:" *?\*al\*)[^]+?>[^]+?(?=\*al\* *?")/g)?.join(' '), true));

 if (cssHref){
  cssHref = GM_getValue("lastCssUpd")&&GM_getValue("lastCssUpd")!==cssUpdOnLoad ? `${cssPath}?v=${GM_getValue("lastCssUpd")}` : cssHref; // bypass browser cache if CSS was updated
  EsixRequest({'path': cssHref, 'readMethod': 'text'}, AddCssAliases, undefined, ErrorToast, {'errHead': 'CSS alias error'});
 }
}

function AddCssAliases(esixResp){aliasRules = ParseAliases(esixResp.match(/(?<=\/ *?\*al\*)[^]+?>[^]+?(?=\*al\* *?\/)/g)?.join(' '), false).concat(aliasRules)}

function ParseAliases(aliasStr, fromSearch){
 if (!aliasStr) return [];
 aliasStr = aliasStr.replace(/##.*|(?<!\S)-(?= *>)| !important/g, '').replace(/\$\s*([^\s{\$]*)[^{\$]*{([^}]+>[^}]+)}/g, RmParseSubaliases); // remove comments, loose hyphens, and !important added by e6 CSS, subalias syntax

 let parsedAlRules = [];

 for (const pRes of aliasStr.matchAll(/(?<alAntcds>[^]*?)(?<alPartial>-?>)(?<alConsqs>[^,\n]*)[,\n]?/g)){
  if (!pRes.groups.alAntcds && !pRes.groups.alPartial && !pRes.groups.alConsqs) continue;

  let alRule = {antcds: AntcdsToRegexp(pRes.groups.alAntcds, pRes.groups.alPartial === '>'), 'partial': pRes.groups.alPartial === '>', 'subAliasRefs': [], 'fromSearch': fromSearch||false};

  const justConsqs = pRes.groups.alConsqs.replace(/\$ *(\d+[ \d]*){(.*?)}/g, (_, captGrIndexes, subAlRef)=>{ // subalias syntax
   for (let cGrI of captGrIndexes.match(/\d+/g)){
    cGrI = Math.max(cGrI - 1, 0);
    alRule.subAliasRefs[cGrI] ??= [];
    alRule.subAliasRefs[cGrI] = alRule.subAliasRefs[cGrI].concat(subAlRef.match(/\S+/g));
   }
   return '';
  });
  alRule.consqStd = justConsqs.match(/(?<!\S){.+@.+}(?!\S)|\S+/g).join(' '); // dispatch event syntax
  alRule.consqRm = `${tcCfg.rmChr}${justConsqs.match(/(?<!\S){.+@.+}(?!\S)|\S+/g).join(` ${tcCfg.rmChr}`)}`; // dispatch event syntax

  parsedAlRules.push(alRule);
 }
 return parsedAlRules;
}

function RmParseSubaliases(_, subAlName, subAlTxt){
 for (const subAlDef of subAlTxt.matchAll(/\s*(?<sAlAntcds>[^]*?)\s*-?> *(?<sAlConsq>[^,\s]*)[^,\n]*[,\n]?/g)){
  if (!subAlDef.groups.sAlAntcds && !subAlDef.groups.sAlConsq) continue;
  for (const sAnt of subAlDef.groups.sAlAntcds.match(/\S+/g)){
   subAlRules[subAlName] ??= Object.create(null);
   subAlRules[subAlName][sAnt] = subAlDef.groups.sAlConsq;
  }
 }
 return '';
}

function AntcdsToRegexp(alAntcds, isPartial){
 isPartial = isPartial ? '\\s*$' : '(?!\\S)';
 if (/\*|(?:&r|&t){.*?}/.test(alAntcds)) {
  let aliasArr = [];
  for (const newAnt of alAntcds.matchAll(/(?<!\S)(?<spType>&r|&t) *(?<spFlags>\S*){(?<spVal>.*?)}(?!\S)|(?<stdTag>\S+)/g)){
   const regExpFlags = newAnt.groups.spFlags?.replace(/[^dgimsuvy]|(.)(?=.*\1)/g, '') || 'g'; // remove non-flag characters and duplicate characters
   if (newAnt.groups.spVal && newAnt.groups.spType==='&r') aliasArr.push(new RegExp(`${newAnt.groups.spVal}`, regExpFlags));
   else if (newAnt.groups.spVal && newAnt.groups.spType==='&t' || newAnt.groups.stdTag) aliasArr.push(new RegExp(`(?<!\\S)${rmChEsc}?${RegExp.escape(newAnt.groups.spVal||newAnt.groups.stdTag).replaceAll('\\*','(\\S+)')}${isPartial}`, regExpFlags));
  }
  return aliasArr;
 }
 else return [new RegExp(`(?<!\\S)${rmChEsc}?(?:${alAntcds.match(/\S+/g).map(t=>RegExp.escape(t)).join('|')})${isPartial}`,'g')]
}

function SliceByCaret(elm){return [elm.value.slice(0, elm.selectionStart), elm.value.slice(elm.selectionStart)]}

function PokeTagbox(elm){
 elm.dispatchEvent(Object.assign(new Event("input"), {'dispatchedBy': 'tagboxCommands'}));
 elm.dispatchEvent(Object.assign(new Event("keyup"), {'dispatchedBy': 'tagboxCommands'}));
}

function DispatchEvents(match, evt, extra, selector){
 let error, targets = [];
 try {targets = document.querySelectorAll(selector)} catch(err) {error = err}
 if (match.endsWith('?') || error) unsafeWindow.E621?.Toast?.[targets.length?'create':'alert'](error || `${targets.length} found by ${match}`);
 for (const tgtElm of targets){
  if (evt === 'click') setTimeout(()=>{tgtElm.click()}, 1);
  if (evt === 'focus') tgtElm.focus();
  if (evt === 'value' && 'value' in tgtElm) tgtElm.value = extra;
  if (evt === 'value+' && tgtElm.value) tgtElm.value = tgtElm.value + extra;
  if (evt === '+value' && 'value' in tgtElm) tgtElm.value = extra + tgtElm.value;
  if (evt === '-value' || evt === 'value-' && 'value' in tgtElm) tgtElm.value = '';
 }
 return '';
}

function AddRm_PoolSet(match, doRm, onSet, onPool, collectionId){
 const link = `<a href="${location.origin+(onSet?/post_sets/:onPool?"/pools/":"/unknown_collection_type/")+collectionId}">${onSet||onPool} #${collectionId}</a>`;

 fetch(location.origin + (onPool ? '/pool_element.json' : onSet ? `/post_sets/${collectionId}/${doRm?'remove_posts.json':'add_posts.json'}` : 'unknown_collection_type'), {
  "headers": {"X-CSRF-Token": csrfToken, "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"},
  "method": onSet||!doRm ? 'POST' : 'DELETE',
  "body": onSet ? `post_ids%5B%5D=${curPostId}` : onPool ? `pool_id=${collectionId}&post_id=${curPostId}` : 'unknown_collection_type',
 }).then(resp=>{
  if (resp.ok) {
   unsafeWindow.E621?.Toast?.create(`${doRm?'Removed post from':'Added post to'} ${link}`, {'html': true});
   return;
  } else if (resp.status === 403) resp.message = '403 Access Denied';
  else if (resp.status === 404) resp.message = '404 Not Found';
  else if (resp.status === 422) resp.message = '422 Invalid Input Data';
  else resp.message = resp.status;
  return Promise.reject(resp);
 }).catch(err=>{
  unsafeWindow.E621?.Toast?.create(`Error  ${doRm?'removing from':'adding to'} ${link}: ${err.message}`, {'html': true, 'type': 'alert'});
 });

 return '';
}

async function EsixRequest(rqOpts, SuccessFn, successVars, ErrorFn, errorVars){
 let fetchOpts = {"headers": {"X-CSRF-Token": csrfToken, "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"}, "method": rqOpts.method||'GET'};
 if (fetchOpts.method !== 'GET' && fetchOpts.method !== 'HEAD' && rqOpts.body) fetchOpts.body = rqOpts.body;
 try {
  const esixRq = await fetch(`${location.origin}${rqOpts.path||''}`, fetchOpts);
  const esixResp = await esixRq[rqOpts.readMethod||'json']();
  if (esixRq.ok) SuccessFn(esixResp, successVars);
  else if (esixRq.status) throw new Error(`${esixRq.status}${' '+esixResp.message||''}`);
 } catch (err){ErrorFn(err.message, errorVars)}
}

function EsixToast(msg, opts, method){unsafeWindow.E621?.Toast?.[method||'notice'](msg, opts||{})}

function ErrorToast(errBody, vars){EsixToast(`${vars.errHead||'Error'}: ${errBody}`, vars.etOpts||{}, 'alert')}

function RmFoundTags(tgtTagbox, tStrHalves, rmArr){
 for (let halfI = 0; halfI < 2; halfI++) tStrHalves[halfI] = tStrHalves[halfI].replace(new RegExp(`(?<!\\S)(?:${rmArr.map(tToRm=>RegExp.escape(tToRm)).join('|')})(?!\\S)`,'g'), tcCfg.nondestructiveRm?`_$&_`:'');
 tgtTagbox.value = tStrHalves.join('');
 tgtTagbox.selectionStart = tgtTagbox.selectionEnd = tStrHalves[0].length;
}

function RunRm(tgtTagbox){ // when called by dropdown click, find tagbox that corresponds to that dropdown
 if (event.type === 'click') for (const value of unsafeWindow.E621?.Autocomplete?.instances?.values()) if (value.dropdown === event.target.closest('.ui-autocomplete-dropdown')) tgtTagbox = value.input;

 if (tgtTagbox.getAttribute('data-autocomplete') === 'tag-edit'){
  let tagsToRm = [], tStrHalves = SliceByCaret(tgtTagbox);

  for (let halfI = 0; halfI < 2; halfI++) tStrHalves[halfI] = tStrHalves[halfI].replace(re_tagsWithRmChr, (_,tToRm)=>{tagsToRm.push(tToRm); return ''});

  if (tagsToRm.length){ // loop through tagsToRm backwards and if a tag has *, swap them to \S, do regexp match, and splice found matches over the tag (or remove tag if no matches found)
   for (let i = tagsToRm.length-1; i>=0; i--) if (tagsToRm[i].includes('*')) tagsToRm.splice(i, 1, ...(tStrHalves.join('').match(new RegExp(`(?<!\\S)${RegExp.escape(tagsToRm[i]).replaceAll('\\*','\\S+')}(?!\\S)`,'g'))||[]));
   RmFoundTags(tgtTagbox, tStrHalves, tagsToRm);

   const rmRqOpts = {'path':'/tags/preview.json', 'method':'POST', 'body':`tags=${EncRqTags(tagsToRm)}+${EncRqTags(tgtTagbox.value.split(/\s+/g))}`};
   EsixRequest(rmRqOpts, RmAliasedImpliedTags, {'tgtTagbox':tgtTagbox, 'tagsToRm':tagsToRm}, ErrorToast, {'errHead': 'Tag remove error'});
  }
 }
 PokeTagbox(tgtTagbox);
 console.log(`Took ${performance.now()-perf} ms to run`);
}

function EncRqTags(arr){for (let i = 0; i < arr.length; i++) arr[i] = encodeURIComponent(arr[i]); return arr.join('+')}

function RmAliasedImpliedTags(esixResp, rqVars){
 let setToRm = new Set(rqVars.tagsToRm);
 // if alias of a tag is in the set, add its name to the set; if name is in the set, and it has alias, add alias to the set
 for (const respTag of esixResp) respTag.alias && (setToRm.has(respTag.alias) && setToRm.add(respTag.name), setToRm.has(respTag.name) && setToRm.add(respTag.alias));
 // if implication of a tag is in the set, add tag's name and alias to the set
 for (const respTag of esixResp) for (const implication of respTag.implies||[]) setToRm.has(implication) && setToRm.add(respTag.name) && respTag.alias && setToRm.add(respTag.alias);

 if (setToRm.size){
  const tStrHalves = SliceByCaret(rqVars.tgtTagbox);
  RmFoundTags(rqVars.tgtTagbox, tStrHalves, Array.from(setToRm));
  PokeTagbox(rqVars.tgtTagbox);
 }
}

let perf;
function RunCmds(tgtTagbox){
 perf = performance.now();
 let tStrHalves = SliceByCaret(tgtTagbox);

 for (let halfIndex = 0; halfIndex < 2; halfIndex++){
  if (!tStrHalves[halfIndex].trim()) continue;
  for (const alRule of aliasRules){
   if (alRule.partial && halfIndex || alRule.fromSearch && tgtTagbox.id === 'tags') continue; // only run partials on first half, don't run search aliases in search

   for (const antcd of alRule.antcds){
    tStrHalves[halfIndex] = tStrHalves[halfIndex].replace(antcd, (match, ...captGr)=>{
     let consq = match[0] === '-' ? alRule.consqRm : alRule.consqStd;

     if (alRule.subAliasRefs.length){ // run subaliases if there are any
      let sAlChange = false;
      for (let cGrI = 0; cGrI < captGr.length-2; cGrI++){ // each alias with subaliases has an array with keys to subaliases it can use
       for (const subAlRef of alRule.subAliasRefs[cGrI] || []){ //  $1{genders forms} $2{genders forms} would have [['genders','forms'],['genders','forms']]
        if (subAlRules[subAlRef]?.[captGr[cGrI]]){consq = consq.replaceAll(`$${cGrI+1}`, subAlRules[subAlRef][captGr[cGrI]]); sAlChange = true}
       }
      }
      if (!sAlChange) return match;
     }
     return match.replace(antcd, consq);
    });
   }
  }
  tStrHalves[halfIndex] = tStrHalves[halfIndex].replace(re_dispEvt, DispatchEvents);
  if (curPostId && tgtTagbox.getAttribute('data-autocomplete') === 'tag-edit') tStrHalves[halfIndex] = tStrHalves[halfIndex].replace(re_poolSet, AddRm_PoolSet);
  if (tcCfg.nondestructiveRm && /(?<!\S)UndoRm(?!\S)/g.test(tStrHalves[halfIndex])) tStrHalves[halfIndex] = tStrHalves[halfIndex].replace(re_undoRm, (_,tag)=>tag||'');
 }
 let caretPos = tStrHalves[0].length;
 let tStr = tStrHalves.join('');

 tgtTagbox.value = tStr.replace(/.+/g, (txtLine, offset)=>{
  if (/SortTags|SortGroupTags/g.test(txtLine)){
   txtLine = txtLine.replace(re_sortGroupLine, (_, befCmd, sortGrCmd, aftCmd)=>(befCmd + aftCmd).split(' ').sort().map((tag,i,arr)=>{return sortGrCmd && i && tag[0]!=arr[i-1][0] ? "\n"+tag : tag}).join(" ").trim());
   caretPos = offset + txtLine.length;
  }
  return txtLine;
 }).replaceAll('!|!', (_, offset)=>{caretPos = offset; return ''});

 tgtTagbox.selectionStart = tgtTagbox.selectionEnd = caretPos;

 RunRm(tgtTagbox);
}

document.body.addEventListener('input', PreCmdRun);
document.body.addEventListener('keydown', PreCmdRun);

function PreCmdRun(){
 if (!event.target.getAttribute('data-autocomplete')?.startsWith('tag') || event.dispatchedBy === 'tagboxCommands' || !event.target.value?.trim()) return;

 if ((tcCfg.runOnKeybind && event.key===tcCfg.keybind || !tcCfg.runOnKeybind && event.type==='input') && aliasRules.length){
  clearTimeout(cmdRunTimeout);
  cmdRunTimeout = setTimeout(RunCmds, Math.max(tcCfg.runDelay * 1000,0)||0, event.target);
 }
 if ((event.key==="Tab" || event.key==="Enter") && event.defaultPrevented) RunRm(event.target);
}

let quadClickTimeout, quadClickCount = 0;
document.body.addEventListener('click', HandleClicks);

function HandleClicks(){ // can't simply use event.detail - it resets after 3 clicks
 if (event.target.getAttribute('data-autocomplete')?.startsWith('tag')){
  quadClickCount++;
  const elm = event.target;
  clearTimeout(quadClickTimeout);
  if (quadClickCount === 4) tcCfg.quadClickToCss ? OpenEditCssAliases() : ToggleCfgDialog();
  quadClickTimeout = setTimeout(()=>{quadClickCount = 0}, 500);
 }
}

document.getElementById('posts')?.addEventListener('click', ()=>{ // sets target post in post index edit mode
 if (document.body.children?.page?.getAttribute('data-mode-menu') === 'edit') curPostId = event.target.closest('article.thumbnail')?.getAttribute('data-id') || curPostId;
});

const autocompleteDropdowns = document.body.getElementsByClassName('ui-autocomplete-dropdown');
new MutationObserver(mutRecList=>{
 for (let mutRec of mutRecList) if (Array.from(mutRec.addedNodes).some(node=>{return node.classList?.contains('ui-autocomplete-dropdown')})) for (const elm of autocompleteDropdowns) elm.addEventListener('click', RunRm);
}).observe(document.body, {childList: true});

function OpenEditCssAliases(){window.open(`${focusCssAliasPath}`, '_blank')}

function FocusCssAliases(cssForm, index, delay){setTimeout(()=>{cssForm.selectionStart = cssForm.selectionEnd = index; cssForm.blur(); cssForm.focus()}, delay)}

if (location.search.endsWith('e+d+i+t+++t+c+++css')){
 const cssForm = document.getElementById('user_custom_style');
 const cssAliasDef = cssForm.value.match(/\/ *\*al\*\s*/);
 cssAliasDef && FocusCssAliases(cssForm, cssForm.value.length, 50);
 cssAliasDef && FocusCssAliases(cssForm, cssAliasDef.index + cssAliasDef[0].length, 100);
}

GM_registerMenuCommand('Show settings', ToggleCfgDialog);
tcCfg.cssAliases && GM_registerMenuCommand('Edit CSS aliases', OpenEditCssAliases);

const navCfgLink = CrElm('a', {'href': `${focusCssAliasPath}`, 'onclick': ToggleCfgDialog, 'innerHTML': '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m4.074 17.926 5.931-5.931-5.92-5.921m16.862 11.43h-8.899" style="stroke-width:3;stroke-linecap:butt;stroke-linejoin:miter"/><rect width="22.401" height="17.924" x=".799" y="3.038" rx="2.868" ry="2.787" style="opacity:1;stroke-width:1.6"/></svg>'})
const navCfgLi = CrElm('li', {'title': 'Show TagboxCommnds settings\nOpen in new tab: edit CSS aliases'});
navCfgLi.append(navCfgLink);
document.querySelector('.nav-tools.desktop')?.prepend(navCfgLi);

function ToggleCfgDialog(){event.preventDefault(); tcCfgDialog.classList.toggle('hidden')}

let cfgSaveDelay;

function SetCfgValue(id, val){
 clearTimeout(cfgSaveDelay);
 cfgSaveDelay = setTimeout(()=>{tcCfg[id] = val; GM_setValue("tcCfg", tcCfg)}, 1000);
}

function CrElm(elmName, elmProperties, elmAttributes){
 let newElm = Object.assign(document.createElement(elmName), elmProperties);
 for (const attrName in elmAttributes) newElm.setAttribute(attrName, elmAttributes[attrName]);
 return newElm;
}

function AppendCfgElm(def, elm){
 const isChBox = def.type==='checkbox';
 cfgElms[def.id] = elm;
 const label = CrElm('label', {'innerHTML': isChBox ? def.label : `<div>${def.label}</div>`, 'title': def.alt||'', 'className': `dSpItem ${def.id}`});
 label[isChBox?'prepend':'append'](elm);
 dSidePanel.append(label);
}

function SetKeybind(){
 event.target.innerText = '...';
 document.body.addEventListener('keyup', ApplyKeybind, {once: true});
 document.body.addEventListener('mouseup', CancelKeybind, {once: true});
}

function ApplyKeybind(){
 event.preventDefault();
 if (event.key !== "Escape") tcCfg.keybind = event.key;
 GM_setValue("tcCfg", tcCfg);
 CancelKeybind();
}

function CancelKeybind(){
 cfgElms.keybind.innerText = tcCfg.keybind===' ' ? 'Space' : tcCfg.keybind;
 document.body.removeEventListener('keyup', ApplyKeybind);
 document.body.removeEventListener('mouseup', CancelKeybind);
}

function ResetCfg(){if (confirm('Are you sure?')) GM_setValue("tcCfg", {})}

function MoveCfgDialog(){
 const dialogLeftMargin = `${Math.max(parseInt(getComputedStyle(tcCfgDialog)['margin-left']) + event.movementX, 0)}px`;
 tcCfgDialog.style.marginLeft = `min(100vw - var(--CfgDialogWidth) - 1rem, ${dialogLeftMargin}`;
 GM_setValue('dialogLeftMargin', dialogLeftMargin);
}

function ResizeCfgDialog(){
 const properWidth = getComputedStyle(tcCfgDialog).width==='auto' ? GM_getValue('dialogWidth', '650px') : getComputedStyle(tcCfgDialog).width;
 tcCfgDialog.style.setProperty('--CfgDialogWidth', properWidth);
 GM_setValue('dialogWidth', properWidth);
 tcCfgDialog.style.width = 'min(95vw, var(--CfgDialogWidth))';
}

const tcCfgDialog = CrElm('div', {'className': 'tcCfgDialog hidden', 'style': `--CfgDialogWidth: ${GM_getValue('dialogWidth', '650px')}; width: min(95vw, var(--CfgDialogWidth))${GM_getValue('dialogLeftMargin')?`; margin-left: min(100vw - var(--CfgDialogWidth) - 1rem, ${GM_getValue('dialogLeftMargin')}`:''}`});
new ResizeObserver(ResizeCfgDialog).observe(tcCfgDialog);
const dSidePanel = CrElm('div', {'className': 'dSidePanel'});
const dCloseBtn = CrElm('button', {'className': 'dCloseBtn','innerText': '✖', 'onclick': ToggleCfgDialog});
const dTextarea = CrElm('textarea', {'value': tcCfg.savedAliases, 'oninput': ()=>SetCfgValue('savedAliases', event.target.value)});
cfgElms.savedAliases = dTextarea;
const dSpTitle = CrElm('div', {'innerText': 'TagboxCommands', 'className': 'dSpItem title'});
dSpTitle.addEventListener('pointerdown', ()=>{
 if (document.body.clientWidth > 50 * parseFloat(getComputedStyle(document.documentElement).fontSize)){
  dSpTitle.classList.add('moving');
  window.addEventListener('mousemove', MoveCfgDialog);
  window.addEventListener('mouseup', ()=>{window.removeEventListener('mousemove', MoveCfgDialog); dSpTitle.classList.remove('moving')});
 } else dSidePanel.classList.toggle('expanded');
});
dSidePanel.append(dSpTitle);

for (const def of cfgDefns){
 if (def.type === 'checkbox') AppendCfgElm(def, CrElm('input', {'type': 'checkbox', 'checked': tcCfg[def.id], 'onchange': ()=>SetCfgValue(def.id, event.target.checked)}));
 else if (def.type === 'input') AppendCfgElm(def, CrElm('input', {'value': tcCfg[def.id], 'placeholder': def.val, 'oninput': ()=>SetCfgValue(def.id, def.id==='runDelay' ? Math.max(event.target.value, 0) : event.target.value)}));
 else if (def.type === 'keybind') AppendCfgElm(def, CrElm('button', {'innerText': tcCfg[def.id]===' '?'Space':tcCfg[def.id], 'onclick': SetKeybind}));
}
const dSpDesc = CrElm('div', {'innerHTML': '<div class="auto">Saved automatically</div><br><a href="https://github.com/WaydenceMullins/TagboxCommands">Github/Manual</a><br><br><a href="https://e621.net/forum_topics/62454">Forum thread</a><br><br>', 'className': 'dSpItem description'});
dSpDesc.append(CrElm('button', {'innerText': 'Reset settings', 'onclick': ResetCfg}));
dSidePanel.append(dSpDesc);

tcCfgDialog.append(dSidePanel);
tcCfgDialog.append(dCloseBtn);
tcCfgDialog.append(dTextarea);
document.body.append(tcCfgDialog);


GM_addStyle(`.tcCfgDialog {
 z-index:210;
 position: fixed;
 inset: 0;
 height: calc(100vh - 3rem);
 display: flex;
 border-radius: .25rem;
 background: var(--color-section, steelblue);
 box-shadow: 0 0 .5rem -1px var(--color-background, black);
 color: var(--color-text, white);
 gap: .5rem;
 @media (min-width: 50rem) {margin: auto; min-width: min-content; width: fit-content; max-width: 99vw; padding: .5rem; overflow: hidden; resize: horizontal; .title:before {content: "⇐"} .title:after {content: "⇒"}}
 @media (max-width: 50rem) {width: 100% !important; height: 100% !important; flex-direction: column; margin: 0 !important; .dSidePanel:not(.expanded) .dSpItem:not(.title) {display: none}  .title:before {content: "▶"} .dSidePanel.expanded .title:before {content: "▼"}}
 .dSidePanel {display: flex; flex-direction: column; gap: .25rem; background: var(--color-section-lighten-5, steelblue);
  .title {border-radius: inherit; background: var(--color-section-lighten-10, cadetblue); justify-content: center; user-select: none; cursor: grab}
  .moving {cursor: grabbing}
  .title, label {font-weight: 700; display: flex; gap: .25rem; div {text-align: right; flex: 1; @media (max-width: 50rem) {flex: 0 1 4rem}} input:not([type]) {box-sizing: border-box; width: 3rem; margin-right: 4rem} button {box-sizing: border-box; width: 6rem; margin-right: 1rem}}
  .dSpItem {padding: .25rem .5rem}
  .description {.auto {font-style: italic; display: block; text-align: center} button {display: block; margin: 0 auto}}
 }
 > textarea, .dSidePanel {border-radius: inherit}
 textarea {box-sizing: border-box; resize: none; width: 100%; height: 100%; padding: .1rem .4rem}
 .dCloseBtn {position: absolute; top: 0; right: 0; width: 1.7rem; height: 1.7rem; border-radius: inherit; background-color: inherit; color: var(--color-text, white); font-size: 1.2rem}
 .dCloseBtn:hover {background-color: var(--palette-background-red, red)}
}
.tcCfgDialog.hidden {display: none}`);
