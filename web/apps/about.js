import { release } from '../core/release.js';
import { icon, appIcon } from '../ui/icons.js';

export function renderAbout() {
  return `<div class="as-aboutapp"><div class="as-aboutapp-sky" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="as-aboutapp-card">${appIcon('about', 'as-aboutapp-icon')}<h1>KarrentaOS</h1><span class="as-about-version">${release.version} · ${release.codename}</span><p>Ясного неба над вашими делами.</p><small>Выдуманная операционная система в вашем браузере.<br>Заметки, файлы и настройки хранятся на этом устройстве.</small><div class="as-actions"><button class="primary-button" data-open="settings">${icon('settings')}Настройки</button><button class="soft-button" data-open="files">${icon('explorer')}Проводник</button></div><span class="as-aboutapp-copy">© 2026 Karrenta</span></div></div>`;
}
