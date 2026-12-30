//! KarrentaOS 7.9 — Native Rust Notes 3.5 engine.

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Note {
    pub id: String,
    pub title: String,
    pub body: String,
    pub pinned: bool,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Default)]
pub struct NoteMetrics {
    pub words: usize,
    pub chars: usize,
    pub lines: usize,
    pub checks_done: usize,
    pub checks_total: usize,
    pub read_min: usize,
}

pub fn analyze_note(body: &str) -> NoteMetrics {
    let words = body.split_whitespace().count();
    let chars = body.chars().count();
    let lines = body.lines().count().max(1);
    let mut checks_done = 0usize;
    let mut checks_total = 0usize;
    for line in body.lines() {
        let t = line.trim_start();
        if t.starts_with("- [x]") || t.starts_with("- [X]") || t.starts_with("☑") {
            checks_done += 1;
            checks_total += 1;
        } else if t.starts_with("- [ ]") || t.starts_with("☐") {
            checks_total += 1;
        }
    }
    let read_min = (words / 180).max(1);
    NoteMetrics {
        words,
        chars,
        lines,
        checks_done,
        checks_total,
        read_min,
    }
}

pub fn toggle_checkbox_line(body: &str, line_idx: usize) -> String {
    let mut lines: Vec<String> = body.lines().map(|l| l.to_string()).collect();
    if let Some(line) = lines.get_mut(line_idx) {
        if let Some(pos) = line.find("- [ ]") {
            line.replace_range(pos..pos + 5, "- [x]");
        } else if let Some(pos) = line.find("- [x]") {
            line.replace_range(pos..pos + 5, "- [ ]");
        } else if let Some(pos) = line.find("- [X]") {
            line.replace_range(pos..pos + 5, "- [ ]");
        } else if line.trim_start().starts_with('☐') {
            *line = line.replacen('☐', "☑", 1);
        } else if line.trim_start().starts_with('☑') {
            *line = line.replacen('☑', "☐", 1);
        }
    }
    lines.join("\n")
}

pub fn default_notes() -> Vec<Note> {
    let now = chrono::Local::now().timestamp();
    vec![
        Note {
            id: "welcome-79".into(),
            title: "Rust my Soul — 7.9".into(),
            body: "# Добро пожаловать в KarrentaOS 7.9\n\nПолный переезд на 100% чистый Rust — ни одного байта JS, HTML, CSS или WebView2.\n\n- [x] Переехать на нативный Rust GUI\n- [x] Пригласить Лягушку-мастера\n- [ ] Записать свою первую мысль\n- [ ] Сделать глоток тёплого чая\n\nЗдесь можно просто начать писать. Остальное подождёт.".into(),
            pinned: true,
            updated_at: now,
        },
        Note {
            id: "ideas-79".into(),
            title: "Идеи на потом".into(),
            body: "Место, где идеи могут немного пожить.\n\n- Собрать свой проект на Rust\n- Настроить обои Лягушка-мастер\n- Попробовать команды rust, love и frog в Терминале".into(),
            pinned: false,
            updated_at: now - 3600,
        },
    ]
}
