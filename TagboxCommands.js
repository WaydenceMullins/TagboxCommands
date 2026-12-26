// ==UserScript==
// @name         Tagbox Commands 0.2
// @namespace    https://github.com/WaydenceMullins/TagboxCommands
// @version      0.2
// @description  Alias and remove commands for e621
// @author       Waydence
// @icon         https://cdn.jsdelivr.net/gh/WaydenceMullins/TagboxCommands@main/icon64.png
// @match        https://e621.net/*
// @match        https://e926.net/*
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_addValueChangeListener
// @tag          e6
// ==/UserScript==
'use strict';

const csrfToken = document.head.children["csrf-token"]?.attributes.content.value, defaultCfg = {
 'keybind':' ', 'normChr':'', 'rmChr':'-', 'invChr':'__', 'invalidateToRm': false, 'runOnKeydown':true, 'cssAliases':true, 'runDelay':0, 'rmCmdNeedsNoSpace':false,
 'savedAliases': '#basic alias\nloatvi -> looking_at_viewer\n\n#alias with multiple antecedents\nthrquavie\nthquvi tqv -> three-quarter_view\n\n#partial alias\nbro > brown_\n\n#alias with substitution\n*.pen* -> $1_penetrating_$2'
};
let normChEsc, rmChEsc, rmOrNormCh, re_tagsWithRmChr, re_dispEvt, re_poolSet, re_sortGroup, tcCfg, aliasRules, subAlRules;
let cssHref = document.querySelector('link[href^="/users/custom_style.css?md5="]')?.attributes.href.textContent||'/users/custom_style.css', curPostId = document.querySelector('meta[name="post-id"]')?.getAttribute('content')||0;
SetCfg();

unsafeWindow.tcLog = ()=>{console.log(aliasRules, subAlRules, tcCfg)};

if (location.pathname === '/users/settings') document.querySelector('settings-entry[group="customization"] settings-save button')?.addEventListener('click', ()=>GM_setValue("time", Date.now()));
GM_addValueChangeListener("time", SetCfg);

function SetCfg(){
 tcCfg = GM_getValue("tcCfg", defaultCfg);

 normChEsc = RegExp.escape(tcCfg.normChr);
 rmChEsc = RegExp.escape(tcCfg.rmChr);
 rmOrNormCh = `(?:${rmChEsc}|${normChEsc})`;
 re_tagsWithRmChr = new RegExp(`(?<!\\S)${rmChEsc}(\\S+)${tcCfg.runOnKeydown&&tcCfg.rmCmdNeedsNoSpace ? '' : '(?=\\s)'}`,'g');
 re_dispEvt = new RegExp(`(?<!\\S)${rmOrNormCh}?\\$ *(\\S+) *(.*){(.+)}\\??(?!\\S)`,'g');
 re_poolSet = new RegExp(`(?<!\\S)(?:(${rmChEsc})|(${normChEsc}))(?:(set)|(pool)):(\\d+)(?!\\S)`,'gi');
 re_sortGroup = new RegExp(`(.* +|^ *)${rmOrNormCh}?(?:SortTags|(SortGroupTags))( *$| +.*)`,'gm');

 aliasRules = [];
 subAlRules = {};

 aliasRules = aliasRules.concat(ParseAliases(tcCfg.savedAliases, false));

 aliasRules = aliasRules.concat(ParseAliases(decodeURIComponent(location.search.replaceAll('+'," ")).match(/(?<=\S+:" *?\*al\*)[^]+?>[^]+?(?=\*al\* *?")/g)?.join(' '), true));

 EsixRequest({'path': cssHref, 'readMethod': 'text'}, AddCssAliases, undefined, ErrorToast, {'errHead': 'CSS alias error'});
 cssHref = `/users/custom_style.css?v=${Date.now()}`; // bypass browser cache on second and later confing set
}

function AddCssAliases(esixResp){aliasRules = ParseAliases(esixResp.match(/(?<=\/ *?\*al\*)[^]+?>[^]+?(?=\*al\* *?\/)/g)?.join(' '), false).concat(aliasRules)}

function ParseAliases(aliasStr, fromSearch){
 if (!aliasStr) return [];
 aliasStr = aliasStr.replace(/##.*|(?<!\S)-(?!\S)| !important/g, '').replace(/%\s*([^\s{%]*)[^{%]*{([^}]+>[^}]+)}/g, RmParseSubaliases); // remove comments, loose hyphens, and !important added by e6 CSS

 let parsedAlRules = [];

 for (const pRes of aliasStr.matchAll(/(?<alAntcds>[^]*?)(?<alPartial>-?>)(?<alConsqs>[^,\n]*)[,\n]?/g)){
  if (!pRes.groups.alAntcds && !pRes.groups.alPartial && !pRes.groups.alConsqs) continue;

  let alRule = {antcds: AntcdsToRegexp(pRes.groups.alAntcds, pRes.groups.alPartial === '>'), 'partial': pRes.groups.alPartial === '>', 'subAliasRefs': [], 'fromSearch': fromSearch||false};

  const justConsqs = pRes.groups.alConsqs.replace(/% *(\d+[ \d]*){(.*?)}/g, (_, captGrIndexes, subAlRef)=>{
   for (let cGrI of captGrIndexes.match(/\d+/g)){
    cGrI = Math.max(cGrI - 1, 0);
    alRule.subAliasRefs[cGrI] ??= [];
    alRule.subAliasRefs[cGrI] = alRule.subAliasRefs[cGrI].concat(subAlRef.match(/\S+/g));
   }
   return '';
  });
  alRule.consqStd = `${tcCfg.normChr}${justConsqs.match(/(?<!\S)\$.+{.+}(?!\S)|\S+/g).join(` ${tcCfg.normChr}`)}`;
  alRule.consqRm = `${tcCfg.rmChr}${justConsqs.match(/(?<!\S)\$.+{.+}(?!\S)|\S+/g).join(` ${tcCfg.rmChr}`)}`;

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
  for (const newAnt of alAntcds.matchAll(/(?<spType>&r|&t) *(?<spFlags>\S*){(?<spVal>.*?)}|(?<stdTag>\S+)/g)){
   const regExpFlags = newAnt.groups.spFlags?.replace(/(.)(?=.*\1)/g, '') || 'g';
   if (newAnt.groups.spVal && newAnt.groups.spType==='&r') aliasArr.push(new RegExp(`${rmOrNormCh}${newAnt.groups.spVal}`, regExpFlags));
   else if (newAnt.groups.spVal && newAnt.groups.spType==='&t' || newAnt.groups.stdTag) aliasArr.push(new RegExp(`(?<!\\S)${rmOrNormCh}${RegExp.escape(newAnt.groups.spVal||newAnt.groups.stdTag).replaceAll('\\*','(\\S+)')}${isPartial}`, regExpFlags));
  }
  return aliasArr;
 }
 else return [new RegExp(`(?<!\\S)${rmOrNormCh}(?:${alAntcds.match(/\S+/g).map(t=>RegExp.escape(t)).join('|')})${isPartial}`,'g')]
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

function AddRm_PoolSet(match, doRm, doAdd, onSet, onPool, collectionId){
 const link = `<a href="${location.origin+(onSet?/post_sets/:onPool?"/pools/":"/unknown_collection_type/")+collectionId}">${onSet||onPool} #${collectionId}</a>`;

 fetch(location.origin + (onPool ? '/pool_element.json' : onSet ? `/post_sets/${collectionId}/${doRm?'remove_posts.json':doAdd?'add_posts.json':'unknown_prefix'}` : 'unknown_collection_type'), {
  "headers": {"X-CSRF-Token": csrfToken, "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"},
  "method": onSet||doAdd ? 'POST' : 'DELETE',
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
  unsafeWindow.E621?.Toast?.create(`Error  ${doRm?'removing from':doAdd?'adding to':'doing unknown operation on'} ${link}: ${err.message}`, {'html': true, 'type': 'alert'});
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
  else if (esixRq.status) throw new Error(`${esixRq.status} ${esixResp.message||''}`);
 } catch (err){ErrorFn(err.message, errorVars)}
}

function EsixToast(msg, opts, method){unsafeWindow.E621?.Toast?.[method||'notice'](msg, opts||{})}

function ErrorToast(errBody, vars){EsixToast(`${vars.errHead||'Error'}: ${errBody}`, vars.etOpts||{}, 'alert')}

function RmFoundTags(tgtTagbox, tStrHalves, rmArr){
 for (let halfI = 0; halfI < 2; halfI++) tStrHalves[halfI] = tStrHalves[halfI].replace(new RegExp(`(?<!\\S)(${tcCfg.invalidateToRm?'':'?:'}${rmArr.map(tToRm=>RegExp.escape(tToRm)).join('|')})(?!\\S)`,'g'), tcCfg.invalidateToRm?`${tcCfg.invChr}$1`:'');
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
 let setToRm = new Set;

 for (const reqTag of rqVars.tagsToRm){
  for (const respTag of esixResp){
   if (reqTag === respTag.name){
    if (respTag.alias) setToRm.add(respTag.alias);
    if (respTag.implies) for (const implTag of respTag.implies) setToRm.add(implTag);
   }
  }
 }
 for (const respTag of esixResp) if (setToRm.has(respTag.alias)) setToRm.add(respTag.name);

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
     let consq = match.startsWith(tcCfg.rmChr) ? alRule.consqRm : match.startsWith(tcCfg.normChr) ? alRule.consqStd : 'no_prefix';

     if (alRule.subAliasRefs.length){ // run subaliases if there are any
      for (let cGrI = 0; cGrI < captGr.length-2; cGrI++){ // each alias with subaliases has an array with keys to subaliases it can use
       for (const subAlRef of alRule.subAliasRefs[cGrI] || []){ //  %1{genders forms} %2{genders forms} would have [['genders','forms'],['genders','forms']]
        if (subAlRules[subAlRef]?.[captGr[cGrI]]) consq = consq.replaceAll(`$${cGrI+1}`, subAlRules[subAlRef][captGr[cGrI]]);
       }
      }
     }
     return match.replace(antcd, consq);
    });
   }
  }
  tStrHalves[halfIndex] = tStrHalves[halfIndex].replace(re_dispEvt, DispatchEvents);

  if (curPostId && tgtTagbox.getAttribute('data-autocomplete') === 'tag-edit') tStrHalves[halfIndex] = tStrHalves[halfIndex].replace(re_poolSet, AddRm_PoolSet);
 }
 let caretPos = tStrHalves[0].length;

 tgtTagbox.value = tStrHalves.join('').replace(re_sortGroup, (_, befCmd, sortGrCmd, aftCmd, offset)=>{
  let result = (befCmd + aftCmd).split(' ').sort().map((tag,i,arr)=>{return sortGrCmd && i && tag[0]!=arr[i-1][0] ? "\n"+tag : tag}).join(" ").trim();
  caretPos = offset + result.length; //            ^^^ if there is sortgroup cmd, and tgtTagbox isn't the [0] tag in array, and 1st letter is different from previous tag, prepend tag with \n
  return result;
 }).replaceAll('!|!', (_, offset)=>{caretPos = offset; return ''});

 tgtTagbox.selectionStart = tgtTagbox.selectionEnd = caretPos;

 RunRm(tgtTagbox);
}

document.body.addEventListener('input', PreCmdRun);
document.body.addEventListener('keydown', PreCmdRun);

let cmdDelayTimer;
function PreCmdRun(){
 if (!event.target.getAttribute('data-autocomplete')?.startsWith('tag') || event.dispatchedBy === 'tagboxCommands' || !event.target.value?.trim()) return;

 if ((tcCfg.runOnKeydown && event.key===tcCfg.keybind || !tcCfg.runOnKeydown && event.type==='input') && aliasRules.length){
  clearTimeout(cmdDelayTimer);
  cmdDelayTimer = setTimeout(RunCmds, Math.max(tcCfg.runDelay,0)||0, event.target);
 }
 if ((event.key==="Tab" || event.key==="Enter") && event.defaultPrevented) RunRm(event.target);
}

let quadClickTimer, quadClickCount = 0;
document.body.addEventListener('click', detectQuadrupleClick);

function detectQuadrupleClick(){ // can't simply use event.detail - it resets after 3 clicks
 if (event.target.getAttribute('data-autocomplete')?.startsWith('tag')){
  quadClickCount++;
  const elm = event.target;
  clearTimeout(quadClickTimer);
  if (quadClickCount === 4) console.log('DetectQuadClick');
  if (quadClickCount === 5) OpenEditCssAliases();
  quadClickTimer = setTimeout(()=>{quadClickCount = 0}, 500);
 }
}

document.getElementById('posts')?.addEventListener('click', ()=>{ // sets target post in post index edit mode
 if (document.body.children?.page?.getAttribute('data-mode-menu') === 'edit') curPostId = event.target.closest('article.thumbnail')?.getAttribute('data-id') || curPostId;
});

const autocompleteDropdowns = document.body.getElementsByClassName('ui-autocomplete-dropdown');
new MutationObserver(mutRecList=>{
 for (let mutRec of mutRecList) if (Array.from(mutRec.addedNodes).some(node=>{return node.classList?.contains('ui-autocomplete-dropdown')})) for (const elm of autocompleteDropdowns) elm.addEventListener('click', RunRm);
}).observe(document.body, {childList: true});

function OpenEditCssAliases(){window.open(`${location.origin}/users/settings?find=e+d+i+t+++t+c+++css`, '_blank')}

function FocusCssAliases(cssForm, index, delay){setTimeout(()=>{cssForm.selectionStart = cssForm.selectionEnd = index; cssForm.blur(); cssForm.focus()}, delay)}

if (location.search.endsWith('e+d+i+t+++t+c+++css')){
 const cssForm = document.getElementById('user_custom_style');
 const cssAliasDef = cssForm.value.match(/\/ *\*al\*\s*/);
 FocusCssAliases(cssForm, cssForm.value.length, 50);
 FocusCssAliases(cssForm, cssAliasDef.index + cssAliasDef[0].length, 100);
}

function CrElm(elmName, elmProperties, elmAttributes){
 let newElm = Object.assign(document.createElement(elmName), elmProperties);
 for (const attrName in elmAttributes) newElm.setAttribute(attrName, elmAttributes[attrName]);
 return newElm;
}

function CrSidePanelElm(){
}

const tcCfgDialog = CrElm('div', {'id': 'tcCfgDialog'});
const dSidePanel = CrElm('div');
const dTextarea = CrElm('textarea');
tcCfgDialog.append(dSidePanel);
tcCfgDialog.append(dTextarea);
document.body.append(tcCfgDialog);
//document.body.addEventListener('mousemove', ()=>console.log(event.clientX, event.clientY));

//GM_addStyle(`#tcCfgDialog {
//z-index:300; position:fixed; inset:0; margin:auto; width: fit-content; height: calc(100vh - 3rem); display: flex; flex-direction: row; overflow: hidden; resize: horizontal;
//textarea {resize: none; width: 100%}
//}`);
