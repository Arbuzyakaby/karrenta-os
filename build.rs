use std::{
    env,
    path::{Path, PathBuf},
    process::Command,
};

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());

    println!("cargo:rerun-if-changed=assets/karrenta.rc");
    println!("cargo:rerun-if-changed=assets/karrenta.ico");
    println!("cargo:rerun-if-changed=assets/frog.svg");
    println!("cargo:rerun-if-changed=assets/banner-8.0.svg");
    println!("cargo:rerun-if-changed=assets/banner-8.1.svg");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        compile_windows_resources(&manifest_dir, &out_dir);
    }
}

fn compile_windows_resources(manifest_dir: &Path, out_dir: &Path) {
    let assets_dir = manifest_dir.join("assets");
    let rc_path = assets_dir.join("karrenta.rc");
    if !rc_path.is_file() {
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

    let res_obj = out_dir.join("karrenta_res.o");
    for bin in ["windres", "windres.exe", "x86_64-w64-mingw32-windres"] {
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
}
