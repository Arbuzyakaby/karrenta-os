//! Exact Rust port of `web/core/versioning.js`.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReleaseRef {
    pub version: String,
    pub build: String,
}

pub fn parse_semver(input: &str) -> Result<(u64, u64, u64), String> {
    let mut parts = input.split('.');
    let Some(a) = parts.next() else {
        return Err("Invalid version".to_string());
    };
    let Some(b) = parts.next() else {
        return Err("Invalid version".to_string());
    };
    let Some(c) = parts.next() else {
        return Err("Invalid version".to_string());
    };
    if parts.next().is_some() {
        return Err("Invalid version".to_string());
    }
    Ok((parse_part(a)?, parse_part(b)?, parse_part(c)?))
}

fn parse_part(part: &str) -> Result<u64, String> {
    if part.is_empty() || !part.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Invalid version".to_string());
    }
    if part.len() > 1 && part.starts_with('0') {
        return Err("Invalid version".to_string());
    }
    part.parse::<u64>()
        .map_err(|_| "Invalid version".to_string())
}

pub fn compare_versions(a: &str, b: &str) -> Result<i32, String> {
    let left = parse_semver(a)?;
    let right = parse_semver(b)?;
    let ord = left.0.cmp(&right.0).then(left.1.cmp(&right.1)).then(left.2.cmp(&right.2));
    Ok(match ord {
        std::cmp::Ordering::Less => -1,
        std::cmp::Ordering::Equal => 0,
        std::cmp::Ordering::Greater => 1,
    })
}

pub fn update_available(current: &ReleaseRef, latest: &ReleaseRef) -> Result<bool, String> {
    let cmp = compare_versions(&latest.version, &current.version)?;
    Ok(cmp > 0 || (cmp == 0 && latest.build != current.build))
}
