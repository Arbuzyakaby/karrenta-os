use crate::agent::config::{MAX_CHARS, MAX_MESSAGES, MAX_TOOL_CALLS};
use crate::agent::tools::valid_tool_call;
use serde_json::Value;

fn valid_message(item: &Value) -> bool {
    let Some(obj) = item.as_object() else {
        return false;
    };
    match obj.get("role").and_then(|v| v.as_str()) {
        Some("user") => obj
            .get("content")
            .and_then(|v| v.as_str())
            .map(|s| {
                let len = s.chars().count();
                len > 0 && len <= MAX_CHARS
            })
            .unwrap_or(false),
        Some("assistant") => {
            let text = match obj.get("content") {
                None | Some(Value::Null) => "",
                Some(Value::String(s)) => s.as_str(),
                _ => return false,
            };
            let text_len = text.chars().count();
            if text_len > MAX_CHARS {
                return false;
            }
            match obj.get("tool_calls") {
                None => text_len > 0,
                Some(Value::Array(arr)) => {
                    !arr.is_empty()
                        && arr.len() <= MAX_TOOL_CALLS
                        && arr.iter().all(valid_tool_call)
                }
                _ => false,
            }
        }
        Some("tool") => {
            let id_ok = obj
                .get("tool_call_id")
                .and_then(|v| v.as_str())
                .map(|s| !s.is_empty() && s.chars().count() <= 100)
                .unwrap_or(false);
            let content_ok = obj
                .get("content")
                .and_then(|v| v.as_str())
                .map(|s| s.chars().count() <= MAX_CHARS)
                .unwrap_or(false);
            id_ok && content_ok
        }
        _ => false,
    }
}

pub fn valid_messages(value: Option<&Value>) -> bool {
    let Some(arr) = value.and_then(|v| v.as_array()) else {
        return false;
    };
    if arr.is_empty() || arr.len() > MAX_MESSAGES {
        return false;
    }
    arr.iter().all(valid_message)
}
