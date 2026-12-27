pub mod access;
pub mod config;
pub mod messages;
pub mod prompt;
pub mod stream;
pub mod tools;

use axum::{
    body::Body,
    extract::{Request, State},
    http::{header, HeaderMap, Method, StatusCode},
    response::Response,
    routing::any,
    Router,
};
use chrono::{DateTime, Utc};
use futures_util::StreamExt;
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::Mutex;

use access::PublicAccess;
use config::{
    fallback_models, parse_catalog_json, pick_default, AgentPrefs, ModelInfo, CATALOG_TTL_SECS,
    CATALOG_URL, DEFAULT_TIME_ZONE, ENDPOINT, MAX_BODY,
};
use messages::valid_messages;
use prompt::{build_system_prompt, context_block};
use stream::{StreamAccumulator, StreamDelta};
use tools::{all_tools, tool_names_list, valid_tool_call};

pub struct AgentState {
    pub api_key: Option<String>,
    pub default_model_env: Option<String>,
    pub endpoint: String,
    pub catalog_url: String,
    pub origins: HashSet<String>,
    pub client: reqwest::Client,
    pub public_access: Option<Arc<PublicAccess>>,
    catalog_cache: Mutex<Option<(Instant, Vec<ModelInfo>)>>,
}

impl AgentState {
    pub fn new(port: u16, api_key: Option<String>) -> Arc<Self> {
        let public_access = if std::env::var("KARRENTA_AGENT_USERS").is_ok() {
            Some(PublicAccess::from_env())
        } else {
            None
        };
        Self::with_urls_and_access(
            port,
            api_key,
            std::env::var("OPENROUTER_MODEL").ok(),
            ENDPOINT.to_string(),
            CATALOG_URL.to_string(),
            public_access,
        )
    }

    pub fn with_urls(
        port: u16,
        api_key: Option<String>,
        default_model_env: Option<String>,
        endpoint: String,
        catalog_url: String,
    ) -> Arc<Self> {
        Self::with_urls_and_access(port, api_key, default_model_env, endpoint, catalog_url, None)
    }

    pub fn with_urls_and_access(
        port: u16,
        api_key: Option<String>,
        default_model_env: Option<String>,
        endpoint: String,
        catalog_url: String,
        public_access: Option<Arc<PublicAccess>>,
    ) -> Arc<Self> {
        let mut origins = HashSet::new();
        origins.insert(format!("http://127.0.0.1:{port}"));
        origins.insert(format!("http://localhost:{port}"));
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(90))
            .build()
            .expect("HTTP client");
        Arc::new(Self {
            api_key: api_key.filter(|k| !k.trim().is_empty()),
            default_model_env,
            endpoint,
            catalog_url,
            origins,
            client,
            public_access,
            catalog_cache: Mutex::new(None),
        })
    }

    fn local_only(&self, headers: &HeaderMap) -> bool {
        let host = headers
            .get(header::HOST)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !self.origins.contains(&format!("http://{host}")) {
            return false;
        }
        if let Some(origin) = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
            if !self.origins.contains(origin) {
                return false;
            }
        }
        headers
            .get("sec-fetch-site")
            .and_then(|v| v.to_str().ok())
            != Some("cross-site")
    }

    async fn models(&self) -> Vec<ModelInfo> {
        let ttl = Duration::from_secs(CATALOG_TTL_SECS);
        {
            let guard = self.catalog_cache.lock().await;
            if let Some((at, ref list)) = *guard {
                if at.elapsed() < ttl {
                    return list.clone();
                }
            }
        }

        let fetched = self
            .client
            .get(&self.catalog_url)
            .timeout(Duration::from_secs(10))
            .send()
            .await;

        let mut guard = self.catalog_cache.lock().await;
        match fetched {
            Ok(resp) if resp.status().is_success() => {
                if let Ok(data) = resp.json::<Value>().await {
                    let parsed = parse_catalog_json(&data);
                    if !parsed.is_empty() {
                        *guard = Some((Instant::now(), parsed.clone()));
                        return parsed;
                    }
                }
            }
            _ => {}
        }

        // Каталог недоступен: используем запасной список и пробуем снова через 5 минут.
        let list = guard
            .as_ref()
            .map(|(_, l)| l.clone())
            .unwrap_or_else(fallback_models);
        let backoff_at = Instant::now()
            .checked_sub(Duration::from_secs(CATALOG_TTL_SECS - 5 * 60))
            .unwrap_or_else(Instant::now);
        *guard = Some((backoff_at, list.clone()));
        list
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

pub fn agent_router(state: Arc<AgentState>) -> Router {
    Router::new()
        .route("/agent/config", any(handle_config))
        .route("/agent/chat", any(handle_chat))
        .with_state(state)
}

async fn handle_config(
    State(state): State<Arc<AgentState>>,
    method: Method,
    headers: HeaderMap,
) -> Response {
    if !state.local_only(&headers) {
        return json_response(
            StatusCode::FORBIDDEN,
            json!({ "error": "Доступ только из KarrentaOS" }),
        );
    }
    if method != Method::GET {
        return json_response(
            StatusCode::METHOD_NOT_ALLOWED,
            json!({ "error": "Используйте GET" }),
        );
    }
    let list = state.models().await;
    let default_model = pick_default(&list, state.default_model_env.as_deref());
    let requires_auth = state.public_access.is_some();
    json_response(
        StatusCode::OK,
        json!({
            "configured": state.api_key.is_some(),
            "requiresAuth": requires_auth,
            "models": list,
            "defaultModel": default_model,
            "tools": tool_names_list()
        }),
    )
}

fn filter_calls(
    calls: Vec<Value>,
    enabled_names: &HashSet<String>,
    max_calls: usize,
) -> (Vec<Value>, usize) {
    let total = calls.len();
    let kept: Vec<Value> = calls
        .into_iter()
        .filter(|c| {
            valid_tool_call(c)
                && c.get("function")
                    .and_then(|f| f.get("name"))
                    .and_then(|n| n.as_str())
                    .map(|n| enabled_names.contains(n))
                    .unwrap_or(false)
        })
        .take(max_calls)
        .collect();
    let dropped = total.saturating_sub(kept.len());
    (kept, dropped)
}

async fn handle_chat(State(state): State<Arc<AgentState>>, req: Request) -> Response {
    if !state.local_only(req.headers()) {
        return json_response(
            StatusCode::FORBIDDEN,
            json!({ "error": "Доступ только из KarrentaOS" }),
        );
    }
    if req.method() != Method::POST {
        return json_response(
            StatusCode::METHOD_NOT_ALLOWED,
            json!({ "error": "Используйте POST" }),
        );
    }
    let Some(ref api_key) = state.api_key else {
        return json_response(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({ "error": "Задайте OPENROUTER_API_KEY (файл .env или переменные окружения Vercel) и перезапустите сервер" }),
        );
    };

    let authed_user = if let Some(ref access) = state.public_access {
        let auth_hdr = req
            .headers()
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok());
        match access.identify(auth_hdr) {
            Ok(user) => Some(user),
            Err(err) => return json_response(err.status, json!({ "error": err.message })),
        }
    } else {
        None
    };

    let ct = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !ct.starts_with("application/json") {
        return json_response(StatusCode::BAD_REQUEST, json!({ "error": "Нужен JSON" }));
    }
    let bytes = match axum::body::to_bytes(req.into_body(), MAX_BODY).await {
        Ok(b) => b,
        Err(_) => {
            return json_response(
                StatusCode::BAD_REQUEST,
                json!({ "error": "Запрос слишком большой" }),
            )
        }
    };
    let data: Value = match serde_json::from_slice(&bytes) {
        Ok(v) => v,
        Err(_) => {
            return json_response(
                StatusCode::BAD_REQUEST,
                json!({ "error": "Некорректный JSON" }),
            )
        }
    };

    if !valid_messages(data.get("messages")) {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "error": "Некорректные сообщения" }),
        );
    }

    let list = state.models().await;
    let requested_model = data.get("model").and_then(|v| v.as_str()).unwrap_or("");
    let selected_model = list
        .iter()
        .find(|m| m.id == requested_model)
        .or_else(|| {
            let def_id = pick_default(&list, state.default_model_env.as_deref());
            list.iter().find(|m| m.id == def_id)
        });
    let model = selected_model
        .map(|m| m.id.clone())
        .unwrap_or_else(|| pick_default(&list, state.default_model_env.as_deref()));
    let model_context = selected_model.map(|m| m.context).unwrap_or(0);

    let now: DateTime<Utc> = data
        .get("now")
        .and_then(|v| v.as_str())
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.with_timezone(&Utc))
        .unwrap_or_else(Utc::now);

    let time_zone = data
        .get("timeZone")
        .and_then(|v| v.as_str())
        .filter(|s| s.len() <= 64)
        .unwrap_or(DEFAULT_TIME_ZONE);

    let prefs = AgentPrefs::from_input(data.get("settings"));

    let reservation = if let (Some(ref access), Some(ref user)) = (&state.public_access, &authed_user) {
        match access.reserve(user, model_context, prefs.max_tokens).await {
            Ok(res) => Some(res),
            Err(err) => return json_response(err.status, json!({ "error": err.message })),
        }
    } else {
        None
    };
    let enabled_tools: Vec<Value> = all_tools()
        .iter()
        .filter(|t| {
            t["function"]["name"]
                .as_str()
                .map(|n| prefs.allows_tool(n))
                .unwrap_or(false)
        })
        .cloned()
        .collect();
    let enabled_names: HashSet<String> = enabled_tools
        .iter()
        .filter_map(|t| t["function"]["name"].as_str().map(|s| s.to_string()))
        .collect();

    let instructions = if prefs.instructions.is_empty() {
        "нет"
    } else {
        prefs.instructions.as_str()
    };
    let system_prompt = format!(
        "{}\n\nРежим доступа: {}. Пользовательские инструкции: {}.{}",
        build_system_prompt(now, time_zone),
        prefs.access,
        instructions,
        context_block(data.get("context"), data.get("memory"))
    );

    let mut upstream_messages = vec![json!({ "role": "system", "content": system_prompt })];
    if let Some(arr) = data.get("messages").and_then(|v| v.as_array()) {
        upstream_messages.extend(arr.iter().cloned());
    }

    let want_stream = data.get("stream").and_then(|v| v.as_bool()).unwrap_or(false);
    let mut payload = json!({
        "model": model,
        "max_tokens": prefs.max_tokens,
        "temperature": prefs.temperature,
        "messages": upstream_messages,
        "tools": enabled_tools,
        "tool_choice": "auto"
    });
    if want_stream {
        payload["stream"] = json!(true);
    }

    let upstream_res = state
        .client
        .post(&state.endpoint)
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::AUTHORIZATION, format!("Bearer {api_key}"))
        .header("X-Title", "KarrentaOS")
        .json(&payload)
        .send()
        .await;

    let upstream = match upstream_res {
        Ok(r) => r,
        Err(e) => {
            let msg = if e.is_timeout() {
                "Модель отвечает слишком долго".to_string()
            } else {
                e.to_string().chars().take(180).collect()
            };
            return json_response(StatusCode::BAD_REQUEST, json!({ "error": msg }));
        }
    };

    if !upstream.status().is_success() {
        return json_response(
            StatusCode::BAD_GATEWAY,
            json!({ "error": format!("OpenRouter ответил ошибкой {}", upstream.status().as_u16()) }),
        );
    }

    let upstream_is_sse = upstream
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.contains("event-stream"))
        .unwrap_or(false);

    if !want_stream || !upstream_is_sse {
        let result: Value = match upstream.json().await {
            Ok(v) => v,
            Err(e) => {
                return json_response(
                    StatusCode::BAD_REQUEST,
                    json!({ "error": e.to_string().chars().take(180).collect::<String>() }),
                )
            }
        };
        let message = &result["choices"][0]["message"];
        let reply = message
            .get("content")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let raw_calls = message
            .get("tool_calls")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let (kept, dropped) = filter_calls(raw_calls, &enabled_names, prefs.max_calls);
        if let Some(res) = reservation {
            let cost = result
                .get("usage")
                .and_then(|u| u.get("cost"))
                .and_then(|v| v.as_f64());
            res.settle(cost).await;
        }
        return json_response(
            StatusCode::OK,
            json!({ "reply": reply, "tool_calls": kept, "dropped": dropped }),
        );
    }

    // Потоковый NDJSON-ответ
    let max_calls = prefs.max_calls;
    let (tx, mut rx) = tokio::sync::mpsc::channel::<Result<bytes::Bytes, std::io::Error>>(32);
    tokio::spawn(async move {
        let mut acc = StreamAccumulator::new();
        let mut byte_stream = upstream.bytes_stream();
        let send_line = |tx: &tokio::sync::mpsc::Sender<Result<bytes::Bytes, std::io::Error>>,
                         val: Value| {
            let mut s = val.to_string();
            s.push('\n');
            tx.try_send(Ok(bytes::Bytes::from(s)))
        };

        let mut failed: Option<String> = None;
        let mut utf8_rem = Vec::<u8>::new();

        while let Some(chunk_res) = byte_stream.next().await {
            let chunk = match chunk_res {
                Ok(c) => c,
                Err(e) => {
                    failed = Some(if e.is_timeout() {
                        "Модель отвечает слишком долго".to_string()
                    } else {
                        e.to_string().chars().take(180).collect()
                    });
                    break;
                }
            };
            utf8_rem.extend_from_slice(&chunk);
            let valid_len = match std::str::from_utf8(&utf8_rem) {
                Ok(_) => utf8_rem.len(),
                Err(err) => err.valid_up_to(),
            };
            if valid_len == 0 {
                continue;
            }
            let text = String::from_utf8_lossy(&utf8_rem[..valid_len]).into_owned();
            utf8_rem.drain(..valid_len);

            match acc.push_chunk(&text) {
                Ok(events) => {
                    for ev in events {
                        let line = match ev {
                            StreamDelta::Text(t) => json!({ "type": "delta", "text": t }),
                            StreamDelta::Thinking => json!({ "type": "thinking" }),
                            StreamDelta::Tool(name) => json!({ "type": "tool", "name": name }),
                        };
                        let mut s = line.to_string();
                        s.push('\n');
                        if tx.send(Ok(bytes::Bytes::from(s))).await.is_err() {
                            return;
                        }
                    }
                }
                Err(err) => {
                    failed = Some(err.chars().take(180).collect());
                    break;
                }
            }
        }

        if let Some(err) = failed {
            let _ = send_line(&tx, json!({ "type": "error", "error": err }));
            return;
        }

        match acc.finish() {
            Ok((content, raw_calls, tail_events)) => {
                for ev in tail_events {
                    let line = match ev {
                        StreamDelta::Text(t) => json!({ "type": "delta", "text": t }),
                        StreamDelta::Thinking => json!({ "type": "thinking" }),
                        StreamDelta::Tool(name) => json!({ "type": "tool", "name": name }),
                    };
                    let mut s = line.to_string();
                    s.push('\n');
                    if tx.send(Ok(bytes::Bytes::from(s))).await.is_err() {
                        return;
                    }
                }
                let (kept, dropped) = filter_calls(raw_calls, &enabled_names, max_calls);
                let done = json!({
                    "type": "done",
                    "reply": content,
                    "tool_calls": kept,
                    "dropped": dropped
                });
                let mut s = done.to_string();
                s.push('\n');
                let _ = tx.send(Ok(bytes::Bytes::from(s))).await;
            }
            Err(err) => {
                let _ = send_line(
                    &tx,
                    json!({ "type": "error", "error": err.chars().take(180).collect::<String>() }),
                );
            }
        }
        if let Some(res) = reservation {
            res.settle(None).await;
        }
    });

    let out_stream = futures_util::stream::poll_fn(move |cx| rx.poll_recv(cx));
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/x-ndjson; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-content-type-options", "nosniff")
        .header("x-accel-buffering", "no")
        .body(Body::from_stream(out_stream))
        .unwrap()
}
