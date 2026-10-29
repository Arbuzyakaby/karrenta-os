export function resolveAddress(value, engine = 'google') {
  const input = String(value || '').trim();
  if (!input) return null;
  if (/^karrenta:\/\/(start|guide|discover|history|bookmarks)$/.test(input)) return input;
  if (/^[a-z][a-z\d+.-]*:/i.test(input) && !/^https?:\/\//i.test(input)) return null;
  let url;
  if (/^https?:\/\//i.test(input)) url = input;
  else if (/^(localhost|(?:[a-z\d-]+\.)+[a-z\d-]{2,})(:\d+)?([/?#].*)?$/i.test(input)) url = 'https://' + input;
  else return (engine === 'duckduckgo' ? 'https://duckduckgo.com/?q=' : 'https://www.google.com/search?q=') + encodeURIComponent(input);
  try { const parsed = new URL(url); return parsed.username || parsed.password ? null : parsed.href; } catch { return null; }
}
export function siteLabel(url) {
  if (url.startsWith('karrenta://')) return ({start:'Новая вкладка',guide:'Руководство',discover:'Karrenta',history:'История',bookmarks:'Закладки'})[url.slice(11)] || 'Karrenta';
  try { const parsed = new URL(url); return parsed.hostname.replace(/^www\./, ''); } catch { return 'Страница'; }
}
