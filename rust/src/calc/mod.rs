//! Full Rust port of Calculator 2.0 (`web/apps/calculator.js`):
//! - Basic & scientific expression evaluator with implicit multiplication, trig/arc (deg/rad),
//!   factorial (0..=170), roots, percent, `ans`, `π`, `e`, and float tidying.
//! - 64-bit programmer integer evaluator (`hex`, `dec`, `oct`, `bin`, bitwise & arithmetic).
//! - 8-category unit converter (`length`, `mass`, `temp`, `area`, `volume`, `speed`, `time`, `data`).
//! - Digit grouping & HTTP endpoint `POST /system/calc`.

use axum::{
    body::Body,
    http::{header, StatusCode},
    response::Response,
    routing::post,
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};

// ---------- Expression evaluator ----------

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Num(f64),
    Ident(String),
    Op(char),
}

fn tokenize_calc(source: &str) -> Result<Vec<Token>, String> {
    let normalized = source
        .replace('×', "*")
        .replace('÷', "/")
        .replace('−', "-")
        .replace(',', ".");
    let chars: Vec<char> = normalized.chars().filter(|c| !c.is_whitespace()).collect();
    let mut tokens = Vec::new();
    let mut i = 0;

    while i < chars.len() {
        let c = chars[i];
        if c.is_ascii_digit() || c == '.' {
            let start = i;
            let mut has_dot = false;
            while i < chars.len() && (chars[i].is_ascii_digit() || (chars[i] == '.' && !has_dot)) {
                if chars[i] == '.' {
                    has_dot = true;
                }
                i += 1;
            }
            if i == start + 1 && chars[start] == '.' {
                return Err("Выражение".to_string());
            }
            // Scientific notation exponent: e[+-]?digits
            if i < chars.len() && chars[i] == 'e' {
                let exp_pos = i;
                let mut j = i + 1;
                if j < chars.len() && matches!(chars[j], '+' | '-') {
                    j += 1;
                }
                let digits_start = j;
                while j < chars.len() && chars[j].is_ascii_digit() {
                    j += 1;
                }
                if j > digits_start {
                    i = j;
                } else {
                    i = exp_pos;
                }
            }
            let raw: String = chars[start..i].iter().collect();
            let val = raw.parse::<f64>().map_err(|_| "Выражение".to_string())?;
            tokens.push(Token::Num(val));
            continue;
        }

        if matches!(c, '(' | ')' | '+' | '-' | '*' | '/' | '%' | '^' | '²' | '!') {
            tokens.push(Token::Op(c));
            i += 1;
            continue;
        }

        if c == '√' || c == '∛' || c == 'π' {
            tokens.push(Token::Ident(c.to_string()));
            i += 1;
            continue;
        }

        let rest: String = chars[i..].iter().collect();
        let known = [
            "asin", "acos", "atan", "sqrt", "cbrt", "sin", "cos", "tan", "abs", "exp", "log",
            "ans", "ln", "e",
        ];
        if let Some(kw) = known.iter().find(|kw| rest.starts_with(*kw)) {
            tokens.push(Token::Ident((*kw).to_string()));
            i += kw.chars().count();
            continue;
        }

        return Err("Выражение".to_string());
    }

    Ok(tokens)
}

fn is_func(name: &str) -> bool {
    matches!(
        name,
        "sin"
            | "cos"
            | "tan"
            | "asin"
            | "acos"
            | "atan"
            | "ln"
            | "log"
            | "sqrt"
            | "√"
            | "cbrt"
            | "∛"
            | "abs"
            | "exp"
    )
}

fn is_trig(name: &str) -> bool {
    matches!(name, "sin" | "cos" | "tan")
}

fn is_arc(name: &str) -> bool {
    matches!(name, "asin" | "acos" | "atan")
}

fn apply_func(name: &str, arg: f64) -> f64 {
    match name {
        "sin" => arg.sin(),
        "cos" => arg.cos(),
        "tan" => arg.tan(),
        "asin" => arg.asin(),
        "acos" => arg.acos(),
        "atan" => arg.atan(),
        "ln" => arg.ln(),
        "log" => arg.log10(),
        "sqrt" | "√" => arg.sqrt(),
        "cbrt" | "∛" => arg.cbrt(),
        "abs" => arg.abs(),
        "exp" => arg.exp(),
        _ => f64::NAN,
    }
}

fn factorial(n: f64) -> Result<f64, String> {
    if !n.is_finite() || n.fract() != 0.0 || n < 0.0 || n > 170.0 {
        return Err("Факториал".to_string());
    }
    let k = n as u32;
    let mut r = 1.0_f64;
    for i in 2..=k {
        r *= i as f64;
    }
    Ok(r)
}

/// Format float to 12 significant digits, stripping `-0` and tiny floating noise.
pub fn tidy(n: f64) -> Result<String, String> {
    if !n.is_finite() {
        return Err("Ошибка".to_string());
    }
    if n == 0.0 || n.abs() < 1e-15 {
        return Ok("0".to_string());
    }
    let formatted = format!("{n:.11e}");
    let rounded: f64 = formatted.parse().unwrap_or(n);
    if rounded == 0.0 || rounded.abs() < 1e-15 {
        return Ok("0".to_string());
    }
    Ok(format_js_number(rounded))
}

fn format_precision(n: f64, sig: usize) -> f64 {
    if !n.is_finite() || n == 0.0 {
        return n;
    }
    let formatted = format!("{n:.*e}", sig - 1);
    formatted.parse().unwrap_or(n)
}

fn format_js_number(n: f64) -> String {
    if n == 0.0 {
        return "0".to_string();
    }
    // Match JS Number.prototype.toString() behavior for reasonable precision values.
    let abs = n.abs();
    if abs >= 1e-6 && abs < 1e21 {
        let s = format!("{n}");
        if !s.contains('e') && !s.contains('E') {
            return s;
        }
    }
    let s = format!("{n:.11e}");
    if let Some((mant, exp)) = s.split_once('e') {
        let mant = mant.trim_end_matches('0').trim_end_matches('.');
        let exp_val: i32 = exp.parse().unwrap_or(0);
        let sign = if exp_val >= 0 { "+" } else { "" };
        format!("{mant}e{sign}{exp_val}")
    } else {
        s
    }
}

struct CalcParser<'a> {
    tokens: &'a [Token],
    index: usize,
    angle_factor: f64,
    ans: f64,
}

impl<'a> CalcParser<'a> {
    fn starts_implicit_mul(&self) -> bool {
        match self.tokens.get(self.index) {
            Some(Token::Op('(')) => true,
            Some(Token::Num(_)) => true,
            Some(Token::Ident(s)) => matches!(s.as_str(), "π" | "e" | "ans") || is_func(s),
            _ => false,
        }
    }

    fn expression(&mut self) -> Result<f64, String> {
        let mut n = self.term()?;
        while let Some(Token::Op(op @ ('+' | '-'))) = self.tokens.get(self.index) {
            let op = *op;
            self.index += 1;
            let rhs = self.term()?;
            n = if op == '+' { n + rhs } else { n - rhs };
        }
        Ok(n)
    }

    fn term(&mut self) -> Result<f64, String> {
        let mut n = self.power()?;
        loop {
            if let Some(Token::Op(op @ ('*' | '/'))) = self.tokens.get(self.index) {
                let op = *op;
                self.index += 1;
                let rhs = self.power()?;
                if op == '/' && rhs == 0.0 {
                    return Err("Деление на ноль".to_string());
                }
                n = if op == '*' { n * rhs } else { n / rhs };
            } else if self.starts_implicit_mul() {
                n *= self.power()?;
            } else {
                return Ok(n);
            }
        }
    }

    fn power(&mut self) -> Result<f64, String> {
        let base = self.atom()?;
        if let Some(Token::Op('^')) = self.tokens.get(self.index) {
            self.index += 1;
            let exp = self.power()?;
            return Ok(base.powf(exp));
        }
        Ok(base)
    }

    fn post(&mut self, mut n: f64) -> Result<f64, String> {
        loop {
            match self.tokens.get(self.index) {
                Some(Token::Op('%')) => {
                    self.index += 1;
                    n /= 100.0;
                }
                Some(Token::Op('²')) => {
                    self.index += 1;
                    n *= n;
                }
                Some(Token::Op('!')) => {
                    self.index += 1;
                    n = factorial(n)?;
                }
                _ => return Ok(n),
            }
        }
    }

    fn atom(&mut self) -> Result<f64, String> {
        let Some(tok) = self.tokens.get(self.index).cloned() else {
            return Err("Выражение".to_string());
        };
        self.index += 1;
        match tok {
            Token::Op('-') => Ok(-self.power()?),
            Token::Op('+') => self.power(),
            Token::Op('(') => {
                let n = self.expression()?;
                if matches!(self.tokens.get(self.index), Some(Token::Op(')'))) {
                    self.index += 1;
                }
                self.post(n)
            }
            Token::Ident(ref name) if name == "π" => self.post(std::f64::consts::PI),
            Token::Ident(ref name) if name == "e" => self.post(std::f64::consts::E),
            Token::Ident(ref name) if name == "ans" => self.post(self.ans),
            Token::Ident(ref name) if is_func(name) => {
                let mut arg = if matches!(self.tokens.get(self.index), Some(Token::Op('('))) {
                    self.atom()?
                } else {
                    self.power()?
                };
                if is_trig(name) {
                    arg *= self.angle_factor;
                }
                let mut value = apply_func(name, arg);
                if is_arc(name) {
                    value /= self.angle_factor;
                }
                if is_trig(name) && value.abs() < 1e-12 {
                    value = 0.0;
                }
                self.post(value)
            }
            Token::Num(n) => self.post(n),
            _ => Err("Выражение".to_string()),
        }
    }
}

pub fn calculate(source: &str, angle: &str, ans: f64) -> Result<String, String> {
    let tokens = tokenize_calc(source)?;
    if tokens.is_empty() {
        return Err("Выражение".to_string());
    }
    let angle_factor = if angle == "deg" {
        std::f64::consts::PI / 180.0
    } else {
        1.0
    };
    let mut parser = CalcParser {
        tokens: &tokens,
        index: 0,
        angle_factor,
        ans: if ans.is_finite() { ans } else { 0.0 },
    };
    let result = parser.expression()?;
    if parser.index != tokens.len() {
        return Err("Выражение".to_string());
    }
    tidy(result)
}

// ---------- 64-bit programmer calculator ----------

const DIGITS: &[u8] = b"0123456789ABCDEF";

pub fn base_radix(base: &str) -> Result<u32, String> {
    match base {
        "hex" => Ok(16),
        "dec" => Ok(10),
        "oct" => Ok(8),
        "bin" => Ok(2),
        _ => Err("Выражение".to_string()),
    }
}

pub fn format_base(value: i64, base: &str) -> Result<String, String> {
    let radix = base_radix(base)?;
    if radix == 10 {
        return Ok(value.to_string());
    }
    let raw = match radix {
        16 => format!("{:X}", value as u64),
        8 => format!("{:o}", value as u64),
        2 => format!("{:b}", value as u64),
        _ => unreachable!(),
    };
    let group_size = if radix == 8 { 3 } else { 4 };
    Ok(group_from_right(&raw, group_size, ' '))
}

fn group_from_right(s: &str, size: usize, sep: char) -> String {
    let chars: Vec<char> = s.chars().collect();
    let len = chars.len();
    let mut out = String::with_capacity(len + len / size);
    for (idx, ch) in chars.iter().enumerate() {
        if idx > 0 && (len - idx) % size == 0 {
            out.push(sep);
        }
        out.push(*ch);
    }
    out
}

#[derive(Debug, Clone, PartialEq)]
enum ProgToken {
    Digits(String),
    Op(String),
}

fn tokenize_prog(source: &str) -> Result<Vec<ProgToken>, String> {
    let normalized = source
        .replace('×', "*")
        .replace('÷', "/")
        .replace('−', "-")
        .to_ascii_uppercase();
    let chars: Vec<char> = normalized.chars().filter(|c| !c.is_whitespace()).collect();
    let mut tokens = Vec::new();
    let mut i = 0;

    while i < chars.len() {
        let c = chars[i];
        if c.is_ascii_hexdigit() {
            let start = i;
            while i < chars.len() && chars[i].is_ascii_hexdigit() {
                i += 1;
            }
            tokens.push(ProgToken::Digits(chars[start..i].iter().collect()));
            continue;
        }
        if i + 1 < chars.len()
            && ((c == '<' && chars[i + 1] == '<') || (c == '>' && chars[i + 1] == '>'))
        {
            tokens.push(ProgToken::Op(format!("{c}{c}")));
            i += 2;
            continue;
        }
        if matches!(
            c,
            '(' | ')' | '+' | '-' | '*' | '/' | '%' | '&' | '|' | '^' | '~'
        ) {
            tokens.push(ProgToken::Op(c.to_string()));
            i += 1;
            continue;
        }
        return Err("Выражение".to_string());
    }
    if tokens.is_empty() {
        return Err("Выражение".to_string());
    }
    Ok(tokens)
}

struct ProgParser<'a> {
    tokens: &'a [ProgToken],
    index: usize,
    radix: u32,
}

impl<'a> ProgParser<'a> {
    fn parse_num(&self, raw: &str) -> Result<i64, String> {
        let mut acc: u64 = 0;
        for b in raw.bytes() {
            let Some(pos) = DIGITS.iter().position(|d| *d == b) else {
                return Err("Цифра".to_string());
            };
            if (pos as u32) >= self.radix {
                return Err("Цифра".to_string());
            }
            acc = acc
                .wrapping_mul(self.radix as u64)
                .wrapping_add(pos as u64);
        }
        Ok(acc as i64)
    }

    fn primary(&mut self) -> Result<i64, String> {
        let Some(tok) = self.tokens.get(self.index).cloned() else {
            return Err("Выражение".to_string());
        };
        self.index += 1;
        match tok {
            ProgToken::Op(ref s) if s == "(" => {
                let v = self.bit_or()?;
                if matches!(self.tokens.get(self.index), Some(ProgToken::Op(s)) if s == ")") {
                    self.index += 1;
                }
                Ok(v)
            }
            ProgToken::Op(ref s) if s == "-" => Ok(self.primary()?.wrapping_neg()),
            ProgToken::Op(ref s) if s == "~" => Ok(!self.primary()?),
            ProgToken::Digits(ref raw) => self.parse_num(raw),
            _ => Err("Выражение".to_string()),
        }
    }

    fn mul(&mut self) -> Result<i64, String> {
        let mut v = self.primary()?;
        while let Some(ProgToken::Op(op)) = self.tokens.get(self.index) {
            if !matches!(op.as_str(), "*" | "/" | "%") {
                break;
            }
            let op = op.clone();
            self.index += 1;
            let r = self.primary()?;
            if op != "*" && r == 0 {
                return Err("Деление на ноль".to_string());
            }
            v = match op.as_str() {
                "*" => v.wrapping_mul(r),
                "/" => v.wrapping_div(r),
                "%" => v.wrapping_rem(r),
                _ => unreachable!(),
            };
        }
        Ok(v)
    }

    fn add(&mut self) -> Result<i64, String> {
        let mut v = self.mul()?;
        while let Some(ProgToken::Op(op)) = self.tokens.get(self.index) {
            if !matches!(op.as_str(), "+" | "-") {
                break;
            }
            let op = op.clone();
            self.index += 1;
            let r = self.mul()?;
            v = if op == "+" {
                v.wrapping_add(r)
            } else {
                v.wrapping_sub(r)
            };
        }
        Ok(v)
    }

    fn shift(&mut self) -> Result<i64, String> {
        let mut v = self.add()?;
        while let Some(ProgToken::Op(op)) = self.tokens.get(self.index) {
            if !matches!(op.as_str(), "<<" | ">>") {
                break;
            }
            let op = op.clone();
            self.index += 1;
            let r = self.add()?;
            if !(0..=63).contains(&r) {
                return Err("Сдвиг".to_string());
            }
            v = if op == "<<" {
                v << (r as u32)
            } else {
                v >> (r as u32)
            };
        }
        Ok(v)
    }

    fn bit_and(&mut self) -> Result<i64, String> {
        let mut v = self.shift()?;
        while matches!(self.tokens.get(self.index), Some(ProgToken::Op(s)) if s == "&") {
            self.index += 1;
            v &= self.shift()?;
        }
        Ok(v)
    }

    fn bit_xor(&mut self) -> Result<i64, String> {
        let mut v = self.bit_and()?;
        while matches!(self.tokens.get(self.index), Some(ProgToken::Op(s)) if s == "^") {
            self.index += 1;
            v ^= self.bit_and()?;
        }
        Ok(v)
    }

    fn bit_or(&mut self) -> Result<i64, String> {
        let mut v = self.bit_xor()?;
        while matches!(self.tokens.get(self.index), Some(ProgToken::Op(s)) if s == "|") {
            self.index += 1;
            v |= self.bit_xor()?;
        }
        Ok(v)
    }
}

pub fn calculate_programmer(source: &str, base: &str) -> Result<i64, String> {
    let radix = base_radix(base)?;
    let tokens = tokenize_prog(source)?;
    let mut parser = ProgParser {
        tokens: &tokens,
        index: 0,
        radix,
    };
    let val = parser.bit_or()?;
    if parser.index != tokens.len() {
        return Err("Выражение".to_string());
    }
    Ok(val)
}

// ---------- Unit converter (8 categories) ----------

fn unit_factor(cat: &str, unit: &str) -> Option<f64> {
    match (cat, unit) {
        ("length", "mm") => Some(1e-3),
        ("length", "cm") => Some(1e-2),
        ("length", "m") => Some(1.0),
        ("length", "km") => Some(1e3),
        ("length", "in") => Some(0.0254),
        ("length", "ft") => Some(0.3048),
        ("length", "yd") => Some(0.9144),
        ("length", "mi") => Some(1609.344),
        ("length", "nmi") => Some(1852.0),

        ("mass", "mg") => Some(1e-6),
        ("mass", "g") => Some(1e-3),
        ("mass", "kg") => Some(1.0),
        ("mass", "t") => Some(1e3),
        ("mass", "oz") => Some(0.028349523125),
        ("mass", "lb") => Some(0.45359237),

        ("area", "cm2") => Some(1e-4),
        ("area", "m2") => Some(1.0),
        ("area", "sotka") => Some(100.0),
        ("area", "ha") => Some(1e4),
        ("area", "km2") => Some(1e6),
        ("area", "ft2") => Some(0.09290304),
        ("area", "acre") => Some(4046.8564224),

        ("volume", "ml") => Some(1e-3),
        ("volume", "l") => Some(1.0),
        ("volume", "m3") => Some(1e3),
        ("volume", "pt") => Some(0.473176473),
        ("volume", "gal") => Some(3.785411784),

        ("speed", "ms") => Some(1.0),
        ("speed", "kmh") => Some(1.0 / 3.6),
        ("speed", "mph") => Some(0.44704),
        ("speed", "kn") => Some(1852.0 / 3600.0),

        ("time", "ms") => Some(1e-3),
        ("time", "s") => Some(1.0),
        ("time", "min") => Some(60.0),
        ("time", "h") => Some(3600.0),
        ("time", "d") => Some(86400.0),
        ("time", "wk") => Some(604800.0),
        ("time", "yr") => Some(31557600.0),

        ("data", "bit") => Some(1.0 / 8.0),
        ("data", "b") => Some(1.0),
        ("data", "kb") => Some(1024.0),
        ("data", "mb") => Some(1024.0_f64.powi(2)),
        ("data", "gb") => Some(1024.0_f64.powi(3)),
        ("data", "tb") => Some(1024.0_f64.powi(4)),

        _ => None,
    }
}

pub fn convert(value: f64, cat: &str, from: &str, to: &str) -> Result<f64, String> {
    if !value.is_finite() {
        return Err("Число".to_string());
    }
    if cat == "temp" {
        let kelvin = match from {
            "c" => value + 273.15,
            "f" => (value - 32.0) * 5.0 / 9.0 + 273.15,
            "k" => value,
            _ => return Err("Единицы".to_string()),
        };
        let out = match to {
            "c" => kelvin - 273.15,
            "f" => (kelvin - 273.15) * 9.0 / 5.0 + 32.0,
            "k" => kelvin,
            _ => return Err("Единицы".to_string()),
        };
        return Ok(format_precision(out, 10));
    }

    let (Some(f_from), Some(f_to)) = (unit_factor(cat, from), unit_factor(cat, to)) else {
        return Err("Единицы".to_string());
    };
    Ok(format_precision(value * f_from / f_to, 10))
}

/// Group integer digits with thin spaces (U+2009) and replace decimal point with comma.
pub fn group_digits(value: &str) -> String {
    let (neg, unsigned) = match value.strip_prefix('-') {
        Some(rest) => ("-", rest),
        None => ("", value),
    };
    let (int_part, frac_part) = match unsigned.split_once('.') {
        Some((i, f)) => (i, Some(f)),
        None => (unsigned, None),
    };
    if int_part.is_empty() || !int_part.bytes().all(|b| b.is_ascii_digit()) {
        return value.to_string();
    }
    if let Some(f) = frac_part {
        if f.is_empty() || !f.bytes().all(|b| b.is_ascii_digit()) {
            return value.to_string();
        }
    }
    let grouped = group_from_right(int_part, 3, '\u{2009}');
    match frac_part {
        Some(f) => format!("{neg}{grouped},{f}"),
        None => format!("{neg}{grouped}"),
    }
}

// ---------- HTTP router ----------

#[derive(Deserialize)]
pub struct CalcRequest {
    #[serde(default = "default_mode")]
    pub mode: String,
    pub expression: Option<String>,
    pub angle: Option<String>,
    pub ans: Option<f64>,
    pub base: Option<String>,
    pub value: Option<f64>,
    pub category: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
}

fn default_mode() -> String {
    "basic".to_string()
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

pub fn calc_router() -> Router {
    Router::new().route("/system/calc", post(handle_calc))
}

async fn handle_calc(Json(req): Json<CalcRequest>) -> Response {
    match req.mode.as_str() {
        "basic" | "science" => {
            let expr = req.expression.as_deref().unwrap_or("");
            let angle = req
                .angle
                .as_deref()
                .unwrap_or(if req.mode == "science" { "deg" } else { "rad" });
            let ans = req.ans.unwrap_or(0.0);
            match calculate(expr, angle, ans) {
                Ok(result) => json_response(
                    StatusCode::OK,
                    json!({
                        "ok": true,
                        "mode": req.mode,
                        "result": result,
                        "formatted": group_digits(&result)
                    }),
                ),
                Err(error) => json_response(
                    StatusCode::BAD_REQUEST,
                    json!({ "ok": false, "error": error }),
                ),
            }
        }
        "programmer" => {
            let expr = req.expression.as_deref().unwrap_or("");
            let base = req.base.as_deref().unwrap_or("dec");
            match calculate_programmer(expr, base) {
                Ok(val) => json_response(
                    StatusCode::OK,
                    json!({
                        "ok": true,
                        "mode": "programmer",
                        "value": val,
                        "base": base,
                        "result": format_base(val, base).unwrap_or_default(),
                        "bases": {
                            "hex": format_base(val, "hex").unwrap_or_default(),
                            "dec": format_base(val, "dec").unwrap_or_default(),
                            "oct": format_base(val, "oct").unwrap_or_default(),
                            "bin": format_base(val, "bin").unwrap_or_default(),
                        }
                    }),
                ),
                Err(error) => json_response(
                    StatusCode::BAD_REQUEST,
                    json!({ "ok": false, "error": error }),
                ),
            }
        }
        "convert" => {
            let (Some(val), Some(cat), Some(from), Some(to)) = (
                req.value,
                req.category.as_deref(),
                req.from.as_deref(),
                req.to.as_deref(),
            ) else {
                return json_response(
                    StatusCode::BAD_REQUEST,
                    json!({ "ok": false, "error": "Укажите value, category, from и to" }),
                );
            };
            match convert(val, cat, from, to) {
                Ok(result) => {
                    let result_str = format_js_number(result);
                    json_response(
                        StatusCode::OK,
                        json!({
                            "ok": true,
                            "mode": "convert",
                            "result": result,
                            "formatted": group_digits(&result_str)
                        }),
                    )
                }
                Err(error) => json_response(
                    StatusCode::BAD_REQUEST,
                    json!({ "ok": false, "error": error }),
                ),
            }
        }
        _ => json_response(
            StatusCode::BAD_REQUEST,
            json!({ "ok": false, "error": "Неизвестный режим калькулятора" }),
        ),
    }
}
