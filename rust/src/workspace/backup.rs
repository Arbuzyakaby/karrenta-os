//! Rust port of `web/core/assets.js`, `web/core/migrations.js`, and `web/core/backup.js`.

use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};

use super::knfs::valid_name;

pub const WALLPAPER: &str = "./assets/wallpapers/editorial.svg";
pub const DATA_SCHEMA: u64 = 7;
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Legacy wallpaper path migration (`web/core/assets.js`).
pub fn asset_path(src: &str) -> &str {
    if src == "./wallpaper.png" || src == "./assets/wallpaper.png" || src == "./assets/wallpaper.webp" {
        WALLPAPER
    } else {
        src
    }
}

fn is_valid_backup_image_src(src: &str) -> bool {
    let lower = src.to_ascii_lowercase();
    if let Some(rest) = lower.strip_prefix("data:image/") {
        if let Some((mime, _)) = rest.split_once(";base64,") {
            return matches!(mime, "png" | "jpeg" | "webp" | "gif");
        }
    }
    if let Some(name) = src.strip_prefix("./assets/wallpapers/") {
        return name.ends_with(".svg") && !name.contains('/') && !name.contains('\\');
    }
    matches!(
        src,
        "./wallpaper.png" | "./wallpaper.webp" | "./assets/wallpaper.png" | "./assets/wallpaper.webp"
    )
}

fn is_valid_restore_image_src(src: &str) -> bool {
    let lower = src.to_ascii_lowercase();
    if let Some(rest) = lower.strip_prefix("data:image/") {
        if let Some((mime, _)) = rest.split_once(";base64,") {
            return !mime.is_empty()
                && mime
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'+' || b == b'-');
        }
    }
    if let Some(name) = src.strip_prefix("./assets/wallpapers/") {
        return name.ends_with(".svg") && !name.contains('/') && !name.contains('\\');
    }
    matches!(src, "./wallpaper.png" | "./assets/wallpaper.png" | "./assets/wallpaper.webp")
}

fn is_safe_id(value: &str) -> bool {
    if value.is_empty() {
        return false;
    }
    if matches!(
        value,
        "toString" | "valueOf" | "constructor" | "prototype" | "__proto__" | "hasOwnProperty"
    ) {
        return false;
    }
    value
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'~' | b'.' | b'-'))
}

fn is_date_ymd(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && b.iter()
            .enumerate()
            .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

fn is_time_hm(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 5
        && b[2] == b':'
        && b[0].is_ascii_digit()
        && b[1].is_ascii_digit()
        && b[3].is_ascii_digit()
        && b[4].is_ascii_digit()
}

fn is_valid_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("karrenta://")
}

fn sanitize_note_filename(title: &str) -> String {
    let cleaned: String = title
        .chars()
        .map(|c| {
            if c == '/' || c == '\\' || (c as u32) <= 0x1f {
                '_'
            } else {
                c
            }
        })
        .take(150)
        .collect();
    format!("{cleaned}.txt")
}

fn next_unique_txt(existing: &[Value], parent: &str, base_name: &str) -> String {
    let mut name = base_name.to_string();
    let mut n = 1u32;
    loop {
        let lower = name.to_lowercase();
        let taken = existing.iter().any(|f| {
            !f.get("deleted").and_then(|v| v.as_bool()).unwrap_or(false)
                && f.get("parent").and_then(|v| v.as_str()) == Some(parent)
                && f.get("name")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_lowercase() == lower)
                    .unwrap_or(false)
        });
        if !taken {
            return name;
        }
        let stem = base_name.strip_suffix(".txt").unwrap_or(base_name);
        name = format!("{stem} ({n}).txt");
        n += 1;
    }
}

fn gen_uuid() -> String {
    let mut bytes = [0u8; 16];
    rand::RngCore::fill_bytes(&mut rand::rng(), &mut bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    format!(
        "{}-{}-{}-{}-{}",
        hex::encode(&bytes[0..4]),
        hex::encode(&bytes[4..6]),
        hex::encode(&bytes[6..8]),
        hex::encode(&bytes[8..10]),
        hex::encode(&bytes[10..16]),
    )
}

fn upgrade_legacy_settings(settings: &mut Map<String, Value>) {
    if let Some(b) = settings.get("dockAutoHide").and_then(|v| v.as_bool()) {
        settings.insert(
            "dockAutoHide".to_string(),
            Value::String(if b { "always" } else { "never" }.to_string()),
        );
    }

    if let Some(wp) = settings.get("wallpaper").and_then(|v| v.as_str()) {
        let mapped = match wp {
            "sage" | "mint" => Some("dawn"),
            "dusk" => Some("dusk"),
            "lavender" | "pearl" => Some("cirrus"),
            "deep" => Some("aurora"),
            "lagoon" => Some("zenith"),
            _ => None,
        };
        if let Some(m) = mapped {
            settings.insert("wallpaper".to_string(), Value::String(m.to_string()));
        }
    }

    if matches!(
        settings.get("accent").and_then(|v| v.as_str()),
        Some("#53724f") | Some("#2fa58a")
    ) {
        settings.insert("accent".to_string(), Value::String("#4c6fff".to_string()));
    }

    if settings.get("clockStyle").and_then(|v| v.as_str()) == Some("sans") {
        settings.insert("clockStyle".to_string(), Value::String("soft".to_string()));
    }

    if !settings.contains_key("uiSounds") {
        if let Some(ws) = settings.get("waterSounds").and_then(|v| v.as_bool()) {
            settings.insert("uiSounds".to_string(), Value::Bool(ws));
        }
    }

    if settings.get("schemaVersion").and_then(|v| v.as_u64()) != Some(5) {
        if !settings.contains_key("wallpaper") {
            settings.insert("wallpaper".to_string(), Value::String("dawn".to_string()));
        }
        if matches!(
            settings.get("windowButtons").and_then(|v| v.as_str()),
            Some("drops") | Some("keys")
        ) {
            settings.insert(
                "windowButtons".to_string(),
                Value::String("astra".to_string()),
            );
        }
        if settings.get("dockSize").and_then(|v| v.as_u64()) == Some(50) {
            settings.insert("dockSize".to_string(), json!(48));
        }
        if settings.get("rounding").and_then(|v| v.as_u64()) == Some(18) {
            settings.insert("rounding".to_string(), json!(14));
        }
    }

    if settings.get("windowButtons").and_then(|v| v.as_str()) == Some("drops") {
        settings.insert(
            "windowButtons".to_string(),
            Value::String("orbs".to_string()),
        );
    }
    if settings.get("windowButtons").and_then(|v| v.as_str()) == Some("keys") {
        settings.insert(
            "windowButtons".to_string(),
            Value::String("astra".to_string()),
        );
    }

    let font_missing = !settings.contains_key("font");
    let legacy_system_font = settings.get("font").and_then(|v| v.as_str()) == Some("system")
        && settings.get("astraFont").and_then(|v| v.as_bool()) != Some(true)
        && settings.get("schemaVersion").and_then(|v| v.as_u64()) != Some(5);
    if font_missing || legacy_system_font {
        settings.insert("font".to_string(), Value::String("astra".to_string()));
    }

    let moved = [
        ("barClock", "trayClock"),
        ("barSeconds", "traySeconds"),
        ("barShowSearch", "trayShowSearch"),
        ("barShowControls", "trayShowStatus"),
        ("barShowNotifications", "trayShowNotifications"),
    ];
    for (from, to) in moved {
        if !settings.contains_key(to) {
            if let Some(val) = settings.get(from).cloned() {
                settings.insert(to.to_string(), val);
            }
        }
    }

    const RETIRED: &[&str] = &[
        "waterMode",
        "relief",
        "lightAngle",
        "caustics",
        "causticSpeed",
        "waterTint",
        "texture",
        "highlight",
        "grain",
        "panelMaterial",
        "waterSounds",
    ];
    settings.retain(|k, _| {
        if RETIRED.contains(&k.as_str()) {
            return false;
        }
        if let Some(rest) = k.strip_prefix("bar") {
            if rest.chars().next().map(|c| c.is_ascii_uppercase()).unwrap_or(false) {
                return false;
            }
        }
        true
    });

    settings.insert("schemaVersion".to_string(), json!(5));
}

pub fn migrate_knfs(state: &mut Value) {
    let Some(obj) = state.as_object_mut() else {
        return;
    };
    let old = obj
        .get("schemaVersion")
        .and_then(|v| v.as_u64())
        .unwrap_or(1)
        < 3;
    if !obj.get("files").map(|v| v.is_array()).unwrap_or(false) {
        obj.insert("files".to_string(), Value::Array(Vec::new()));
    }
    if !obj.get("notes").map(|v| v.is_array()).unwrap_or(false) {
        obj.insert("notes".to_string(), Value::Array(Vec::new()));
    }

    let mut files = obj.get("files").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let mut notes = obj.get("notes").and_then(|v| v.as_array()).cloned().unwrap_or_default();

    let has_docs = files.iter().any(|f| {
        f.get("id").and_then(|v| v.as_str()) == Some("docs")
            && !f.get("deleted").and_then(|v| v.as_bool()).unwrap_or(false)
    });
    let parent = if has_docs { "docs" } else { "home" };

    for note in &mut notes {
        let note_file_id = note.get("fileId").and_then(|v| v.as_str()).map(|s| s.to_string());
        let note_body = note.get("body").and_then(|v| v.as_str()).map(|s| s.to_string());

        let mut matched_idx = note_file_id.as_deref().and_then(|fid| {
            files.iter().position(|f| {
                f.get("id").and_then(|v| v.as_str()) == Some(fid)
                    && f.get("type").and_then(|v| v.as_str()) == Some("text")
            })
        });

        if let Some(idx) = matched_idx {
            if old {
                let file_content = files[idx].get("content").and_then(|v| v.as_str()).unwrap_or("");
                if let Some(ref body) = note_body {
                    if body != file_content {
                        matched_idx = None;
                    }
                }
            }
        }

        if matched_idx.is_none() {
            let title = note
                .get("title")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or("Заметка");
            let base = sanitize_note_filename(title);
            let name = next_unique_txt(&files, parent, &base);
            let id = gen_uuid();
            let updated = note
                .get("updated")
                .cloned()
                .unwrap_or_else(|| json!(chrono::Utc::now().timestamp_millis()));
            files.push(json!({
                "id": id,
                "name": name,
                "parent": parent,
                "type": "text",
                "content": note_body.unwrap_or_default(),
                "updated": updated
            }));
            if let Some(note_obj) = note.as_object_mut() {
                note_obj.insert("fileId".to_string(), Value::String(id));
            }
        }
    }

    obj.insert("files".to_string(), Value::Array(files));
    obj.insert("notes".to_string(), Value::Array(notes));
}

pub fn migrate_state(state: &mut Value) {
    let previous = state
        .get("schemaVersion")
        .and_then(|v| v.as_u64())
        .unwrap_or(1);

    if let Some(obj) = state.as_object_mut() {
        if previous < 2 {
            obj.entry("tasks").or_insert_with(|| json!([]));
            obj.entry("windowLayout").or_insert_with(|| json!({}));
            obj.entry("notifications").or_insert_with(|| json!([]));
        }
        if previous < 4 {
            obj.remove("workspace");
            obj.remove("windowSpaces");
            if let Some(settings) = obj.get_mut("settings").and_then(|v| v.as_object_mut()) {
                if settings.get("barCenter").and_then(|v| v.as_str()) == Some("workspaces") {
                    settings.insert("barCenter".to_string(), Value::String("clock".to_string()));
                }
            }
            obj.entry("windowInstances").or_insert_with(|| json!({}));
        }
        if previous < 5 {
            if let Some(settings) = obj.get_mut("settings").and_then(|v| v.as_object_mut()) {
                upgrade_legacy_settings(settings);
            }
            if let Some(profiles) = obj.get_mut("styleProfiles").and_then(|v| v.as_array_mut()) {
                for profile in profiles {
                    if let Some(ps) = profile.get_mut("settings").and_then(|v| v.as_object_mut()) {
                        upgrade_legacy_settings(ps);
                    }
                }
            }
            obj.entry("agentSchedule").or_insert_with(|| json!([]));
        }

        if let Some(settings) = obj.get_mut("settings").and_then(|v| v.as_object_mut()) {
            settings.remove("design");
        }
        if let Some(profiles) = obj.get_mut("styleProfiles").and_then(|v| v.as_array_mut()) {
            for profile in profiles {
                if let Some(ps) = profile.get_mut("settings").and_then(|v| v.as_object_mut()) {
                    ps.remove("design");
                }
            }
        }
    }

    migrate_knfs(state);

    if let Some(obj) = state.as_object_mut() {
        let mut files = obj.get("files").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        let desktop_ref = obj.get("desktopFolder").and_then(|v| v.as_str()).map(|s| s.to_string());
        let existing_desktop_id = files
            .iter()
            .find(|f| {
                f.get("id").and_then(|v| v.as_str()) == desktop_ref.as_deref()
                    && desktop_ref.is_some()
                    && f.get("type").and_then(|v| v.as_str()) == Some("folder")
                    && f.get("parent").and_then(|v| v.as_str()) == Some("home")
                    && !f.get("deleted").and_then(|v| v.as_bool()).unwrap_or(false)
            })
            .or_else(|| {
                files.iter().find(|f| {
                    f.get("type").and_then(|v| v.as_str()) == Some("folder")
                        && f.get("parent").and_then(|v| v.as_str()) == Some("home")
                        && f.get("name").and_then(|v| v.as_str()) == Some("Рабочий стол")
                        && !f.get("deleted").and_then(|v| v.as_bool()).unwrap_or(false)
                })
            })
            .and_then(|f| f.get("id").and_then(|v| v.as_str()).map(|s| s.to_string()));

        let desktop_id = match existing_desktop_id {
            Some(id) => id,
            None => {
                let used: HashSet<String> = files
                    .iter()
                    .filter(|f| {
                        f.get("parent").and_then(|v| v.as_str()) == Some("home")
                            && !f.get("deleted").and_then(|v| v.as_bool()).unwrap_or(false)
                    })
                    .filter_map(|f| f.get("name").and_then(|v| v.as_str()).map(|s| s.to_string()))
                    .collect();
                let mut name = "Рабочий стол".to_string();
                let mut n = 1u32;
                while used.contains(&name) {
                    name = format!("Рабочий стол ({n})");
                    n += 1;
                }
                let id_taken = files
                    .iter()
                    .any(|f| f.get("id").and_then(|v| v.as_str()) == Some("desktop"));
                let id = if id_taken {
                    gen_uuid()
                } else {
                    "desktop".to_string()
                };
                files.push(json!({
                    "id": id,
                    "parent": "home",
                    "name": name,
                    "type": "folder"
                }));
                id
            }
        };
        obj.insert("desktopFolder".to_string(), Value::String(desktop_id));

        for file in &mut files {
            if let Some(fobj) = file.as_object_mut() {
                if let Some(src) = fobj.get("src").and_then(|v| v.as_str()).map(|s| s.to_string()) {
                    let mapped = asset_path(&src).to_string();
                    let moved = mapped != src;
                    fobj.insert("src".to_string(), Value::String(mapped));
                    if moved && matches!(fobj.get("name").and_then(|v| v.as_str()), Some("Тихая форма.png") | Some("Тихая форма.webp")) {
                        fobj.insert("name".to_string(), Value::String("Бумажный лист 7.0.svg".to_string()));
                    }
                }
            }
        }
        obj.insert("files".to_string(), Value::Array(files));

        if let Some(settings) = obj.get_mut("settings").and_then(|v| v.as_object_mut()) {
            if let Some(cw) = settings
                .get("customWallpaper")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
            {
                settings.insert("customWallpaper".to_string(), Value::String(asset_path(&cw).to_string()));
            }
        }
        if let Some(profiles) = obj.get_mut("styleProfiles").and_then(|v| v.as_array_mut()) {
            for profile in profiles {
                if let Some(ps) = profile.get_mut("settings").and_then(|v| v.as_object_mut()) {
                    if let Some(cw) = ps
                        .get("customWallpaper")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                    {
                        ps.insert("customWallpaper".to_string(), Value::String(asset_path(&cw).to_string()));
                    }
                }
            }
        }

        obj.insert("schemaVersion".to_string(), json!(previous.max(DATA_SCHEMA)));
        obj.insert("appVersion".to_string(), Value::String(APP_VERSION.to_string()));
    }
}

/// Non-destructive merge matching `mergeBackup(state, data)` in `web/core/backup.js`.
/// Returns the number of newly imported files.
pub fn merge_backup(state: &mut Value, data: &Value) -> Result<usize, String> {
    let notes_in = data
        .get("notes")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "Это не резервная копия KarrentaOS".to_string())?;
    let files_in = data
        .get("files")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "Это не резервная копия KarrentaOS".to_string())?;
    if files_in.len() > 3000 || notes_in.len() > 3000 {
        return Err("Это не резервная копия KarrentaOS".to_string());
    }

    let mut source: HashMap<String, &Value> = HashMap::new();
    let mut source_order: Vec<String> = Vec::new();
    for f in files_in {
        let Some(id) = f.get("id").and_then(|v| v.as_str()) else {
            continue;
        };
        if !f.get("name").and_then(|v| v.as_str()).is_some() {
            continue;
        }
        let Some(kind) = f.get("type").and_then(|v| v.as_str()) else {
            continue;
        };
        if !matches!(kind, "folder" | "text" | "image" | "art") {
            continue;
        }
        if !source.contains_key(id) {
            source_order.push(id.to_string());
        }
        source.insert(id.to_string(), f);
    }

    let existing_files = state
        .get("files")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let mut ids: HashMap<String, String> = HashMap::new();
    let mut imported: Vec<Value> = Vec::new();

    fn map_file(
        id: &str,
        source: &HashMap<String, &Value>,
        existing: &[Value],
        ids: &mut HashMap<String, String>,
        imported: &mut Vec<Value>,
        ancestors: &mut HashSet<String>,
    ) -> String {
        if let Some(mapped) = ids.get(id) {
            return mapped.clone();
        }
        if ancestors.contains(id) {
            return "downloads".to_string();
        }
        let Some(f) = source.get(id) else {
            return if matches!(id, "home" | "docs" | "pictures" | "downloads" | "projects") {
                id.to_string()
            } else {
                "downloads".to_string()
            };
        };
        ancestors.insert(id.to_string());
        let parent_raw = f.get("parent").and_then(|v| v.as_str()).unwrap_or("");
        let parent = if source.contains_key(parent_raw) {
            map_file(parent_raw, source, existing, ids, imported, ancestors)
        } else if matches!(
            parent_raw,
            "home" | "docs" | "pictures" | "downloads" | "projects"
        ) {
            parent_raw.to_string()
        } else {
            "downloads".to_string()
        };
        ancestors.remove(id);

        let name: String = f
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .chars()
            .take(180)
            .collect();
        let kind = f.get("type").and_then(|v| v.as_str()).unwrap_or("text");
        let content = f.get("content").and_then(|v| v.as_str());
        let src = if kind == "image" {
            f.get("src")
                .and_then(|v| v.as_str())
                .filter(|s| is_valid_backup_image_src(s))
                .map(|s| asset_path(s))
        } else {
            None
        };
        let art = f
            .get("art")
            .and_then(|v| v.as_str())
            .filter(|a| matches!(*a, "landscape" | "abstract"));
        let deleted = f.get("deleted").and_then(|v| v.as_bool()).unwrap_or(false);
        let favorite = f.get("favorite").and_then(|v| v.as_bool()).unwrap_or(false);

        let found = existing.iter().chain(imported.iter()).find(|x| {
            x.get("name").and_then(|v| v.as_str()) == Some(name.as_str())
                && x.get("parent").and_then(|v| v.as_str()) == Some(parent.as_str())
                && x.get("type").and_then(|v| v.as_str()) == Some(kind)
                && x.get("content").and_then(|v| v.as_str()) == content
                && x.get("src").and_then(|v| v.as_str()) == src
                && x.get("art").and_then(|v| v.as_str()) == art
                && x.get("deleted").and_then(|v| v.as_bool()).unwrap_or(false) == deleted
        });

        let mapped = match found.and_then(|x| x.get("id").and_then(|v| v.as_str())) {
            Some(existing_id) => existing_id.to_string(),
            None => {
                let new_id = gen_uuid();
                let mut item = Map::new();
                item.insert("id".to_string(), Value::String(new_id.clone()));
                item.insert("name".to_string(), Value::String(name));
                item.insert("parent".to_string(), Value::String(parent));
                item.insert("type".to_string(), Value::String(kind.to_string()));
                if let Some(c) = content {
                    item.insert("content".to_string(), Value::String(c.to_string()));
                }
                if let Some(s) = src {
                    item.insert("src".to_string(), Value::String(s.to_string()));
                }
                if let Some(a) = art {
                    item.insert("art".to_string(), Value::String(a.to_string()));
                }
                item.insert("deleted".to_string(), Value::Bool(deleted));
                item.insert("favorite".to_string(), Value::Bool(favorite));
                imported.push(Value::Object(item));
                new_id
            }
        };
        ids.insert(id.to_string(), mapped.clone());
        mapped
    }

    for id in &source_order {
        let mut ancestors = HashSet::new();
        map_file(id, &source, &existing_files, &mut ids, &mut imported, &mut ancestors);
    }

    let imported_count = imported.len();
    let obj = state
        .as_object_mut()
        .ok_or_else(|| "Некорректное состояние".to_string())?;

    {
        let files_mut = obj
            .entry("files")
            .or_insert_with(|| Value::Array(Vec::new()))
            .as_array_mut()
            .ok_or_else(|| "Поле files не массив".to_string())?;
        files_mut.extend(imported);
    }

    {
        let notes_mut = obj
            .entry("notes")
            .or_insert_with(|| Value::Array(Vec::new()))
            .as_array_mut()
            .ok_or_else(|| "Поле notes не массив".to_string())?;
        for n in notes_in {
            let (Some(title), Some(body)) = (
                n.get("title").and_then(|v| v.as_str()),
                n.get("body").and_then(|v| v.as_str()),
            ) else {
                continue;
            };
            let dup = notes_mut.iter().any(|x| {
                x.get("title").and_then(|v| v.as_str()) == Some(title)
                    && x.get("body").and_then(|v| v.as_str()) == Some(body)
            });
            if dup {
                continue;
            }
            let mut entry = json!({
                "id": gen_uuid(),
                "title": title,
                "body": body,
                "updated": chrono::Utc::now().timestamp_millis(),
            });
            if let Some(mapped_fid) = n
                .get("fileId")
                .and_then(|v| v.as_str())
                .and_then(|fid| ids.get(fid))
            {
                entry["fileId"] = Value::String(mapped_fid.clone());
            }
            notes_mut.push(entry);
        }
    }

    if let Some(tasks_in) = data.get("tasks").and_then(|v| v.as_array()) {
        let tasks_mut = obj
            .entry("tasks")
            .or_insert_with(|| Value::Array(Vec::new()))
            .as_array_mut()
            .ok_or_else(|| "Поле tasks не массив".to_string())?;
        for t in tasks_in {
            let Some(title) = t.get("title").and_then(|v| v.as_str()) else {
                continue;
            };
            if tasks_mut
                .iter()
                .any(|x| x.get("title").and_then(|v| v.as_str()) == Some(title))
            {
                continue;
            }
            let due = t
                .get("due")
                .and_then(|v| v.as_str())
                .filter(|s| is_date_ymd(s))
                .unwrap_or("");
            tasks_mut.push(json!({
                "id": gen_uuid(),
                "title": title.chars().take(180).collect::<String>(),
                "done": t.get("done").and_then(|v| v.as_bool()).unwrap_or(false),
                "priority": t.get("priority").and_then(|v| v.as_bool()).unwrap_or(false),
                "due": due
            }));
        }
    }

    if let Some(events_in) = data.get("events").and_then(|v| v.as_array()) {
        let events_mut = obj
            .entry("events")
            .or_insert_with(|| Value::Array(Vec::new()))
            .as_array_mut()
            .ok_or_else(|| "Поле events не массив".to_string())?;
        for ev in events_in {
            let (Some(title), Some(date)) = (
                ev.get("title").and_then(|v| v.as_str()),
                ev.get("date").and_then(|v| v.as_str()).filter(|s| is_date_ymd(s)),
            ) else {
                continue;
            };
            let time = ev.get("time").and_then(|v| v.as_str()).unwrap_or("");
            let dup = events_mut.iter().any(|x| {
                x.get("title").and_then(|v| v.as_str()) == Some(title)
                    && x.get("date").and_then(|v| v.as_str()) == Some(date)
                    && x.get("time").and_then(|v| v.as_str()).unwrap_or("") == time
            });
            if dup {
                continue;
            }
            let mut cloned = ev.as_object().cloned().unwrap_or_default();
            cloned.insert("id".to_string(), Value::String(gen_uuid()));
            cloned.insert(
                "title".to_string(),
                Value::String(title.chars().take(200).collect()),
            );
            cloned.insert("date".to_string(), Value::String(date.to_string()));
            cloned.insert("time".to_string(), Value::String(time.to_string()));
            events_mut.push(Value::Object(cloned));
        }
    }

    if state
        .get("schemaVersion")
        .and_then(|v| v.as_u64())
        .unwrap_or(0)
        >= 3
    {
        migrate_knfs(state);
    }

    Ok(imported_count)
}

fn require_backup(valid: bool, field: &str) -> Result<(), String> {
    if valid {
        Ok(())
    } else {
        Err(format!("Некорректная резервная копия · {field}"))
    }
}

fn inspect_dangerous_keys(value: &Value) -> Result<(), String> {
    match value {
        Value::Object(map) => {
            for (k, v) in map {
                require_backup(!matches!(k.as_str(), "__proto__" | "constructor" | "prototype"), k)?;
                inspect_dangerous_keys(v)?;
            }
        }
        Value::Array(arr) => {
            for item in arr {
                inspect_dangerous_keys(item)?;
            }
        }
        _ => {}
    }
    Ok(())
}

/// Structural validation + migration matching `prepareRestore(data)` in `web/core/backup.js`.
pub fn prepare_restore(data: &Value) -> Result<Value, String> {
    require_backup(
        data.is_object()
            && data.get("notes").map(|v| v.is_array()).unwrap_or(false)
            && data.get("files").map(|v| v.is_array()).unwrap_or(false),
        "заметки и файлы",
    )?;
    if let Some(schema) = data.get("schemaVersion").and_then(|v| v.as_f64()) {
        require_backup(!(schema > DATA_SCHEMA as f64), "версия схемы новее приложения")?;
    }

    let mut next = data.clone();
    inspect_dangerous_keys(&next)?;

    let obj = next.as_object_mut().unwrap();
    for key in [
        "settings",
        "agentSettings",
        "agent",
        "widgets",
        "windowInstances",
        "windowLayout",
        "focus",
        "browser",
    ] {
        if let Some(val) = obj.get(key) {
            require_backup(val.is_object(), key)?;
        }
    }
    obj.entry("settings").or_insert_with(|| json!({}));
    if let Some(name) = obj.get("settings").and_then(|s| s.get("name")) {
        require_backup(name.is_string(), "имя")?;
    }

    for key in [
        "tasks",
        "events",
        "agentSchedule",
        "styleProfiles",
        "notifications",
        "agentMemory",
    ] {
        if let Some(val) = obj.get(key) {
            require_backup(
                val.as_array()
                    .map(|arr| arr.iter().all(|item| item.is_object()))
                    .unwrap_or(false),
                key,
            )?;
        }
    }

    for key in ["notes", "files", "tasks", "events", "agentSchedule"] {
        if let Some(list) = obj.get_mut(key).and_then(|v| v.as_array_mut()) {
            let mut ids = HashSet::new();
            for entry in list {
                let eobj = entry
                    .as_object_mut()
                    .ok_or_else(|| "Некорректная резервная копия · запись".to_string())?;
                if !eobj.contains_key("id") || eobj.get("id").map(|v| v.is_null()).unwrap_or(false)
                {
                    eobj.insert("id".to_string(), Value::String(gen_uuid()));
                }
                let id = eobj
                    .get("id")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| "Некорректная резервная копия · идентификатор".to_string())?;
                require_backup(is_safe_id(id) && ids.insert(id.to_string()), "идентификатор")?;
            }
        }
    }

    let files_snapshot = obj.get("files").and_then(|v| v.as_array()).unwrap();
    let files_map: HashMap<&str, &Value> = files_snapshot
        .iter()
        .filter_map(|f| Some((f.get("id")?.as_str()?, f)))
        .collect();

    for file in files_snapshot {
        let id = file.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let name = file.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let kind = file.get("type").and_then(|v| v.as_str()).unwrap_or("");
        require_backup(
            valid_name(name) && matches!(kind, "folder" | "text" | "image" | "art") && id != "home",
            "файл",
        )?;
        if kind == "text" {
            let content_ok = match file.get("content") {
                None | Some(Value::Null) | Some(Value::String(_)) => true,
                _ => false,
            };
            require_backup(content_ok, "содержимое")?;
        }
        if kind == "image" {
            let src_ok = file
                .get("src")
                .and_then(|v| v.as_str())
                .map(is_valid_restore_image_src)
                .unwrap_or(false);
            require_backup(src_ok, "изображение")?;
        }
        let mut seen = HashSet::new();
        seen.insert(id);
        let mut parent = file.get("parent").and_then(|v| v.as_str()).unwrap_or("");
        while parent != "home" {
            let pnode = files_map.get(parent).copied();
            require_backup(
                !seen.contains(parent)
                    && pnode.and_then(|p| p.get("type")).and_then(|v| v.as_str()) == Some("folder"),
                "папка",
            )?;
            seen.insert(parent);
            parent = pnode
                .and_then(|p| p.get("parent"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
        }
    }

    for note in obj.get("notes").and_then(|v| v.as_array()).unwrap() {
        require_backup(
            note.get("title").map(|v| v.is_string()).unwrap_or(false)
                && note.get("body").map(|v| v.is_string()).unwrap_or(false),
            "заметка",
        )?;
    }

    if let Some(tasks) = obj.get("tasks").and_then(|v| v.as_array()) {
        for t in tasks {
            require_backup(t.get("title").map(|v| v.is_string()).unwrap_or(false), "задача")?;
        }
    }
    if let Some(events) = obj.get("events").and_then(|v| v.as_array()) {
        for e in events {
            let date_ok = e.get("date").and_then(|v| v.as_str()).map(is_date_ymd).unwrap_or(false);
            let time_ok = match e.get("time").and_then(|v| v.as_str()) {
                None | Some("") => true,
                Some(t) => is_time_hm(t),
            };
            require_backup(
                e.get("title").map(|v| v.is_string()).unwrap_or(false) && date_ok && time_ok,
                "событие",
            )?;
        }
    }
    if let Some(browser) = obj.get_mut("browser").and_then(|v| v.as_object_mut()) {
        browser.entry("bookmarks").or_insert_with(|| json!([]));
        browser.entry("history").or_insert_with(|| json!([]));
        require_backup(
            browser
                .get("bookmarks")
                .and_then(|v| v.as_array())
                .map(|a| a.iter().all(|u| u.as_str().map(is_valid_url).unwrap_or(false)))
                .unwrap_or(false),
            "закладки",
        )?;
        require_backup(
            browser
                .get("history")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter().all(|h| {
                        h.get("url")
                            .and_then(|v| v.as_str())
                            .map(is_valid_url)
                            .unwrap_or(false)
                    })
                })
                .unwrap_or(false),
            "история браузера",
        )?;
    }

    obj.remove("revision");
    obj.remove("workspaceEpoch");
    migrate_state(&mut next);
    Ok(next)
}
