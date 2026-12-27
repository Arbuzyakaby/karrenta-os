import test from 'node:test';
import assert from 'node:assert/strict';
import { fileCatalog, prepareLibrary, collections, route, choose } from '../web/apps/files/catalog.js';
import { renderStudio, applyBrush } from '../web/apps/paint/studio.js';
import { TOOL_DEFAULTS } from '../web/apps/paint/engine.js';
import { completeFocus } from '../web/apps/focus/clock.js';
import { materialColors } from '../web/ui/material.js';
import { migrateState } from '../web/core/migrations.js';
import { styleSnapshot, importStyle } from '../web/ui/customization.js';

const files = [
  {id:'a', parent:'home', type:'folder', name:'Фото'},
  {id:'b', parent:'a', type:'folder', name:'Осень'},
  {id:'c', parent:'b', type:'text', name:'Полёт', content:'Море', favorite:true, lastOpened:15},
  {id:'d', parent:'home', type:'text', name:'Полёт над морем', deleted:true},
  {id:'e', parent:'home', type:'text', name:'Полёт над морем'}
];
test('search traverses subfolders, folds ё and excludes unrelated and deleted files', () => {
  const cat = fileCatalog(files);
  const view = prepareLibrary({folder:'a'}, {}, cat);
  view.query = '  МОРЕ полет ';
  assert.deepEqual(collections(cat, view, {}, []).flatMap(g => g.items.map(f=>f.id)), ['c']);
  assert.deepEqual(cat.path('b').map(f=>f.id), ['home','a','b']);
  const cycle = fileCatalog([{...files[0],parent:'b'}, files[1]]);
  assert.deepEqual(cycle.descend('a').map(f=>f.id), ['b']);
  assert.equal(cycle.path('b').length,3);
});
test('pinned, recent and favorite sections do not duplicate items', () => {
  const v = prepareLibrary({}, {}, fileCatalog(files));
  const groups = collections(fileCatalog(files),v,{},['a','a','d']);
  assert.deepEqual(groups.flatMap(g => g.items.map(f=>f.id)), ['a','c']);
});
test('tabs retain their own search, sort and history through branching and closing', () => {
  const v = prepareLibrary({}, {}, fileCatalog(files));
  route(v,'visit','a'); route(v,'visit','b');
  v.query='море'; v.dir='desc';
  route(v,'add','home'); v.query='осень'; v.dir='asc';
  route(v,'switch',0);
  assert.deepEqual([v.folder,v.query,v.dir],['b','море','desc']);
  route(v,'step',-1); route(v,'visit','favorites'); route(v,'step',1);
  assert.equal(v.folder,'favorites');
  route(v,'close',0);
  assert.deepEqual([v.folder,v.query,v.dir],['home','осень','asc']);
  choose(v,['a','e'],'e',false,false); choose(v,['a','e'],'a',true,false);
  assert.deepEqual(v.selected,['a','e']);
  route(v,'visit','a');
  assert.deepEqual(v.selected,[]);
});
test('legacy profiles keep their original shell, style imports preserve personal settings', () => {
  const old = migrateState({schemaVersion:6, files:[], settings:{}, styleProfiles:[{settings:{}}]});
  assert.equal(old.settings.design,'astrasky');
  assert.equal(old.styleProfiles[0].settings.design,'astrasky');
  const current = {name:'Гость',wifi:false,autoLaunch:['paint'],design:'mosaic'};
  const changes = {...current,design:'material',wifi:true,autoLaunch:['files'],name:'А'};
  const style = styleSnapshot(changes);
  assert.equal(style.design,'material');
  assert.equal('wifi' in style || 'autoLaunch' in style,false);
  const result = importStyle({kind:'karrenta-style',settings:changes}, current);
  assert.deepEqual([result.design,result.name,result.wifi,result.autoLaunch],['material','Гость',false,['paint']]);
});
test('primary and surface text stay legible in both modes even with extreme accents', () => {
  function luminance(hex) {
    return hex.slice(1).match(/../g).reduce((sum,byte,i)=>{
      const x = parseInt(byte,16)/255;
      return sum + [0.2126,0.7152,0.0722][i]*(x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
    },0);
  }
  for (const dark of [true,false]) for (const seed of ['#ffffff','#000000','#ffef00','#155acb']) {
    const c = materialColors(seed,dark,false);
    for(const pair of [[c.primary,c.onPrimary],[c.surface,c.onSurface]]) {
      const [a,b] = pair.map(luminance).sort((x,y)=>x-y);
      assert.ok((b+0.05)/(a+0.05)>=4.5);
    }
  }
});
test('album workspaces expose every tool, brush presets do not overwrite pencil settings', () => {
  const state = {options:structuredClone(TOOL_DEFAULTS), primary:'#123456', secondary:'#ffffff',recent:[]};
  applyBrush(state,'wash');
  assert.equal(state.options.brush.size,48);
  assert.deepEqual(state.options.pencil,TOOL_DEFAULTS.pencil);
  const doc = {w:1200,h:800,name:'<x>',active:0,layers:[{name:'Фон'}],history:{}};
  const board = renderStudio(state,doc,[],'mosaic'), paper = renderStudio(state,doc,[],'material');
  for(const html of [board,paper]) {
    assert.equal(html.match(/data-extra="pa-tool"/g).length,14);
    assert.ok(!html.includes('<x>'));
  }
  assert.ok(board.indexOf('art-tools') < board.indexOf('pa-canvas'));
  assert.ok(paper.indexOf('art-tools') > paper.indexOf('pa-canvas'));
});
test('long focus sessions count 50 minutes, breaks do not add time', () => {
  const f={sessions:1,mode:'long',duration:3000,endAt:1};
  completeFocus(f,2); completeFocus(f,2);
  assert.equal(f.totalSeconds,4500);
  f.mode='break';f.endAt=3;completeFocus(f,4);
  assert.equal(f.totalSeconds,4500);
});
