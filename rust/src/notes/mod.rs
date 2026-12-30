//! Native Rust Notes 3.0 Engine for KarrentaOS 7.7.0.
//!
//! Fast, zero-regex, XSS-proof implementation of Notes 3.0 analysis,
//! Brandbook-safe Markdown rendering, checklist toggling, find, templates,
//! and multi-format export (`md`, `txt`, `html`).

use axum::{
    body::Body,
    http::{header, StatusCode},
    response::Response,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use url::Url;

pub const ENGINE_NAME: &str = "rust-notes-3.0";
pub const ENGINE_VERSION: &str = "3.0.0";

// ---------- Public data models ----------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NoteTemplate {
    pub id: &'static str,
    pub name: &'static str,
    pub title: &'static str,
    pub body: &'static str,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OutlineItem {
    pub level: usize,
    pub text: String,
    pub line: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NoteAnalysis {
    pub words: usize,
    pub chars: usize,
    pub lines: usize,
    pub reading_minutes: usize,
    pub check_total: usize,
    pub check_done: usize,
    pub tags: Vec<String>,
    pub outline: Vec<OutlineItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FindMatch {
    pub start: usize,
    pub end: usize,
    pub line: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub filename: String,
    pub mime: String,
    pub content: String,
}

// ---------- Templates ----------

pub fn templates() -> &'static [NoteTemplate] {
    static TEMPLATES: &[NoteTemplate] = &[
        NoteTemplate {
            id: "blank",
            name: "Пустая заметка",
            title: "Новая заметка",
            body: "",
        },
        NoteTemplate {
            id: "dayplan",
            name: "План дня",
            title: "План дня",
            body: "# План дня\n\n## Главные задачи\n- [ ] Определить 3 приоритета\n- [ ] Разобрать входящие сообщения\n- [ ] Запланировать перерыв\n\n## Встречи и звонки\n- 10:00 — \n- 14:30 — \n\n## Итоги\n> \n\n#план #день",
        },
        NoteTemplate {
            id: "meeting",
            name: "Встреча",
            title: "Заметки со встречи",
            body: "# Заметки со встречи\n\n**Участники:** \n**Дата:** \n\n## Повестка\n1. Статус текущих задач\n2. Открытые вопросы\n3. Следующие шаги\n\n## Решения\n- \n\n## Договорённости\n- [ ] Отправить резюме встречи\n- [ ] Обновить сроки\n\n#встреча #работа",
        },
        NoteTemplate {
            id: "project",
            name: "Проект",
            title: "Карточка проекта",
            body: "# Название проекта\n\n## Цель\nКраткое описание ожидаемого результата.\n\n## Этапы\n- [ ] Исследование и требования\n- [ ] Прототип\n- [ ] Реализация\n- [ ] Проверка и запуск\n\n## План и сроки\n| Этап | Срок | Статус |\n| --- | --- | --- |\n| Старт | — | В плане |\n| Релиз | — | Ожидает |\n\n## Ссылки и заметки\n- \n\n#проект",
        },
        NoteTemplate {
            id: "checklist",
            name: "Чек-лист",
            title: "Чек-лист",
            body: "# Чек-лист\n\n## Подготовка\n- [ ] Проверить исходные данные\n- [ ] Подготовить материалы\n\n## Выполнение\n- [ ] Шаг 1\n- [ ] Шаг 2\n- [ ] Шаг 3\n\n## Проверка\n- [ ] Убедиться, что всё готово\n\n#чеклист #задачи",
        },
    ];
    TEMPLATES
}

// ---------- Core helpers ----------

pub fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 16);
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

fn split_lines(text: &str) -> Vec<&str> {
    if text.is_empty() {
        return Vec::new();
    }
    text.split('\n')
        .map(|line| line.strip_suffix('\r').unwrap_or(line))
        .collect()
}

fn is_fence_line(line: &str) -> bool {
    line.trim_start().starts_with("```")
}

fn parse_fence_open(line: &str) -> Option<&str> {
    let trimmed = line.trim();
    let rest = trimmed.strip_prefix("```")?;
    if rest
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '+' | '-' | '_'))
    {
        Some(rest)
    } else {
        None
    }
}

fn parse_heading(line: &str) -> Option<(usize, &str)> {
    let hashes = line.bytes().take_while(|&b| b == b'#').count();
    if !(1..=3).contains(&hashes) {
        return None;
    }
    let after = &line[hashes..];
    if !after.starts_with(' ') && !after.starts_with('\t') {
        return None;
    }
    let text = after.trim();
    if text.is_empty() {
        return None;
    }
    Some((hashes, text))
}

/// Parses checklist line formats:
/// - `☐ text`, `☑ text`
/// - `- [ ] text`, `- [x] text`, `- [X] text`
/// - `* [ ] text`, `* [x] text`, `* [X] text`
fn parse_check_line(line: &str) -> Option<(bool, &str)> {
    let trimmed = line.trim_start();
    if let Some(rest) = trimmed.strip_prefix('☐') {
        return Some((false, rest.trim_start()));
    }
    if let Some(rest) = trimmed.strip_prefix('☑') {
        return Some((true, rest.trim_start()));
    }
    let after_bullet = trimmed
        .strip_prefix('-')
        .or_else(|| trimmed.strip_prefix('*'))?;
    if !after_bullet.starts_with(' ') && !after_bullet.starts_with('\t') {
        return None;
    }
    let after_space = after_bullet.trim_start();
    if let Some(rest) = after_space.strip_prefix("[ ]") {
        if rest.is_empty() || rest.starts_with(' ') || rest.starts_with('\t') {
            return Some((false, rest.trim_start()));
        }
    } else if let Some(rest) = after_space
        .strip_prefix("[x]")
        .or_else(|| after_space.strip_prefix("[X]"))
    {
        if rest.is_empty() || rest.starts_with(' ') || rest.starts_with('\t') {
            return Some((true, rest.trim_start()));
        }
    }
    None
}

fn is_rule_line(line: &str) -> bool {
    let t = line.trim();
    if t.is_empty() {
        return false;
    }
    if t.chars().all(|c| c == '─') && t.chars().count() >= 3 {
        return true;
    }
    let non_space: Vec<char> = t.chars().filter(|c| !c.is_whitespace()).collect();
    if non_space.len() < 3 {
        return false;
    }
    let first = non_space[0];
    matches!(first, '-' | '*' | '_') && non_space.iter().all(|&c| c == first)
}

fn parse_blockquote(line: &str) -> Option<&str> {
    let trimmed = line.trim_start();
    let rest = trimmed
        .strip_prefix('>')
        .or_else(|| trimmed.strip_prefix('❝'))?;
    Some(rest.strip_prefix(' ').unwrap_or(rest))
}

fn parse_unordered_item(line: &str) -> Option<&str> {
    if parse_check_line(line).is_some() {
        return None;
    }
    let trimmed = line.trim_start();
    let rest = trimmed
        .strip_prefix('-')
        .or_else(|| trimmed.strip_prefix('*'))
        .or_else(|| trimmed.strip_prefix('•'))?;
    if !rest.starts_with(' ') && !rest.starts_with('\t') {
        return None;
    }
    Some(rest.trim_start())
}

fn parse_ordered_item(line: &str) -> Option<&str> {
    let trimmed = line.trim_start();
    let digit_count = trimmed.bytes().take_while(|b| b.is_ascii_digit()).count();
    if digit_count == 0 {
        return None;
    }
    let after_digits = &trimmed[digit_count..];
    let rest = after_digits
        .strip_prefix('.')
        .or_else(|| after_digits.strip_prefix(')'))?;
    if !rest.starts_with(' ') && !rest.starts_with('\t') {
        return None;
    }
    Some(rest.trim_start())
}

fn split_table_cells(line: &str) -> Vec<&str> {
    let t = line.trim();
    let t = t.strip_prefix('|').unwrap_or(t);
    let t = t.strip_suffix('|').unwrap_or(t);
    t.split('|').map(|c| c.trim()).collect()
}

fn is_table_divider(line: &str) -> bool {
    let t = line.trim();
    if !t.contains('|') {
        return false;
    }
    let cells = split_table_cells(t);
    !cells.is_empty()
        && cells.iter().all(|c| {
            let s = c.strip_prefix(':').unwrap_or(c);
            let s = s.strip_suffix(':').unwrap_or(s);
            s.len() >= 2 && s.bytes().all(|b| b == b'-')
        })
}

fn is_tag_start(ch: char) -> bool {
    ch.is_alphanumeric() || ch == '_'
}

fn is_tag_continue(ch: char) -> bool {
    ch.is_alphanumeric() || ch == '_' || ch == '-'
}

fn strip_inline_code(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut in_code = false;
    for ch in line.chars() {
        if ch == '`' {
            in_code = !in_code;
            out.push(' ');
        } else if !in_code {
            out.push(ch);
        }
    }
    out
}

fn safe_http_url(raw: &str) -> Option<String> {
    let unescaped = raw.trim().replace("&amp;", "&");
    let parsed = Url::parse(&unescaped).ok()?;
    match parsed.scheme() {
        "http" | "https" => Some(escape_html(parsed.as_str())),
        _ => None,
    }
}

// ---------- Analysis ----------

pub fn analyze_note(_title: &str, body: &str) -> NoteAnalysis {
    let words = body.split_whitespace().count();
    let chars = body.chars().count();
    let raw_lines = split_lines(body);
    let lines = raw_lines.len();
    let reading_minutes = ((words as f64 / 200.0).round() as usize).max(1);

    let mut check_total = 0usize;
    let mut check_done = 0usize;
    let mut tags = Vec::new();
    let mut seen_tags: HashSet<String> = HashSet::new();
    let mut outline = Vec::new();
    let mut in_fence = false;

    for (idx, line) in raw_lines.iter().enumerate() {
        if is_fence_line(line) {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }

        if let Some((done, _)) = parse_check_line(line) {
            check_total += 1;
            if done {
                check_done += 1;
            }
        }

        if let Some((level, text)) = parse_heading(line) {
            outline.push(OutlineItem {
                level,
                text: text.to_string(),
                line: idx,
            });
        }

        // Extract `#tags` outside inline code spans
        let cleaned = strip_inline_code(line);
        let chars_vec: Vec<char> = cleaned.chars().collect();
        let mut i = 0;
        while i < chars_vec.len() {
            if chars_vec[i] == '#'
                && (i == 0 || chars_vec[i - 1].is_whitespace())
                && i + 1 < chars_vec.len()
                && is_tag_start(chars_vec[i + 1])
            {
                let start = i + 1;
                let mut end = start + 1;
                while end < chars_vec.len() && is_tag_continue(chars_vec[end]) {
                    end += 1;
                }
                let tag: String = chars_vec[start..end].iter().collect();
                let lower = tag.to_lowercase();
                if seen_tags.insert(lower.clone()) {
                    tags.push(lower);
                }
                i = end;
            } else {
                i += 1;
            }
        }
    }

    NoteAnalysis {
        words,
        chars,
        lines,
        reading_minutes,
        check_total,
        check_done,
        tags,
        outline,
    }
}

// ---------- Inline & Block Markdown Renderer ----------

fn replace_inline_code(input: &str, slots: &mut Vec<String>) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(open) = rest.find('`') {
        out.push_str(&rest[..open]);
        let after_open = &rest[open + 1..];
        if let Some(close) = after_open.find('`') {
            if close > 0 && !after_open[..close].contains('\n') {
                let code = &after_open[..close];
                let idx = slots.len();
                slots.push(format!("<code>{code}</code>"));
                out.push_str(&format!("\x00NMD{idx}\x00"));
                rest = &after_open[close + 1..];
                continue;
            }
        }
        out.push('`');
        rest = after_open;
    }
    out.push_str(rest);
    out
}

fn replace_safe_links(input: &str, slots: &mut Vec<String>) -> String {
    let mut out = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'[' {
            if let Some(rel_close_br) = input[i + 1..].find(']') {
                let close_br = i + 1 + rel_close_br;
                let label = &input[i + 1..close_br];
                if !label.is_empty()
                    && !label.contains('\n')
                    && close_br + 1 < bytes.len()
                    && bytes[close_br + 1] == b'('
                {
                    if let Some(rel_close_par) = input[close_br + 2..].find(')') {
                        let close_par = close_br + 2 + rel_close_par;
                        let href = &input[close_br + 2..close_par];
                        if !href.is_empty() && !href.chars().any(|c| c.is_whitespace()) {
                            if let Some(safe) = safe_http_url(href) {
                                let idx = slots.len();
                                slots.push(format!(
                                    "<a href=\"{safe}\" target=\"_blank\" rel=\"noopener noreferrer\">{label}</a>"
                                ));
                                out.push_str(&format!("\x00NMD{idx}\x00"));
                                i = close_par + 1;
                                continue;
                            }
                        }
                    }
                }
            }
        }
        let ch = input[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn replace_inline_tags(input: &str, slots: &mut Vec<String>) -> String {
    let chars_vec: Vec<char> = input.chars().collect();
    let mut out = String::with_capacity(input.len());
    let mut i = 0;
    while i < chars_vec.len() {
        if chars_vec[i] == '#'
            && (i == 0 || chars_vec[i - 1].is_whitespace())
            && i + 1 < chars_vec.len()
            && is_tag_start(chars_vec[i + 1])
        {
            let start = i + 1;
            let mut end = start + 1;
            while end < chars_vec.len() && is_tag_continue(chars_vec[end]) {
                end += 1;
            }
            let tag: String = chars_vec[start..end].iter().collect();
            let lower = tag.to_lowercase();
            let safe_lower = escape_html(&lower);
            let idx = slots.len();
            slots.push(format!(
                "<button type=\"button\" class=\"note-md-tag\" data-action=\"note-tag\" data-tag=\"{safe_lower}\" data-id=\"{safe_lower}\">#{tag}</button>"
            ));
            out.push_str(&format!("\x00NMD{idx}\x00"));
            i = end;
        } else {
            out.push(chars_vec[i]);
            i += 1;
        }
    }
    out
}

fn replace_delimited(input: &str, delim: &str, open_tag: &str, close_tag: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(pos) = rest.find(delim) {
        out.push_str(&rest[..pos]);
        let after = &rest[pos + delim.len()..];
        if let Some(end) = after.find(delim) {
            if end > 0 && !after[..end].contains('\n') {
                out.push_str(open_tag);
                out.push_str(&after[..end]);
                out.push_str(close_tag);
                rest = &after[end + delim.len()..];
                continue;
            }
        }
        out.push_str(delim);
        rest = after;
    }
    out.push_str(rest);
    out
}

fn replace_italic(input: &str) -> String {
    let chars: Vec<char> = input.chars().collect();
    let mut out = String::with_capacity(input.len());
    let mut i = 0;
    while i < chars.len() {
        let prev_star = i > 0 && chars[i - 1] == '*';
        let next_star = i + 1 < chars.len() && chars[i + 1] == '*';
        if chars[i] == '*' && !prev_star && !next_star {
            // Find matching single '*'
            let mut j = i + 1;
            let mut found = None;
            while j < chars.len() {
                if chars[j] == '\n' {
                    break;
                }
                if chars[j] == '*' {
                    let j_next_star = j + 1 < chars.len() && chars[j + 1] == '*';
                    if !j_next_star && j > i + 1 {
                        found = Some(j);
                        break;
                    }
                }
                j += 1;
            }
            if let Some(end) = found {
                out.push_str("<em>");
                for &c in &chars[i + 1..end] {
                    out.push(c);
                }
                out.push_str("</em>");
                i = end + 1;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn restore_slots(input: &str, slots: &[String]) -> String {
    let mut out = String::with_capacity(input.len() + slots.len() * 16);
    let mut rest = input;
    while let Some(pos) = rest.find("\x00NMD") {
        out.push_str(&rest[..pos]);
        let after = &rest[pos + 4..];
        if let Some(end) = after.find('\x00') {
            if let Ok(idx) = after[..end].parse::<usize>() {
                if let Some(html) = slots.get(idx) {
                    out.push_str(html);
                    rest = &after[end + 1..];
                    continue;
                }
            }
        }
        out.push_str("\x00NMD");
        rest = after;
    }
    out.push_str(rest);
    out
}

fn render_inline(raw_line: &str) -> String {
    let mut slots: Vec<String> = Vec::new();
    // Escape EVERYTHING first for strict XSS safety.
    let s = escape_html(raw_line);
    let s = replace_inline_code(&s, &mut slots);
    let s = replace_safe_links(&s, &mut slots);
    let s = replace_inline_tags(&s, &mut slots);
    let s = replace_delimited(&s, "**", "<strong>", "</strong>");
    let s = replace_delimited(&s, "~~", "<del>", "</del>");
    let s = replace_italic(&s);
    restore_slots(&s, &slots)
}

pub fn render_markdown(body: &str) -> String {
    if body.trim().is_empty() {
        return "<p class=\"note-md-empty\">Начните писать — здесь появится предпросмотр.</p>"
            .to_string();
    }

    let lines = split_lines(body);
    let mut out: Vec<String> = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        let line = lines[i];

        // Fenced code block
        if let Some(lang) = parse_fence_open(line) {
            let start_line = i;
            let mut code_lines = Vec::new();
            i += 1;
            while i < lines.len() && !is_fence_line(lines[i]) {
                code_lines.push(lines[i]);
                i += 1;
            }
            if i < lines.len() {
                i += 1;
            }
            let badge = if lang.is_empty() {
                String::new()
            } else {
                format!("<span class=\"note-md-lang\">{}</span>", escape_html(lang))
            };
            out.push(format!(
                "<div class=\"note-md-codewrap\" data-note-line=\"{start_line}\">{badge}<pre><code>{}</code></pre></div>",
                escape_html(&code_lines.join("\n"))
            ));
            continue;
        }

        // Blank line
        if line.trim().is_empty() {
            i += 1;
            continue;
        }

        // Heading H1..H3
        if let Some((lvl, text)) = parse_heading(line) {
            out.push(format!(
                "<h{lvl} data-note-line=\"{i}\">{}</h{lvl}>",
                render_inline(text)
            ));
            i += 1;
            continue;
        }

        // Horizontal rule
        if is_rule_line(line) {
            out.push(format!("<hr data-note-line=\"{i}\">"));
            i += 1;
            continue;
        }

        // Pipe table
        if line.contains('|') && i + 1 < lines.len() && is_table_divider(lines[i + 1]) {
            let start_line = i;
            let headers = split_table_cells(line);
            i += 2;
            let mut rows = Vec::new();
            while i < lines.len() && !lines[i].trim().is_empty() && lines[i].contains('|') {
                rows.push(split_table_cells(lines[i]));
                i += 1;
            }
            let head_html: String = headers
                .iter()
                .map(|c| format!("<th>{}</th>", render_inline(c)))
                .collect();
            let body_html: String = rows
                .iter()
                .map(|r| {
                    let tds: String = (0..headers.len())
                        .map(|ci| format!("<td>{}</td>", render_inline(r.get(ci).copied().unwrap_or(""))))
                        .collect();
                    format!("<tr>{tds}</tr>")
                })
                .collect();
            out.push(format!(
                "<div class=\"note-md-tablewrap\" data-note-line=\"{start_line}\"><table class=\"note-md-table\"><thead><tr>{head_html}</tr></thead><tbody>{body_html}</tbody></table></div>"
            ));
            continue;
        }

        // Blockquote
        if parse_blockquote(line).is_some() {
            let start_line = i;
            let mut q_lines = Vec::new();
            while i < lines.len() {
                if let Some(q) = parse_blockquote(lines[i]) {
                    q_lines.push(render_inline(q));
                    i += 1;
                } else {
                    break;
                }
            }
            out.push(format!(
                "<blockquote data-note-line=\"{start_line}\">{}</blockquote>",
                q_lines.join("<br>")
            ));
            continue;
        }

        // Interactive checklist
        if parse_check_line(line).is_some() {
            let mut items = Vec::new();
            while i < lines.len() {
                if let Some((done, text)) = parse_check_line(lines[i]) {
                    let done_attr = if done { " data-done=\"true\"" } else { "" };
                    let mark = if done {
                        "<svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"square\" stroke-linejoin=\"miter\" aria-hidden=\"true\"><path d=\"M3 8.5L6.5 12L13 4.5\"/></svg>"
                    } else {
                        ""
                    };
                    items.push(format!(
                        "<button type=\"button\" class=\"note-md-check\" data-action=\"note-check-line\" data-line=\"{i}\" data-id=\"{i}\" aria-pressed=\"{done}\"{done_attr} data-note-line=\"{i}\"><span class=\"note-md-box\" aria-hidden=\"true\">{mark}</span><span class=\"note-md-check-text\">{}</span></button>",
                        render_inline(text)
                    ));
                    i += 1;
                } else {
                    break;
                }
            }
            out.push(format!(
                "<div class=\"note-md-checklist\">{}</div>",
                items.join("")
            ));
            continue;
        }

        // Unordered list
        if parse_unordered_item(line).is_some() {
            let mut items = Vec::new();
            while i < lines.len() {
                if let Some(text) = parse_unordered_item(lines[i]) {
                    items.push(format!(
                        "<li data-note-line=\"{i}\">{}</li>",
                        render_inline(text)
                    ));
                    i += 1;
                } else {
                    break;
                }
            }
            out.push(format!("<ul class=\"note-md-list\">{}</ul>", items.join("")));
            continue;
        }

        // Ordered list
        if parse_ordered_item(line).is_some() {
            let mut items = Vec::new();
            while i < lines.len() {
                if let Some(text) = parse_ordered_item(lines[i]) {
                    items.push(format!(
                        "<li data-note-line=\"{i}\">{}</li>",
                        render_inline(text)
                    ));
                    i += 1;
                } else {
                    break;
                }
            }
            out.push(format!("<ol class=\"note-md-list\">{}</ol>", items.join("")));
            continue;
        }

        // Paragraph
        let start_line = i;
        let mut p_lines = Vec::new();
        while i < lines.len() {
            let cur = lines[i];
            if cur.trim().is_empty()
                || parse_fence_open(cur).is_some()
                || parse_heading(cur).is_some()
                || is_rule_line(cur)
                || parse_check_line(cur).is_some()
                || parse_blockquote(cur).is_some()
                || parse_unordered_item(cur).is_some()
                || parse_ordered_item(cur).is_some()
                || (cur.contains('|') && i + 1 < lines.len() && is_table_divider(lines[i + 1]))
            {
                break;
            }
            p_lines.push(render_inline(cur));
            i += 1;
        }
        if !p_lines.is_empty() {
            out.push(format!(
                "<p data-note-line=\"{start_line}\">{}</p>",
                p_lines.join("<br>")
            ));
        } else {
            i += 1;
        }
    }

    out.join("\n")
}

// ---------- Toggle checklist line ----------

pub fn toggle_check_line(body: &str, line_idx: usize) -> String {
    let eol = if body.contains("\r\n") { "\r\n" } else { "\n" };
    let mut lines: Vec<String> = body
        .split('\n')
        .map(|l| l.strip_suffix('\r').unwrap_or(l).to_string())
        .collect();
    if line_idx >= lines.len() {
        return body.to_string();
    }

    let line = &lines[line_idx];
    let lead_len = line.len() - line.trim_start().len();
    let lead = &line[..lead_len];
    let trimmed = &line[lead_len..];

    if let Some(rest) = trimmed.strip_prefix('☐') {
        lines[line_idx] = format!("{lead}☑{rest}");
        return lines.join(eol);
    }
    if let Some(rest) = trimmed.strip_prefix('☑') {
        lines[line_idx] = format!("{lead}☐{rest}");
        return lines.join(eol);
    }

    if let Some((bullet, after_bullet)) = trimmed
        .strip_prefix('-')
        .map(|r| ('-', r))
        .or_else(|| trimmed.strip_prefix('*').map(|r| ('*', r)))
    {
        let ws_len = after_bullet.len() - after_bullet.trim_start().len();
        if ws_len > 0 {
            let ws = &after_bullet[..ws_len];
            let after_ws = &after_bullet[ws_len..];
            if let Some(rest) = after_ws.strip_prefix("[ ]") {
                lines[line_idx] = format!("{lead}{bullet}{ws}[x]{rest}");
                return lines.join(eol);
            }
            if let Some(rest) = after_ws
                .strip_prefix("[x]")
                .or_else(|| after_ws.strip_prefix("[X]"))
            {
                lines[line_idx] = format!("{lead}{bullet}{ws}[ ]{rest}");
                return lines.join(eol);
            }
        }
    }

    body.to_string()
}

// ---------- Find ----------

pub fn find_matches(body: &str, query: &str, case_sensitive: bool) -> Vec<FindMatch> {
    if query.is_empty() || body.is_empty() {
        return Vec::new();
    }
    let hay: Vec<char> = body.chars().collect();
    let needle: Vec<char> = query.chars().collect();
    if needle.is_empty() || needle.len() > hay.len() {
        return Vec::new();
    }

    let mut matches = Vec::new();
    let mut i = 0;
    let mut line = 0usize;

    while i + needle.len() <= hay.len() {
        let matched = if case_sensitive {
            hay[i..i + needle.len()] == needle[..]
        } else {
            hay[i..i + needle.len()]
                .iter()
                .zip(needle.iter())
                .all(|(a, b)| a.to_lowercase().eq(b.to_lowercase()))
        };

        if matched {
            let end = i + needle.len();
            matches.push(FindMatch {
                start: i,
                end,
                line,
            });
            for &ch in &hay[i..end] {
                if ch == '\n' {
                    line += 1;
                }
            }
            i = end;
        } else {
            if hay[i] == '\n' {
                line += 1;
            }
            i += 1;
        }
    }

    matches
}

// ---------- Export ----------

fn safe_filename(title: &str) -> String {
    let trimmed = title.trim();
    let mut out = String::with_capacity(trimmed.len());
    for ch in trimmed.chars() {
        if matches!(ch, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || ch.is_control() {
            out.push('_');
        } else {
            out.push(ch);
        }
    }
    let cleaned = out.trim().trim_matches('.').to_string();
    if cleaned.is_empty() {
        "Заметка".to_string()
    } else {
        cleaned
    }
}

pub fn export_note(title: &str, body: &str, format: &str) -> Result<ExportResult, String> {
    let base = safe_filename(title);
    let display_title = if title.trim().is_empty() {
        "Заметка"
    } else {
        title.trim()
    };

    match format {
        "md" => {
            let content = if body.trim_start().starts_with("# ") || title.trim().is_empty() {
                body.to_string()
            } else {
                format!("# {display_title}\n\n{body}")
            };
            Ok(ExportResult {
                filename: format!("{base}.md"),
                mime: "text/markdown; charset=utf-8".to_string(),
                content,
            })
        }
        "txt" => {
            let content = if title.trim().is_empty() {
                body.to_string()
            } else {
                format!("{display_title}\n\n{body}")
            };
            Ok(ExportResult {
                filename: format!("{base}.txt"),
                mime: "text/plain; charset=utf-8".to_string(),
                content,
            })
        }
        "html" => {
            let safe_title = escape_html(display_title);
            let html_body = render_markdown(body);
            let content = format!(
                r#"<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{safe_title}</title>
<style>
  :root {{
    color-scheme: light dark;
    --bg: #fafafa;
    --surface: #ffffff;
    --ink: #0a0a0a;
    --muted: #525252;
    --border: #d4d4d4;
    --accent: #ef4444;
  }}
  @media (prefers-color-scheme: dark) {{
    :root {{
      --bg: #0a0a0a;
      --surface: #141414;
      --ink: #fafafa;
      --muted: #a3a3a3;
      --border: #262626;
      --accent: #ef4444;
    }}
  }}
  * {{ box-sizing: border-box; }}
  body {{
    font: 16px/1.65 "Inter", system-ui, -apple-system, "Segoe UI", sans-serif;
    max-width: 780px;
    margin: 40px auto;
    padding: 32px 28px;
    color: var(--ink);
    background: var(--bg);
    border: 1px solid var(--border);
  }}
  h1, h2, h3 {{ line-height: 1.2; letter-spacing: -0.02em; margin: 1.4em 0 .5em; }}
  h1 {{ font-size: 2rem; margin-top: 0; border-bottom: 2px solid var(--ink); padding-bottom: .3em; }}
  p {{ margin: .7em 0; }}
  code {{ font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: .92em; padding: 2px 6px; border: 1px solid var(--border); background: var(--surface); }}
  pre {{ overflow-x: auto; padding: 14px 16px; border: 1px solid var(--border); background: var(--surface); margin: 1em 0; }}
  pre code {{ border: 0; background: none; padding: 0; }}
  .note-md-codewrap {{ position: relative; }}
  .note-md-lang {{ position: absolute; top: 8px; right: 10px; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }}
  blockquote {{ margin: 1em 0; padding: 10px 16px; border-left: 3px solid var(--accent); background: var(--surface); }}
  hr {{ border: 0; border-top: 1px solid var(--border); margin: 1.4em 0; }}
  table {{ border-collapse: collapse; width: 100%; margin: 1em 0; }}
  th, td {{ border: 1px solid var(--border); padding: 8px 12px; text-align: left; }}
  th {{ background: var(--surface); font-weight: 600; }}
  .note-md-checklist {{ display: flex; flex-direction: column; gap: 6px; margin: .85em 0; }}
  .note-md-check {{ display: flex; align-items: flex-start; gap: 12px; width: 100%; background: var(--bg); border: 2px solid var(--border); padding: 8px 12px; font: inherit; color: var(--ink); text-align: left; }}
  .note-md-box {{ width: 20px; height: 20px; border: 2px solid var(--ink); background: var(--bg); display: inline-grid; place-items: center; flex: none; }}
  .note-md-box svg {{ width: 14px; height: 14px; display: block; }}
  .note-md-check[aria-pressed="true"] {{ background: var(--surface); box-shadow: inset 4px 0 0 0 var(--accent); }}
  .note-md-check[aria-pressed="true"] .note-md-box {{ background: var(--accent); border-color: var(--accent); color: #0A0A0A; }}
  .note-md-check[aria-pressed="true"] .note-md-check-text {{ text-decoration: line-through; text-decoration-thickness: 2px; color: var(--muted); }}
  .note-md-tag {{ border: 1px solid var(--border); background: var(--surface); color: var(--accent); padding: 1px 7px; font: inherit; font-size: .88em; }}
  a {{ color: var(--accent); text-decoration: underline; }}
</style>
</head>
<body>
<article>
<h1>{safe_title}</h1>
{html_body}
</article>
</body>
</html>"#
            );
            Ok(ExportResult {
                filename: format!("{base}.html"),
                mime: "text/html; charset=utf-8".to_string(),
                content,
            })
        }
        other => Err(format!(
            "Неподдерживаемый формат экспорта: {other}. Допустимо: md, txt, html"
        )),
    }
}

// ---------- HTTP Router ----------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NoteContentRequest {
    #[serde(default)]
    title: String,
    #[serde(default)]
    body: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ToggleCheckRequest {
    #[serde(default)]
    body: String,
    line: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FindRequest {
    #[serde(default)]
    body: String,
    #[serde(default)]
    query: String,
    #[serde(default)]
    case_sensitive: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportRequest {
    #[serde(default)]
    title: String,
    #[serde(default)]
    body: String,
    format: String,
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

pub fn router() -> Router {
    Router::new()
        .route("/system/notes/status", get(handle_status))
        .route("/system/notes/analyze", post(handle_analyze))
        .route("/system/notes/render", post(handle_render))
        .route("/system/notes/toggle-check", post(handle_toggle_check))
        .route("/system/notes/find", post(handle_find))
        .route("/system/notes/export", post(handle_export))
        .route(
            "/system/notes/templates",
            get(handle_templates).post(handle_templates),
        )
}

async fn handle_status() -> Response {
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "engine": ENGINE_NAME,
            "version": ENGINE_VERSION,
            "templates": templates(),
        }),
    )
}

async fn handle_templates() -> Response {
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "templates": templates(),
        }),
    )
}

async fn handle_analyze(Json(req): Json<NoteContentRequest>) -> Response {
    let a = analyze_note(&req.title, &req.body);
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "words": a.words,
            "chars": a.chars,
            "lines": a.lines,
            "readingMinutes": a.reading_minutes,
            "checkTotal": a.check_total,
            "checkDone": a.check_done,
            "tags": a.tags,
            "outline": a.outline,
        }),
    )
}

async fn handle_render(Json(req): Json<NoteContentRequest>) -> Response {
    let a = analyze_note(&req.title, &req.body);
    let html = render_markdown(&req.body);
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "html": html,
            "words": a.words,
            "chars": a.chars,
            "lines": a.lines,
            "readingMinutes": a.reading_minutes,
            "checkTotal": a.check_total,
            "checkDone": a.check_done,
            "tags": a.tags,
            "outline": a.outline,
        }),
    )
}

async fn handle_toggle_check(Json(req): Json<ToggleCheckRequest>) -> Response {
    let body = toggle_check_line(&req.body, req.line);
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "body": body,
        }),
    )
}

async fn handle_find(Json(req): Json<FindRequest>) -> Response {
    let matches = find_matches(&req.body, &req.query, req.case_sensitive);
    json_response(
        StatusCode::OK,
        json!({
            "ok": true,
            "matches": matches,
        }),
    )
}

async fn handle_export(Json(req): Json<ExportRequest>) -> Response {
    match export_note(&req.title, &req.body, &req.format) {
        Ok(res) => json_response(
            StatusCode::OK,
            json!({
                "ok": true,
                "filename": res.filename,
                "mime": res.mime,
                "content": res.content,
            }),
        ),
        Err(error) => json_response(
            StatusCode::BAD_REQUEST,
            json!({
                "ok": false,
                "error": error,
            }),
        ),
    }
}
