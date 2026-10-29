export function compareVersions(a,b) {
  const pattern=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
  if(!pattern.test(a)||!pattern.test(b))throw new Error('Invalid version');
  const left=a.split('.').map(Number),right=b.split('.').map(Number);
  for(let i=0;i<3;i++)if(left[i]!==right[i])return Math.sign(left[i]-right[i]);
  return 0;
}
export function updateAvailable(current,latest){const comparison=compareVersions(latest.version,current.version);return comparison>0||(comparison===0&&latest.build!==current.build);}
