import { CATALOG_URL, FALLBACK_MODELS } from './config.mjs';

// Список моделей берётся из публичного каталога OpenRouter. Берём только модели, которые умеют вызывать инструменты и отвечают текстом.
export async function fetchCatalog(fetchImpl = fetch) {
  const res = await fetchImpl(CATALOG_URL, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Каталог недоступен: ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.data)) throw new Error('Некорректный каталог моделей');
  return data.data
    .filter(item => (item.supported_parameters || []).includes('tools') && !item.id.endsWith(':batch') && (!item.architecture?.output_modalities || item.architecture.output_modalities.includes('text')))
    .map(item => ({ id: item.id, label: item.name || item.id, provider: item.id.split('/')[0], price: Number(item.pricing?.prompt || 0) * 1e6, context: item.context_length || 0 }))
    .sort((a, b) => a.provider.localeCompare(b.provider) || a.label.localeCompare(b.label));
}
export function pickDefault(list) {
  const wanted = process.env.OPENROUTER_MODEL;
  if (wanted && list.some(model => model.id === wanted)) return wanted;
  return list.some(model => model.id === FALLBACK_MODELS[0].id) ? FALLBACK_MODELS[0].id : (list[0]?.id || FALLBACK_MODELS[0].id);
}
