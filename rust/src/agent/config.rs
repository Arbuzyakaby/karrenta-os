use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const MAX_BODY: usize = 256 * 1024;
pub const MAX_MESSAGES: usize = 40;
pub const MAX_CHARS: usize = 8000;
pub const MAX_TOOL_CALLS: usize = 10;
pub const ENDPOINT: &str = "https://openrouter.ai/api/v1/chat/completions";
pub const CATALOG_URL: &str = "https://openrouter.ai/api/v1/models";
pub const CATALOG_TTL_SECS: u64 = 60 * 60;
pub const DEFAULT_TIME_ZONE: &str = "Europe/Minsk";

pub const APPS: &[&str] = &[
    "files",
    "browser",
    "notes",
    "gallery",
    "music",
    "calendar",
    "calculator",
    "terminal",
    "settings",
    "trash",
    "tasks",
    "focus",
    "paint",
    "windows",
    "about",
    "games",
    "ide",
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ModelInfo {
    pub id: String,
    pub label: String,
    pub provider: String,
    pub price: f64,
    pub context: u64,
}

pub fn fallback_models() -> Vec<ModelInfo> {
    vec![
        ModelInfo {
            id: "deepseek/deepseek-v4.1-flash-1017".to_string(),
            label: "DeepSeek V4.1 Flash 1017".to_string(),
            provider: "deepseek".to_string(),
            price: 0.3,
            context: 1_048_576,
        },
        ModelInfo {
            id: "deepseek/deepseek-v4.1-flash".to_string(),
            label: "DeepSeek V4.1 Flash".to_string(),
            provider: "deepseek".to_string(),
            price: 0.045,
            context: 1_048_576,
        },
        ModelInfo {
            id: "deepseek/deepseek-v4-flash-0731".to_string(),
            label: "DeepSeek V4 Flash 0731".to_string(),
            provider: "deepseek".to_string(),
            price: 0.119,
            context: 1_048_576,
        },
    ]
}

#[derive(Debug, Clone)]
pub struct AgentPrefs {
    pub access: String,
    pub temperature: f64,
    pub max_tokens: u64,
    pub max_calls: usize,
    pub instructions: String,
    pub allow_files: bool,
    pub allow_notes: bool,
    pub allow_tasks: bool,
    pub allow_calendar: bool,
    pub allow_terminal: bool,
    pub allow_ide: bool,
    pub allow_focus: bool,
    pub allow_windows: bool,
    pub allow_settings: bool,
    pub allow_schedule: bool,
}

impl Default for AgentPrefs {
    fn default() -> Self {
        Self {
            access: "auto".to_string(),
            temperature: 0.6,
            max_tokens: 2048,
            max_calls: 10,
            instructions: String::new(),
            allow_files: true,
            allow_notes: true,
            allow_tasks: true,
            allow_calendar: true,
            allow_terminal: true,
            allow_ide: true,
            allow_focus: true,
            allow_windows: true,
            allow_settings: true,
            allow_schedule: true,
        }
    }
}

impl AgentPrefs {
    pub fn from_input(input: Option<&Value>) -> Self {
        let mut s = Self::default();
        let Some(obj) = input.and_then(|v| v.as_object()) else {
            return s;
        };
        if let Some(acc) = obj.get("access").and_then(|v| v.as_str()) {
            if matches!(acc, "manual" | "auto" | "full") {
                s.access = acc.to_string();
            }
        }
        if let Some(t) = obj.get("temperature").and_then(|v| v.as_f64()) {
            if t.is_finite() {
                s.temperature = t.clamp(0.0, 1.5);
            }
        }
        if let Some(mt) = obj.get("maxTokens").and_then(|v| v.as_f64()) {
            if mt.is_finite() {
                s.max_tokens = mt.round().clamp(256.0, 8000.0) as u64;
            }
        }
        if let Some(mc) = obj.get("maxCalls").and_then(|v| v.as_f64()) {
            if mc.is_finite() {
                s.max_calls = mc.round().clamp(1.0, 10.0) as usize;
            }
        }
        if let Some(ins) = obj.get("instructions").and_then(|v| v.as_str()) {
            s.instructions = ins.chars().take(2000).collect();
        }
        let get_bool = |k: &str, default: bool| {
            obj.get(k).and_then(|v| v.as_bool()).unwrap_or(default)
        };
        s.allow_files = get_bool("allowFiles", s.allow_files);
        s.allow_notes = get_bool("allowNotes", s.allow_notes);
        s.allow_tasks = get_bool("allowTasks", s.allow_tasks);
        s.allow_calendar = get_bool("allowCalendar", s.allow_calendar);
        s.allow_terminal = get_bool("allowTerminal", s.allow_terminal);
        s.allow_ide = get_bool("allowIde", s.allow_ide);
        s.allow_focus = get_bool("allowFocus", s.allow_focus);
        s.allow_windows = get_bool("allowWindows", s.allow_windows);
        s.allow_settings = get_bool("allowSettings", s.allow_settings);
        s.allow_schedule = get_bool("allowSchedule", s.allow_schedule);
        s
    }

    pub fn allows_tool(&self, name: &str) -> bool {
        if name.starts_with("file_") {
            return self.allow_files;
        }
        if name.starts_with("note_") {
            return self.allow_notes;
        }
        if name.starts_with("task_") {
            return self.allow_tasks;
        }
        if name.starts_with("calendar_") {
            return self.allow_calendar;
        }
        if name == "terminal_run" {
            return self.allow_terminal;
        }
        if name.starts_with("ide_") {
            return self.allow_ide;
        }
        if name == "focus_start" {
            return self.allow_focus;
        }
        if (name.starts_with("window_") && name != "window_list")
            || name.starts_with("widget_")
            || matches!(
                name,
                "dock_pin" | "desktop_shortcut" | "show_desktop" | "shell_open" | "screen_read"
            )
        {
            return self.allow_windows;
        }
        if name.starts_with("settings_") || name == "style_preset_apply" {
            return self.allow_settings;
        }
        if name.starts_with("schedule_") {
            return self.allow_schedule;
        }
        true
    }
}

pub fn pick_default(list: &[ModelInfo], wanted_env: Option<&str>) -> String {
    if let Some(wanted) = wanted_env {
        if !wanted.is_empty() && list.iter().any(|m| m.id == wanted) {
            return wanted.to_string();
        }
    }
    let fallback_first = "deepseek/deepseek-v4.1-flash-1017";
    if list.iter().any(|m| m.id == fallback_first) {
        return fallback_first.to_string();
    }
    list.first()
        .map(|m| m.id.clone())
        .unwrap_or_else(|| fallback_first.to_string())
}

pub fn parse_catalog_json(data: &Value) -> Vec<ModelInfo> {
    let Some(items) = data.get("data").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    let mut models: Vec<ModelInfo> = items
        .iter()
        .filter_map(|item| {
            let id = item.get("id")?.as_str()?;
            if id.ends_with(":batch") {
                return None;
            }
            let supports_tools = item
                .get("supported_parameters")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().any(|p| p.as_str() == Some("tools")))
                .unwrap_or(false);
            if !supports_tools {
                return None;
            }
            if let Some(modalities) = item
                .get("architecture")
                .and_then(|a| a.get("output_modalities"))
                .and_then(|m| m.as_array())
            {
                if !modalities.iter().any(|m| m.as_str() == Some("text")) {
                    return None;
                }
            }
            let label = item
                .get("name")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or(id)
                .to_string();
            let provider = id.split('/').next().unwrap_or("").to_string();
            let price = item
                .get("pricing")
                .and_then(|p| p.get("prompt"))
                .and_then(|v| {
                    v.as_f64()
                        .or_else(|| v.as_str().and_then(|s| s.parse::<f64>().ok()))
                })
                .unwrap_or(0.0)
                * 1e6;
            let context = item
                .get("context_length")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            Some(ModelInfo {
                id: id.to_string(),
                label,
                provider,
                price,
                context,
            })
        })
        .collect();
    models.sort_by(|a, b| a.provider.cmp(&b.provider).then_with(|| a.label.cmp(&b.label)));
    models
}
