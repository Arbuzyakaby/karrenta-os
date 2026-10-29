export function resolveAddress(value, engine = 'google') {
  const input = String(value || '').trim();
  if (!input) return null;
  if (/^karrenta:\/\/(start|guide|discover|history|bookmarks|downloads)$/.test(input)) return input;
  if (/^[a-z][a-z\d+.-]*:/i.test(input) && !/^https?:\/\//i.test(input)) return null;
  let url;
  if (/^https?:\/\//i.test(input)) url = input;
  else if (/^(localhost|(?:[a-z\d-]+\.)+[a-z\d-]{2,})(:\d+)?([/?#].*)?$/i.test(input)) url = 'https://' + input;
  else return (engine === 'duckduckgo' ? 'https://duckduckgo.com/?q=' : 'https://www.google.com/search?q=') + encodeURIComponent(input);
  try { const parsed = new URL(url); return parsed.username || parsed.password ? null : parsed.href; } catch { return null; }
}
export function siteLabel(url) {
  if (url.startsWith('karrenta://')) return ({start:'Новая вкладка',guide:'Руководство',discover:'Karrenta',history:'История',bookmarks:'Закладки',downloads:'Загрузки'})[url.slice(11)] || 'Karrenta';
  try { const parsed = new URL(url); return parsed.hostname.replace(/^www\./, ''); } catch { return 'Страница'; }
}
export function closeBrowserTab(browser,index) {
  if(!Number.isInteger(index)||index<0||index>=browser.tabs.length)return;
  browser.tabs.splice(index,1);
  if(index<browser.active)browser.active--;
  if(!browser.tabs.length)browser.tabs.push({url:'karrenta://start',history:['karrenta://start'],position:0});
  browser.active=Math.max(0,Math.min(browser.active,browser.tabs.length-1));
}
