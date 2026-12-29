use axum::{
    body::Body,
    http::{header, Method, Request, StatusCode},
    Router,
};
use http_body_util::BodyExt;
use karrenta_server::{
    agent::{access::PublicAccess, AgentState},
    bridge::{validation::DriveInfo, BridgeState},
    build_app_with_root,
    calc::{calculate, calculate_programmer, convert, format_base, group_digits},
    cli::{build_release, compute_release, render_release_outputs},
    crypto::{sha256_hex, Sha256Hasher},
    workspace::{
        backup::{asset_path, merge_backup, migrate_state, prepare_restore},
        knfs::{tokenize, Knfs, KnfsNode},
        reconcile::reconcile,
        versioning::{compare_versions, update_available, ReleaseRef},
    },
};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tower::ServiceExt;

fn test_app(root: PathBuf, port: u16, agent: Arc<AgentState>) -> Router {
    let web_root = root.join("web");
    let shared = root.join("shared");
    std::fs::create_dir_all(&web_root).unwrap();
    std::fs::create_dir_all(&shared).unwrap();
    let drives = vec![DriveInfo {
        drive: "E".into(),
        label: "USB".into(),
        kind: "removable".into(),
        free: 100,
        total: 1000,
        system: Some(false),
    }];
    let bridge = BridgeState::with_hooks(
        shared,
        port,
        env!("CARGO_PKG_VERSION").to_string(),
        "b".repeat(64),
        "win32".to_string(),
        Arc::new(move || drives.clone()),
        Arc::new(|_, _| Ok(())),
        Arc::new(|_| PathBuf::from(".")),
    );
    let _ = Arc::new(Mutex::new(()));
    build_app_with_root(web_root, root, bridge, agent)
}

async fn body_json(resp: axum::response::Response) -> Value {
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&bytes).unwrap()
}

#[test]
fn sha256_matches_nist_vectors_and_streaming() {
    assert_eq!(
        sha256_hex(b""),
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    );
    assert_eq!(
        sha256_hex(b"abc"),
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
    let multi = b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq";
    assert_eq!(
        sha256_hex(multi),
        "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
    );

    let mut h = Sha256Hasher::new();
    for chunk in multi.chunks(7) {
        h.update(chunk);
    }
    assert_eq!(hex::encode(h.finalize()), sha256_hex(multi));
}

#[test]
fn agent_public_access_auth_and_config() {
    let secret = "my-secret-passcode";
    let digest = sha256_hex(secret.as_bytes());
    let mut env = BTreeMap::new();
    env.insert(
        "KARRENTA_AGENT_USERS".to_string(),
        json!({ "alice": digest, "bad": "not-hex" }).to_string(),
    );
    env.insert("KARRENTA_AGENT_DAILY_LIMIT".to_string(), "10".to_string());
    env.insert("KARRENTA_AGENT_MONTHLY_USD".to_string(), "5.5".to_string());
    env.insert(
        "UPSTASH_REDIS_REST_URL".to_string(),
        "https://example.upstash.io".to_string(),
    );
    env.insert("UPSTASH_REDIS_REST_TOKEN".to_string(), "tok".to_string());

    let access = PublicAccess::from_map(&env);
    assert!(access.ready());
    assert_eq!(access.config.users.len(), 1);
    assert_eq!(access.config.day_limit, 10);
    assert_eq!(access.config.budget_micro_usd, 5_500_000);

    assert_eq!(
        access.identify(Some(&format!("Bearer {secret}"))).unwrap(),
        "alice"
    );
    assert_eq!(
        access.identify(Some("Bearer wrong")).unwrap_err().status,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        access.identify(None).unwrap_err().status,
        StatusCode::UNAUTHORIZED
    );

    // Non-HTTPS Redis URL keeps hosted access not ready
    env.insert(
        "UPSTASH_REDIS_REST_URL".to_string(),
        "http://insecure".to_string(),
    );
    let not_ready = PublicAccess::from_map(&env);
    assert!(!not_ready.ready());
    assert_eq!(
        not_ready
            .identify(Some(&format!("Bearer {secret}")))
            .unwrap_err()
            .status,
        StatusCode::SERVICE_UNAVAILABLE
    );
}

#[test]
fn versioning_strict_semver() {
    assert_eq!(compare_versions("1.2.3", "1.2.3").unwrap(), 0);
    assert_eq!(compare_versions("1.2.4", "1.2.3").unwrap(), 1);
    assert_eq!(compare_versions("1.10.0", "1.2.9").unwrap(), 1);
    assert_eq!(compare_versions("1.0.0", "2.0.0").unwrap(), -1);
    assert!(compare_versions("01.2.3", "1.2.3").is_err());
    assert!(compare_versions("1.2", "1.2.3").is_err());

    let cur = ReleaseRef {
        version: "6.0.0".into(),
        build: "b1".into(),
    };
    let same_build = ReleaseRef {
        version: "6.0.0".into(),
        build: "b1".into(),
    };
    let new_build = ReleaseRef {
        version: "6.0.0".into(),
        build: "b2".into(),
    };
    let newer = ReleaseRef {
        version: "6.0.1".into(),
        build: "b1".into(),
    };
    assert!(!update_available(&cur, &same_build).unwrap());
    assert!(update_available(&cur, &new_build).unwrap());
    assert!(update_available(&cur, &newer).unwrap());
}

#[test]
fn reconcile_three_way_merge_and_conflicts() {
    let base = json!({
        "notes": [{ "id": "n1", "title": "A", "body": "1" }],
        "windowLayout": { "notes": { "x": 0 } },
        "settings": { "theme": "light", "accent": "#4c6fff" }
    });
    let local = json!({
        "notes": [
            { "id": "n1", "title": "A", "body": "1" },
            { "id": "n2", "title": "B", "body": "2" }
        ],
        "windowLayout": { "notes": { "x": 100 } },
        "settings": { "theme": "dark", "accent": "#4c6fff" }
    });
    let remote = json!({
        "notes": [
            { "id": "n1", "title": "A", "body": "1" },
            { "id": "n3", "title": "C", "body": "3" }
        ],
        "windowLayout": { "notes": { "x": 200 } },
        "settings": { "theme": "light", "accent": "#ff0000" }
    });

    let merged = reconcile(Some(&base), Some(&local), Some(&remote))
        .unwrap()
        .unwrap();
    assert_eq!(merged["notes"].as_array().unwrap().len(), 3);
    assert_eq!(merged["windowLayout"]["notes"]["x"], 100);
    assert_eq!(merged["settings"]["theme"], "dark");
    assert_eq!(merged["settings"]["accent"], "#ff0000");

    // Conflicting edit on same note fails
    let local_c = json!({ "notes": [{ "id": "n1", "title": "L", "body": "1" }] });
    let remote_c = json!({ "notes": [{ "id": "n1", "title": "R", "body": "1" }] });
    assert!(reconcile(Some(&base), Some(&local_c), Some(&remote_c)).is_err());
}

#[test]
fn knfs_tokenize_paths_cycles_and_search() {
    let toks = tokenize(r#"echo "hello world" 'a\b' >> out.txt"#).unwrap();
    assert_eq!(toks, vec!["echo", "hello world", "a\\b", ">>", "out.txt"]);
    assert!(tokenize(r#"echo "unclosed"#).is_err());

    let mut fs = Knfs::new(
        vec![KnfsNode {
            id: "docs".into(),
            name: "Документы".into(),
            parent: Some("home".into()),
            kind: "folder".into(),
            ..KnfsNode::default()
        }],
        Some("desktop".into()),
    );

    let sub = fs.create("~/Документы/Проект", "folder", None, "home").unwrap();
    let note = fs
        .create(
            "Ёжик.txt",
            "text",
            Some("Тёмный лес".into()),
            &sub.id,
        )
        .unwrap();
    assert_eq!(fs.path(&note.id).unwrap(), "/home/guest/Документы/Проект/Ёжик.txt");

    // Moving folder into itself fails with EINVAL
    let err = fs.move_item("docs", &sub.id, "home").unwrap_err();
    assert_eq!(err.code, "EINVAL");

    // Copy + search with ё -> е folding
    let copy = fs.copy_item(&note.id, "docs", "home").unwrap();
    assert_ne!(copy.id, note.id);
    assert_eq!(fs.search("ежик").len(), 2);
    assert_eq!(fs.search("темный").len(), 2);

    // Trash & restore
    fs.trash(&sub.id, "home").unwrap();
    assert!(fs.get(&note.id, "home", false).is_err());
    fs.restore(&sub.id).unwrap();
    assert!(fs.get(&note.id, "home", false).is_ok());

    // KNFS 2: mkdirp, symlink, resolve, quota
    let deep = fs.mkdirp("Проекты/2026/GA", "home").unwrap();
    assert_eq!(fs.path(&deep.id).unwrap(), "/home/guest/Проекты/2026/GA");
    let link = fs.symlink(&note.id, "ежик-ссылка", "home").unwrap();
    assert_eq!(link.kind, "link");
    assert_eq!(fs.resolve(&link.id, "home").unwrap().id, note.id);
    let q = fs.quota();
    assert_eq!(q["version"], 2);
}

#[test]
fn backup_migration_and_merge() {
    assert_eq!(asset_path("./wallpaper.png"), "./assets/wallpapers/editorial.svg");
    assert_eq!(asset_path("./assets/wallpaper.png"), "./assets/wallpapers/editorial.svg");
    assert_eq!(asset_path("./assets/wallpaper.webp"), "./assets/wallpapers/editorial.svg");
    assert_eq!(asset_path("./other.png"), "./other.png");

    let mut legacy = json!({
        "schemaVersion": 1,
        "files": [
            { "id": "img1", "name": "Тихая форма.png", "parent": "home", "type": "image", "src": "./wallpaper.png" }
        ],
        "notes": [
            { "id": "n1", "title": "Old", "body": "Hello" }
        ],
        "settings": {
            "wallpaper": "mint",
            "accent": "#53724f",
            "waterSounds": true,
            "customWallpaper": "./assets/wallpaper.png"
        }
    });
    migrate_state(&mut legacy);
    assert_eq!(legacy["schemaVersion"], 7);
    assert_eq!(legacy["settings"]["wallpaper"], "dawn");
    assert_eq!(legacy["settings"]["accent"], "#4c6fff");
    assert_eq!(legacy["settings"]["uiSounds"], true);
    assert_eq!(legacy["settings"]["customWallpaper"], "./assets/wallpapers/editorial.svg");
    assert_eq!(legacy["files"][0]["src"], "./assets/wallpapers/editorial.svg");
    assert_eq!(legacy["files"][0]["name"], "Бумажный лист 7.0.svg");

    let mut target = json!({
        "schemaVersion": 6,
        "files": [],
        "notes": [],
        "tasks": [],
        "events": []
    });
    let incoming = json!({
        "files": [{ "id": "f1", "name": "a.txt", "parent": "home", "type": "text", "content": "hi" }],
        "notes": [{ "id": "n1", "title": "Note", "body": "Body", "fileId": "f1" }],
        "tasks": [{ "id": "t1", "title": "Task 1", "done": false, "due": "2026-12-27" }],
        "events": [{ "id": "e1", "title": "Meet", "date": "2026-12-27", "time": "10:00" }]
    });
    assert_eq!(merge_backup(&mut target, &incoming).unwrap(), 1);
    assert_eq!(merge_backup(&mut target, &incoming).unwrap(), 0); // idempotent!
    assert_eq!(target["notes"].as_array().unwrap().len(), 1);

    // prepare_restore rejects prototype pollution keys & schema too new
    assert!(prepare_restore(&json!({ "files": [], "notes": [], "schemaVersion": 999 })).is_err());
    assert!(prepare_restore(&json!({ "files": [], "notes": [], "__proto__": {} })).is_err());
}

#[test]
fn calculator_parity_all_modes() {
    assert_eq!(calculate("0.1+0.2", "rad", 0.0).unwrap(), "0.3");
    assert_eq!(calculate("2+3×4", "rad", 0.0).unwrap(), "14");
    assert_eq!(calculate("(2+3)×4", "rad", 0.0).unwrap(), "20");
    assert_eq!(calculate("2^3^2", "rad", 0.0).unwrap(), "512");
    assert_eq!(calculate("50%", "rad", 0.0).unwrap(), "0.5");
    assert_eq!(calculate("−5+2", "rad", 0.0).unwrap(), "-3");
    assert!(calculate("1÷0", "rad", 0.0).is_err());
    assert_eq!(calculate("sin(30)", "deg", 0.0).unwrap(), "0.5");
    assert_eq!(calculate("cos(90)", "deg", 0.0).unwrap(), "0");
    assert_eq!(calculate("asin(1)", "deg", 0.0).unwrap(), "90");
    assert_eq!(calculate("sin(π/2)", "rad", 0.0).unwrap(), "1");
    assert_eq!(calculate("5!", "rad", 0.0).unwrap(), "120");
    assert!(calculate("2.5!", "rad", 0.0).is_err());
    assert_eq!(calculate("∛(27)", "rad", 0.0).unwrap(), "3");
    assert_eq!(calculate("3(4+1)", "rad", 0.0).unwrap(), "15");
    assert_eq!(calculate("ans×2", "rad", 21.0).unwrap(), "42");
    assert_eq!(calculate("log(1000)+ln(e)", "rad", 0.0).unwrap(), "4");

    assert_eq!(calculate_programmer("FF+1", "hex").unwrap(), 256);
    assert_eq!(calculate_programmer("1010&0110", "bin").unwrap(), 2);
    assert_eq!(calculate_programmer("5|2", "dec").unwrap(), 7);
    assert_eq!(calculate_programmer("6^3", "dec").unwrap(), 5);
    assert_eq!(calculate_programmer("1<<4", "dec").unwrap(), 16);
    assert_eq!(calculate_programmer("7/2", "dec").unwrap(), 3);
    assert_eq!(calculate_programmer("~0", "dec").unwrap(), -1);
    assert!(calculate_programmer("9", "oct").is_err());
    assert_eq!(format_base(255, "hex").unwrap(), "FF");
    assert_eq!(format_base(-1, "hex").unwrap(), "FFFF FFFF FFFF FFFF");
    assert_eq!(format_base(10, "bin").unwrap(), "1010");
    assert_eq!(format_base(64, "oct").unwrap(), "100");

    assert_eq!(convert(1.0, "length", "km", "m").unwrap(), 1000.0);
    assert_eq!(convert(100.0, "temp", "c", "f").unwrap(), 212.0);
    assert_eq!(convert(0.0, "temp", "c", "k").unwrap(), 273.15);
    assert_eq!(convert(1.0, "data", "gb", "mb").unwrap(), 1024.0);
    assert_eq!(convert(36.0, "speed", "kmh", "ms").unwrap(), 10.0);
    assert_eq!(group_digits("1234567.5"), "1\u{2009}234\u{2009}567,5");
    assert_eq!(group_digits("-1000"), "-1\u{2009}000");
}

#[tokio::test]
async fn system_calc_workspace_and_hosted_agent_http() {
    let tmp = tempfile::tempdir().unwrap();
    let secret = "hosted-secret";
    let mut env = BTreeMap::new();
    env.insert(
        "KARRENTA_AGENT_USERS".to_string(),
        json!({ "bob": sha256_hex(secret.as_bytes()) }).to_string(),
    );
    env.insert(
        "UPSTASH_REDIS_REST_URL".to_string(),
        "https://example.upstash.io".to_string(),
    );
    env.insert("UPSTASH_REDIS_REST_TOKEN".to_string(), "tok".to_string());
    let access = PublicAccess::from_map(&env);
    let agent = AgentState::with_urls_and_access(
        4173,
        Some("k".into()),
        None,
        "http://127.0.0.1:9/chat".into(),
        "http://127.0.0.1:9/models".into(),
        Some(access),
    );
    let app = test_app(tmp.path().to_path_buf(), 4173, agent);

    // /system/health
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/health")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let health = body_json(res).await;
    assert_eq!(health["ok"], true);
    assert_eq!(health["engine"], "rust");

    // /system/info forbids foreign origin, succeeds on localhost
    let bad = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/info")
                .header(header::HOST, "127.0.0.1:4173")
                .header(header::ORIGIN, "https://evil.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad.status(), StatusCode::FORBIDDEN);

    let ok_info = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/info")
                .header(header::HOST, "127.0.0.1:4173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ok_info.status(), StatusCode::OK);
    let info = body_json(ok_info).await;
    assert_eq!(info["engine"], "rust");
    assert_eq!(info["port"], 4173);
    assert_eq!(info["removableDrives"], 1);

    // /agent/config reports requiresAuth=true in hosted mode, /agent/chat rejects unauth
    let cfg = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/agent/config")
                .header(header::HOST, "127.0.0.1:4173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(body_json(cfg).await["requiresAuth"], true);

    let unauth = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/agent/chat")
                .header(header::HOST, "127.0.0.1:4173")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json!({ "messages": [{ "role": "user", "content": "hi" }] }).to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(unauth.status(), StatusCode::UNAUTHORIZED);

    // /system/calc
    let calc_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/system/calc")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json!({ "mode": "science", "expression": "sin(30)+2^3", "angle": "deg" }).to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(calc_res.status(), StatusCode::OK);
    assert_eq!(body_json(calc_res).await["result"], "8.5");

    // /system/snapshots save + list
    let save = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/system/snapshots")
                .header(header::HOST, "127.0.0.1:4173")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "name": "snap-1",
                        "data": { "files": [], "notes": [], "schemaVersion": 1 }
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(save.status(), StatusCode::CREATED);

    let list = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/snapshots")
                .header(header::HOST, "127.0.0.1:4173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(list.status(), StatusCode::OK);
    assert_eq!(body_json(list).await["snapshots"][0]["name"], "snap-1");

    // /system/workspace/reconcile & /system/workspace/merge
    let rec = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/system/workspace/reconcile")
                .header(header::HOST, "127.0.0.1:4173")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "base": { "a": 1 }, "local": { "a": 2 }, "remote": { "a": 1 } })
                        .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(rec.status(), StatusCode::OK);
    assert_eq!(body_json(rec).await["merged"]["a"], 2);

    let mrg = app
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/system/workspace/merge")
                .header(header::HOST, "127.0.0.1:4173")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({
                        "target": { "files": [], "notes": [], "schemaVersion": 6 },
                        "incoming": {
                            "files": [{ "id": "x", "name": "hi.txt", "parent": "home", "type": "text", "content": "yo" }],
                            "notes": []
                        }
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(mrg.status(), StatusCode::OK);
    assert_eq!(body_json(mrg).await["importedFiles"], 1);
}

#[test]
fn build_release_check_matches_fixture_and_node_digest() {
    // 1. Self-contained tempdir fixture verifying generate, --check, and stale detection
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    std::fs::create_dir_all(root.join("web/core")).unwrap();
    std::fs::write(
        root.join("package.json"),
        "{\n  \"name\": \"test\",\n  \"version\": \"6.0.0\"\n}\n",
    )
    .unwrap();
    std::fs::write(
        root.join("release.config.json"),
        r#"{
  "channel": "WIP",
  "codename": "Мозаика",
  "dataSchema": 6,
  "history": [
    {
      "version": "6.0.0",
      "date": "2026-12-27",
      "changes": ["Initial"]
    }
  ]
}
"#,
    )
    .unwrap();
    std::fs::write(root.join("Start-Karrenta.cmd"), "@echo off\r\n").unwrap();
    std::fs::write(root.join("web/index.html"), "<h1>Hi</h1>\r\n").unwrap();
    std::fs::write(root.join("web/core/release.js"), "// old\n").unwrap();

    let generated = build_release(root, false).expect("generate release");
    assert_eq!(generated.label, "6.0.0 WIP");
    assert!(generated.build.starts_with("20261227."));
    let checked = build_release(root, true).expect("check release");
    assert_eq!(checked.build, generated.build);

    // Mutate web asset and ensure --check detects staleness
    std::fs::write(root.join("web/index.html"), "<h1>Changed</h1>\n").unwrap();
    assert!(build_release(root, true).is_err());

    // 2. Real repo read-only parity check against Node's SHA-256 digest & formatting
    let repo_root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .to_path_buf();
    let (manifest, config) = compute_release(&repo_root).expect("compute repo release");
    let outputs = render_release_outputs(&manifest, &config).expect("render outputs");
    // CHANGELOG.md does not depend on build hash; verify exact byte-for-byte match
    let existing_changelog = std::fs::read_to_string(repo_root.join("CHANGELOG.md"))
        .unwrap()
        .replace("\r\n", "\n");
    assert_eq!(outputs[2].1, existing_changelog);

    // Compare exact SHA-256 build ID with Node.js (read-only)
    if let Ok(out) = std::process::Command::new("node")
        .args([
            "-e",
            &format!(
                "import('node:fs/promises').then(async fs=>{{const c=await import('node:crypto'),p=await import('node:path'),r={};const pkg=JSON.parse(await fs.readFile(p.join(r,'package.json'),'utf8')),cfg=JSON.parse(await fs.readFile(p.join(r,'release.config.json'),'utf8'));const f=async(d,re)=>{{try{{return(await fs.readdir(p.join(r,d),{{recursive:true}})).map(n=>(d+'/'+n).replaceAll('\\\\','/')).filter(n=>re.test(n));}}catch{{return[];}}}};const h=c.createHash('sha256');for(const x of[...(await f('web',/\\.(js|css|html|svg|png|webp|woff|woff2)$/)).filter(n=>n!=='web/core/release.js'),...(await f('server',/\\.mjs$/)),...(await f('api',/\\.mjs$/)),'Start-Karrenta.cmd',...(await fs.readdir(r)).filter(n=>n.endsWith('.mjs')),'release.config.json'].sort()){{h.update(x);const b=await fs.readFile(p.join(r,x));h.update(/\\.(png|webp|woff|woff2)$/.test(x)?b:b.toString('utf8').replaceAll('\\r\\n','\\n'));}}h.update(pkg.version);process.stdout.write(cfg.history[0].date.replaceAll('-','')+'.'+h.digest('hex').slice(0,10));}})",
                serde_json::to_string(&repo_root.to_string_lossy().to_string()).unwrap()
            ),
        ])
        .output()
    {
        if out.status.success() {
            let node_build = String::from_utf8_lossy(&out.stdout).trim().to_string();
            assert_eq!(manifest.build, node_build, "Rust and Node build IDs must match");
        }
    }
}

#[tokio::test]
async fn telemetry_endpoints_middleware_and_sse() {
    let tmp = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(tmp.path().join("web")).unwrap();
    std::fs::write(tmp.path().join("web/index.html"), "<h1>Telemetry</h1>").unwrap();

    let agent = AgentState::with_urls_and_access(
        4174,
        None,
        None,
        "http://127.0.0.1:9/chat".into(),
        "http://127.0.0.1:9/models".into(),
        None,
    );
    let app = test_app(tmp.path().to_path_buf(), 4174, agent);

    // Hit calc, static, and system endpoints so middleware records subsystem counts
    let calc_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/system/calc")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "mode": "science", "expression": "2+2", "angle": "deg" }).to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(calc_res.status(), StatusCode::OK);

    let static_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/index.html")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(static_res.status(), StatusCode::OK);

    let health_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/health")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(health_res.status(), StatusCode::OK);

    // POST /system/telemetry/event appends event
    let ev_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/system/telemetry/event")
                .header(header::HOST, "127.0.0.1:4174")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "kind": "vitals", "label": "Client tick", "detail": { "fps": 60 } })
                        .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ev_res.status(), StatusCode::OK);
    let ev_json = body_json(ev_res).await;
    assert_eq!(ev_json["ok"], true);
    assert_eq!(ev_json["count"], 1);

    // GET /system/telemetry returns full snapshot with middleware counts and event
    let tel_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/telemetry")
                .header(header::HOST, "127.0.0.1:4174")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(tel_res.status(), StatusCode::OK);
    let tel = body_json(tel_res).await;
    assert_eq!(tel["engine"], "rust");
    assert!(tel["current"].is_object());
    assert!(tel["current"]["memTotal"].as_u64().unwrap() > 0);
    assert!(tel["history"].is_array());
    assert!(tel["storage"].is_object());
    assert_eq!(tel["events"].as_array().unwrap().len(), 1);
    assert_eq!(tel["events"][0]["kind"], "vitals");
    assert!(tel["http"]["total"].as_u64().unwrap() >= 4);
    assert_eq!(tel["http"]["bySubsystem"]["calc"], 1);
    assert_eq!(tel["http"]["bySubsystem"]["staticAssets"], 1);
    assert!(tel["http"]["bySubsystem"]["system"].as_u64().unwrap() >= 2);

    // GET /system/telemetry forbids foreign origin
    let bad = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/telemetry")
                .header(header::HOST, "127.0.0.1:4174")
                .header(header::ORIGIN, "https://evil.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad.status(), StatusCode::FORBIDDEN);

    // GET /system/telemetry/stream returns 200 text/event-stream
    let sse_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/telemetry/stream")
                .header(header::HOST, "127.0.0.1:4174")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(sse_res.status(), StatusCode::OK);
    let ct = sse_res
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    assert!(ct.contains("text/event-stream"), "expected SSE, got {ct}");

    // DELETE /system/telemetry clears history, events, and HTTP counters
    let del_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::DELETE)
                .uri("/system/telemetry")
                .header(header::HOST, "127.0.0.1:4174")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(del_res.status(), StatusCode::OK);
    assert_eq!(body_json(del_res).await["ok"], true);

    let after_res = app
        .oneshot(
            Request::builder()
                .uri("/system/telemetry")
                .header(header::HOST, "127.0.0.1:4174")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(after_res.status(), StatusCode::OK);
    let after = body_json(after_res).await;
    assert_eq!(after["events"].as_array().unwrap().len(), 0);
    assert_eq!(after["http"]["total"], 0);
    assert_eq!(after["http"]["bySubsystem"]["calc"], 0);
}
