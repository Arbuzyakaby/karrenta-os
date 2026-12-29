const KNFS_MAX = 2 * 1024 * 1024;
const KNFS_TEXT = /\.(txt|md|json|csv|js|mjs|py|css|html|log|xml|ya?ml|ts|ini)$/i;
const KNFS_IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i;

export function canImport(file) {
  return file.size <= KNFS_MAX && (KNFS_TEXT.test(file.name) || KNFS_IMAGE.test(file.name));
}

export async function readImport(file) {
  if (!canImport(file)) throw new Error('Выберите текстовый файл или изображение до 2 МБ');
  if (KNFS_TEXT.test(file.name)) return { name: file.name, type: 'text', content: await file.text() };
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return { name: file.name, type: 'image', src };
}
