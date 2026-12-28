//! Rust port of KNFS 2 (`web/core/knfs.js`) and terminal shell tokenizer (`web/apps/terminal/shell.js`).

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};

pub const KNFS_ROOT: &str = "/home/guest";
pub const KNFS_VERSION: u32 = 2;
pub const KNFS_QUOTA: u64 = 10 * 1024 * 1024;

pub fn checksum_of(input: &str) -> String {
    let mut hash: u32 = 0x811c9dc5;
    for b in input.as_bytes() {
        hash ^= *b as u32;
        hash = hash.wrapping_mul(0x01000193);
    }
    format!("{hash:08x}")
}

pub fn normalize_tag(raw: &str) -> String {
    let trimmed = raw.trim().trim_start_matches('#');
    let mut out = String::new();
    let mut prev_dash = false;
    for ch in trimmed.chars() {
        if ch.is_whitespace() || matches!(ch, ',' | ';' | '/' | '\\') {
            if !out.is_empty() && !prev_dash {
                out.push('-');
                prev_dash = true;
            }
        } else {
            for lc in ch.to_lowercase() {
                out.push(lc);
            }
            prev_dash = false;
        }
        if out.chars().count() >= 32 {
            break;
        }
    }
    out.trim_matches('-').to_string()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KnfsError {
    pub code: &'static str,
    pub message: String,
}

impl KnfsError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl std::fmt::Display for KnfsError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for KnfsError {}

pub fn path_ref(reference: &str) -> String {
    if !reference.starts_with('/') && !reference.starts_with('~') {
        format!("./{reference}")
    } else {
        reference.to_string()
    }
}

pub fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.trim() == name
        && name.chars().count() <= 180
        && !name
            .chars()
            .any(|c| c == '/' || c == '\\' || (c as u32) <= 0x1f)
        && name != "."
        && name != ".."
}

/// Exact port of `tokenize(source)` from `web/apps/terminal/shell.js`.
pub fn tokenize(source: &str) -> Result<Vec<String>, String> {
    let chars: Vec<char> = source.chars().collect();
    let mut result = Vec::new();
    let mut value = String::new();
    let mut quote: Option<char> = None;
    let mut started = false;
    let mut i = 0;

    while i < chars.len() {
        let c = chars[i];
        if c == '\\'
            && quote != Some('\'')
            && i + 1 < chars.len()
            && (chars[i + 1].is_whitespace() || matches!(chars[i + 1], '"' | '\'' | '\\'))
        {
            i += 1;
            value.push(chars[i]);
            started = true;
            i += 1;
            continue;
        }
        if let Some(q) = quote {
            if c == q {
                quote = None;
            } else {
                value.push(c);
            }
            started = true;
            i += 1;
            continue;
        }
        if c == '"' || c == '\'' {
            quote = Some(c);
            started = true;
            i += 1;
            continue;
        }
        if c.is_whitespace() {
            if started {
                result.push(std::mem::take(&mut value));
                started = false;
            }
            i += 1;
            continue;
        }
        if c == '>' {
            if started {
                result.push(std::mem::take(&mut value));
                started = false;
            }
            if i + 1 < chars.len() && chars[i + 1] == '>' {
                result.push(">>".to_string());
                i += 2;
            } else {
                result.push(">".to_string());
                i += 1;
            }
            continue;
        }
        value.push(c);
        started = true;
        i += 1;
    }

    if quote.is_some() {
        return Err("Закройте кавычки".to_string());
    }
    if started {
        result.push(value);
    }
    Ok(result)
}

fn fold_search(s: &str) -> String {
    s.to_lowercase().replace('ё', "е")
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct KnfsNode {
    pub id: String,
    pub name: String,
    pub parent: Option<String>,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub src: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub art: Option<String>,
    #[serde(default)]
    pub deleted: bool,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default, skip_serializing_if = "Option::is_none", rename = "trashGroup")]
    pub trash_group: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none", rename = "deletedAt")]
    pub deleted_at: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub readonly: bool,
    #[serde(default, skip_serializing_if = "Option::is_none", rename = "colorTag")]
    pub color_tag: Option<u8>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub version: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub checksum: Option<String>,
}

fn is_false(v: &bool) -> bool {
    !*v
}

impl KnfsNode {
    pub fn home() -> Self {
        Self {
            id: "home".to_string(),
            name: "guest".to_string(),
            parent: None,
            kind: "folder".to_string(),
            content: None,
            src: None,
            art: None,
            deleted: false,
            favorite: false,
            trash_group: None,
            deleted_at: None,
            created: None,
            updated: None,
            target: None,
            readonly: false,
            color_tag: None,
            tags: Vec::new(),
            description: None,
            version: None,
            checksum: None,
        }
    }

    pub fn byte_size(&self) -> u64 {
        if self.kind == "folder" || self.kind == "link" {
            return 0;
        }
        if let Some(ref c) = self.content {
            return c.len() as u64;
        }
        if let Some(ref s) = self.src {
            return ((s.len() as f64) * 0.75).round() as u64;
        }
        0
    }
}

pub struct Knfs {
    pub files: Vec<KnfsNode>,
    pub desktop_folder: Option<String>,
    next_id: u64,
}

impl Knfs {
    pub fn new(files: Vec<KnfsNode>, desktop_folder: Option<String>) -> Self {
        Self {
            files,
            desktop_folder,
            next_id: 1,
        }
    }

    pub fn from_state_value(state: &Value) -> Result<Self, KnfsError> {
        let arr = state
            .get("files")
            .and_then(|v| v.as_array())
            .ok_or_else(|| KnfsError::new("EINVAL", "Отсутствует список files"))?;
        let mut files = Vec::with_capacity(arr.len());
        for v in arr {
            let node: KnfsNode = serde_json::from_value(v.clone())
                .map_err(|_| KnfsError::new("EINVAL", "Некорректная запись файла"))?;
            files.push(node);
        }
        let desktop_folder = state
            .get("desktopFolder")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        Ok(Self::new(files, desktop_folder))
    }

    fn gen_id(&mut self) -> String {
        let id = format!("knfs-{}", self.next_id);
        self.next_id += 1;
        id
    }

    fn now_ms() -> u64 {
        chrono::Utc::now().timestamp_millis().max(0) as u64
    }

    fn find_by_id(&self, id: &str) -> Option<&KnfsNode> {
        self.files.iter().find(|f| f.id == id)
    }

    fn find_idx_by_id(&self, id: &str) -> Option<usize> {
        self.files.iter().position(|f| f.id == id)
    }

    pub fn get(&self, reference: &str, cwd: &str, allow_deleted: bool) -> Result<KnfsNode, KnfsError> {
        if reference == "home" {
            return Ok(KnfsNode::home());
        }
        if let Some(direct) = self.find_by_id(reference) {
            if !allow_deleted && direct.deleted {
                return Err(KnfsError::new("ENOENT", "Объект находится в корзине"));
            }
            return Ok(direct.clone());
        }
        if reference.is_empty() {
            return Err(KnfsError::new("ENOENT", "Укажите путь"));
        }

        let expanded = if reference == "~" {
            KNFS_ROOT.to_string()
        } else if let Some(rest) = reference.strip_prefix("~/") {
            format!("{KNFS_ROOT}/{rest}")
        } else {
            reference.to_string()
        };

        let (mut current, rel) = if expanded == "/" || expanded == "/home" || expanded == KNFS_ROOT {
            return Ok(KnfsNode::home());
        } else if expanded.starts_with('/') {
            let prefix = format!("{KNFS_ROOT}/");
            let Some(rest) = expanded.strip_prefix(&prefix) else {
                return Err(KnfsError::new(
                    "EACCES",
                    "Путь должен находиться в /home/guest",
                ));
            };
            ("home".to_string(), rest)
        } else {
            (cwd.to_string(), expanded.as_str())
        };

        for part in rel.split('/').filter(|s| !s.is_empty()) {
            if part == "." {
                continue;
            }
            if part == ".." {
                if current != "home" {
                    let node = self.get(&current, "home", allow_deleted)?;
                    current = node.parent.unwrap_or_else(|| "home".to_string());
                }
                continue;
            }
            let parent = self.get(&current, "home", allow_deleted)?;
            if parent.kind != "folder" {
                return Err(KnfsError::new("ENOTDIR", "Это не папка"));
            }
            let part_lower = part.to_lowercase();
            let found = self.files.iter().find(|f| {
                f.parent.as_deref() == Some(current.as_str())
                    && (allow_deleted || !f.deleted)
                    && f.name.to_lowercase() == part_lower
            });
            let Some(next) = found else {
                return Err(KnfsError::new("ENOENT", format!("Не найдено: {part}")));
            };
            current = next.id.clone();
        }

        self.get(&current, "home", allow_deleted)
    }

    pub fn path(&self, reference: &str) -> Result<String, KnfsError> {
        let mut parts = Vec::new();
        let mut seen = HashSet::new();
        let mut node = self.get(reference, "home", true)?;
        while node.id != "home" {
            if !seen.insert(node.id.clone()) {
                return Err(KnfsError::new("EINVAL", "Цикл в пути"));
            }
            parts.push(node.name.clone());
            let parent_id = node
                .parent
                .clone()
                .ok_or_else(|| KnfsError::new("EINVAL", "Отсутствует родительская папка"))?;
            node = self.get(&parent_id, "home", true)?;
        }
        parts.reverse();
        if parts.is_empty() {
            Ok(KNFS_ROOT.to_string())
        } else {
            Ok(format!("{KNFS_ROOT}/{}", parts.join("/")))
        }
    }

    fn parent_for(&self, reference: &str, cwd: &str) -> Result<(String, String), KnfsError> {
        let (parent_ref, name) = match reference.rfind('/') {
            Some(idx) => {
                let p = if idx == 0 { "/" } else { &reference[..idx] };
                (p, &reference[idx + 1..])
            }
            None => (cwd, reference),
        };
        if !valid_name(name) {
            return Err(KnfsError::new("EINVAL", "Недопустимое имя файла"));
        }
        let parent = self.get(parent_ref, cwd, false)?;
        if parent.kind != "folder" {
            return Err(KnfsError::new("ENOTDIR", "Это не папка"));
        }
        Ok((parent.id, name.to_string()))
    }

    fn ensure_available(
        &self,
        parent: &str,
        name: &str,
        except_id: Option<&str>,
    ) -> Result<(), KnfsError> {
        let name_lower = name.to_lowercase();
        let exists = self.files.iter().any(|f| {
            !f.deleted
                && Some(f.id.as_str()) != except_id
                && f.parent.as_deref() == Some(parent)
                && f.name.to_lowercase() == name_lower
        });
        if exists {
            return Err(KnfsError::new("EEXIST", "Такое имя уже есть в папке"));
        }
        Ok(())
    }

    pub fn unique_name(&self, parent: &str, name: &str) -> String {
        let (base, ext) = match name.rfind('.') {
            Some(at) if at > 0 => (&name[..at], &name[at..]),
            _ => (name, ""),
        };
        let mut out = name.to_string();
        let mut n = 1u32;
        loop {
            let lower = out.to_lowercase();
            let taken = self.files.iter().any(|f| {
                !f.deleted
                    && f.parent.as_deref() == Some(parent)
                    && f.name.to_lowercase() == lower
            });
            if !taken {
                return out;
            }
            out = format!("{base} ({n}){ext}");
            n += 1;
        }
    }

    pub fn inside(&self, folder_id: &str, target_id: &str) -> Result<bool, KnfsError> {
        let mut cur = Some(target_id.to_string());
        let mut seen = HashSet::new();
        while let Some(id) = cur {
            if id == "home" || !seen.insert(id.clone()) {
                break;
            }
            if id == folder_id {
                return Ok(true);
            }
            cur = self.get(&id, "home", true)?.parent;
        }
        Ok(false)
    }

    pub fn subtree(&self, root_id: &str) -> Result<Vec<KnfsNode>, KnfsError> {
        let mut result = Vec::new();
        let mut queue = VecDeque::new();
        let mut seen = HashSet::new();
        queue.push_back(root_id.to_string());
        while let Some(next_id) = queue.pop_front() {
            if !seen.insert(next_id.clone()) {
                continue;
            }
            let node = self.get(&next_id, "home", true)?;
            let children: Vec<String> = self
                .files
                .iter()
                .filter(|f| f.parent.as_deref() == Some(next_id.as_str()))
                .map(|f| f.id.clone())
                .collect();
            result.push(node);
            for child in children {
                queue.push_back(child);
            }
        }
        Ok(result)
    }

    pub fn create(
        &mut self,
        reference: &str,
        kind: &str,
        content: Option<String>,
        cwd: &str,
    ) -> Result<KnfsNode, KnfsError> {
        if !matches!(kind, "folder" | "text" | "image" | "art" | "link") {
            return Err(KnfsError::new("EINVAL", "Неизвестный тип"));
        }
        let (parent, name) = self.parent_for(reference, cwd)?;
        self.ensure_available(&parent, &name, None)?;
        let now = Self::now_ms();
        let text_body = if kind == "text" {
            Some(content.unwrap_or_default())
        } else {
            content
        };
        let checksum = text_body.as_deref().map(checksum_of);
        let node = KnfsNode {
            id: self.gen_id(),
            name,
            parent: Some(parent),
            kind: kind.to_string(),
            content: text_body,
            src: None,
            art: None,
            deleted: false,
            favorite: false,
            trash_group: None,
            deleted_at: None,
            created: Some(now),
            updated: Some(now),
            target: None,
            readonly: false,
            color_tag: None,
            tags: Vec::new(),
            description: None,
            version: if kind == "text" { Some(1) } else { None },
            checksum,
        };
        self.files.push(node.clone());
        Ok(node)
    }

    pub fn resolve(&self, reference: &str, cwd: &str) -> Result<KnfsNode, KnfsError> {
        let mut cur = self.get(reference, cwd, false)?;
        let mut seen = HashSet::new();
        while cur.kind == "link" {
            if !seen.insert(cur.id.clone()) {
                return Err(KnfsError::new("ELOOP", "Циклическая ссылка KNFS"));
            }
            let target_id = cur
                .target
                .as_deref()
                .ok_or_else(|| KnfsError::new("ENOENT", "Битая ссылка: цель не указана"))?;
            cur = self.get(target_id, "home", false)?;
        }
        Ok(cur)
    }

    pub fn mkdirp(&mut self, reference: &str, cwd: &str) -> Result<KnfsNode, KnfsError> {
        if reference.trim().is_empty() {
            return Err(KnfsError::new("EINVAL", "Укажите путь папки"));
        }
        let expanded = if reference == "~" {
            KNFS_ROOT.to_string()
        } else if let Some(rest) = reference.strip_prefix("~/") {
            format!("{KNFS_ROOT}/{rest}")
        } else {
            reference.to_string()
        };
        let (mut current, rel) = if expanded == "/" || expanded == "/home" || expanded == KNFS_ROOT {
            return Ok(KnfsNode::home());
        } else if expanded.starts_with('/') {
            let prefix = format!("{KNFS_ROOT}/");
            let Some(rest) = expanded.strip_prefix(&prefix) else {
                return Err(KnfsError::new("EACCES", "Путь должен находиться в /home/guest"));
            };
            ("home".to_string(), rest)
        } else {
            (cwd.to_string(), expanded.as_str())
        };
        for part in rel.split('/').filter(|s| !s.is_empty()) {
            if part == "." {
                continue;
            }
            if part == ".." {
                if current != "home" {
                    let node = self.get(&current, "home", false)?;
                    current = node.parent.unwrap_or_else(|| "home".to_string());
                }
                continue;
            }
            if !valid_name(part) {
                return Err(KnfsError::new("EINVAL", format!("Недопустимое имя папки: {part}")));
            }
            let part_lower = part.to_lowercase();
            if let Some(existing) = self.files.iter().find(|f| {
                !f.deleted
                    && f.parent.as_deref() == Some(current.as_str())
                    && f.name.to_lowercase() == part_lower
            }) {
                let resolved = self.resolve(&existing.id, "home")?;
                if resolved.kind != "folder" {
                    return Err(KnfsError::new("ENOTDIR", format!("Это не папка: {part}")));
                }
                current = resolved.id;
            } else {
                let now = Self::now_ms();
                let id = self.gen_id();
                self.files.push(KnfsNode {
                    id: id.clone(),
                    name: part.to_string(),
                    parent: Some(current.clone()),
                    kind: "folder".to_string(),
                    content: None,
                    src: None,
                    art: None,
                    deleted: false,
                    favorite: false,
                    trash_group: None,
                    deleted_at: None,
                    created: Some(now),
                    updated: Some(now),
                    target: None,
                    readonly: false,
                    color_tag: None,
                    tags: Vec::new(),
                    description: None,
                    version: None,
                    checksum: None,
                });
                current = id;
            }
        }
        self.get(&current, "home", false)
    }

    pub fn symlink(
        &mut self,
        target_ref: &str,
        link_ref: &str,
        cwd: &str,
    ) -> Result<KnfsNode, KnfsError> {
        let target = self.get(target_ref, cwd, false)?;
        if target.id == "home" {
            return Err(KnfsError::new("EINVAL", "Нельзя создать ссылку на корень"));
        }
        let (parent, name) = self.parent_for(link_ref, cwd)?;
        self.ensure_available(&parent, &name, None)?;
        let now = Self::now_ms();
        let node = KnfsNode {
            id: self.gen_id(),
            name,
            parent: Some(parent),
            kind: "link".to_string(),
            content: None,
            src: None,
            art: None,
            deleted: false,
            favorite: false,
            trash_group: None,
            deleted_at: None,
            created: Some(now),
            updated: Some(now),
            checksum: Some(checksum_of(&target.id)),
            target: Some(target.id),
            readonly: false,
            color_tag: None,
            tags: Vec::new(),
            description: None,
            version: None,
        };
        self.files.push(node.clone());
        Ok(node)
    }

    pub fn quota(&self) -> Value {
        let mut used = 0u64;
        let mut trash_bytes = 0u64;
        let mut file_count = 0usize;
        let mut folder_count = 0usize;
        let mut link_count = 0usize;
        let mut trash_count = 0usize;
        for f in &self.files {
            let sz = f.byte_size();
            if f.deleted {
                trash_count += 1;
                trash_bytes += sz;
                continue;
            }
            used += sz;
            match f.kind.as_str() {
                "folder" => folder_count += 1,
                "link" => link_count += 1,
                _ => file_count += 1,
            }
        }
        let free = KNFS_QUOTA.saturating_sub(used);
        json!({
            "version": KNFS_VERSION,
            "used": used,
            "limit": KNFS_QUOTA,
            "free": free,
            "fileCount": file_count,
            "folderCount": folder_count,
            "linkCount": link_count,
            "trashBytes": trash_bytes,
            "trashCount": trash_count,
        })
    }

    pub fn move_item(
        &mut self,
        reference: &str,
        destination: &str,
        cwd: &str,
    ) -> Result<KnfsNode, KnfsError> {
        let f = self.get(reference, cwd, false)?;
        if Some(f.id.as_str()) == self.desktop_folder.as_deref() {
            return Err(KnfsError::new("EACCES", "Это папка рабочего стола"));
        }
        if f.id == "home" {
            return Err(KnfsError::new("EACCES", "Корень нельзя переместить"));
        }
        if f.readonly {
            return Err(KnfsError::new("EACCES", "Объект защищён от изменений (только чтение)"));
        }
        let target = match self.get(destination, cwd, false) {
            Ok(t) => Some(t),
            Err(e) if e.code == "ENOENT" => None,
            Err(e) => return Err(e),
        };
        let (dest_parent, dest_name) = match target {
            Some(ref t) if t.kind == "folder" => (t.id.clone(), f.name.clone()),
            Some(ref t) if t.id != f.id => {
                return Err(KnfsError::new("EEXIST", "Такое имя уже есть"));
            }
            _ => self.parent_for(destination, cwd)?,
        };
        if self.inside(&f.id, &dest_parent)? {
            return Err(KnfsError::new("EINVAL", "Нельзя переместить папку в себя"));
        }
        self.ensure_available(&dest_parent, &dest_name, Some(&f.id))?;
        let idx = self
            .find_idx_by_id(&f.id)
            .ok_or_else(|| KnfsError::new("ENOENT", "Файл не найден"))?;
        self.files[idx].parent = Some(dest_parent);
        self.files[idx].name = dest_name;
        self.files[idx].updated = Some(Self::now_ms());
        Ok(self.files[idx].clone())
    }

    pub fn copy_item(
        &mut self,
        reference: &str,
        destination: &str,
        cwd: &str,
    ) -> Result<KnfsNode, KnfsError> {
        let f = self.get(reference, cwd, false)?;
        let target = match self.get(destination, cwd, false) {
            Ok(t) => Some(t),
            Err(e) if e.code == "ENOENT" => None,
            Err(e) => return Err(e),
        };
        let (dest_parent, dest_name) = match target {
            Some(ref t) if t.kind == "folder" => (t.id.clone(), f.name.clone()),
            _ => self.parent_for(destination, cwd)?,
        };
        self.ensure_available(&dest_parent, &dest_name, None)?;
        if self.inside(&f.id, &dest_parent)? {
            return Err(KnfsError::new("EINVAL", "Нельзя скопировать папку в себя"));
        }
        let tree: Vec<KnfsNode> = self
            .subtree(&f.id)?
            .into_iter()
            .filter(|n| !n.deleted)
            .collect();
        let mut mapping: HashMap<String, String> = HashMap::new();
        let mut first: Option<KnfsNode> = None;
        let now = Self::now_ms();
        for item in tree {
            let new_id = self.gen_id();
            mapping.insert(item.id.clone(), new_id.clone());
            let new_parent = if item.id == f.id {
                dest_parent.clone()
            } else {
                item.parent
                    .as_ref()
                    .and_then(|p| mapping.get(p).cloned())
                    .unwrap_or_else(|| dest_parent.clone())
            };
            let new_name = if item.id == f.id {
                dest_name.clone()
            } else {
                item.name.clone()
            };
            let clone = KnfsNode {
                id: new_id,
                parent: Some(new_parent),
                name: new_name,
                created: Some(now),
                updated: Some(now),
                ..item
            };
            if first.is_none() {
                first = Some(clone.clone());
            }
            self.files.push(clone);
        }
        first.ok_or_else(|| KnfsError::new("EINVAL", "Пустое копирование"))
    }

    pub fn trash(&mut self, reference: &str, cwd: &str) -> Result<KnfsNode, KnfsError> {
        let f = self.get(reference, cwd, false)?;
        if Some(f.id.as_str()) == self.desktop_folder.as_deref() {
            return Err(KnfsError::new("EACCES", "Это папка рабочего стола"));
        }
        if f.id == "home" {
            return Err(KnfsError::new("EACCES", "Корень нельзя удалить"));
        }
        if f.readonly {
            return Err(KnfsError::new("EACCES", "Объект защищён от изменений (только чтение)"));
        }
        let group = self.gen_id();
        let now = Self::now_ms();
        let ids: HashSet<String> = self.subtree(&f.id)?.into_iter().map(|n| n.id).collect();
        for node in &mut self.files {
            if ids.contains(&node.id) && !node.deleted {
                node.deleted = true;
                node.trash_group = Some(group.clone());
                node.deleted_at = Some(now);
            }
        }
        self.get(&f.id, "home", true)
    }

    pub fn restore(&mut self, reference: &str) -> Result<KnfsNode, KnfsError> {
        let f = self.get(reference, "home", true)?;
        if !f.deleted {
            return Ok(f);
        }
        let group = f.trash_group.clone();
        let parent_alive = f.parent.as_deref().map(|pid| {
            pid == "home"
                || self
                    .files
                    .iter()
                    .any(|x| x.id == pid && !x.deleted && x.kind == "folder")
        });
        let target_parent = if parent_alive == Some(true) {
            f.parent.clone().unwrap_or_else(|| "home".to_string())
        } else {
            "home".to_string()
        };
        let target_name = self.unique_name(&target_parent, &f.name);
        let ids: HashSet<String> = self.subtree(&f.id)?.into_iter().map(|n| n.id).collect();

        for node in &mut self.files {
            if node.id == f.id {
                node.parent = Some(target_parent.clone());
                node.name = target_name.clone();
                node.deleted = false;
                node.trash_group = None;
                node.deleted_at = None;
            } else if ids.contains(&node.id)
                && (group.is_none() || node.trash_group.as_deref() == group.as_deref())
            {
                node.deleted = false;
                node.trash_group = None;
                node.deleted_at = None;
            }
        }
        self.get(&f.id, "home", true)
    }

    pub fn list(&self, reference: &str, cwd: &str) -> Result<Vec<KnfsNode>, KnfsError> {
        let f = self.get(reference, cwd, false)?;
        if f.kind != "folder" {
            return Err(KnfsError::new("ENOTDIR", "Это не папка"));
        }
        Ok(self
            .files
            .iter()
            .filter(|x| !x.deleted && x.parent.as_deref() == Some(f.id.as_str()))
            .cloned()
            .collect())
    }

    /// Search active nodes by name and text content with case-insensitive `ё` -> `е` folding.
    pub fn search(&self, query: &str) -> Vec<KnfsNode> {
        let q = fold_search(query);
        self.files
            .iter()
            .filter(|f| {
                if f.deleted {
                    return false;
                }
                let tags_str = f
                    .tags
                    .iter()
                    .map(|t| format!("#{t}"))
                    .collect::<Vec<_>>()
                    .join(" ");
                let hay = fold_search(&format!(
                    "{}\n{}\n{}",
                    f.name,
                    f.content.as_deref().unwrap_or(""),
                    tags_str
                ));
                hay.contains(&q)
            })
            .cloned()
            .collect()
    }

    pub fn to_json(&self) -> Value {
        json!(self.files)
    }
}
