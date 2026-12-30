use axum::{
    body::Body,
    http::{header, StatusCode, Uri},
    response::Response,
};
use percent_encoding::percent_decode_str;
use std::path::{Component, Path, PathBuf};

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

/// Resolve a request URI safely under `root` without allowing path traversal.
pub fn resolve_static_path(root: &Path, uri_path: &str) -> Result<PathBuf, StatusCode> {
    let decoded = percent_decode_str(uri_path)
        .decode_utf8()
        .map_err(|_| StatusCode::BAD_REQUEST)?;
    let rel = if decoded == "/" || decoded.is_empty() {
        "index.html"
    } else {
        decoded.trim_start_matches('/')
    };

    let mut candidate = root.to_path_buf();
    for comp in Path::new(rel).components() {
        match comp {
            Component::Normal(part) => {
                // Block hidden dotfiles/directories (e.g. .env, .git) from static serving
                if part.to_string_lossy().starts_with('.') {
                    return Err(StatusCode::FORBIDDEN);
                }
                candidate.push(part);
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(StatusCode::FORBIDDEN);
            }
        }
    }

    if !candidate.starts_with(root) {
        return Err(StatusCode::FORBIDDEN);
    }
    // Symlink traversal defense: if the file exists, verify canonical path stays inside root.
    if let (Ok(canon_root), Ok(canon_cand)) = (std::fs::canonicalize(root), std::fs::canonicalize(&candidate)) {
        if !canon_cand.starts_with(&canon_root) {
            return Err(StatusCode::FORBIDDEN);
        }
    }
    Ok(candidate)
}

pub async fn serve_static(root: PathBuf, uri: Uri) -> Response {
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
