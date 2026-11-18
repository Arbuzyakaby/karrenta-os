import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reconcile} from '../web/core/reconcile.js';
import {prepareRestore} from '../web/core/backup.js';
import {createKNFS} from '../web/core/knfs.js';

test('independent records merge and a stale editor cannot replace a note',()=>{
  const base={files:[{id:'a',content:'original'}]};
  const left={files:[...base.files,{id:'b',content:'first'}]};
  const right={files:[...base.files,{id:'c',content:'second'}]};
  assert.deepEqual(reconcile(base,left,right).files.map(f=>f.id),['a','c','b']);
  const edit = content=>({files:[{id:'a',content}]});
  assert.throws(()=>reconcile(base,edit('first'),edit('second')));
  assert.throws(()=>reconcile(base,edit('first'),{files:[]}));
});
test('restore migrates legacy notes, keeps event metadata and rejects a broken tree',()=>{
  const backup={notes:[{title:'Old',body:'Original'}],files:[],tasks:[],settings:{name:'User'},
    events:[{id:'e',title:'Meet',date:'2026-11-18',location:'Office',participants:['Me']}]};
  const result=prepareRestore(backup);
  assert.deepEqual(result.events,backup.events);
  assert.equal(result.files.find(f=>f.id===result.notes[0].fileId).content,'Original');
  assert.equal(backup.files.length,0);
  assert.throws(()=>prepareRestore({...backup,files:[{id:'x',name:'x',type:'folder',parent:'x'}]}));
});
test('desktop copy and move retain KNFS semantics and roll back a failed batch',()=>{
  const state=prepareRestore({notes:[],files:[{id:'d',type:'text',parent:'home',name:'memo.txt',content:'hello'}]});
  const fs=createKNFS(state);
  const [copy]=fs.toDesktop(['d']);
  assert.notEqual(copy.id,'d');assert.equal(fs.read(copy.id),'hello');
  assert.throws(()=>fs.toDesktop(['d','missing'],'move'));
  assert.equal(fs.get('d').parent,'home');
  fs.toDesktop(['d'],'move');
  assert.equal(fs.get('d').parent,state.desktopFolder);
  assert.equal(fs.get('d').name,'memo (1).txt');
});
