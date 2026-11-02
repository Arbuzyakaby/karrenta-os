import { release } from '../core/release.js';
import { icon } from '../ui/icons.js';

export function renderAbout() { return `<div class="about-layout"><span class="about-mark">k.</span><h1>KarrentaOS</h1><span class="version-badge">${release.version} · ${release.codename}</span><p>Немного тишины.<br>Больше возможностей.</p><small>Выдуманная операционная система в вашем браузере.<br>Заметки, файлы и настройки сохраняются на этом устройстве.</small><button class="soft-button" data-open="settings">Освоиться в пространстве ${icon('chevron')}</button><span class="about-copyright">© 2026 Karrenta</span></div>`; }
