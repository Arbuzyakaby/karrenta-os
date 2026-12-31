//! KarrentaOS 8.2 — Native Rust KNFS 3 (Karrenta Native File System) + persistent workspace state.

use crate::agent::AgentState;
use crate::kpm::KpmState;
use crate::notes::{default_notes, Note};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum FileKind {
    Folder,
    Text,
    Image,
    Binary,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FsEntry {
    #[serde(default)]
    pub tag: Option<usize>,
    #[serde(default)]
    pub history: Vec<Revision>,
    pub id: String,
    pub name: String,
    pub kind: FileKind,
    pub parent: String,
    pub content: String,
    pub asset_key: Option<String>,
    pub favorite: bool,
    pub deleted: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TaskItem {
    pub id: String,
    pub text: String,
    pub done: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct UserSettings {
    #[serde(default)]
    pub still: bool,
    #[serde(default)]
    pub lamps: u8,
    #[serde(default)]
    pub no_restore: bool,
    #[serde(default)]
    pub terminal_only: bool,
    #[serde(default)]
    pub install_mode: String,
    #[serde(default)]
    pub canvas: crate::canvas::Canvas,
    pub name: String,
    pub dark: bool,
    pub accent_idx: usize,
    pub wallpaper: String,
    pub language: String,
    pub show_desktop_frog: bool,
}

impl Default for UserSettings {
    fn default() -> Self {
        Self {
            still: false,
            lamps: 0,
            no_restore: false,
            terminal_only: false,
            install_mode: "graphical".into(),
            canvas: Default::default(),
            name: "Гость".into(),
            dark: false,
            accent_idx: 0,
            wallpaper: "lipstick".into(),
            language: "ru".into(),
            show_desktop_frog: true,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WorkspaceData {
    #[serde(default)]
    pub journal: Journal,
    #[serde(default)]
    pub kpm: KpmState,
    #[serde(default)]
    pub agent: AgentState,
    pub settings: UserSettings,
    pub files: Vec<FsEntry>,
    pub notes: Vec<Note>,
    pub tasks: Vec<TaskItem>,
    pub snake_best: u32,
    pub g2048_best: u32,
}

impl Default for WorkspaceData {
    fn default() -> Self {
        let mut kpm = KpmState::default();
        kpm.ensure_defaults();
        Self {
            journal: Journal::default(),
            kpm,
            agent: AgentState::default(),
            settings: UserSettings::default(),
            files: default_files(),
            notes: default_notes(),
            tasks: vec![
                TaskItem {
                    id: "t1".into(),
                    text: "Осмотреться в KarrentaOS 8.2 «I Kissed Lstick»".into(),
                    done: true,
                },
                TaskItem {
                    id: "t2".into(),
                    text: "Открыть менеджер пакетов".into(),
                    done: false,
                },
                TaskItem {
                    id: "t3".into(),
                    text: "Познакомиться с «Искрой»".into(),
                    done: false,
                },
            ],
            snake_best: 0,
            g2048_best: 0,
        }
    }
}

pub fn default_files() -> Vec<FsEntry> {
    vec![
        FsEntry { tag:None,history:vec![],id: "docs".into(), name: "Документы".into(), kind: FileKind::Folder, parent: "home".into(), content: String::new(), asset_key: None, favorite: false, deleted: false },
        FsEntry { tag:None,history:vec![],id: "pictures".into(), name: "Изображения".into(), kind: FileKind::Folder, parent: "home".into(), content: String::new(), asset_key: None, favorite: false, deleted: false },
        FsEntry { tag:None,history:vec![],id: "projects".into(), name: "Проекты Rust".into(), kind: FileKind::Folder, parent: "home".into(), content: String::new(), asset_key: None, favorite: false, deleted: false },
        FsEntry {tag:None,history:vec![],
            id: "readme".into(),
            name: "Улица.txt".into(),
            kind: FileKind::Text,
            parent: "docs".into(),
            content: "Добро пожаловать в KarrentaOS 8.2 «I Kissed Lstick»!\n\nОткройте этот файл в Блокноте. Изменения появятся и здесь. По кнопке «История» можно вернуть предыдущую версию.\n\nПопробуйте команды rust, love, frog и soul в Терминале, а также погладьте Лягушку-мастера!".into(),
            asset_key: None,
            favorite: true,
            deleted: false,
        },
        FsEntry {tag:None,history:vec![],
            id: "manifesto".into(),
            name: "main.rs".into(),
            kind: FileKind::Text,
            parent: "projects".into(),
            content: "fn main() {\n    println!(\"KarrentaOS 8.2 — I Kissed Lstick (0% Web, 100% Trust)\");\n}\n".into(),
            asset_key: None,
            favorite: false,
            deleted: false,
        },
        FsEntry {tag:None,history:vec![],
            id: "frog-art".into(),
            name: "Лягушка-мастер.svg".into(),
            kind: FileKind::Image,
            parent: "pictures".into(),
            content: String::new(),
            asset_key: Some("frog".into()),
            favorite: true,
            deleted: false,
        },
        FsEntry {tag:None,history:vec![],
            id: "banner-82".into(),
            name: "I Kissed Lstick 8.2.svg".into(),
            kind: FileKind::Image,
            parent: "pictures".into(),
            content: String::new(),
            asset_key: Some("banner".into()),
            favorite: true,
            deleted: false,
        },
    ]
}

impl WorkspaceData {
    pub fn list_folder(&self, parent: &str) -> Vec<&FsEntry> {
        self.files
            .iter()
            .filter(|f| f.parent == parent && self.live(&f.id))
            .collect()
    }

    pub fn list_trash(&self) -> Vec<&FsEntry> {
        self.files.iter().filter(|f| f.deleted).collect()
    }

    pub fn create_entry(
        &mut self,
        parent: &str,
        name: &str,
        kind: FileKind,
        content: &str,
    ) -> String {
        let mut id = format!(
            "f_{}",
            chrono::Local::now().timestamp_nanos_opt().unwrap_or(0)
        );
        while self.entry(&id).is_some() {
            id.push('x')
        }
        self.files.push(FsEntry {
            tag: None,
            history: vec![],
            id: id.clone(),
            name: name.trim().to_string(),
            kind,
            parent: parent.to_string(),
            content: content.to_string(),
            asset_key: None,
            favorite: false,
            deleted: false,
        });
        id
    }

    pub fn soft_delete(&mut self, id: &str) {
        if let Some(f) = self.files.iter_mut().find(|f| f.id == id) {
            f.deleted = true;
        }
    }

    pub fn entry(&self, id: &str) -> Option<&FsEntry> {
        self.files.iter().find(|f| f.id == id)
    }
    pub fn live<'a>(&'a self, mut id: &'a str) -> bool {
        for _ in 0..=self.files.len() {
            if id == "home" {
                return true;
            }
            let Some(f) = self.entry(id) else {
                return false;
            };
            if f.deleted {
                return false;
            }
            id = &f.parent;
        }
        false
    }
    pub fn folder_name(&self, id: &str) -> String {
        self.entry(id)
            .map(|f| f.name.clone())
            .unwrap_or("Домой".into())
    }
    pub fn unique(&self, parent: &str, name: &str, except: &str) -> String {
        let mut candidate = name.to_owned();
        let mut n = 2;
        while self.files.iter().any(|f| {
            !f.deleted
                && f.id != except
                && f.parent == parent
                && f.name.to_lowercase() == candidate.to_lowercase()
        }) {
            candidate = match name.rsplit_once('.') {
                Some((base, ext)) => format!("{base} ({n}).{ext}"),
                None => format!("{name} ({n})"),
            };
            n += 1
        }
        candidate
    }
    pub fn check(&self, parent: &str, name: &str, except: &str) -> Result<(), String> {
        if !self.live(parent)
            || (parent != "home"
                && !self
                    .entry(parent)
                    .is_some_and(|f| f.kind == FileKind::Folder))
        {
            return Err("Папка недоступна".into());
        }
        if name.trim().is_empty()
            || name.trim() != name
            || name.len() > 240
            || name.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
            || name.chars().any(char::is_control)
            || name.ends_with('.')
        {
            return Err("Проверьте имя файла".into());
        }
        if self.unique(parent, name, except) != name {
            return Err("Это имя уже занято".into());
        }
        Ok(())
    }
    pub fn relocate(&mut self, id: &str, parent: &str, name: &str) -> Result<(), String> {
        self.check(parent, name, id)?;
        if !self.live(id) || id == "home" {
            return Err("Файл недоступен".into());
        }
        let mut cursor = parent;
        while let Some(node) = self.entry(cursor) {
            if cursor == id {
                return Err("Нельзя переместить папку внутрь себя".into());
            }
            cursor = &node.parent
        }
        if let Some(f) = self.files.iter_mut().find(|f| f.id == id) {
            f.parent = parent.into();
            f.name = name.into()
        }
        Ok(())
    }
    pub fn restore(&mut self, id: &str) {
        let Some(f) = self.entry(id) else { return };
        let parent = if self.live(&f.parent) {
            f.parent.clone()
        } else {
            "home".into()
        };
        let name = self.unique(&parent, &f.name, id);
        if let Some(f) = self.files.iter_mut().find(|f| f.id == id) {
            f.deleted = false;
            f.parent = parent;
            f.name = name
        }
    }
    pub fn empty_trash(&mut self) {
        let keep: std::collections::HashSet<_> = self
            .files
            .iter()
            .filter(|f| self.live(&f.id))
            .map(|f| f.id.clone())
            .collect();
        self.files.retain(|f| keep.contains(&f.id));
    }
    pub fn storage_path() -> Option<PathBuf> {
        let dir = std::env::var_os("KOS_PROFILE")
            .map(PathBuf::from)
            .or_else(|| {
                std::env::var_os("LOCALAPPDATA")
                    .or_else(|| std::env::var_os("HOME"))
                    .map(|d| PathBuf::from(d).join("KarrentaOS"))
            })?;
        Some(dir.join("workspace-8.0.json"))
    }
    pub fn load_from(p: &std::path::Path) -> Result<Self, String> {
        let mut data: Self = serde_json::from_slice(&std::fs::read(p).map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string())?;
        let ids: std::collections::HashSet<_> = data.files.iter().map(|f| f.id.clone()).collect();
        if ids.len() != data.files.len() || ids.contains("home") || ids.contains("") {
            return Err("Повторяющийся или пустой ID в KNFS".into());
        }
        let folders: std::collections::HashSet<_> = data
            .files
            .iter()
            .filter(|f| f.kind == FileKind::Folder)
            .map(|f| f.id.clone())
            .collect();
        for f in &mut data.files {
            if !folders.contains(&f.parent) {
                f.parent = "home".into()
            }
            f.tag = f.tag.filter(|&t| t < crate::theme::ACCENTS.len());
        }
        let parents: std::collections::HashMap<_, _> = data
            .files
            .iter()
            .map(|f| (f.id.as_str(), f.parent.as_str()))
            .collect();
        for f in &data.files {
            if f.asset_key.as_deref() == Some("binary") {
                f.bytes()?;
            }
            let mut cursor = f.parent.as_str();
            for _ in 0..=data.files.len() {
                let Some(n) = parents.get(cursor) else { break };
                cursor = n;
            }
            if cursor != "home" {
                return Err("Цикл папок в KNFS".into());
            }
        }
        Ok(data)
    }
    pub fn migrate(p: &std::path::Path) -> Result<Self, String> {
        if p.try_exists().map_err(|e| e.to_string())? {
            return Self::load_from(p);
        }
        let old = p.with_file_name("workspace-7.9.json");
        if !old.try_exists().map_err(|e| e.to_string())? {
            return Ok(Self::default());
        }
        let mut data = Self::load_from(&old)?;
        if data.settings.wallpaper == "rust" {
            data.settings.wallpaper = "street".into()
        }
        if let Some(old) = data
            .files
            .iter_mut()
            .find(|f| f.id == "frog-art" && f.asset_key.as_deref() == Some("frog"))
        {
            old.asset_key = Some("legacy-frog".into());
            let mut mascot = old.clone();
            mascot.deleted = false;
            if !data.live(&mascot.parent) {
                mascot.parent = "home".into()
            }
            mascot.name = data.unique(&mascot.parent, "Лягушка-мастер 2.0.svg", "");
            mascot.asset_key = Some("frog".into());
            mascot.id = "frog-80".into();
            if !data.files.iter().any(|f| f.id == mascot.id) {
                data.files.push(mascot)
            }
        }
        if !data.files.iter().any(|f| f.id == "banner-80") {
            data.files.push(FsEntry {
                tag: None,
                history: vec![],
                id: "banner-80".into(),
                name: data.unique(
                    if data.live("pictures") { "pictures" } else { "home" },
                    "Weißlaternenstraße 8.0.svg",
                    "",
                ),
                kind: FileKind::Image,
                parent: if data.live("pictures") { "pictures" } else { "home" }.into(),
                content: String::new(),
                asset_key: Some("banner-80".into()),
                favorite: true,
                deleted: false,
            });
        }
        if !data.files.iter().any(|f| f.id == "banner-82") {
            let mut poster = default_files().pop().unwrap();
            if !data.live("pictures") {
                poster.parent = "home".into()
            }
            poster.name = data.unique(&poster.parent, &poster.name, "");
            data.files.push(poster)
        }
        data.kpm.ensure_defaults();
        Ok(data)
    }
    pub fn write_to(&self, p: &std::path::Path) -> std::io::Result<()> {
        atomic(p, &serde_json::to_vec(self)?)
    }
    pub fn backup(&self) -> Result<PathBuf, String> {
        let path = Self::storage_path()
            .ok_or("Нет папки профиля")?
            .with_file_name(format!(
                "KNFS-{}.json",
                chrono::Local::now().format("%Y%m%d-%H%M%S-%f")
            ));
        self.write_to(&path).map_err(|e| e.to_string())?;
        Ok(path)
    }
    pub fn save(&self) {
        // Coalesce edits. The shell flushes on idle and on exit.
        DIRTY.store(true, std::sync::atomic::Ordering::Relaxed);
    }
}
pub static DIRTY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
pub fn atomic(p: &std::path::Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir)?
    }
    let tmp = p.with_extension(format!("{}.tmp", std::process::id()));
    let mut f = std::fs::File::create(&tmp)?;
    f.write_all(bytes)?;
    f.sync_all()?;
    drop(f);
    std::fs::rename(tmp, p)
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Revision {
    pub at: i64,
    pub text: String,
}
impl FsEntry {
    pub fn edit(&mut self, text: String, force: bool) {
        if self.content == text {
            return;
        }
        let now = chrono::Local::now().timestamp();
        if force
            || self
                .history
                .last()
                .is_none_or(|v| now.saturating_sub(v.at) >= 15)
        {
            self.history.push(Revision {
                at: now,
                text: std::mem::take(&mut self.content),
            });
            if self.history.len() > 20 {
                self.history.remove(0);
            }
        }
        self.content = text
    }
    pub fn bytes(&self) -> Result<Vec<u8>, String> {
        use base64::Engine;
        match self.asset_key.as_deref() {
            Some("legacy-frog") => Ok(include_bytes!("../assets/frog-7.9.svg").to_vec()),
            Some("frog") => Ok(crate::theme::FROG_SVG.to_vec()),
            Some("banner") if self.id == "banner-79" => {
                Ok(include_bytes!("../assets/banner-7.9.svg").to_vec())
            }
            Some("banner") if self.id == "banner-81" => Ok(include_bytes!("../assets/banner-8.1.svg").to_vec()),
            Some("banner-80") => Ok(include_bytes!("../assets/banner-8.0.svg").to_vec()),
            Some("banner") => Ok(crate::theme::BANNER_SVG.to_vec()),
            Some("binary") => base64::engine::general_purpose::STANDARD
                .decode(&self.content)
                .map_err(|e| e.to_string()),
            _ => Ok(self.content.as_bytes().to_vec()),
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Journal {
    pub first: String,
    pub pets: u64,
    pub love: u64,
    pub finds: Vec<String>,
}
impl Default for Journal {
    fn default() -> Self {
        Self {
            first: chrono::Local::now().format("%d.%m.%Y").to_string(),
            pets: 0,
            love: 79,
            finds: vec![],
        }
    }
}

pub fn lock_profile(path: &std::path::Path) -> std::io::Result<std::fs::File> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?
    }
    let file = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(path.with_extension("lock"))?;
    file.try_lock()?;
    Ok(file)
}
