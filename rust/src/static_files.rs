use axum::{
    body::Body,
    http::{header, StatusCode, Uri},
    response::Response,
};
use percent_encoding::percent_decode_str;
use std::path::{Component, Path, PathBuf};

#[cfg(feature = "desktop")]
mod embedded {
    include!(concat!(env!("OUT_DIR"), "/embedded_web.rs"));
}

fn content_type(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("html") => "text/html; charset=utf-8",
        Some("js") | Some("mjs") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("json") => "application/json",
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        Some("zip") => "application/zip",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("ico") => "image/x-icon",
        Some("woff") => "font/woff",
        Some("woff2") => "font/woff2",
        _ => "application/octet-stream",
    }
}

fn normalize_rel_uri_path(uri_path: &str) -> Result<String, StatusCode> {
    let decoded = percent_decode_str(uri_path)
        .decode_utf8()
        .map_err(|_| StatusCode::BAD_REQUEST)?;
    let rel = if decoded == "/" || decoded.is_empty() {
        "index.html"
    } else {
        decoded.trim_start_matches('/')
    };

    let mut parts: Vec<String> = Vec::new();
    for comp in Path::new(rel).components() {
        match comp {
            Component::Normal(part) => {
                let seg = part.to_string_lossy();
                // Block hidden dotfiles/directories (e.g. .env, .git) from static serving
                if seg.starts_with('.') {
                    return Err(StatusCode::FORBIDDEN);
                }
                parts.push(seg.into_owned());
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(StatusCode::FORBIDDEN);
            }
        }
    }
    if parts.is_empty() {
        Ok("index.html".to_string())
    } else {
        Ok(parts.join("/"))
    }
}

/// Resolve a request URI safely under `root` without allowing path traversal.
pub fn resolve_static_path(root: &Path, uri_path: &str) -> Result<PathBuf, StatusCode> {
    let rel = normalize_rel_uri_path(uri_path)?;
    let mut candidate = root.to_path_buf();
    for seg in rel.split('/') {
        candidate.push(seg);
    }

    if !candidate.starts_with(root) {
        return Err(StatusCode::FORBIDDEN);
    }
    // Symlink traversal defense: if the file exists, verify canonical path stays inside root.
    if let (Ok(canon_root), Ok(canon_cand)) =
        (std::fs::canonicalize(root), std::fs::canonicalize(&candidate))
    {
        if !canon_cand.starts_with(&canon_root) {
            return Err(StatusCode::FORBIDDEN);
        }
    }
    Ok(candidate)
}

pub async fn serve_static(root: PathBuf, uri: Uri) -> Response {
    serve_static_with_mode(root, uri, false).await
}

pub async fn serve_static_with_mode(root: PathBuf, uri: Uri, prefer_embedded: bool) -> Response {
    let rel = match normalize_rel_uri_path(uri.path()) {
        Ok(r) => r,
        Err(status) => {
            return Response::builder()
                .status(status)
                .body(Body::from(if status == StatusCode::FORBIDDEN {
                    "Forbidden"
                } else {
                    "Bad request"
                }))
                .unwrap();
        }
    };

    #[cfg(feature = "desktop")]
    if prefer_embedded && std::env::var("KARRENTA_DEV_WEB").as_deref() != Ok("1") {
        if let Some(bytes) = embedded::get_embedded_asset(&rel) {
            return Response::builder()
                .status(StatusCode::OK)
                .header(header::CONTENT_TYPE, content_type(Path::new(&rel)))
                .header(header::CACHE_CONTROL, "no-cache")
                .body(Body::from(bytes))
                .unwrap();
        }
    }
    #[cfg(not(feature = "desktop"))]
    let _ = (prefer_embedded, &rel);

    let path = match resolve_static_path(&root, uri.path()) {
        Ok(p) => p,
        Err(status) => {
            return Response::builder()
                .status(status)
                .body(Body::from(if status == StatusCode::FORBIDDEN {
                    "Forbidden"
                } else {
                    "Bad request"
                }))
                .unwrap();
        }
    };

    match tokio::fs::read(&path).await {
        Ok(data) => Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, content_type(&path))
            .header(header::CACHE_CONTROL, "no-cache")
            .body(Body::from(data))
            .unwrap(),
        Err(_) => Response::builder()
            .status(StatusCode::NOT_FOUND)
            .body(Body::from("Not found"))
            .unwrap(),
    }
}
