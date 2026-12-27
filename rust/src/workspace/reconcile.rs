//! Exact Rust port of `web/core/reconcile.js`: 3-way JSON merge for multi-tab workspace sync.

use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};

const WINDOW_KEYS: &[&str] = &["windowLayout", "windowInstances", "openApps", "notifications"];

fn is_record_array(value: &Value) -> bool {
    value
        .as_array()
        .map(|arr| {
            arr.iter()
                .all(|item| item.get("id").and_then(|v| v.as_str()).is_some())
        })
        .unwrap_or(false)
}

fn empty_array() -> Value {
    Value::Array(Vec::new())
}

/// 3-way merge of `base`, `local`, and `remote`.
/// `None` represents JS `undefined` (missing key / absent record).
pub fn reconcile(
    base: Option<&Value>,
    local: Option<&Value>,
    remote: Option<&Value>,
) -> Result<Option<Value>, String> {
    reconcile_at(base, local, remote, &mut Vec::new())
}

fn reconcile_at(
    base: Option<&Value>,
    local: Option<&Value>,
    remote: Option<&Value>,
    path: &mut Vec<String>,
) -> Result<Option<Value>, String> {
    if base == local {
        return Ok(remote.cloned());
    }
    if base == remote || local == remote {
        return Ok(local.cloned());
    }
    if let Some(first) = path.first() {
        if WINDOW_KEYS.contains(&first.as_str()) {
            return Ok(local.cloned());
        }
    }

    let empty = empty_array();
    let base_arr_candidate = base.unwrap_or(&empty);
    if is_record_array(base_arr_candidate)
        && local.map(is_record_array).unwrap_or(false)
        && remote.map(is_record_array).unwrap_or(false)
    {
        let base_map = index_by_id(base_arr_candidate.as_array().unwrap());
        let local_map = index_by_id(local.unwrap().as_array().unwrap());
        let remote_map = index_by_id(remote.unwrap().as_array().unwrap());

        let mut ids: Vec<String> = Vec::new();
        let mut seen = BTreeSet::new();
        for key in remote_map.keys().chain(local_map.keys()) {
            if seen.insert(key.clone()) {
                ids.push(key.clone());
            }
        }

        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            path.push(id.clone());
            let merged = reconcile_at(
                base_map.get(&id).copied(),
                local_map.get(&id).copied(),
                remote_map.get(&id).copied(),
                path,
            )?;
            path.pop();
            if let Some(val) = merged {
                out.push(val);
            }
        }
        return Ok(Some(Value::Array(out)));
    }

    let is_entity_item = path.len() == 2 && matches!(path[0].as_str(), "files" | "notes");
    if !is_entity_item
        && local.map(|v| v.is_object()).unwrap_or(false)
        && remote.map(|v| v.is_object()).unwrap_or(false)
        && (base.is_none() || base.map(|v| v.is_object()).unwrap_or(false))
    {
        let local_obj = local.unwrap().as_object().unwrap();
        let remote_obj = remote.unwrap().as_object().unwrap();
        let base_obj = base.and_then(|v| v.as_object());

        let mut keys = Vec::new();
        let mut seen = BTreeSet::new();
        for k in local_obj.keys().chain(remote_obj.keys()) {
            if seen.insert(k.clone()) {
                keys.push(k.clone());
            }
        }

        let mut out = Map::new();
        for key in keys {
            path.push(key.clone());
            let merged = reconcile_at(
                base_obj.and_then(|m| m.get(&key)),
                local_obj.get(&key),
                remote_obj.get(&key),
                path,
            )?;
            path.pop();
            if let Some(val) = merged {
                out.insert(key, val);
            }
        }
        return Ok(Some(Value::Object(out)));
    }

    Err(format!(
        "Другая вкладка изменила данные ({}).",
        path.join(".")
    ))
}

fn index_by_id(list: &[Value]) -> BTreeMap<String, &Value> {
    let mut map = BTreeMap::new();
    for item in list {
        if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
            map.insert(id.to_string(), item);
        }
    }
    map
}
