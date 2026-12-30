//! Native Rust Settings Engine for KarrentaOS 7.1.
//!
//! Owns the canonical settings schema, validation, range clamping, legacy upgrades,
//! preset bundles, diff computation, full-text search, JSON export/import,
//! diagnostics, and atomic workspace persistence (`.karrenta-settings.json`).

use axum::{
    body::{to_bytes, Body},
    extract::{Query, State},
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
    Router,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    path::PathBuf,
    sync::{Arc, OnceLock},
    time::Instant,
};
use tokio::sync::RwLock;

use crate::bridge::BridgeState;

const MAX_BODY_BYTES: usize = 512 * 1024;
const SETTINGS_FILE: &str = ".karrenta-settings.json";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SectionMeta {
    pub id: &'static str,
    pub label: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingSpec {
    pub key: &'static str,
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub section: &'static str,
    pub label: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hint: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub words: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub values: Option<&'static [&'static str]>,
    pub def: Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickPresetSpec {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub badge: &'static str,
    pub icon: &'static str,
    pub swatch: [&'static str; 3],
    pub settings: Map<String, Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModifiedEntry {
    pub key: String,
    pub section: String,
    pub label: String,
    pub value: Value,
    pub def: Value,
}

pub fn sections_catalog() -> &'static [SectionMeta] {
    static SECTIONS: OnceLock<Vec<SectionMeta>> = OnceLock::new();
    SECTIONS.get_or_init(|| {
        vec![
            SectionMeta { id: "personalization", label: "Персонализация" },
            SectionMeta { id: "mosaic", label: "Мозаика" },
            SectionMeta { id: "desktop", label: "Рабочий стол" },
            SectionMeta { id: "shell", label: "Трей и углы" },
            SectionMeta { id: "dock", label: "Панель задач" },
            SectionMeta { id: "windows", label: "Окна" },
            SectionMeta { id: "explorer", label: "Проводник" },
            SectionMeta { id: "notifications", label: "Уведомления" },
            SectionMeta { id: "display", label: "Экран" },
            SectionMeta { id: "sound", label: "Звук" },
            SectionMeta { id: "motion", label: "Движение" },
            SectionMeta { id: "accessibility", label: "Доступность" },
            SectionMeta { id: "time", label: "Время и язык" },
            SectionMeta { id: "privacy", label: "Приватность" },
            SectionMeta { id: "apps", label: "Приложения" },
            SectionMeta { id: "power", label: "Питание" },
            SectionMeta { id: "telemetry", label: "Телеметрия" },
            SectionMeta { id: "developer", label: "Разработчику" },
            SectionMeta { id: "system", label: "Система" },
        ]
    })
}

fn spec_bool(
    key: &'static str,
    def: bool,
    section: &'static str,
    label: &'static str,
    hint: Option<&'static str>,
    words: Option<&'static str>,
) -> SettingSpec {
    SettingSpec {
        key,
        kind: "bool",
        section,
        label,
        hint,
        words,
        unit: None,
        min: None,
        max: None,
        values: None,
        def: Value::Bool(def),
    }
}

fn spec_enum(
    key: &'static str,
    values: &'static [&'static str],
    def: &'static str,
    section: &'static str,
    label: &'static str,
    hint: Option<&'static str>,
    words: Option<&'static str>,
) -> SettingSpec {
    SettingSpec {
        key,
        kind: "enum",
        section,
        label,
        hint,
        words,
        unit: None,
        min: None,
        max: None,
        values: Some(values),
        def: Value::String(def.to_string()),
    }
}

fn spec_range(
    key: &'static str,
    min: i64,
    max: i64,
    def: i64,
    section: &'static str,
    label: &'static str,
    unit: Option<&'static str>,
    hint: Option<&'static str>,
    words: Option<&'static str>,
) -> SettingSpec {
    SettingSpec {
        key,
        kind: "range",
        section,
        label,
        hint,
        words,
        unit,
        min: Some(min),
        max: Some(max),
        values: None,
        def: json!(def),
    }
}

fn spec_color(
    key: &'static str,
    def: &'static str,
    section: &'static str,
    label: &'static str,
    hint: Option<&'static str>,
    words: Option<&'static str>,
) -> SettingSpec {
    SettingSpec {
        key,
        kind: "color",
        section,
        label,
        hint,
        words,
        unit: None,
        min: None,
        max: None,
        values: None,
        def: Value::String(def.to_string()),
    }
}

fn spec_text(
    key: &'static str,
    def: &'static str,
    max: i64,
    section: &'static str,
    label: &'static str,
    words: Option<&'static str>,
) -> SettingSpec {
    SettingSpec {
        key,
        kind: "text",
        section,
        label,
        hint: None,
        words,
        unit: None,
        min: None,
        max: Some(max),
        values: None,
        def: Value::String(def.to_string()),
    }
}

fn spec_apps(
    key: &'static str,
    def: &[&str],
    section: &'static str,
    label: &'static str,
) -> SettingSpec {
    SettingSpec {
        key,
        kind: "apps",
        section,
        label,
        hint: None,
        words: None,
        unit: None,
        min: None,
        max: None,
        values: None,
        def: Value::Array(def.iter().map(|s| Value::String((*s).to_string())).collect()),
    }
}

pub fn schema() -> &'static [SettingSpec] {
    static SCHEMA: OnceLock<Vec<SettingSpec>> = OnceLock::new();
    SCHEMA.get_or_init(|| {
        const WALLS: &[&str] = &[
            "editorial", "bauhaus", "grid", "cut", "zune", "monolith", "signal", "graphite", "love", "frog",
        ];
        const HOT: &[&str] = &[
            "none", "desktop", "overview", "launcher", "controls", "notifications", "agent", "lock",
        ];
        const LANGS: &[&str] = &[
            "ru", "en", "be", "be-latn", "uk", "es", "tt", "pl", "la", "ru-old", "fi",
        ];
        vec![
            // Персонализация
            spec_enum("theme", &["light", "dark", "auto", "sun"], "light", "personalization", "Тема", Some("Редакционная светлая или Zune тёмная"), Some("тёмная светлая ночь день режим")),
            spec_color("accent", "#ef4444", "personalization", "Цвет акцента", Some("Линия активных вкладок, маркеры и отклик кнопок"), Some("цвет красный маркер")),
            spec_enum("wallpaper", WALLS, "editorial", "personalization", "Обои", None, Some("фон картинка лист сетка zune")),
            spec_enum("font", &["karrenta-sans", "karrenta-radius", "karrenta-display", "karrenta-mono"], "karrenta-sans", "personalization", "Шрифт интерфейса", Some("4 собственных шрифта KarrentaOS"), Some("текст гарнитура karrenta radius sans display mono")),
            spec_enum("fontWeight", &["light", "normal", "bold"], "normal", "personalization", "Насыщенность текста", Some("Тоньше или плотнее"), None),
            spec_range("textScale", 85, 125, 100, "personalization", "Масштаб текста интерфейса", Some(" %"), Some("Плавно масштабирует шрифты внутри окон"), Some("шрифт размер текст масштаб крупнее мельче")),
            spec_enum("lineHeight", &["compact", "normal", "relaxed"], "normal", "personalization", "Межстрочный интервал", None, Some("строки чтение комфорт интервал")),
            spec_enum("monoFont", &["karrenta-mono"], "karrenta-mono", "personalization", "Моноширинный шрифт", None, Some("код терминал шрифт моноширинный karrenta")),
            spec_enum("density", &["compact", "normal", "spacious"], "normal", "personalization", "Плотность интерфейса", Some("Высота строк, кнопок и заголовков"), Some("компактный просторный отступы")),
            spec_enum("iconStyle", &["color", "tinted", "mono"], "color", "personalization", "Цвет значков", None, Some("иконки монохром оттенок")),
            spec_enum("iconWeight", &["light", "normal", "bold"], "normal", "personalization", "Толщина линий значков", None, Some("иконки линии")),
            spec_bool("activeAccentBorder", false, "personalization", "Акцентная рамка активного окна", None, Some("рамка фокус акцент окно граница")),
            spec_enum("scrollbarStyle", &["auto", "thin", "hidden"], "auto", "personalization", "Стиль полос прокрутки", None, Some("скролл прокрутка полоса")),
            spec_enum("focusRingStyle", &["accent", "high", "subtle"], "high", "personalization", "Стиль рамки фокуса", None, Some("фокус клавиатура контур tab")),
            // Мозаика 7.0
            spec_enum("mosaicPalette", &["editorial", "zune", "construct", "mono"], "editorial", "mosaic", "Палитра плиток", Some("Цветовая система плиток Пуска, папок и хабов"), Some("мозаика zune плитки цвета палитра редакция конструктивизм")),
            spec_enum("mosaicGridGap", &["tight", "normal", "airy"], "normal", "mosaic", "Зазор между плитками", None, Some("мозаика сетка интервал отступ")),
            spec_bool("mosaicLiveTiles", true, "mosaic", "Живые данные на плитках", Some("Показывать счётчики и превью на плитках"), Some("мозаика виджеты счётчики")),
            spec_enum("mosaicHeaderStyle", &["surface", "accent", "compact"], "surface", "mosaic", "Заголовки окон", None, Some("мозаика шапка окно цвет")),
            // Рабочий стол
            spec_range("wallpaperDim", 40, 120, 100, "desktop", "Яркость обоев", Some(" %"), None, Some("затемнение")),
            spec_range("wallpaperSaturation", 0, 160, 100, "desktop", "Насыщенность обоев", Some(" %"), None, None),
            spec_range("wallpaperVignette", 0, 80, 0, "desktop", "Виньетка обоев", Some(" %"), None, None),
            spec_enum("wallpaperFit", &["cover", "contain"], "cover", "desktop", "Заполнение обоев", None, None),
            spec_enum("wallpaperPosition", &["center", "left", "right"], "center", "desktop", "Положение обоев", None, None),
            spec_bool("showClock", true, "desktop", "Часы на рабочем столе", None, None),
            spec_enum("clockStyle", &["editorial", "thin", "mono"], "editorial", "desktop", "Циферблат", None, None),
            spec_enum("clockSize", &["compact", "normal", "large"], "normal", "desktop", "Размер часов на столе", None, None),
            spec_bool("clock24h", true, "desktop", "24-часовой формат часов стола", None, None),
            spec_bool("showGreeting", true, "desktop", "Приветствие под часами", None, None),
            spec_text("desktopGreeting", "Порядок в форме, ясность в деле.", 80, "desktop", "Текст приветствия", Some("девиз фраза")),
            spec_bool("showSignature", true, "desktop", "Штамп KarrentaOS в углу", None, None),
            spec_bool("widgets", true, "desktop", "Виджеты рабочего стола", None, None),
            spec_bool("showLabels", true, "desktop", "Подписи значков", None, None),
            spec_enum("desktopIcons", &["small", "medium", "large"], "medium", "desktop", "Размер значков", None, None),
            spec_range("desktopIconGap", 4, 24, 10, "desktop", "Отступ между значками", Some(" px"), None, None),
            spec_enum("desktopLayout", &["column", "grid"], "column", "desktop", "Расположение значков", None, None),
            spec_apps("desktopApps", &["files", "browser", "notes", "settings"], "desktop", "Значки на рабочем столе"),
            // Трей и углы
            spec_enum("shellMode", &["tray", "corner"], "tray", "shell", "Где часы и статус", None, None),
            spec_enum("cornerPosition", &["tr", "tl", "br", "bl"], "tr", "shell", "Угол меню", None, None),
            spec_enum("cornerReveal", &["click", "hover"], "click", "shell", "Угол раскрывается", None, None),
            spec_enum("trayClock", &["time", "date", "full", "hidden"], "date", "shell", "Часы в трее", None, None),
            spec_bool("traySeconds", false, "shell", "Секунды", None, None),
            spec_bool("trayShowSearch", true, "shell", "Поиск", None, None),
            spec_bool("trayShowStatus", true, "shell", "Статус и Центр управления", None, None),
            spec_bool("trayShowNotifications", true, "shell", "Уведомления", None, None),
            spec_bool("trayShowAgent", true, "shell", "Быстрый вопрос агенту", None, None),
            spec_enum("hotCornerTL", HOT, "none", "shell", "Левый верхний угол", None, None),
            spec_enum("hotCornerTR", HOT, "none", "shell", "Правый верхний угол", None, None),
            spec_enum("hotCornerBL", HOT, "none", "shell", "Левый нижний угол", None, None),
            spec_enum("hotCornerBR", HOT, "desktop", "shell", "Правый нижний угол", None, None),
            // Панель задач
            spec_enum("dockPosition", &["bottom", "top", "left", "right"], "bottom", "dock", "Край экрана", None, Some("dock панель снизу сверху слева справа")),
            spec_range("dockSize", 36, 54, 44, "dock", "Размер значков", Some(" px"), None, None),
            spec_range("dockSpacing", 0, 12, 4, "dock", "Расстояние между значками", Some(" px"), None, None),
            spec_bool("dockLabels", false, "dock", "Подписи под значками", None, None),
            spec_bool("dockTooltips", true, "dock", "Подсказки с названиями", None, None),
            spec_enum("dockIndicator", &["line", "dot", "none"], "line", "dock", "Отметка открытых приложений", None, None),
            spec_bool("dockLauncher", true, "dock", "Кнопка «Пуск»", None, None),
            spec_bool("dockPinned", true, "dock", "Закреплённые приложения", None, None),
            spec_bool("dockRecent", true, "dock", "Открытые приложения", None, None),
            spec_bool("dockTrash", true, "dock", "Корзина", None, None),
            spec_bool("dockSeparators", true, "dock", "Разделители", None, None),
            spec_enum("dockClick", &["minimize", "focus"], "minimize", "dock", "Нажатие на открытое приложение", None, None),
            spec_apps("pinnedApps", &["files", "browser", "notes", "gallery", "music", "calendar", "calculator", "terminal", "settings"], "dock", "Закреплённые приложения"),
            // Окна
            spec_enum("windowButtonsSide", &["right", "left"], "right", "windows", "Сторона кнопок", None, None),
            spec_enum("titleAlign", &["left", "center"], "left", "windows", "Название окна", None, None),
            spec_bool("compactTitlebars", false, "windows", "Компактные заголовки окон", None, None),
            spec_bool("showWindowBadges", true, "windows", "Бейджи состояния в шапках", None, None),
            spec_enum("titlebarDoubleClick", &["maximize", "minimize", "none"], "maximize", "windows", "Двойной щелчок по заголовку", None, None),
            spec_enum("titlebarDblClickAction", &["maximize", "shade", "center"], "maximize", "windows", "Действие двойного клика", None, None),
            spec_bool("snapQuarters", true, "windows", "Привязка к четвертям", None, None),
            spec_range("snapThreshold", 8, 64, 24, "windows", "Порог привязки к краю", Some(" px"), None, None),
            spec_range("windowGap", 0, 24, 0, "windows", "Отступ при привязке окон", Some(" px"), None, None),
            spec_bool("centerNewWindows", true, "windows", "Центрировать новые окна", None, None),
            spec_bool("rememberWindowBounds", true, "windows", "Запоминать размеры окон", None, None),
            spec_bool("shakeToMinimize", true, "windows", "Встряхнуть, чтобы свернуть остальные", None, None),
            spec_enum("shakeSensitivity", &["low", "normal", "high"], "normal", "windows", "Чувствительность встряски", None, None),
            spec_enum("windowOpen", &["rise", "none"], "rise", "windows", "Появление окна", None, None),
            spec_bool("inactiveDim", false, "windows", "Приглушать заголовки фоновых окон", None, None),
            spec_bool("restoreWindows", true, "windows", "Открывать окна после перезагрузки", None, None),
            // Проводник
            spec_enum("explorerStart", &["home", "pc", "files", "desktop", "downloads"], "home", "explorer", "Открывать Проводник в", None, None),
            spec_enum("explorerView", &["xl", "large", "medium", "small", "list", "details", "tiles", "content"], "medium", "explorer", "Вид папок по умолчанию", None, None),
            spec_enum("explorerGroup", &["none", "type", "date", "size"], "none", "explorer", "Группировка по умолчанию", None, None),
            spec_enum("explorerOpenFolders", &["same", "tab", "window"], "same", "explorer", "Открывать папки", None, None),
            spec_bool("explorerSingleClick", false, "explorer", "Открывать одним щелчком", None, None),
            spec_bool("explorerExtensions", false, "explorer", "Расширения имён файлов", None, None),
            spec_bool("explorerCheckboxes", false, "explorer", "Флажки элементов", None, None),
            spec_bool("explorerFoldersFirst", true, "explorer", "Папки перед файлами", None, None),
            spec_bool("explorerNavPane", true, "explorer", "Область навигации", None, None),
            spec_bool("explorerDetailsPane", false, "explorer", "Область сведений", None, None),
            spec_bool("explorerPreviewPane", false, "explorer", "Область просмотра", None, None),
            spec_bool("explorerStatusBar", true, "explorer", "Строка состояния", None, None),
            spec_bool("explorerTabs", true, "explorer", "Вкладки", None, None),
            spec_bool("explorerCompact", false, "explorer", "Компактный вид", None, None),
            spec_bool("explorerShowRecent", true, "explorer", "Недавние файлы на Главной", None, None),
            spec_bool("explorerShowFavorites", true, "explorer", "Избранное на Главной", None, None),
            spec_bool("explorerShowDrives", true, "explorer", "Диски в области навигации", None, None),
            spec_bool("explorerFullPath", false, "explorer", "Полный путь в заголовке", None, None),
            spec_bool("explorerConfirmDelete", true, "explorer", "Спрашивать перед удалением", None, None),
            // Уведомления
            spec_bool("dnd", false, "notifications", "Не беспокоить", None, None),
            spec_bool("notifyBanners", true, "notifications", "Всплывающие подсказки", None, None),
            spec_enum("notifyPosition", &["bottom", "top", "top-right", "bottom-right"], "top-right", "notifications", "Где появляются подсказки", None, None),
            spec_range("notifyDuration", 2, 10, 4, "notifications", "Сколько держится подсказка", Some(" с"), None, None),
            spec_bool("notifyBadges", true, "notifications", "Счётчики на значках", None, None),
            spec_bool("notifySound", false, "notifications", "Звук уведомления", None, None),
            // Экран
            spec_range("brightness", 45, 100, 100, "display", "Яркость", Some(" %"), None, None),
            spec_range("warmthLevel", 0, 100, 0, "display", "Тёплый оттенок экрана", Some(" %"), None, None),
            spec_bool("nightLight", false, "display", "Ночной свет", None, None),
            spec_range("nightLightStrength", 5, 60, 22, "display", "Сила ночного света", Some(" %"), None, None),
            spec_enum("nightLightSchedule", &["manual", "evening"], "manual", "display", "Расписание ночного света", None, None),
            spec_enum("colorFilter", &["none", "grayscale", "invert", "protanopia", "deuteranopia", "tritanopia", "sepia"], "none", "display", "Цветовой фильтр", None, None),
            spec_enum("uiScale", &["auto", "50", "67", "75", "80", "90", "100", "125", "150", "175", "200"], "auto", "display", "Масштаб интерфейса", None, None),
            spec_range("textSize", 100, 130, 100, "display", "Размер текста", Some(" %"), None, None),
            // Звук
            spec_range("volume", 0, 100, 40, "sound", "Громкость музыки", Some(" %"), None, None),
            spec_bool("uiSounds", false, "sound", "Звуки интерфейса", None, None),
            spec_range("soundVolume", 0, 100, 45, "sound", "Громкость звуков", Some(" %"), None, None),
            spec_bool("haptics", true, "sound", "Вибрация", None, None),
            // Движение
            spec_bool("motion", true, "motion", "Анимации", None, None),
            spec_enum("animSpeed", &["fast", "normal", "slow"], "fast", "motion", "Темп переходов", None, None),
            spec_range("motionScale", 50, 150, 100, "motion", "Скорость анимаций", Some(" %"), None, None),
            spec_bool("gpuLayers", true, "motion", "Аппаратные GPU-слои окон", None, None),
            spec_bool("reduceFlicker", false, "motion", "Без вспышек при смене тем", None, None),
            // Доступность
            spec_enum("touchMode", &["auto", "on", "off"], "auto", "accessibility", "Сенсорный режим", None, None),
            spec_bool("contrast", false, "accessibility", "Повышенный контраст", None, None),
            spec_enum("selectionContrast", &["normal", "strong"], "normal", "accessibility", "Контраст выделения текста", None, None),
            spec_enum("focusRing", &["normal", "bold"], "bold", "accessibility", "Рамка фокуса", None, None),
            spec_enum("scrollbars", &["auto", "wide", "hidden"], "auto", "accessibility", "Полосы прокрутки", None, None),
            spec_enum("letterSpacing", &["normal", "wide"], "normal", "accessibility", "Межбуквенный интервал", None, None),
            spec_bool("underlineLinks", false, "accessibility", "Подчёркивать ссылки", None, None),
            // Время и язык
            spec_enum("language", LANGS, "ru", "time", "Язык системы", Some("11 языков: RU, EN, BE, BE-LATN, UK, ES, TT, PL, LA, RU-OLD, FI"), Some("language english русский белорусский латинка украинский испанский татарский польский латынь дореформенный финский suomi")),
            spec_enum("clockFormat", &["24", "12"], "24", "time", "Формат времени", None, None),
            spec_enum("clockZone", &["Europe/Minsk", "local", "UTC", "Europe/Moscow", "Europe/Kyiv", "Asia/Almaty", "Europe/London", "America/New_York", "Asia/Tokyo"], "Europe/Minsk", "time", "Часовой пояс", None, None),
            spec_enum("dateStyle", &["long", "short", "numeric"], "long", "time", "Формат даты", None, None),
            spec_enum("weekStart", &["mon", "sun"], "mon", "time", "Первый день недели", None, None),
            // Приватность
            spec_bool("trackRecent", true, "privacy", "Запоминать недавние файлы", None, None),
            spec_enum("autoLock", &["never", "5", "15", "30", "60"], "never", "privacy", "Блокировать без действий", None, None),
            spec_enum("autoLockTimeout", &["off", "5", "15", "30"], "off", "privacy", "Таймер автоблокировки", None, None),
            spec_bool("lockOnStart", false, "privacy", "Экран блокировки при запуске", None, None),
            spec_bool("confirmCloseApps", false, "privacy", "Подтверждать закрытие приложений", None, None),
            spec_bool("hideNotificationText", false, "privacy", "Скрывать текст уведомлений", None, None),
            spec_enum("clipboardHistoryLimit", &["10", "25", "50", "off"], "25", "privacy", "Лимит истории буфера", None, None),
            // Приложения
            spec_apps("startupApps", &[], "apps", "Автозапуск"),
            spec_enum("startupBehavior", &["restore", "clean", "launcher"], "restore", "apps", "Поведение при запуске", None, None),
            spec_bool("appsOpenMaximized", false, "apps", "Открывать окна развёрнутыми", None, None),
            // Питание
            spec_enum("powerMode", &["balanced", "saver", "performance"], "performance", "power", "Режим питания", None, None),
            // Телеметрия
            spec_bool("telemetryEnabled", true, "telemetry", "Локальная телеметрия и мониторинг", None, None),
            spec_enum("telemetryInterval", &["1", "2", "5"], "1", "telemetry", "Интервал обновления", None, None),
            // Разработчику (расширенный раздел 7.1)
            spec_bool("devOutlines", false, "developer", "Контуры элементов", Some("Показывает границы DOM-блоков интерфейса"), Some("отладка сетка границы outlines")),
            spec_bool("devGridOverlay", false, "developer", "Модульная сетка 8px", Some("Швейцарская базовая сетка поверх рабочего стола"), Some("сетка grid 8px верстка модульная")),
            spec_bool("devFps", false, "developer", "Счётчик кадров", Some("Отображает частоту кадров в реальном времени"), Some("fps кадры производительность")),
            spec_bool("devWindowMetrics", false, "developer", "Метрики геометрии окон", Some("Показывает ширину, высоту и координаты активных окон"), Some("размеры окон геометрия координаты metrics")),
            spec_bool("devBuild", false, "developer", "Номер сборки на рабочем столе", Some("Отображает хэш сборки и статус ядра Rust"), Some("сборка версия хэш build")),
            spec_bool("devSlowMotion", false, "developer", "Замедление анимаций (4×)", Some("Увеличивает длительность всех переходов в 4 раза для инспекции"), Some("анимации замедление slow motion debug")),
            spec_bool("devStrictContrast", false, "developer", "Инспектор фокуса и доступности", Some("Подсвечивает интерактивные элементы и рамки Tab-фокуса"), Some("доступность фокус a11y контраст")),
            spec_bool("devVerboseLogs", false, "developer", "Подробный журнал событий", Some("Записывает изменения настроек и API-запросы в консоль"), Some("логи консоль журнал verbose")),
            spec_enum("devLogLevel", &["off", "errors", "info", "debug"], "errors", "developer", "Уровень логирования", Some("Глубина диагностики клиентского ядра"), Some("логи уровень debug info errors")),
            // Система
            spec_bool("wifi", true, "system", "Wi-Fi", None, None),
            spec_bool("bluetooth", false, "system", "Bluetooth", None, None),
        ]
    })
}

fn spec_map() -> &'static HashMap<&'static str, &'static SettingSpec> {
    static MAP: OnceLock<HashMap<&'static str, &'static SettingSpec>> = OnceLock::new();
    MAP.get_or_init(|| schema().iter().map(|s| (s.key, s)).collect())
}

pub fn presets() -> &'static [QuickPresetSpec] {
    static PRESETS: OnceLock<Vec<QuickPresetSpec>> = OnceLock::new();
    PRESETS.get_or_init(|| {
        vec![
            QuickPresetSpec {
                id: "editorial",
                name: "Редакция",
                description: "Светлая бумага #FAFAFA, тушь #0A0A0A, острые 0px контуры и красный маркер #EF4444.",
                badge: "Стандарт",
                icon: "home",
                swatch: ["#0A0A0A", "#EF4444", "#FAFAFA"],
                settings: json!({
                    "theme": "light", "wallpaper": "editorial", "accent": "#ef4444", "mosaicPalette": "editorial",
                    "font": "karrenta-sans", "density": "normal", "textScale": 100, "lineHeight": "normal",
                    "fontWeight": "normal", "activeAccentBorder": false, "compactTitlebars": false,
                    "motion": true, "animSpeed": "fast", "contrast": false, "underlineLinks": false,
                    "focusRingStyle": "high", "selectionContrast": "normal", "wallpaperVignette": 0,
                    "powerMode": "performance", "dnd": false
                }).as_object().cloned().unwrap_or_default(),
            },
            QuickPresetSpec {
                id: "zune",
                name: "Zune Ночь",
                description: "Глубокий обсидиан #0A0A0A, маджента-акцент #E11D74 и крупная медиа-типографика Radius.",
                badge: "Zune",
                icon: "music",
                swatch: ["#0A0A0A", "#E11D74", "#EA580C"],
                settings: json!({
                    "theme": "dark", "wallpaper": "zune", "accent": "#e11d74", "mosaicPalette": "zune",
                    "font": "karrenta-radius", "density": "normal", "textScale": 100, "lineHeight": "normal",
                    "fontWeight": "normal", "activeAccentBorder": true, "compactTitlebars": false,
                    "motion": true, "animSpeed": "fast", "contrast": false, "underlineLinks": false,
                    "focusRingStyle": "accent", "selectionContrast": "normal", "wallpaperVignette": 12,
                    "powerMode": "performance", "dnd": false
                }).as_object().cloned().unwrap_or_default(),
            },
            QuickPresetSpec {
                id: "construct",
                name: "Конструктивизм",
                description: "Швейцарская сетка, плотные отступы, плакатные плитки и быстрый фокус на деле.",
                badge: "Плакат",
                icon: "grid",
                swatch: ["#0A0A0A", "#EF4444", "#CA8A04"],
                settings: json!({
                    "theme": "light", "wallpaper": "grid", "accent": "#ef4444", "mosaicPalette": "construct",
                    "font": "karrenta-sans", "density": "compact", "textScale": 98, "lineHeight": "compact",
                    "fontWeight": "normal", "activeAccentBorder": true, "compactTitlebars": true,
                    "motion": true, "animSpeed": "fast", "contrast": false, "underlineLinks": false,
                    "focusRingStyle": "high", "selectionContrast": "strong", "wallpaperVignette": 0,
                    "powerMode": "performance", "dnd": true
                }).as_object().cloned().unwrap_or_default(),
            },
            QuickPresetSpec {
                id: "contrast",
                name: "Монолит / Контраст",
                description: "Максимум читаемости: монохромные плитки, крупный шрифт и усиленный фокус.",
                badge: "Контраст",
                icon: "access",
                swatch: ["#0A0A0A", "#525252", "#FAFAFA"],
                settings: json!({
                    "theme": "light", "wallpaper": "editorial", "accent": "#0a0a0a", "mosaicPalette": "mono",
                    "font": "karrenta-radius", "density": "spacious", "textScale": 112, "lineHeight": "relaxed",
                    "fontWeight": "bold", "activeAccentBorder": true, "compactTitlebars": false,
                    "motion": false, "animSpeed": "fast", "contrast": true, "underlineLinks": true,
                    "focusRingStyle": "high", "selectionContrast": "strong", "scrollbarStyle": "auto",
                    "scrollbars": "wide", "wallpaperVignette": 0, "powerMode": "saver"
                }).as_object().cloned().unwrap_or_default(),
            },
        ]
    })
}

pub fn default_settings_map() -> Map<String, Value> {
    let mut map = Map::new();
    for spec in schema() {
        map.insert(spec.key.to_string(), spec.def.clone());
    }
    map.insert("schemaVersion".to_string(), json!(7));
    map
}

pub fn validate_setting(key: &str, raw: &Value) -> Result<Value, String> {
    let Some(spec) = spec_map().get(key) else {
        return Err(format!("Нет такой настройки: {key}"));
    };
    match spec.kind {
        "bool" => match raw {
            Value::Bool(b) => Ok(Value::Bool(*b)),
            Value::String(s) if s == "true" => Ok(Value::Bool(true)),
            Value::String(s) if s == "false" => Ok(Value::Bool(false)),
            _ => Err(format!("{}: нужно true или false", spec.label)),
        },
        "enum" => {
            let s = match raw {
                Value::String(v) => v.clone(),
                Value::Number(n) => n.to_string(),
                _ => return Err(format!("{}: недопустимое значение", spec.label)),
            };
            let allowed = spec.values.unwrap_or(&[]);
            if allowed.contains(&s.as_str()) {
                Ok(Value::String(s))
            } else {
                Err(format!("{}: допустимо {}", spec.label, allowed.join(", ")))
            }
        }
        "range" => {
            let n = match raw {
                Value::Number(num) => num.as_f64(),
                Value::String(s) => s.trim().parse::<f64>().ok(),
                _ => None,
            };
            let Some(val) = n.filter(|v| v.is_finite()) else {
                return Err(format!("{}: нужно число", spec.label));
            };
            let min = spec.min.unwrap_or(0) as f64;
            let max = spec.max.unwrap_or(100) as f64;
            let clamped = val.clamp(min, max).round() as i64;
            Ok(json!(clamped))
        }
        "color" => {
            let Some(s) = raw.as_str() else {
                return Err(format!("{}: нужен цвет вида #ef4444", spec.label));
            };
            let trimmed = s.trim();
            let valid = trimmed.len() == 7
                && trimmed.starts_with('#')
                && trimmed[1..].bytes().all(|b| b.is_ascii_hexdigit());
            if valid {
                Ok(Value::String(trimmed.to_ascii_lowercase()))
            } else {
                Err(format!("{}: нужен цвет вида #ef4444", spec.label))
            }
        }
        "text" => {
            let Some(s) = raw.as_str() else {
                return Err(format!("{}: нужна строка", spec.label));
            };
            let max_chars = spec.max.unwrap_or(80).max(0) as usize;
            let clean: String = s.trim().chars().take(max_chars).collect();
            Ok(Value::String(clean))
        }
        "apps" => {
            let Some(arr) = raw.as_array() else {
                return Err(format!("{}: нужен список приложений", spec.label));
            };
            let mut seen = HashSet::new();
            let mut clean = Vec::new();
            for item in arr {
                if let Some(id) = item.as_str() {
                    if !id.is_empty() && seen.insert(id.to_string()) {
                        clean.push(Value::String(id.to_string()));
                    }
                }
            }
            Ok(Value::Array(clean))
        }
        _ => Err(format!("Неизвестный тип настройки: {key}")),
    }
}

pub fn upgrade_legacy_map(raw: &Map<String, Value>) -> Map<String, Value> {
    let mut out = raw.clone();
    if let Some(Value::String(w)) = out.get("wallpaper").cloned() {
        let mapped = match w.as_str() {
            "dawn" | "altitude" | "daycycle" | "petals" | "glass26" | "native" | "mint" | "sand" => Some("editorial"),
            "zenith" | "lagoon" => Some("bauhaus"),
            "cirrus" => Some("grid"),
            "dusk" | "aurora" => Some("zune"),
            "nebula" => Some("monolith"),
            "mosaic" => Some("signal"),
            s if s.starts_with("orbit") && s[5..].bytes().all(|b| b.is_ascii_digit()) => Some("zune"),
            _ => None,
        };
        if let Some(new_w) = mapped {
            out.insert("wallpaper".to_string(), Value::String(new_w.to_string()));
        }
    }
    if let Some(Value::String(p)) = out.get("mosaicPalette").cloned() {
        let mapped = match p.as_str() {
            "classic" | "nordic" => Some("editorial"),
            "vivid" => Some("construct"),
            "warm" => Some("zune"),
            _ => None,
        };
        if let Some(new_p) = mapped {
            out.insert("mosaicPalette".to_string(), Value::String(new_p.to_string()));
        }
    }
    if let Some(Value::String(f)) = out.get("font").cloned() {
        let mapped = match f.as_str() {
            "native" | "astra" | "system" | "onest" | "humanist" | "readable" => Some("karrenta-sans"),
            "roboto" => Some("karrenta-radius"),
            "classic" => Some("karrenta-display"),
            "mono" => Some("karrenta-mono"),
            _ => None,
        };
        if let Some(new_f) = mapped {
            out.insert("font".to_string(), Value::String(new_f.to_string()));
        }
    }
    out
}

pub fn is_modified(spec: &SettingSpec, val: &Value) -> bool {
    match spec.kind {
        "color" => match (val.as_str(), spec.def.as_str()) {
            (Some(a), Some(b)) => !a.eq_ignore_ascii_case(b),
            _ => val != &spec.def,
        },
        "range" => val.as_i64() != spec.def.as_i64(),
        _ => val != &spec.def,
    }
}

pub fn compute_modified(current: &Map<String, Value>) -> (Vec<ModifiedEntry>, BTreeMap<String, usize>) {
    let mut entries = Vec::new();
    let mut by_section: BTreeMap<String, usize> = BTreeMap::new();
    for spec in schema() {
        if let Some(val) = current.get(spec.key) {
            if is_modified(spec, val) {
                entries.push(ModifiedEntry {
                    key: spec.key.to_string(),
                    section: spec.section.to_string(),
                    label: spec.label.to_string(),
                    value: val.clone(),
                    def: spec.def.clone(),
                });
                *by_section.entry(spec.section.to_string()).or_insert(0) += 1;
            }
        }
    }
    (entries, by_section)
}

pub fn detect_active_preset(current: &Map<String, Value>) -> Option<&'static str> {
    let specs = spec_map();
    for preset in presets() {
        let matched = preset.settings.iter().all(|(k, expected)| {
            let Some(actual) = current.get(k) else {
                return false;
            };
            if let Some(spec) = specs.get(k.as_str()) {
                if spec.kind == "color" {
                    return actual
                        .as_str()
                        .zip(expected.as_str())
                        .map(|(a, b)| a.eq_ignore_ascii_case(b))
                        .unwrap_or(false);
                }
                if spec.kind == "range" {
                    return actual.as_i64() == expected.as_i64();
                }
            }
            actual == expected
        });
        if matched {
            return Some(preset.id);
        }
    }
    None
}

pub fn search_catalog(query: &str) -> (Vec<&'static SectionMeta>, Vec<&'static SettingSpec>) {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return (Vec::new(), Vec::new());
    }
    let section_labels: HashMap<&str, &str> = sections_catalog()
        .iter()
        .map(|s| (s.id, s.label))
        .collect();
    let matched_sections = sections_catalog()
        .iter()
        .filter(|sec| {
            sec.label.to_lowercase().contains(&q) || sec.id.to_lowercase().contains(&q)
        })
        .collect();
    let matched_settings = schema()
        .iter()
        .filter(|spec| {
            spec.label.to_lowercase().contains(&q)
                || spec.key.to_lowercase().contains(&q)
                || spec.hint.map(|h| h.to_lowercase().contains(&q)).unwrap_or(false)
                || spec.words.map(|w| w.to_lowercase().contains(&q)).unwrap_or(false)
                || section_labels
                    .get(spec.section)
                    .map(|l| l.to_lowercase().contains(&q))
                    .unwrap_or(false)
        })
        .take(50)
        .collect();
    (matched_sections, matched_settings)
}

pub struct SettingsState {
    pub bridge: Arc<BridgeState>,
    pub store_path: PathBuf,
    pub started_at: Instant,
    values: RwLock<Map<String, Value>>,
}

impl SettingsState {
    pub fn new(bridge: Arc<BridgeState>, workspace_root: PathBuf) -> Arc<Self> {
        let store_path = workspace_root.join(SETTINGS_FILE);
        let initial = Self::load_from_disk(&store_path);
        Arc::new(Self {
            bridge,
            store_path,
            started_at: Instant::now(),
            values: RwLock::new(initial),
        })
    }

    fn load_from_disk(path: &PathBuf) -> Map<String, Value> {
        let mut defaults = default_settings_map();
        let Ok(raw) = std::fs::read_to_string(path) else {
            return defaults;
        };
        let Ok(Value::Object(parsed)) = serde_json::from_str::<Value>(&raw) else {
            return defaults;
        };
        let source = parsed
            .get("settings")
            .and_then(|v| v.as_object())
            .unwrap_or(&parsed);
        let upgraded = upgrade_legacy_map(source);
        for (k, v) in upgraded {
            if let Ok(valid) = validate_setting(&k, &v) {
                defaults.insert(k, valid);
            }
        }
        defaults
    }

    async fn persist_to_disk(&self, snapshot: &Map<String, Value>) {
        let path = self.store_path.clone();
        let payload = json!({
            "kind": "karrenta-settings",
            "version": "7.1",
            "engine": "rust",
            "updatedAt": Utc::now().to_rfc3339(),
            "settings": snapshot,
        });
        let Ok(text) = serde_json::to_string_pretty(&payload) else {
            return;
        };
        let _ = tokio::task::spawn_blocking(move || {
            let tmp = path.with_extension("json.tmp");
            if std::fs::write(&tmp, text.as_bytes()).is_ok() {
                let _ = std::fs::rename(&tmp, &path);
            }
        })
        .await;
    }

    pub async fn snapshot_json(&self) -> Value {
        let current = self.values.read().await.clone();
        let (modified, modified_by_section) = compute_modified(&current);
        let active_preset = detect_active_preset(&current);
        let total_keys = schema().len();
        let modified_count = modified.len();
        let theme = current
            .get("theme")
            .and_then(|v| v.as_str())
            .unwrap_or("light")
            .to_string();
        let file_bytes = std::fs::metadata(&self.store_path).map(|m| m.len()).unwrap_or(0);
        json!({
            "ok": true,
            "engine": "rust",
            "version": self.bridge.version,
            "schemaCount": total_keys,
            "settings": current,
            "defaults": default_settings_map(),
            "modified": modified,
            "modifiedBySection": modified_by_section,
            "activePreset": active_preset,
            "diagnostics": {
                "engine": "rust",
                "totalKeys": total_keys,
                "modifiedCount": modified_count,
                "defaultCount": total_keys.saturating_sub(modified_count),
                "activePreset": active_preset,
                "theme": theme,
                "storageBytes": file_bytes,
                "persisted": file_bytes > 0,
                "uptimeSeconds": self.started_at.elapsed().as_secs()
            }
        })
    }
}

fn json_response(status: StatusCode, value: Value) -> Response {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-content-type-options", "nosniff")
        .body(Body::from(value.to_string()))
        .unwrap()
}

fn check_local_origin(bridge: &BridgeState, headers: &HeaderMap) -> Result<(), Response> {
    if !bridge.is_local_origin(headers) {
        return Err(json_response(
            StatusCode::FORBIDDEN,
            json!({ "ok": false, "error": "Доступ только из локальной KarrentaOS" }),
        ));
    }
    Ok(())
}

async fn read_json_body(body: Body) -> Result<Value, Response> {
    let bytes = to_bytes(body, MAX_BODY_BYTES).await.map_err(|_| {
        json_response(
            StatusCode::PAYLOAD_TOO_LARGE,
            json!({ "ok": false, "error": "Слишком большой запрос настроек" }),
        )
    })?;
    serde_json::from_slice(&bytes).map_err(|_| {
        json_response(
            StatusCode::BAD_REQUEST,
            json!({ "ok": false, "error": "Некорректный JSON" }),
        )
    })
}

pub fn settings_router(state: Arc<SettingsState>) -> Router {
    Router::new()
        .route(
            "/system/settings",
            get(handle_get).put(handle_patch).patch(handle_patch),
        )
        .route("/system/settings/schema", get(handle_schema))
        .route("/system/settings/search", get(handle_search))
        .route("/system/settings/validate", post(handle_validate))
        .route("/system/settings/preset", post(handle_preset))
        .route("/system/settings/reset", post(handle_reset))
        .route("/system/settings/export", get(handle_export))
        .route("/system/settings/import", post(handle_import))
        .route("/system/settings/diagnostics", get(handle_diagnostics))
        .with_state(state)
}

async fn handle_get(State(state): State<Arc<SettingsState>>, headers: HeaderMap) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    json_response(StatusCode::OK, state.snapshot_json().await)
}

async fn handle_schema(State(state): State<Arc<SettingsState>>, headers: HeaderMap) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "engine": "rust",
            "version": state.bridge.version,
            "sections": sections_catalog(),
            "schema": schema(),
            "presets": presets(),
        }),
    )
}

#[derive(Debug, Deserialize)]
struct SearchQuery {
    #[serde(default)]
    q: String,
}

async fn handle_search(
    State(state): State<Arc<SettingsState>>,
    headers: HeaderMap,
    Query(query): Query<SearchQuery>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let (sections, items) = search_catalog(&query.q);
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "engine": "rust",
            "query": query.q,
            "sections": sections,
            "items": items,
            "total": sections.len() + items.len()
        }),
    )
}

async fn handle_patch(
    State(state): State<Arc<SettingsState>>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let payload = match read_json_body(body).await {
        Ok(v) => v,
        Err(resp) => return resp,
    };
    let Some(obj) = payload.as_object() else {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "ok": false, "error": "Ожидается объект настроек" }),
        );
    };
    let source = obj
        .get("settings")
        .and_then(|v| v.as_object())
        .unwrap_or(obj);
    let upgraded = upgrade_legacy_map(source);
    let mut applied = 0usize;
    let mut skipped = Vec::new();
    let updated_snapshot = {
        let mut guard = state.values.write().await;
        for (k, v) in upgraded {
            match validate_setting(&k, &v) {
                Ok(valid) => {
                    guard.insert(k, valid);
                    applied += 1;
                }
                Err(_) => skipped.push(k),
            }
        }
        guard.clone()
    };
    state.persist_to_disk(&updated_snapshot).await;
    let mut snap = state.snapshot_json().await;
    if let Some(m) = snap.as_object_mut() {
        m.insert("appliedCount".to_string(), json!(applied));
        m.insert("skipped".to_string(), json!(skipped));
    }
    json_response(StatusCode::OK, snap)
}

async fn handle_validate(
    State(state): State<Arc<SettingsState>>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let payload = match read_json_body(body).await {
        Ok(v) => v,
        Err(resp) => return resp,
    };
    let Some(obj) = payload.as_object() else {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "ok": false, "error": "Ожидается объект настроек" }),
        );
    };
    let mut valid = Map::new();
    let mut errors = Map::new();
    for (k, v) in obj {
        match validate_setting(k, v) {
            Ok(norm) => {
                valid.insert(k.clone(), norm);
            }
            Err(err) => {
                errors.insert(k.clone(), Value::String(err));
            }
        }
    }
    json_response(
        StatusCode::OK,
        json!({
            "ok": errors.is_empty(),
            "engine": "rust",
            "valid": valid,
            "errors": errors
        }),
    )
}

#[derive(Debug, Deserialize)]
struct PresetPayload {
    id: String,
}

async fn handle_preset(
    State(state): State<Arc<SettingsState>>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let payload = match read_json_body(body).await {
        Ok(v) => v,
        Err(resp) => return resp,
    };
    let Ok(req) = serde_json::from_value::<PresetPayload>(payload) else {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "ok": false, "error": "Укажите id профиля" }),
        );
    };
    let Some(preset) = presets().iter().find(|p| p.id == req.id) else {
        return json_response(
            StatusCode::NOT_FOUND,
            json!({ "ok": false, "error": format!("Неизвестный профиль: {}", req.id) }),
        );
    };
    let snapshot = {
        let mut guard = state.values.write().await;
        for (k, v) in &preset.settings {
            if let Ok(valid) = validate_setting(k, v) {
                guard.insert(k.clone(), valid);
            }
        }
        guard.clone()
    };
    state.persist_to_disk(&snapshot).await;
    let mut snap = state.snapshot_json().await;
    if let Some(m) = snap.as_object_mut() {
        m.insert("preset".to_string(), json!(preset.id));
    }
    json_response(StatusCode::OK, snap)
}

#[derive(Debug, Deserialize)]
struct ResetPayload {
    #[serde(default)]
    key: Option<String>,
    #[serde(default)]
    section: Option<String>,
    #[serde(default)]
    all: bool,
}

async fn handle_reset(
    State(state): State<Arc<SettingsState>>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let payload = match read_json_body(body).await {
        Ok(v) => v,
        Err(resp) => return resp,
    };
    let Ok(req) = serde_json::from_value::<ResetPayload>(payload) else {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "ok": false, "error": "Неверные параметры сброса" }),
        );
    };
    let mut reset_count = 0usize;
    let snapshot = {
        let mut guard = state.values.write().await;
        if req.all {
            *guard = default_settings_map();
            reset_count = schema().len();
        } else if let Some(key) = req.key {
            let Some(spec) = spec_map().get(key.as_str()) else {
                return json_response(
                    StatusCode::NOT_FOUND,
                    json!({ "ok": false, "error": format!("Нет такой настройки: {key}") }),
                );
            };
            guard.insert(spec.key.to_string(), spec.def.clone());
            reset_count = 1;
        } else if let Some(section) = req.section {
            for spec in schema().iter().filter(|s| s.section == section) {
                guard.insert(spec.key.to_string(), spec.def.clone());
                reset_count += 1;
            }
        } else {
            return json_response(
                StatusCode::BAD_REQUEST,
                json!({ "ok": false, "error": "Укажите key, section или all: true" }),
            );
        }
        guard.clone()
    };
    state.persist_to_disk(&snapshot).await;
    let mut snap = state.snapshot_json().await;
    if let Some(m) = snap.as_object_mut() {
        m.insert("resetCount".to_string(), json!(reset_count));
    }
    json_response(StatusCode::OK, snap)
}

async fn handle_export(State(state): State<Arc<SettingsState>>, headers: HeaderMap) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let current = state.values.read().await.clone();
    let mut payload = Map::new();
    for spec in schema() {
        if let Some(val) = current.get(spec.key) {
            payload.insert(spec.key.to_string(), val.clone());
        }
    }
    json_response(
        StatusCode::OK,
        json!({
            "kind": "karrenta-settings",
            "version": "7.1",
            "engine": "rust",
            "exportedAt": Utc::now().to_rfc3339(),
            "count": payload.len(),
            "settings": payload
        }),
    )
}

async fn handle_import(
    State(state): State<Arc<SettingsState>>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let payload = match read_json_body(body).await {
        Ok(v) => v,
        Err(resp) => return resp,
    };
    let Some(obj) = payload.as_object() else {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "ok": false, "error": "Ожидается объект JSON" }),
        );
    };
    let source = match obj.get("kind").and_then(|v| v.as_str()) {
        Some("karrenta-settings") | Some("karrenta-style") => obj
            .get("settings")
            .and_then(|v| v.as_object())
            .unwrap_or(obj),
        _ => obj,
    };
    let upgraded = upgrade_legacy_map(source);
    let mut applied_count = 0usize;
    let mut skipped = Vec::new();
    let snapshot = {
        let mut guard = state.values.write().await;
        for (k, v) in upgraded {
            match validate_setting(&k, &v) {
                Ok(valid) => {
                    guard.insert(k, valid);
                    applied_count += 1;
                }
                Err(_) => skipped.push(k),
            }
        }
        guard.clone()
    };
    if applied_count == 0 {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({
                "ok": false,
                "error": "В JSON не найдено допустимых настроек KarrentaOS",
                "skipped": skipped
            }),
        );
    }
    state.persist_to_disk(&snapshot).await;
    let mut snap = state.snapshot_json().await;
    if let Some(m) = snap.as_object_mut() {
        m.insert("appliedCount".to_string(), json!(applied_count));
        m.insert("skipped".to_string(), json!(skipped));
    }
    json_response(StatusCode::OK, snap)
}

async fn handle_diagnostics(State(state): State<Arc<SettingsState>>, headers: HeaderMap) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let snap = state.snapshot_json().await;
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "engine": "rust",
            "version": state.bridge.version,
            "diagnostics": snap.get("diagnostics").cloned().unwrap_or(Value::Null),
            "modifiedBySection": snap.get("modifiedBySection").cloned().unwrap_or(Value::Null)
        }),
    )
}
