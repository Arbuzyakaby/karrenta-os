import {test} from 'node:test';
import assert from 'node:assert/strict';
import { resolveAddress, siteLabel, closeBrowserTab } from '../web/apps/browser/routing.js';
import { mergeBackup } from '../web/core/backup.js';
import { resizeBounds, elementBounds } from '../web/system/geometry.js';
import { focusRemaining, completeFocus } from '../web/apps/focus/clock.js';
import { normalizeAppearance, importStyle, styleSnapshot, appearanceDefaults } from '../web/ui/customization.js';
test('Google search produces an external HTTPS URL, preserving Russian and special characters',()=>{
  assert.equal(resolveAddress('матовое стекло & окна'), 'https://www.google.com/search?q=%D0%BC%D0%B0%D1%82%D0%BE%D0%B2%D0%BE%D0%B5%20%D1%81%D1%82%D0%B5%D0%BA%D0%BB%D0%BE%20%26%20%D0%BE%D0%BA%D0%BD%D0%B0');
  assert.equal(resolveAddress('google.com'),'https://google.com/');
  assert.equal(resolveAddress('karrenta://bookmarks'),'karrenta://bookmarks');
  assert.equal(siteLabel('karrenta://history'),'История');
  assert.ok(resolveAddress('hello','duckduckgo').startsWith('https://duckduckgo.com/'));
  for(const bad of ['javascript:alert(1)','file:///C:/','data:text/html,test','https://user:password@example.com','karrenta://unsafe'])assert.equal(resolveAddress(bad),null);
});
test('backup merge preserves current data and nested folder relationships, and is repeatable',()=>{
  const state={files:[{id:'a',name:'Original',parent:'home',type:'folder'}],notes:[{id:'n',title:'My note',body:'Keep me'}],tasks:[]};
  const data={files:[{id:'a',name:'Different',parent:'home',type:'folder'},{id:'b',name:'Child.txt',parent:'a',type:'text',content:'hello'}],notes:[{id:'n',title:'Imported',body:'More',fileId:'b'}],tasks:[{title:'Plan',due:'2026-10-30'}]};
  let n=0;mergeBackup(state,data,()=>`new-${++n}`);
  assert.equal(state.files[0].name,'Original');assert.equal(state.notes[0].body,'Keep me');
  assert.equal(state.files[2].parent,state.files[1].id);assert.equal(state.notes[1].fileId,state.files[2].id);
  const count=state.files.length;mergeBackup(state,data,()=>`repeat-${++n}`);assert.equal(state.files.length,count);
  const snapshot=structuredClone(state);mergeBackup(state,snapshot,()=>`copy-${++n}`);assert.deepEqual(state,snapshot);
  assert.throws(()=>mergeBackup(state,{files:[]}));
});
test('all resizing edges remain within the desktop and preserve opposite edges',()=>{
  const rect={left:250,top:150,width:600,height:420},vp={width:1440,height:900};
  for(const edge of ['n','s','e','w','ne','nw','se','sw'])for(const delta of [-2000,-70,0,80,2000]){
    const r=resizeBounds(rect,edge,delta,delta,vp);
    assert.ok(r.left>=8&&r.top>=48&&r.left+r.width<=1432&&r.top+r.height<=800);
    assert.ok(r.width>=320&&r.height>=300);
    if(edge.includes('w'))assert.equal(r.left+r.width,850);
    if(edge.includes('n'))assert.equal(r.top+r.height,570);
  }
});
test('focus clock survives serialized reload and sleeping tabs, counts each completion once',()=>{
  const focus=JSON.parse(JSON.stringify({mode:'long',duration:3000,endAt:100000,remaining:3000,sessions:2}));
  assert.equal(focusRemaining(focus,65000),35);
  assert.equal(completeFocus(focus,65000),null);
  assert.equal(completeFocus(focus,160000),'long');
  assert.equal(focus.sessions,3);assert.equal(focus.remaining,0);
  assert.equal(completeFocus(focus,200000),null);assert.equal(focus.sessions,3);
  Object.assign(focus,{mode:'break',endAt:300000});
  assert.equal(completeFocus(focus,300001),'break');assert.equal(focus.sessions,3);
  Object.assign(focus,{endAt:null,remaining:95});assert.equal(focusRemaining(focus,500000),95);
});
test('customization clamps invalid inputs and imports only appearance, preserving personal settings',()=>{
  const normalized=normalizeAppearance({accent:'url(unsafe)',rounding:1000,textSize:12,dockSize:-1,clockZone:'invalid',pinnedApps:['notes','notes','__proto__','unsafe']});
  assert.equal(normalized.accent,appearanceDefaults.accent);assert.equal(normalized.rounding,24);assert.equal(normalized.textSize,100);assert.equal(normalized.dockSize,36);assert.equal(normalized.clockZone,'Europe/Minsk');assert.deepEqual(normalized.pinnedApps,['notes']);
  const current={name:'Personal',volume:30,brightness:90,accent:'#53724f'};
  const imported=importStyle({kind:'karrenta-style',settings:{name:'Override',volume:0,accent:'#527f88',clockFormat:'12',wallpaper:'invalid'}},current);
  assert.equal(imported.name,'Personal');assert.equal(imported.volume,30);assert.equal(imported.accent,'#527f88');assert.equal(imported.clockFormat,'12');assert.equal(imported.wallpaper,'sage');
  assert.equal(styleSnapshot({...current,customWallpaper:'https://external.example/image.png'}).customWallpaper,undefined);
  assert.throws(()=>importStyle({kind:'other'},current));
  assert.equal(importStyle({kind:'karrenta-style',settings:{wallpaper:'sand'}},{...current,customWallpaper:'data:image/png;base64,old'}).customWallpaper,undefined);
});
test('hidden and minimized windows retain their inline geometry',()=>{
  const rect=elementBounds({offsetLeft:0,offsetTop:0,offsetWidth:0,offsetHeight:0,style:{left:'200px',top:'110px',width:'720px',height:'510px'}});
  assert.deepEqual(rect,{left:200,top:110,width:720,height:510});
});
test('closing background browser tabs preserves the active page',()=>{
  for(const [active,closing,wanted] of [[1,0,'B'],[1,2,'B'],[1,1,'C'],[2,2,'B']]){
    const browser={tabs:['A','B','C'].map(url=>({url})),active};closeBrowserTab(browser,closing);assert.equal(browser.tabs[browser.active].url,wanted);
  }
  const last={tabs:[{url:'A'}],active:0};closeBrowserTab(last,0);assert.equal(last.tabs[0].url,'karrenta://start');
});
