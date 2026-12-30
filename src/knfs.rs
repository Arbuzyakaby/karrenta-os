//! KarrentaOS 7.9 — Native Rust KNFS 2 (Karrenta Native File System) + persistent workspace state.

use crate::notes::{default_notes, Note};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum FileKind {
    Folder,
    Text,
    Image,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FsEntry {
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
            name: "Гость".into(),
            dark: true,
            accent_idx: 0,
            wallpaper: "rust".into(),
            language: "ru".into(),
            show_desktop_frog: true,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WorkspaceData {
    pub settings: UserSettings,
    pub files: Vec<FsEntry>,
    pub notes: Vec<Note>,
    pub tasks: Vec<TaskItem>,
    pub snake_best: u32,
    pub g2048_best: u32,
}

impl Default for WorkspaceData {
    fn default() -> Self {
        Self {
            settings: UserSettings::default(),
            files: default_files(),
            notes: default_notes(),
            tasks: vec![
                TaskItem { id: "t1".into(), text: "Осмотреться в нативной KarrentaOS 7.9".into(), done: true },
                TaskItem { id: "t2".into(), text: "Погладить Лягушку-мастера".into(), done: false },
                TaskItem { id: "t3".into(), text: "Запустить команду rust в Терминале".into(), done: false },
            ],
            snake_best: 0,
            g2048_best: 0,
        }
    }
}

pub fn default_files() -> Vec<FsEntry> {
    vec![
        FsEntry { id: "docs".into(), name: "Документы".into(), kind: FileKind::Folder, parent: "home".into(), content: String::new(), asset_key: None, favorite: false, deleted: false },
        FsEntry { id: "pictures".into(), name: "Изображения".into(), kind: FileKind::Folder, parent: "home".into(), content: String::new(), asset_key: None, favorite: false, deleted: false },
        FsEntry { id: "projects".into(), name: "Проекты Rust".into(), kind: FileKind::Folder, parent: "home".into(), content: String::new(), asset_key: None, favorite: false, deleted: false },
        FsEntry {
            id: "readme".into(),
            name: "Привет, Rust my Soul.txt".into(),
            kind: FileKind::Text,
            parent: "docs".into(),
            content: "Добро пожаловать в KarrentaOS 7.9 «Rust my Soul»!\n\nЭто на 100% нативная система на Rust (eframe/egui) без единого следа веба, JS, HTML, CSS или WebView2.\n\nПопробуйте команды rust, love, frog и soul в Терминале, а также погладьте Лягушку-мастера!".into(),
            asset_key: None,
            favorite: true,
            deleted: false,
        },
        FsEntry {
            id: "manifesto".into(),
            name: "main.rs".into(),
            kind: FileKind::Text,
            parent: "projects".into(),
            content: "fn main() {\n    println!(\"KarrentaOS 7.9 — Rust my Soul (0% Web, 100% Trust)\");\n}\n".into(),
            asset_key: None,
            favorite: false,
            deleted: false,
        },
        FsEntry {
            id: "frog-art".into(),
            name: "Лягушка-мастер.svg".into(),
            kind: FileKind::Image,
            parent: "pictures".into(),
            content: String::new(),
            asset_key: Some("frog".into()),
            favorite: true,
            deleted: false,
        },
        FsEntry {
            id: "banner-79".into(),
            name: "Rust my Soul 7.9.svg".into(),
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
    pub fn storage_path() -> Option<PathBuf> {
        let base = std::env::var_os("LOCALAPPDATA")
            .or_else(|| std::env::var_os("HOME"))
            .map(PathBuf::from)?;
        Some(base.join("KarrentaOS").join("workspace-7.9.json"))
    }

    pub fn load() -> Self {
        if let Some(p) = Self::storage_path() {
            if let Ok(raw) = std::fs::read_to_string(&p) {
                if let Ok(data) = serde_json::from_str::<Self>(&raw) {
                    return data;
                }
            }
        }
        Self::default()
    }

    pub fn save(&self) {
        if let Some(p) = Self::storage_path() {
            if let Some(parent) = p.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            if let Ok(json) = serde_json::to_string_pretty(self) {
                let _ = std::fs::write(p, json);
            }
        }
    }

    pub fn list_folder(&self, parent: &str) -> Vec<&FsEntry> {
        self.files
            .iter()
            .filter(|f| !f.deleted && f.parent == parent)
            .collect()
    }

    pub fn list_trash(&self) -> Vec<&FsEntry> {
        self.files.iter().filter(|f| f.deleted).collect()
    }

    pub fn create_entry(&mut self, parent: &str, name: &str, kind: FileKind, content: &str) -> String {
        let id = format!("f_{}", chrono::Local::now().timestamp_nanos_opt().unwrap_or(0));
        self.files.push(FsEntry {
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

    pub fn restore(&mut self, id: &str) {
        if let Some(f) = self.files.iter_mut().find(|f| f.id == id) {
            f.deleted = false;
        }
    }

    pub fn empty_trash(&mut self) {
        self.files.retain(|f| !f.deleted);
    }
}
