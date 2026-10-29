import { local, api } from '../shared.js';
import { resolveAddress, closeBrowserTab } from './routing.js';
import { renderBrowserView } from './view.js';

function currentTab() { return local.browser.tabs[local.browser.active]; }
export function navigateBrowser(value) {
  const url = resolveAddress(value,api.state.browser.engine);
  if (!url) {api.toast('Введите адрес сайта или поисковый запрос');return;}
  const tab = currentTab(); tab.url = url; tab.history = tab.history.slice(0, tab.position + 1); tab.history.push(url); tab.position++;
  tab.embedded=false;
  if(!url.startsWith('karrenta://')) {
    api.state.browser.history=[{url,at:Date.now()},...api.state.browser.history.filter(x=>x.url!==url)].slice(0,60);
    const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.click();
  }
  saveBrowser();
}
export function saveBrowser(){api.state.browser.tabs=local.browser.tabs;api.state.browser.active=local.browser.active;api.persist();}
export function renderBrowser() { return renderBrowserView(api,local.browser); }
export function browserClick(id, e, root, action, key, file) {
  if (action === 'browser-nav') { navigateBrowser(key); api.refresh('browser'); }
  if (action === 'browser-new') { local.browser.tabs.push({ url: 'karrenta://start', history: ['karrenta://start'], position: 0 }); local.browser.active = local.browser.tabs.length - 1; api.refresh('browser'); }
  if (action === 'browser-tab') { local.browser.active = Number(key); api.refresh('browser'); }
  if (action === 'browser-close') { closeBrowserTab(local.browser,Number(key));api.refresh('browser'); }
  if (action === 'browser-back' && currentTab().position > 0) { const t = currentTab(); t.url = t.history[--t.position]; api.refresh('browser'); }
  if (action === 'browser-forward' && currentTab().position < currentTab().history.length - 1) { const t = currentTab(); t.url = t.history[++t.position]; api.refresh('browser'); }
  if (action === 'browser-refresh') api.refresh('browser');
  if (action === 'browser-embed'){currentTab().embedded=true;api.refresh('browser');}
  if (action === 'browser-bookmark') {const url=currentTab().url;const b=api.state.browser.bookmarks;api.state.browser.bookmarks=b.includes(url)?b.filter(x=>x!==url):[url,...b];saveBrowser();api.refresh('browser');}
  if(action.startsWith('browser-'))saveBrowser();
}
