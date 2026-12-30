use std::{
    env, fs,
    io::Write,
    path::{Path, PathBuf},
    process::Command,
};

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());

    println!("cargo:rerun-if-changed=assets/karrenta.rc");
    println!("cargo:rerun-if-changed=assets/karrenta.ico");
    println!("cargo:rerun-if-changed=../web");
    println!("cargo:rerun-if-changed=../web/index.html");
    println!("cargo:rerun-if-changed=../web/styles/mosaic-7.css");
    println!("cargo:rerun-if-changed=../web/release.json");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        compile_windows_resources(&manifest_dir, &out_dir);
    }

    if env::var_os("CARGO_FEATURE_DESKTOP").is_some() {
        generate_embedded_web(&manifest_dir, &out_dir);
    }
}

fn compile_windows_resources(manifest_dir: &Path, out_dir: &Path) {
    let assets_dir = manifest_dir.join("assets");
    let rc_path = assets_dir.join("karrenta.rc");
    if !rc_path.is_file() {
        println!("cargo:warning=Missing Windows resource file: {}", rc_path.display());
        return;
    }

    let target_env = env::var("CARGO_CFG_TARGET_ENV").unwrap_or_default();

    if target_env == "msvc" {
        let res_path = out_dir.join("karrenta.res");
        let status = Command::new("rc.exe")
            .args([
                "/nologo",
                "/fo",
                &res_path.to_string_lossy(),
                "/I",
                &assets_dir.to_string_lossy(),
                &rc_path.to_string_lossy(),
            ])
            .status();
        if matches!(status, Ok(s) if s.success()) {
            println!("cargo:rustc-link-arg={}", res_path.display());
            return;
        }
    }

    // GNU toolchain (x86_64-pc-windows-gnu) or fallback to windres
    let res_obj = out_dir.join("karrenta_res.o");
    let windres_candidates = ["windres", "windres.exe", "x86_64-w64-mingw32-windres"];
    for bin in windres_candidates {
        let status = Command::new(bin)
            .args([
                "-i",
                &rc_path.to_string_lossy(),
                "-o",
                &res_obj.to_string_lossy(),
                "-O",
                "coff",
                "-I",
                &assets_dir.to_string_lossy(),
                "-c",
                "65001",
            ])
            .status();
        if matches!(status, Ok(s) if s.success()) {
            println!("cargo:rustc-link-arg={}", res_obj.display());
            return;
        }
    }

    println!("cargo:warning=Could not compile Windows icon/version resource (neither windres nor rc.exe succeeded)");
}

fn collect_web_files(root: &Path, dir: &Path, out: &mut Vec<(String, PathBuf)>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut items: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
    items.sort();

    for path in items {
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        // Skip hidden files/directories and the 7MB release zip archive
        if name.starts_with('.') || name.eq_ignore_ascii_case("karrenta-windows.zip") {
            continue;
        }
        if path.is_dir() {
            collect_web_files(root, &path, out);
        } else if path.is_file() {
            if let Ok(rel) = path.strip_prefix(root) {
                let rel_str = rel.to_string_lossy().replace('\\', "/");
                out.push((rel_str, path));
            }
        }
    }
}

fn generate_embedded_web(manifest_dir: &Path, out_dir: &Path) {
    let web_root = manifest_dir
        .parent()
        .map(|p| p.join("web"))
        .unwrap_or_else(|| manifest_dir.join("../web"));
    let web_root_canon = fs::canonicalize(&web_root).unwrap_or(web_root);

    let mut files = Vec::new();
    if web_root_canon.is_dir() {
        collect_web_files(&web_root_canon, &web_root_canon, &mut files);
    }

    let dest_path = out_dir.join("embedded_web.rs");
    let mut f = fs::File::create(&dest_path).expect("Failed to create embedded_web.rs");

    writeln!(f, "pub fn get_embedded_asset(rel_path: &str) -> Option<&'static [u8]> {{").unwrap();
    writeln!(f, "    match rel_path {{").unwrap();
    for (rel, abs) in &files {
        // Strip \\?\ prefix from Windows canonicalized paths so include_bytes! works cleanly
        let abs_str = abs.to_string_lossy();
        let clean_abs = abs_str.strip_prefix(r"\\?\").unwrap_or(&abs_str);
        writeln!(f, "        {rel:?} => Some(include_bytes!({clean_abs:?})),").unwrap();
    }
    writeln!(f, "        _ => None,").unwrap();
    writeln!(f, "    }}").unwrap();
    writeln!(f, "}}").unwrap();
}
