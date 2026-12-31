//! KarrentaOS 8.0 — Native Rust Calculator 3.0 engine (Standard, Scientific, Programmer 64-bit, Converter).

#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum AngleMode {
    Deg,
    Rad,
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum CalcMode {
    Standard,
    Scientific,
    Programmer,
    Converter,
}

pub fn tidy(n: f64) -> Result<String, String> {
    if !n.is_finite() {
        return Err("Ошибка вычисления".into());
    }
    if n.abs() < 1e-13 {
        return Ok("0".into());
    }
    if n.abs() >= 1e15 || n.abs() < 1e-9 {
        return Ok(format!("{:.6e}", n));
    }
    let s = format!("{:.10}", n);
    let trimmed = s.trim_end_matches('0').trim_end_matches('.');
    Ok(if trimmed == "-0" || trimmed.is_empty() {
        "0".into()
    } else {
        trimmed.to_string()
    })
}

pub fn evaluate(expr: &str, angle: AngleMode, ans: f64) -> Result<String, String> {
    let norm = expr
        .replace('×', "*")
        .replace('÷', "/")
        .replace('−', "-")
        .replace(',', ".")
        .replace("π", "pi");
    if norm.chars().count() > 256 {
        return Err("Слишком длинное выражение".into());
    }
    let tokens = tokenize(&norm)?;
    if tokens.is_empty() {
        return Ok("0".into());
    }
    let mut pos = 0usize;
    let val = parse_expr(&tokens, &mut pos, angle, ans)?;
    if pos != tokens.len() {
        return Err("Некорректное выражение".into());
    }
    tidy(val)
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
enum Tok {
    Num(f64),
    Ident(String),
    Op(char),
    LParen,
    RParen,
}

fn tokenize(s: &str) -> Result<Vec<Tok>, String> {
    let mut out = Vec::new();
    let chars: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c.is_ascii_digit() || c == '.' {
            let start = i;
            while i < chars.len() && (chars[i].is_ascii_digit() || chars[i] == '.') {
                i += 1;
            }
            let num: f64 = chars[start..i]
                .iter()
                .collect::<String>()
                .parse()
                .map_err(|_| "Неверное число".to_string())?;
            out.push(Tok::Num(num));
            continue;
        }
        if c.is_ascii_alphabetic() {
            let start = i;
            while i < chars.len() && chars[i].is_ascii_alphabetic() {
                i += 1;
            }
            let id: String = chars[start..i]
                .iter()
                .collect::<String>()
                .to_ascii_lowercase();
            out.push(Tok::Ident(id));
            continue;
        }
        match c {
            '(' => out.push(Tok::LParen),
            ')' => out.push(Tok::RParen),
            '+' | '-' | '*' | '/' | '^' | '%' | '!' => out.push(Tok::Op(c)),
            _ => return Err(format!("Неизвестный символ: {c}")),
        }
        i += 1;
    }
    Ok(out)
}

fn parse_expr(toks: &[Tok], pos: &mut usize, angle: AngleMode, ans: f64) -> Result<f64, String> {
    let mut lhs = parse_term(toks, pos, angle, ans)?;
    while let Some(Tok::Op(op @ ('+' | '-'))) = toks.get(*pos) {
        *pos += 1;
        let rhs = parse_term(toks, pos, angle, ans)?;
        lhs = if *op == '+' { lhs + rhs } else { lhs - rhs };
    }
    Ok(lhs)
}

fn parse_term(toks: &[Tok], pos: &mut usize, angle: AngleMode, ans: f64) -> Result<f64, String> {
    let mut lhs = parse_unary(toks, pos, angle, ans)?;
    while let Some(Tok::Op(op @ ('*' | '/' | '%'))) = toks.get(*pos) {
        *pos += 1;
        let rhs = parse_unary(toks, pos, angle, ans)?;
        lhs = match op {
            '*' => lhs * rhs,
            '/' => {
                if rhs.abs() < 1e-15 {
                    return Err("Деление на ноль".into());
                }
                lhs / rhs
            }
            '%' => {
                if rhs.abs() < 1e-15 {
                    return Err("Деление на ноль".into());
                }
                lhs % rhs
            }
            _ => unreachable!(),
        };
    }
    Ok(lhs)
}

fn parse_unary(toks: &[Tok], pos: &mut usize, angle: AngleMode, ans: f64) -> Result<f64, String> {
    match toks.get(*pos) {
        Some(Tok::Op('-')) => {
            *pos += 1;
            Ok(-parse_unary(toks, pos, angle, ans)?)
        }
        Some(Tok::Op('+')) => {
            *pos += 1;
            parse_unary(toks, pos, angle, ans)
        }
        _ => parse_pow(toks, pos, angle, ans),
    }
}

fn parse_pow(toks: &[Tok], pos: &mut usize, angle: AngleMode, ans: f64) -> Result<f64, String> {
    let base = parse_postfix(toks, pos, angle, ans)?;
    if let Some(Tok::Op('^')) = toks.get(*pos) {
        *pos += 1;
        let exp = parse_unary(toks, pos, angle, ans)?;
        Ok(base.powf(exp))
    } else {
        Ok(base)
    }
}

fn parse_postfix(toks: &[Tok], pos: &mut usize, angle: AngleMode, ans: f64) -> Result<f64, String> {
    let mut v = parse_primary(toks, pos, angle, ans)?;
    while let Some(Tok::Op('!')) = toks.get(*pos) {
        *pos += 1;
        if v < 0.0 || v.fract() != 0.0 || v > 170.0 {
            return Err("Некорректный факториал".into());
        }
        let mut r = 1.0f64;
        for k in 2..=(v as u64) {
            r *= k as f64;
        }
        v = r;
    }
    Ok(v)
}

fn parse_primary(toks: &[Tok], pos: &mut usize, angle: AngleMode, ans: f64) -> Result<f64, String> {
    match toks.get(*pos).cloned() {
        Some(Tok::Num(n)) => {
            *pos += 1;
            Ok(n)
        }
        Some(Tok::LParen) => {
            *pos += 1;
            let v = parse_expr(toks, pos, angle, ans)?;
            if matches!(toks.get(*pos), Some(Tok::RParen)) {
                *pos += 1;
            }
            Ok(v)
        }
        Some(Tok::Ident(name)) => {
            *pos += 1;
            match name.as_str() {
                "pi" => Ok(std::f64::consts::PI),
                "e" => Ok(std::f64::consts::E),
                "ans" => Ok(ans),
                fn_name => {
                    let arg = parse_unary(toks, pos, angle, ans)?;
                    let k = if angle == AngleMode::Deg {
                        std::f64::consts::PI / 180.0
                    } else {
                        1.0
                    };
                    match fn_name {
                        "sin" => Ok((arg * k).sin()),
                        "cos" => Ok((arg * k).cos()),
                        "tan" => Ok((arg * k).tan()),
                        "sqrt" => Ok(arg.sqrt()),
                        "abs" => Ok(arg.abs()),
                        "ln" => Ok(arg.ln()),
                        "log" => Ok(arg.log10()),
                        _ => Err(format!("Неизвестная функция: {fn_name}")),
                    }
                }
            }
        }
        _ => Err("Ожидалось число".into()),
    }
}

pub fn format_programmer(val: i64) -> (String, String, String, String) {
    let hex = format!("{:X}", val);
    let dec = format!("{}", val);
    let oct = format!("{:o}", val);
    let bin = format!("{:b}", val as u64);
    (hex, dec, oct, bin)
}

pub fn convert_unit(value: f64, category: usize, from: usize, to: usize) -> f64 {
    match category {
        // 0: Длина (м, км, см, мм, миля)
        0 => {
            let factors = [1.0, 1000.0, 0.01, 0.001, 1609.344];
            value * factors[from.min(4)] / factors[to.min(4)]
        }
        // 1: Масса (кг, г, т, фунт)
        1 => {
            let factors = [1.0, 0.001, 1000.0, 0.45359237];
            value * factors[from.min(3)] / factors[to.min(3)]
        }
        // 2: Температура (C, F, K)
        2 => {
            let c = match from {
                0 => value,
                1 => (value - 32.0) * 5.0 / 9.0,
                _ => value - 273.15,
            };
            match to {
                0 => c,
                1 => c * 9.0 / 5.0 + 32.0,
                _ => c + 273.15,
            }
        }
        // 3: Данные (Б, КБ, МБ, ГБ)
        _ => {
            let factors = [1.0, 1024.0, 1_048_576.0, 1_073_741_824.0];
            value * factors[from.min(3)] / factors[to.min(3)]
        }
    }
}
