export function genieFrames(rect,target,side='bottom',restoring=false){
  const dx=target.x-(rect.left+rect.width/2),dy=target.y-(rect.top+rect.height/2);
  const full='polygon(0% 0%, 50% 0%, 100% 0%, 100% 50%, 100% 100%, 50% 100%, 0% 100%, 0% 50%)';
  const shapes={bottom:'polygon(0% 0%, 50% 0%, 100% 0%, 84% 48%, 56% 100%, 50% 100%, 44% 100%, 16% 48%)',left:'polygon(0% 44%, 52% 16%, 100% 0%, 100% 50%, 100% 100%, 52% 84%, 0% 56%, 0% 50%)',right:'polygon(0% 0%, 48% 16%, 100% 44%, 100% 50%, 100% 56%, 48% 84%, 0% 100%, 0% 50%)'};
  const horizontal=side!=='bottom';
  const frames=[
    {offset:0,transform:'translate(0px,0px) scale(1,1)',clipPath:full,opacity:1},
    {offset:.3,transform:`translate(${dx*.04}px,${dy*.04}px) scale(${horizontal?'1,.96':'.96,1'})`,clipPath:shapes[side]||shapes.bottom,opacity:1},
    {offset:.64,transform:`translate(${dx*.48}px,${dy*.48}px) scale(${horizontal?'.48,.24':'.24,.48'})`,clipPath:shapes[side]||shapes.bottom,opacity:.95},
    {offset:1,transform:`translate(${dx}px,${dy}px) scale(.025,.025)`,clipPath:shapes[side]||shapes.bottom,opacity:0},
  ];
  return restoring?frames.slice().reverse().map(f=>({...f,offset:1-f.offset})):frames;
}
