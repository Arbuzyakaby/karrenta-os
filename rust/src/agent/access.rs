//! Rust port of `server/agent/access.mjs`: hosted multi-user Bearer authentication
//! with constant-time SHA-256 comparison and atomic Upstash Redis quota/budget reservation.

use axum::http::StatusCode;
use chrono::Utc;
use serde_json::{json, Value};
use std::{collections::BTreeMap, sync::Arc, time::Duration};
use subtle::ConstantTimeEq;

use crate::crypto::sha256;

const RESERVE_SCRIPT: &str = "\n\
local count = tonumber(redis.call('GET', KEYS[1]) or '0')\n\
local spent = tonumber(redis.call('GET', KEYS[2]) or '0')\n\
if count >= tonumber(ARGV[1]) then return 'user' end\n\
if spent + tonumber(ARGV[3]) > tonumber(ARGV[2]) then return 'budget' end\n\
redis.call('INCR', KEYS[1])\n\
redis.call('EXPIRE', KEYS[1], 172800)\n\
redis.call('INCRBY', KEYS[2], ARGV[3])\n\
redis.call('EXPIRE', KEYS[2], 2764800)\n\
return 'ok'";

pub const PUBLIC_PRICE_PROMPT: f64 = 0.3;
pub const PUBLIC_PRICE_COMPLETION: f64 = 1.0;
pub const PUBLIC_PRICE_REQUEST: f64 = 0.0;
pub const PUBLIC_PRICE_IMAGE: f64 = 0.0;

const MAX_SAFE_INT: i64 = 9_007_199_254_740_991;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccessError {
    pub status: StatusCode,
    pub message: String,
}

impl AccessError {
    fn new(status: StatusCode, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
        }
    }

    fn unavailable() -> Self {
        Self::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "Публичный агент ожидает настройки доступа и бюджета.",
        )
    }
}

#[derive(Debug, Clone)]
pub struct PublicAccessConfig {
    pub users: Vec<(String, [u8; 32])>,
    pub day_limit: i64,
    pub budget_micro_usd: i64,
    pub redis_url: Option<String>,
    pub redis_token: Option<String>,
    pub ready: bool,
}

impl PublicAccessConfig {
    pub fn from_map(env: &BTreeMap<String, String>) -> Self {
        let mut users = Vec::new();
        if let Some(raw_users) = env.get("KARRENTA_AGENT_USERS") {
            if let Ok(Value::Object(map)) = serde_json::from_str::<Value>(raw_users) {
                for (id, val) in map {
                    if id.is_empty() {
                        continue;
                    }
                    let Some(digest_hex) = val.as_str() else {
                        continue;
                    };
                    if digest_hex.len() == 64 && digest_hex.bytes().all(|b| b.is_ascii_hexdigit()) {
                        if let Ok(bytes) = hex::decode(digest_hex) {
                            if let Ok(arr) = <[u8; 32]>::try_from(bytes.as_slice()) {
                                users.push((id, arr));
                            }
                        }
                    }
                }
            }
        }

        let day_limit = parse_safe_non_neg_int(env.get("KARRENTA_AGENT_DAILY_LIMIT"), 30);
        let budget_micro_usd = env
            .get("KARRENTA_AGENT_MONTHLY_USD")
            .and_then(|s| s.trim().parse::<f64>().ok())
            .filter(|n| n.is_finite())
            .map(|n| (n * 1e6).floor())
            .or_else(|| {
                if env.contains_key("KARRENTA_AGENT_MONTHLY_USD") {
                    None
                } else {
                    Some((10.0_f64 * 1e6).floor())
                }
            })
            .filter(|n| *n >= 0.0 && *n <= MAX_SAFE_INT as f64)
            .map(|n| n as i64);

        let redis_url = env
            .get("UPSTASH_REDIS_REST_URL")
            .cloned()
            .filter(|s| !s.is_empty());
        let redis_token = env
            .get("UPSTASH_REDIS_REST_TOKEN")
            .cloned()
            .filter(|s| !s.is_empty());

        let has_https_url = redis_url
            .as_deref()
            .map(|u| u.starts_with("https://"))
            .unwrap_or(false);

        let ready = !users.is_empty()
            && has_https_url
            && redis_token.is_some()
            && day_limit.is_some()
            && budget_micro_usd.is_some();

        Self {
            users,
            day_limit: day_limit.unwrap_or(-1),
            budget_micro_usd: budget_micro_usd.unwrap_or(-1),
            redis_url,
            redis_token,
            ready,
        }
    }

    pub fn from_env() -> Self {
        let mut map = BTreeMap::new();
        for key in [
            "KARRENTA_AGENT_USERS",
            "KARRENTA_AGENT_DAILY_LIMIT",
            "KARRENTA_AGENT_MONTHLY_USD",
            "UPSTASH_REDIS_REST_URL",
            "UPSTASH_REDIS_REST_TOKEN",
        ] {
            if let Ok(val) = std::env::var(key) {
                map.insert(key.to_string(), val);
            }
        }
        Self::from_map(&map)
    }
}

fn parse_safe_non_neg_int(raw: Option<&String>, default: i64) -> Option<i64> {
    let Some(s) = raw else {
        return Some(default);
    };
    let n = s.trim().parse::<f64>().ok()?;
    if !n.is_finite() || n.fract() != 0.0 || n < 0.0 || n > MAX_SAFE_INT as f64 {
        return None;
    }
    Some(n as i64)
}

fn extract_bearer_token(header: Option<&str>) -> Option<&str> {
    let raw = header?;
    let token = raw.strip_prefix("Bearer ")?;
    if token.is_empty() || token.chars().any(char::is_whitespace) {
        return None;
    }
    Some(token)
}

pub struct PublicAccess {
    pub config: PublicAccessConfig,
    client: reqwest::Client,
}

pub struct Reservation {
    access: Arc<PublicAccess>,
    pool_key: String,
    reserved_amount: i64,
}

impl Reservation {
    /// Adjust the reserved microdollar budget with the actual cost reported by upstream.
    /// Missing/invalid/negative cost keeps the full reservation.
    pub async fn settle(self, cost: Option<f64>) {
        let Some(c) = cost else {
            return;
        };
        if !c.is_finite() || c < 0.0 {
            return;
        }
        let delta = (c * 1e6).ceil() as i64 - self.reserved_amount;
        if delta != 0 {
            let _ = self.access.redis_command(json!(["INCRBY", self.pool_key, delta])).await;
        }
    }
}

impl PublicAccess {
    pub fn new(config: PublicAccessConfig) -> Arc<Self> {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .build()
            .expect("Redis HTTP client");
        Arc::new(Self { config, client })
    }

    pub fn from_env() -> Arc<Self> {
        Self::new(PublicAccessConfig::from_env())
    }

    pub fn from_map(env: &BTreeMap<String, String>) -> Arc<Self> {
        Self::new(PublicAccessConfig::from_map(env))
    }

    pub fn ready(&self) -> bool {
        self.config.ready
    }

    pub fn identify(&self, auth_header: Option<&str>) -> Result<String, AccessError> {
        let Some(token) = extract_bearer_token(auth_header) else {
            return Err(AccessError::new(
                StatusCode::UNAUTHORIZED,
                "Введите личный код доступа к агенту.",
            ));
        };
        if !self.config.ready {
            return Err(AccessError::unavailable());
        }
        let candidate = sha256(token.as_bytes());
        let mut matched: Option<&str> = None;
        for (id, digest) in &self.config.users {
            if bool::from(candidate.ct_eq(digest)) && matched.is_none() {
                matched = Some(id.as_str());
            }
        }
        match matched {
            Some(id) => Ok(id.to_string()),
            None => Err(AccessError::new(
                StatusCode::UNAUTHORIZED,
                "Код доступа к агенту не принят.",
            )),
        }
    }

    async fn redis_command(&self, command: Value) -> Result<Value, AccessError> {
        let (Some(url), Some(token)) = (&self.config.redis_url, &self.config.redis_token)
        else {
            return Err(AccessError::unavailable());
        };
        let resp = self
            .client
            .post(url)
            .bearer_auth(token)
            .json(&command)
            .timeout(Duration::from_secs(5))
            .send()
            .await
            .map_err(|_| {
                AccessError::new(
                    StatusCode::SERVICE_UNAVAILABLE,
                    "Не удалось проверить бюджет агента. Попробуйте позже.",
                )
            })?;
        let status_ok = resp.status().is_success();
        let data: Value = resp.json().await.map_err(|_| {
            AccessError::new(
                StatusCode::SERVICE_UNAVAILABLE,
                "Не удалось проверить бюджет агента. Попробуйте позже.",
            )
        })?;
        if !status_ok || data.get("error").is_some() {
            return Err(AccessError::unavailable());
        }
        Ok(data.get("result").cloned().unwrap_or(Value::Null))
    }

    pub async fn reserve(
        self: &Arc<Self>,
        user: &str,
        model_context: u64,
        output_tokens: u64,
    ) -> Result<Reservation, AccessError> {
        let amount = (model_context as f64 * PUBLIC_PRICE_PROMPT
            + output_tokens as f64 * PUBLIC_PRICE_COMPLETION)
            .ceil() as i64;
        let day = Utc::now().format("%Y-%m-%d").to_string();
        let pool_key = format!("karrenta:budget:{}", &day[..7]);
        let user_key = format!("karrenta:user:{day}:{user}");

        let result = self
            .redis_command(json!([
                "EVAL",
                RESERVE_SCRIPT,
                2,
                user_key,
                pool_key,
                self.config.day_limit,
                self.config.budget_micro_usd,
                amount
            ]))
            .await?;

        match result.as_str() {
            Some("user") => Err(AccessError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "Достигнут суточный лимит запросов пользователя.",
            )),
            Some("budget") => Err(AccessError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "Общего месячного бюджета недостаточно для запроса.",
            )),
            Some("ok") => Ok(Reservation {
                access: Arc::clone(self),
                pool_key,
                reserved_amount: amount,
            }),
            _ => Err(AccessError::unavailable()),
        }
    }
}
