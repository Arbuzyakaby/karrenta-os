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

pub fn is_legacy_calver_2612(version: &str) -> bool {
    matches!(parse_semver(version), Ok((26, 12, _)))
}

pub fn update_available(current: &ReleaseRef, latest: &ReleaseRef) -> Result<bool, String> {
    let cmp = compare_versions(&latest.version, &current.version)?;
    let cur_legacy = is_legacy_calver_2612(&current.version);
    let lat_legacy = is_legacy_calver_2612(&latest.version);
    if cur_legacy && !lat_legacy && compare_versions(&latest.version, "6.2.0")? >= 0 {
        return Ok(true);
    }
    if !cur_legacy && compare_versions(&current.version, "6.2.0")? >= 0 && lat_legacy {
        return Ok(false);
    }
    Ok(cmp > 0 || (cmp == 0 && latest.build != current.build))
}

pub fn update_available_with_history(
    current: &ReleaseRef,
    latest: &ReleaseRef,
    latest_history: &[&str],
) -> Result<bool, String> {
    let cmp = compare_versions(&latest.version, &current.version)?;
    let cur_legacy = is_legacy_calver_2612(&current.version);
    let lat_legacy = is_legacy_calver_2612(&latest.version);
    if cur_legacy && !lat_legacy && compare_versions(&latest.version, "6.2.0")? >= 0 {
        return Ok(true);
    }
    if !cur_legacy && compare_versions(&current.version, "6.2.0")? >= 0 && lat_legacy {
        return Ok(false);
    }
    if latest.version != current.version
        && latest_history
            .iter()
            .enumerate()
            .any(|(idx, ver)| idx > 0 && *ver == current.version)
    {
        return Ok(true);
    }
    Ok(cmp > 0 || (cmp == 0 && latest.build != current.build))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calver_2612_to_620_upgrade_and_downgrade_protection() {
        let v26120 = ReleaseRef {
            version: "26.12.0".into(),
            build: "b1".into(),
        };
        let v26121 = ReleaseRef {
            version: "26.12.1".into(),
            build: "b2".into(),
        };
        let v610 = ReleaseRef {
            version: "6.1.0".into(),
            build: "b0".into(),
        };
        let v620 = ReleaseRef {
            version: "6.2.0".into(),
            build: "b3".into(),
        };
        let v630 = ReleaseRef {
            version: "6.3.0".into(),
            build: "b4".into(),
        };

        assert!(is_legacy_calver_2612("26.12.0"));
        assert!(is_legacy_calver_2612("26.12.1"));
        assert!(!is_legacy_calver_2612("6.2.0"));
        assert!(!is_legacy_calver_2612("26.12.01"));

        // 26.12.x -> 6.2.0+ is an upgrade
        assert!(update_available(&v26121, &v620).unwrap());
        assert!(update_available(&v26120, &v620).unwrap());
        assert!(update_available(&v26121, &v630).unwrap());

        // 6.2.0+ -> 26.12.x is NOT an upgrade (downgrade rejected)
        assert!(!update_available(&v620, &v26121).unwrap());
        assert!(!update_available(&v630, &v26121).unwrap());

        // 26.12.1 -> 6.1.0 is a downgrade (rejected)
        assert!(!update_available(&v26121, &v610).unwrap());

        // 26.12.0 -> 26.12.1 still works normally
        assert!(update_available(&v26120, &v26121).unwrap());
        assert!(!update_available(&v26121, &v26120).unwrap());

        // History-based check
        assert!(update_available_with_history(&v26121, &v620, &["6.2.0", "26.12.1", "26.12.0"]).unwrap());
    }
}
