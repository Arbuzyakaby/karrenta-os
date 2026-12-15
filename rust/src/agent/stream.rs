use serde_json::{json, Value};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone)]
pub enum StreamDelta {
    Text(String),
    Thinking,
    Tool(String),
}

#[derive(Debug, Default)]
pub struct StreamAccumulator {
    buffer: String,
    pub content: String,
    calls: Vec<Option<ToolCallBuilder>>,
}

#[derive(Debug, Clone)]
struct ToolCallBuilder {
    id: String,
    name: String,
    arguments: String,
}

impl StreamAccumulator {
    pub fn new() -> Self {
        Self::default()
    }

    /// Подать очередной фрагмент UTF-8 байтов SSE-потока и получить события.
    pub fn push_chunk(&mut self, chunk: &str) -> Result<Vec<StreamDelta>, String> {
        self.buffer.push_str(chunk);
        let mut events = Vec::new();
        while let Some(idx) = self.buffer.find('\n') {
            let line = self.buffer[..idx].trim().to_string();
            self.buffer.drain(..=idx);
            self.handle_line(&line, &mut events)?;
        }
        Ok(events)
    }

    pub fn finish(mut self) -> Result<(String, Vec<Value>, Vec<StreamDelta>), String> {
        let mut events = Vec::new();
        let rem = self.buffer.trim().to_string();
        if !rem.is_empty() {
            self.handle_line(&rem, &mut events)?;
        }
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let calls: Vec<Value> = self
            .calls
            .into_iter()
            .flatten()
            .enumerate()
            .map(|(i, c)| {
                let id = if c.id.is_empty() {
                    format!("call_{i}_{now_ms:x}")
                } else {
                    c.id
                };
                let args = if c.arguments.is_empty() {
                    "{}".to_string()
                } else {
                    c.arguments
                };
                json!({
                    "id": id,
                    "type": "function",
                    "function": {
                        "name": c.name,
                        "arguments": args
                    }
                })
            })
            .collect();
        Ok((self.content, calls, events))
    }

    fn handle_line(&mut self, line: &str, events: &mut Vec<StreamDelta>) -> Result<(), String> {
        let Some(rest) = line.strip_prefix("data:") else {
            return Ok(());
        };
        let payload = rest.trim();
        if payload.is_empty() || payload == "[DONE]" {
            return Ok(());
        }
        let Ok(chunk) = serde_json::from_str::<Value>(payload) else {
            return Ok(());
        };
        if let Some(err) = chunk.get("error") {
            let msg = err
                .get("message")
                .and_then(|v| v.as_str())
                .unwrap_or("Ошибка модели");
            return Err(msg.to_string());
        }
        let Some(delta) = chunk
            .get("choices")
            .and_then(|c| c.get(0))
            .and_then(|c| c.get("delta"))
        else {
            return Ok(());
        };
        let has_reasoning = delta
            .get("reasoning")
            .and_then(|v| v.as_str())
            .map(|s| !s.is_empty())
            .unwrap_or(false)
            || delta
                .get("reasoning_content")
                .and_then(|v| v.as_str())
                .map(|s| !s.is_empty())
                .unwrap_or(false);
        if has_reasoning {
            events.push(StreamDelta::Thinking);
        }
        if let Some(text) = delta.get("content").and_then(|v| v.as_str()) {
            if !text.is_empty() {
                self.content.push_str(text);
                events.push(StreamDelta::Text(text.to_string()));
            }
        }
        if let Some(tool_calls) = delta.get("tool_calls").and_then(|v| v.as_array()) {
            for part in tool_calls {
                let idx = part
                    .get("index")
                    .and_then(|v| v.as_u64())
                    .map(|n| n as usize)
                    .unwrap_or(self.calls.len());
                if idx >= self.calls.len() {
                    self.calls.resize(idx + 1, None);
                }
                let entry = self.calls[idx].get_or_insert_with(|| ToolCallBuilder {
                    id: String::new(),
                    name: String::new(),
                    arguments: String::new(),
                });
                if let Some(id) = part.get("id").and_then(|v| v.as_str()) {
                    if !id.is_empty() {
                        entry.id = id.to_string();
                    }
                }
                if let Some(func) = part.get("function") {
                    if let Some(name) = func.get("name").and_then(|v| v.as_str()) {
                        if !name.is_empty() && entry.name.is_empty() {
                            entry.name = name.to_string();
                            events.push(StreamDelta::Tool(entry.name.clone()));
                        }
                    }
                    if let Some(args) = func.get("arguments").and_then(|v| v.as_str()) {
                        entry.arguments.push_str(args);
                    }
                }
            }
        }
        Ok(())
    }
}
