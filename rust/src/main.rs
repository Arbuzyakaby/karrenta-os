use karrenta_server::{
    agent::AgentState, bridge::BridgeState, build_app_with_root, cli,
};
use std::{
    net::SocketAddr,
    path::{Path, PathBuf},
    time::Duration,
};
use tokio::net::TcpListener;

fn load_dotenv(path: &Path) {
    let Ok(content) = std::fs::read_to_string(path) else {
        return;
    };
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let line = line.strip_prefix("export ").unwrap_or(line);
        let Some((k, v)) = line.split_once('=') else {
            continue;
        };
        let key = k.trim();
        if key.is_empty() || std::env::var_os(key).is_some() {
            continue;
        }
        let mut val = v.trim();
        if (val.starts_with('"') && val.ends_with('"') && val.len() >= 2)
            || (val.starts_with('\'') && val.ends_with('\'') && val.len() >= 2)
        {
            val = &val[1..val.len() - 1];
        }
        std::env::set_var(key, val);
    }
}

fn find_project_root() -> PathBuf {
    if let Ok(root) = std::env::var("KARRENTA_ROOT") {
        let p = PathBuf::from(root);
        if p.join("web").is_dir() {
            return p;
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        if cwd.join("web").is_dir() {
            return cwd;
        }
        if let Some(parent) = cwd.parent() {
            if parent.join("web").is_dir() {
                return parent.to_path_buf();
            }
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors().skip(1) {
            if ancestor.join("web").is_dir() {
                return ancestor.to_path_buf();
            }
        }
    }
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

fn read_version(root: &Path) -> String {
    let pkg = root.join("package.json");
    if let Ok(raw) = std::fs::read_to_string(pkg) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(ver) = v.get("version").and_then(|s| s.as_str()) {
                return ver.to_string();
            }
        }
    }
    env!("CARGO_PKG_VERSION").to_string()
}

fn open_browser(url: &str) {
    if std::env::var("KARRENTA_OPEN").ok().as_deref() != Some("1") {
        return;
    }
    #[cfg(windows)]
    {
        let _ = std::process::Command::new("cmd")
            .args(["/c", "start", "", url])
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open").arg(url).spawn();
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = std::process::Command::new("xdg-open").arg(url).spawn();
    }
}

#[tokio::main]
async fn main() {
    let root = find_project_root();
    load_dotenv(&root.join(".env"));

    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Some(cmd) = args.first() {
        if cmd != "serve" {
            match cli::run_cli(&root, &args) {
                Ok(()) => return,
                Err(err) => {
                    eprintln!("{err}");
                    std::process::exit(1);
                }
            }
        }
    }

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(4173);
    let web_root = root.join("web");
    let shared_folder = root.join("Karrenta Shared");
    let version = read_version(&root);

    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let listener = match TcpListener::bind(addr).await {
        Ok(l) => l,
        Err(err) if err.kind() == std::io::ErrorKind::AddrInUse => {
            let url = format!("http://127.0.0.1:{port}/");
            println!("KarrentaOS уже запущена: {url}");
            open_browser(&url);
            tokio::time::sleep(Duration::from_millis(1500)).await;
            return;
        }
        Err(err) => {
            eprintln!("Не удалось запустить сервер: {err}");
            std::process::exit(1);
        }
    };

    let bound_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
    let bridge = BridgeState::new(shared_folder, bound_port, version);
    let agent = AgentState::new(bound_port, std::env::var("OPENROUTER_API_KEY").ok());
    let app = build_app_with_root(web_root, root, bridge, agent);

    let url = format!("http://127.0.0.1:{bound_port}/");
    println!("Local: {url} (Rust)");
    open_browser(&url);

    if let Err(err) = axum::serve(listener, app).await {
        eprintln!("Ошибка сервера: {err}");
        std::process::exit(1);
    }
}
