use crate::agent::config::APPS;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::sync::OnceLock;

const SECTIONS: &[&str] = &[
    "personalization",
    "desktop",
    "dock",
    "windows",
    "explorer",
    "notifications",
    "display",
    "sound",
    "motion",
    "accessibility",
    "time",
    "privacy",
    "apps",
    "telemetry",
    "developer",
    "system",
];

const SETTING_KEYS: &[&str] = &[
    "theme", "accent", "wallpaper", "font", "fontWeight", "density",
    "mosaicPalette", "mosaicGridGap", "mosaicLiveTiles",
    "wallpaperDim", "wallpaperFit",
    "showClock", "showGreeting", "desktopGreeting", "showSignature", "widgets", "showLabels",
    "desktopIcons", "desktopApps",
    "trayClock", "traySeconds", "trayShowSearch", "trayShowStatus", "trayShowNotifications", "trayShowAgent",
    "hotCornerTL", "hotCornerTR", "hotCornerBL", "hotCornerBR",
    "dockPosition", "dockSize", "dockLabels", "dockTooltips", "dockLauncher", "dockTrash", "dockClick", "pinnedApps",
    "windowButtonsSide", "titleAlign", "titlebarDoubleClick", "snapQuarters", "inactiveDim", "restoreWindows",
    "explorerStart", "explorerView", "explorerGroup", "explorerOpenFolders", "explorerSingleClick",
    "explorerExtensions", "explorerCheckboxes", "explorerFoldersFirst", "explorerNavPane",
    "explorerDetailsPane", "explorerPreviewPane", "explorerStatusBar", "explorerTabs", "explorerCompact",
    "explorerShowRecent", "explorerShowFavorites", "explorerShowDrives", "explorerFullPath", "explorerConfirmDelete",
    "dnd", "notifyBanners", "notifyPosition", "notifyDuration", "notifyBadges", "notifySound",
    "brightness", "nightLight", "nightLightStrength", "colorFilter", "uiScale", "textSize",
    "volume", "uiSounds", "soundVolume", "motion", "touchMode", "contrast", "focusRing", "scrollbars",
    "letterSpacing", "underlineLinks", "language", "clockFormat", "clockZone", "dateStyle", "weekStart",
    "trackRecent", "autoLock", "lockOnStart", "hideNotificationText", "startupApps", "appsOpenMaximized",
    "telemetryEnabled", "telemetryInterval", "devOutlines", "devFps", "devBuild", "wifi", "bluetooth",
];

fn str_prop(description: &str, max_length: u64) -> Value {
    json!({ "type": "string", "description": description, "maxLength": max_length })
}

fn tool(name: &str, description: &str, properties: Value, required: &[&str]) -> Value {
    json!({
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": properties,
                "required": required,
                "additionalProperties": false
            }
        }
    })
}

pub fn all_tools() -> &'static Vec<Value> {
    static TOOLS: OnceLock<Vec<Value>> = OnceLock::new();
    TOOLS.get_or_init(|| {
        let path_prop = str_prop("Путь KNFS, абсолютный /home/guest/… либо относительно /home/guest", 2000);
        let win_id = str_prop("id окна из window_list, например notes или notes~2", 40);
        let step_schema = json!({
            "type": "object",
            "properties": {
                "title": str_prop("Шаг", 120),
                "status": { "type": "string", "enum": ["pending", "active", "done", "failed"] },
                "substeps": {
                    "type": "array",
                    "maxItems": 6,
                    "items": {
                        "type": "object",
                        "properties": {
                            "title": str_prop("Подшаг", 100),
                            "status": { "type": "string", "enum": ["pending", "active", "done", "failed"] }
                        },
                        "required": ["title", "status"],
                        "additionalProperties": false
                    }
                }
            },
            "required": ["title", "status"],
            "additionalProperties": false
        });

        vec![
            // KNFS_TOOLS
            tool("file_list", "Список файлов и папок KNFS", json!({ "path": path_prop }), &[]),
            tool("file_search", "Поиск в названиях и содержимом файлов KNFS", json!({ "query": str_prop("Поисковый запрос", 200) }), &["query"]),
            tool("file_read", "Чтение текстового файла KNFS порциями", json!({ "path": path_prop, "offset": { "type": "integer", "minimum": 0 }, "limit": { "type": "integer", "minimum": 1, "maximum": 6000 } }), &["path"]),
            tool("file_write", "Создать или записать текстовый файл KNFS", json!({ "path": path_prop, "text": str_prop("Текст файла", 20000), "append": { "type": "boolean" } }), &["path", "text"]),
            tool("file_mkdir", "Создать папку KNFS", json!({ "path": path_prop }), &["path"]),
            tool("file_move", "Переместить или переименовать объект KNFS", json!({ "path": path_prop, "destination": path_prop }), &["path", "destination"]),
            tool("file_copy", "Скопировать файл или папку KNFS", json!({ "path": path_prop, "destination": path_prop }), &["path", "destination"]),
            tool("file_trash", "Переместить файл или папку KNFS в восстанавливаемую корзину", json!({ "path": path_prop }), &["path"]),
            tool("file_restore", "Восстановить объект KNFS по id из результата file_trash", json!({ "id": str_prop("ID удалённого объекта", 200) }), &["id"]),
            tool("file_open", "Открыть файл KNFS в приложении", json!({ "path": path_prop }), &["path"]),
            tool("task_update", "Изменить название, срок, важность или выполнение задачи", json!({ "id": str_prop("ID задачи", 200), "title": str_prop("Название", 200), "due": str_prop("YYYY-MM-DD или пустая строка", 10), "priority": { "type": "boolean" }, "done": { "type": "boolean" } }), &["id"]),
            tool("calendar_update", "Изменить событие календаря", json!({ "id": str_prop("ID события", 200), "date": str_prop("YYYY-MM-DD", 10), "time": str_prop("HH:MM или пустая строка", 5), "title": str_prop("Название", 200) }), &["id"]),
            tool("calendar_delete", "Удалить выбранное событие календаря", json!({ "id": str_prop("ID события", 200) }), &["id"]),

            // Core app tools
            tool("open_app", "Открыть приложение KarrentaOS", json!({ "app": { "type": "string", "enum": APPS, "description": "Идентификатор приложения" } }), &["app"]),
            tool("calc_type", "Открыть Калькулятор и ввести в него выражение, например 12*(3+4)", json!({ "expression": str_prop("Выражение из цифр и знаков + - * / % ( )", 80) }), &["expression"]),
            tool("calc_evaluate", "Посчитать выражение в Калькуляторе и показать результат", json!({}), &[]),
            tool("note_list", "Получить список последних заметок: id, название и начало текста", json!({}), &[]),
            tool("note_search", "Найти заметки по словам в названии или тексте", json!({ "query": str_prop("Что искать", 120) }), &["query"]),
            tool("note_read", "Прочитать заметку целиком по id", json!({ "id": { "type": "string", "description": "id заметки" } }), &["id"]),
            tool("note_create", "Создать заметку в Блокноте и открыть её", json!({ "title": str_prop("Название заметки", 120), "body": str_prop("Текст заметки", 4000) }), &["title"]),
            tool("note_write", "Записать текст в существующую заметку", json!({ "id": { "type": "string", "description": "id заметки" }, "text": str_prop("Текст для записи", 4000), "mode": { "type": "string", "enum": ["replace", "append"], "description": "replace — заменить текст, append — дописать в конец" } }), &["id", "text", "mode"]),
            tool("task_list", "Получить невыполненные задачи из Моих планов", json!({}), &[]),
            tool("task_add", "Добавить задачу в Мои планы", json!({ "title": str_prop("Текст задачи", 200), "due": { "type": "string", "description": "Дата в формате YYYY-MM-DD или пустая строка" }, "priority": { "type": "boolean", "description": "Важная ли задача" } }), &["title"]),
            tool("task_complete", "Отметить задачу выполненной по id", json!({ "id": { "type": "string", "description": "id задачи из task_list или task_add" } }), &["id"]),
            tool("focus_start", "Запустить сессию фокуса в приложении «Фокус»", json!({ "minutes": { "type": "integer", "enum": [5, 25, 50], "description": "25 или 50 — фокус, 5 — перерыв" } }), &["minutes"]),
            tool("terminal_run", "Выполнить команду во встроенном терминале KarrentaOS. Не настоящая оболочка: команды работают с файлами внутри системы. Единственный запуск — run файл.js или файл.py в песочнице.", json!({ "command": str_prop("Команда терминала, например: write app.js console.log(1)", 300) }), &["command"]),
            tool("calendar_list", "Получить события календаря за день или период", json!({ "from": { "type": "string", "description": "Первый день в формате YYYY-MM-DD, по умолчанию сегодня" }, "to": { "type": "string", "description": "Последний день в формате YYYY-MM-DD, по умолчанию совпадает с from" } }), &[]),
            tool("calendar_add", "Добавить событие в календарь", json!({ "date": { "type": "string", "description": "День в формате YYYY-MM-DD" }, "time": { "type": "string", "description": "Время в формате ЧЧ:ММ или пустая строка для всего дня" }, "title": str_prop("Название события", 200) }), &["date", "title"]),
            tool("memory_save", "Запомнить устойчивый факт о пользователе между чатами", json!({ "fact": str_prop("Короткий факт от третьего лица", 300) }), &["fact"]),
            tool("memory_forget", "Удалить факт из памяти по id", json!({ "id": { "type": "string", "maxLength": 100 } }), &["id"]),
            tool("browser_open", "Открыть адрес или поисковый запрос во встроенном Браузере KarrentaOS", json!({ "target": str_prop("Адрес сайта или текст запроса", 500) }), &["target"]),
            tool("window_list", "Список открытых окон: приложение, id окна (у Блокнота и Файлов может быть несколько окон), свёрнуто ли, активно ли", json!({}), &[]),
            tool("app_close", "Закрыть окно приложения", json!({ "app": { "type": "string", "enum": APPS } }), &["app"]),
            tool("music_control", "Управлять Музыкой", json!({ "action": { "type": "string", "enum": ["play", "pause", "next", "prev", "status"] } }), &["action"]),
            tool("notify", "Показать пользователю системное уведомление", json!({ "message": { "type": "string", "maxLength": 160 } }), &["message"]),
            tool("task_remove", "Удалить задачу из Моих планов по id", json!({ "id": { "type": "string", "maxLength": 200 } }), &["id"]),

            // DESKTOP_TOOLS
            tool("plan_update", "Показать или обновить план текущей задачи. Передавай весь список шагов целиком; у шага могут быть подшаги. Статус failed — шаг не удался, объясни почему и предложи обход.", json!({ "steps": { "type": "array", "maxItems": 16, "items": step_schema } }), &["steps"]),
            tool("window_focus", "Показать окно поверх остальных (свёрнутое — развернуть из Dock)", json!({ "window": win_id }), &["window"]),
            tool("window_minimize", "Свернуть окно в Dock", json!({ "window": win_id }), &["window"]),
            tool("window_maximize", "Развернуть окно на всю рабочую область", json!({ "window": win_id }), &["window"]),
            tool("window_restore", "Вернуть окну обычный размер после разворачивания или привязки", json!({ "window": win_id }), &["window"]),
            tool("window_snap", "Привязать окно: половина (left, right), четверть (tl, tr, bl, br) или весь экран (maximize)", json!({ "window": win_id, "side": { "type": "string", "enum": ["left", "right", "tl", "tr", "bl", "br", "maximize", "restore"] } }), &["window", "side"]),
            tool("window_bounds", "Задать окну точное положение и размер в пикселях рабочей области", json!({ "window": win_id, "left": { "type": "integer" }, "top": { "type": "integer" }, "width": { "type": "integer", "minimum": 280 }, "height": { "type": "integer", "minimum": 240 } }), &["window"]),
            tool("window_arrange", "Разложить все видимые окна: плиткой (tile), колонками (columns) или каскадом (cascade)", json!({ "mode": { "type": "string", "enum": ["tile", "columns", "cascade"] } }), &["mode"]),
            tool("window_minimize_others", "Свернуть все окна, кроме указанного (как встряска окна)", json!({ "window": win_id }), &["window"]),
            tool("window_close", "Закрыть одно окно по id", json!({ "window": win_id }), &["window"]),
            tool("show_desktop", "Свернуть все окна и показать рабочий стол; повторный вызов возвращает окна", json!({}), &[]),
            tool("screen_read", "Прочитать видимый текст окна, чтобы понять, что на экране. Без window — активное окно.", json!({ "window": win_id }), &[]),
            tool("widget_list", "Список виджетов рабочего стола и доступных видов", json!({}), &[]),
            tool("widget_add", "Добавить виджет на рабочий стол", json!({ "type": str_prop("Вид виджета из widget_list", 20), "size": { "type": "string", "enum": ["S", "M", "L"] } }), &["type"]),
            tool("widget_update", "Изменить размер или положение виджета (клетки сетки)", json!({ "id": str_prop("id виджета", 60), "size": { "type": "string", "enum": ["S", "M", "L"] }, "x": { "type": "integer", "minimum": 0 }, "y": { "type": "integer", "minimum": 0 } }), &["id"]),
            tool("widget_remove", "Убрать виджет с рабочего стола", json!({ "id": str_prop("id виджета", 60) }), &["id"]),
            tool("dock_pin", "Закрепить приложение в Dock или открепить его", json!({ "app": str_prop("id приложения", 20), "pinned": { "type": "boolean" } }), &["app", "pinned"]),
            tool("desktop_shortcut", "Добавить значок приложения на рабочий стол или убрать его", json!({ "app": str_prop("id приложения", 20), "visible": { "type": "boolean" } }), &["app", "visible"]),
            tool("shell_open", "Открыть часть оболочки: лаунчер, Центр управления, уведомления, обзор окон или экран блокировки", json!({ "part": { "type": "string", "enum": ["launcher", "controls", "notifications", "overview", "lock"] } }), &["part"]),
            tool("settings_get", "Настройки KarrentaOS: ключ, раздел, тип, допустимые и текущие значения. Без section — все.", json!({ "section": { "type": "string", "enum": SECTIONS } }), &[]),
            tool("settings_set", "Изменить одну или несколько настроек. changes — объект {ключ: значение}; ключи и допустимые значения — из settings_get.", json!({ "changes": { "type": "object", "description": "Например {\"theme\":\"dark\",\"dockPosition\":\"bottom\",\"font\":\"karrenta-radius\"}", "propertyNames": { "enum": SETTING_KEYS }, "additionalProperties": true } }), &["changes"]),
            tool("settings_reset", "Вернуть настройки раздела к значениям по умолчанию", json!({ "section": { "type": "string", "enum": SECTIONS } }), &["section"]),
            tool("style_preset_apply", "Применить готовый стиль Мозаики 7.0: editorial — Редакция, zune — Zune Ночь, construct — Конструктивизм, monolith — Монолит / Контраст", json!({ "id": { "type": "string", "enum": ["editorial", "zune", "construct", "monolith"] } }), &["id"]),
            tool("schedule_add", "Запланировать напоминание или задачу для агента. when — через minutes минут или в момент at (YYYY-MM-DDTHH:MM, часовой пояс пользователя). action notify — показать уведомление с text; agent — в назначенное время запустить агента с text как запросом.", json!({ "text": str_prop("Текст напоминания или запрос агенту", 600), "minutes": { "type": "integer", "minimum": 1, "maximum": 10080 }, "at": str_prop("YYYY-MM-DDTHH:MM", 16), "action": { "type": "string", "enum": ["notify", "agent"] }, "repeat": { "type": "string", "enum": ["none", "daily"] } }), &["text"]),
            tool("schedule_list", "Список запланированных напоминаний и задач", json!({}), &[]),
            tool("schedule_cancel", "Отменить запланированное по id", json!({ "id": str_prop("id из schedule_list", 40) }), &["id"]),

            // 6.0: IDE, Browser search/reader, Games, Telemetry, Notes 2.0
            tool("ide_list_files", "Список проектов и файлов в Студии кода (IDE на Rust)", json!({}), &[]),
            tool("ide_read_file", "Прочитать файл в Студии кода", json!({ "path": str_prop("Путь к файлу в Студии кода", 500) }), &["path"]),
            tool("ide_write_file", "Создать или обновить файл в Студии кода и открыть его", json!({ "path": str_prop("Путь к файлу в Студии кода", 500), "content": str_prop("Содержимое файла", 20000) }), &["path", "content"]),
            tool("ide_search", "Найти текст во всех файлах Студии кода", json!({ "query": str_prop("Поисковый запрос", 200) }), &["query"]),
            tool("ide_diagnostics", "Проверить синтаксис и диагностику файла в Студии кода", json!({ "path": str_prop("Путь к файлу в Студии кода", 500) }), &["path"]),
            tool("ide_run", "Запустить файл (.js, .py, .rs, .json, .html) в Студии кода на Rust и вернуть вывод", json!({ "path": str_prop("Путь к файлу в Студии кода", 500) }), &["path"]),
            tool("browser_search", "Поиск в интернете или Википедии через встроенный Rust-движок Браузера", json!({ "query": str_prop("Поисковый запрос", 300), "engine": { "type": "string", "enum": ["duckduckgo", "wikipedia"], "description": "Поисковый движок" } }), &["query"]),
            tool("browser_read", "Извлечь чистый текст статьи по http(s) URL через встроенный Rust-движок Браузера", json!({ "url": str_prop("http(s) URL страницы", 2000) }), &["url"]),
            tool("games_open", "Открыть приложение «Игры» (или конкретную игру) и показать рекорды", json!({ "game": { "type": "string", "enum": ["hub", "snake", "tetris", "minesweeper", "g2048"], "description": "Игра или главный экран hub" } }), &["game"]),
            tool("telemetry_snapshot", "Получить живую телеметрию системы (CPU, RAM, RSS Rust-сервера, аптайм, запросы)", json!({}), &[]),
            tool("note_pin", "Закрепить или открепить заметку в Блокноте 2.0", json!({ "id": str_prop("id заметки", 200), "pinned": { "type": "boolean" } }), &["id", "pinned"]),
            tool("note_template", "Создать заметку по шаблону Блокнота 2.0 и открыть её", json!({ "template": { "type": "string", "enum": ["meeting", "plan", "brief", "journal", "checklist"], "description": "Шаблон заметки" }, "title": str_prop("Своё название заметки (необязательно)", 120) }), &["template"]),

            // System status
            tool("system_status", "Текущие дата, время, часовой пояс, версия KarrentaOS и количество заметок, открытых задач и событий сегодня", json!({}), &[]),

            // 7.6: Desktop Agent native tools (KarrentaOS.exe)
            tool("desktop_clipboard_read", "Прочитать последние записи из Живой Полки буфера обмена Windows", json!({ "limit": { "type": "integer", "minimum": 1, "maximum": 20 } }), &[]),
            tool("desktop_clipboard_write", "Скопировать текст в системный буфер обмена Windows", json!({ "text": str_prop("Текст для копирования в буфер Windows", 8000) }), &["text"]),
            tool("desktop_screenshot", "Сделать нативный снимок экрана Windows и сохранить его в Галерею", json!({ "hideSelf": { "type": "boolean", "description": "Скрыть окно KarrentaOS на момент снимка (по умолчанию true)" } }), &[]),
            tool("desktop_power_status", "Получить реальный статус питания и батареи ПК под Windows", json!({}), &[]),
            tool("desktop_window_control", "Управлять нативным окном KarrentaOS.exe: fullscreen-toggle, topmost-toggle, opacity (45-100) или hide", json!({ "action": { "type": "string", "enum": ["fullscreen-toggle", "topmost-toggle", "opacity", "hide"] }, "opacity": { "type": "integer", "minimum": 45, "maximum": 100 } }), &["action"]),
            tool("desktop_progress_save", "Сохранить точку прогресса KarrentaOS на диск с подписью HMAC-SHA256", json!({ "label": str_prop("Название точки сохранения", 80), "createSnapshot": { "type": "boolean" } }), &[]),
            tool("security_status", "Получить статус максимальной защиты KarrentaOS 7.6 «Sin City / Град Греха» и последние события аудита безопасности", json!({}), &[]),
            tool("pc_files_list", "Показать список файлов и папок на локальном диске ПК через Rust Native FS", json!({ "path": str_prop("Путь на диске ПК (пусто — папка KarrentaOS)", 500) }), &[]),
            tool("pc_files_search", "Найти файлы на локальном диске ПК по имени через Rust Native FS", json!({ "query": str_prop("Поисковый запрос", 200), "path": str_prop("Стартовая папка (необязательно)", 500) }), &["query"]),
        ]
    })
}

pub fn tool_names() -> &'static HashSet<String> {
    static NAMES: OnceLock<HashSet<String>> = OnceLock::new();
    NAMES.get_or_init(|| {
        all_tools()
            .iter()
            .filter_map(|t| t["function"]["name"].as_str().map(|s| s.to_string()))
            .collect()
    })
}

pub fn tool_names_list() -> Vec<String> {
    all_tools()
        .iter()
        .filter_map(|t| t["function"]["name"].as_str().map(|s| s.to_string()))
        .collect()
}

pub fn valid_tool_call(call: &Value) -> bool {
    let Some(obj) = call.as_object() else {
        return false;
    };
    let id_ok = obj
        .get("id")
        .and_then(|v| v.as_str())
        .map(|s| !s.is_empty() && s.chars().count() <= 100)
        .unwrap_or(false);
    let type_ok = obj.get("type").and_then(|v| v.as_str()) == Some("function");
    let Some(func) = obj.get("function").and_then(|v| v.as_object()) else {
        return false;
    };
    let name_ok = func
        .get("name")
        .and_then(|v| v.as_str())
        .map(|n| tool_names().contains(n))
        .unwrap_or(false);
    let args_ok = func
        .get("arguments")
        .and_then(|v| v.as_str())
        .map(|s| s.chars().count() <= 24000)
        .unwrap_or(false);
    id_ok && type_ok && name_ok && args_ok
}
