export function compareVersions(a,b) {
  const pattern=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
  if(!pattern.test(a)||!pattern.test(b))throw new Error('Invalid version');
  const left=a.split('.').map(Number),right=b.split('.').map(Number);
  for(let i=0;i<3;i++)if(left[i]!==right[i])return Math.sign(left[i]-right[i]);
  return 0;
}
export function isLegacyCalVer2612(version) {
  return typeof version === 'string' && /^26\.12\.\d+$/.test(version);
}
export function updateAvailable(current,latest){
  const comparison=compareVersions(latest.version,current.version);
  const curLegacy=isLegacyCalVer2612(current.version);
  const latLegacy=isLegacyCalVer2612(latest.version);
  if(curLegacy&&!latLegacy&&compareVersions(latest.version,'6.2.0')>=0)return true;
  if(!curLegacy&&compareVersions(current.version,'6.2.0')>=0&&latLegacy)return false;
  if(Array.isArray(latest.history)&&latest.version!==current.version&&latest.history.some((entry,idx)=>idx>0&&entry?.version===current.version))return true;
  return comparison>0||(comparison===0&&latest.build!==current.build);
}
