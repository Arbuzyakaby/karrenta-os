import { ui, api } from './extras-shared.js';
import { icon } from '../ui/icons.js';

let paintImage=null;
export function renderPaint() {
  const p=ui.paint;
  return `<div class="paint-layout"><div class="paint-toolbar app-toolbar"><div class="paint-colors">${['#42684b','#9ab08b','#d2b079','#c67f6a','#788ba5','#393d3a','#ffffff'].map(color=>`<button data-extra="paint-color" data-id="${color}" style="--swatch:${color}" class="${p.color===color?'selected':''}" aria-label="Цвет ${color}"></button>`).join('')}<input type="color" aria-label="Свой цвет" value="${p.color}" data-extra-field="paint-color"></div><label class="brush-size">Кисть <input type="range" min="1" max="36" value="${p.size}" data-extra-field="paint-size" aria-label="Размер кисти"></label></div><div class="paint-stage"><canvas width="1200" height="800" aria-label="Холст для рисования" tabindex="0"></canvas></div><footer class="paint-footer"><span>Альбом <small>1200 × 800</small></span><div><button class="icon-button" data-extra="paint-undo" aria-label="Отменить штрих">${icon('back')}</button><button class="icon-button" data-extra="paint-clear" aria-label="Очистить холст">${icon('trash')}</button><button class="soft-button" data-extra="paint-save">${icon('save')}В галерею</button></div></footer></div>`;
}
export function paintClick(action, key, root) {
  if(action==='paint-color'){ui.paint.color=key;api.refresh('paint');}
  if(action==='paint-undo'){if(ui.paint.history.length){paintImage=ui.paint.history.pop();api.refresh('paint');}}
  if(action==='paint-clear'){const canvas=root.querySelector('canvas');ui.paint.history.push(canvas.toDataURL());paintImage=null;api.refresh('paint');}
  if(action==='paint-save'){
    const src=paintImage||root.querySelector('canvas').toDataURL('image/png');const name='Эскиз '+new Date().toLocaleTimeString('ru-RU')+'.png';
    api.fs.importFile({name,type:'image',src},'pictures');api.refresh('gallery');api.refresh('files');api.toast('Эскиз сохранён в галерею');
  }
}
export function bindPaint(root) {
  const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d');
  ctx.fillStyle='#fcfbf4';ctx.fillRect(0,0,canvas.width,canvas.height);
  if(paintImage){const image=new Image();image.onload=()=>{if(canvas.isConnected)ctx.drawImage(image,0,0);};image.src=paintImage;}
  const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height];};
  canvas.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();ui.paint.history.push(canvas.toDataURL());if(ui.paint.history.length>12)ui.paint.history.shift();ui.paint.drawing=true;canvas.setPointerCapture(e.pointerId);ctx.strokeStyle=ui.paint.color;ctx.lineWidth=ui.paint.size;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();const [x,y]=point(e);ctx.moveTo(x,y);ctx.lineTo(x+.01,y+.01);ctx.stroke();};
  canvas.onpointermove=e=>{if(!ui.paint.drawing)return;ctx.lineTo(...point(e));ctx.stroke();};
  const finish=()=>{if(ui.paint.drawing){ui.paint.drawing=false;paintImage=canvas.toDataURL();}};
  canvas.onpointerup=finish;canvas.onpointercancel=finish;canvas.onlostpointercapture=finish;
}
