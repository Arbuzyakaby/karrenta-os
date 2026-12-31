//! Profile-local application catalog. Only Settings is part of the shell.
//! The installation record is separate from KNFS exports and window sessions.
use crate::{
    desktop::{AppId, KarrentaApp, ALL_APPS},
    knfs::atomic,
};
use eframe::egui;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{self, Read},
    path::{Path, PathBuf},
    sync::mpsc::{self, Receiver},
    time::Duration,
};

pub fn optional() -> impl Iterator<Item = AppId> {
    ALL_APPS.iter().copied().filter(|id| *id != AppId::Settings)
}

#[derive(Clone, Deserialize)]
struct Package {
    sha256: String,
    size: u64,
}
impl Package {
    fn filename(&self, id: AppId) -> String {
        format!("kos-{}-{}.kosapp", id.key(), &self.sha256[..16])
    }
    fn verify(&self, bytes: &[u8]) -> Result<(), String> {
        if bytes.len() as u64 != self.size || format!("{:x}", Sha256::digest(bytes)) != self.sha256
        {
            return Err("Пакет повреждён или от другой сборки".into());
        }
        Ok(())
    }
    fn read(&self, source: impl Read) -> Result<Vec<u8>, String> {
        let mut bytes = Vec::new();
        source
            .take(self.size + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        self.verify(&bytes)?;
        Ok(bytes)
    }
}

#[derive(Clone, Default)]
pub struct Catalog {
    specs: HashMap<String, Package>,
    mirror: PathBuf,
    url: String,
}
impl Catalog {
    /// # Safety
    /// The table must be a build-time constant generated from the exact same
    /// Rust build as the executable. Never use a downloaded or editable table.
    pub unsafe fn from_build(json: &'static str) -> Self {
        let specs: HashMap<String, Package> = serde_json::from_str(json).expect("build catalog");
        assert!(optional().all(
            |id| specs.get(id.key()).is_some_and(|p| p.sha256.len() == 64
                && p.sha256.bytes().all(|c| c.is_ascii_hexdigit())
                && p.size > 0
                && p.size <= 64 * 1024 * 1024)
        ));
        Self {
            specs,
            mirror: std::env::current_exe()
                .expect("executable")
                .with_file_name("KOS-Packages"),
            url: format!(
                "https://github.com/Arbuzyakaby/karrenta-os/releases/download/v{}",
                env!("CARGO_PKG_VERSION")
            ),
        }
    }
    fn get(&self, id: AppId) -> Result<&Package, String> {
        self.specs
            .get(id.key())
            .ok_or_else(|| "Нет каталога для этой сборки. Запустите bundle.ps1".to_string())
    }
    fn fetch(&self, id: AppId) -> Result<Vec<u8>, String> {
        let pkg = self.get(id)?;
        let name = pkg.filename(id);
        match fs::File::open(self.mirror.join(&name)) {
            Ok(f) => return pkg.read(f),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.to_string()),
        }
        let client = reqwest::blocking::Client::builder()
            .https_only(!cfg!(test))
            .user_agent(concat!("KarrentaOS/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(60))
            .build()
            .map_err(|e| e.to_string())?;
        let response = client
            .get(format!("{}/{name}", self.url))
            .send()
            .map_err(|_| "Нет соединения с каталогом".to_string())?
            .error_for_status()
            .map_err(|e| format!("Пакет недоступен ({})", e.status().unwrap_or_default()))?;
        pkg.read(response)
    }
}

type Renderer = fn(&mut KarrentaApp, &mut egui::Ui, AppId) -> bool;
#[cfg(windows)]
fn load(pkg: &Package, path: &Path) -> Result<Renderer, String> {
    use libloading::os::windows::{Library, LOAD_LIBRARY_SEARCH_SYSTEM32};
    use std::os::windows::fs::OpenOptionsExt;
    // Keep an exclusive-against-writes handle from verification through LoadLibrary.
    let path = path.canonicalize().map_err(|e| e.to_string())?;
    let file = fs::OpenOptions::new()
        .read(true)
        .share_mode(1)
        .open(&path)
        .map_err(|e| e.to_string())?;
    pkg.read(&file)?;
    // SAFETY: only exact content pinned by the host build can reach this call.
    // The Rust ABI is private to this build, not a third-party plugin API.
    // Keep libraries mapped for the lifetime of egui, including cached callbacks.
    unsafe {
        let lib = Library::load_with_flags(path, LOAD_LIBRARY_SEARCH_SYSTEM32)
            .map_err(|e| e.to_string())?;
        let render = *lib
            .get::<Renderer>(b"kos_render_v1\0")
            .map_err(|e| e.to_string())?;
        std::mem::forget(lib);
        Ok(render)
    }
}
#[cfg(not(windows))]
fn load(_: &Package, _: &Path) -> Result<Renderer, String> {
    Err("Пакеты предназначены для Windows".into())
}

#[derive(Default, Serialize, Deserialize)]
struct Record {
    // An empty selection is a completed decision, not a first-run signal.
    chosen: Vec<AppId>,
    #[serde(default)]
    versions: HashMap<String, String>,
}
fn read_record(profile: &Path) -> Result<(Record, bool), String> {
    let state = profile.with_file_name("applications.json");
    match fs::read(&state) {
        Ok(bytes) => {
            let mut r: Record = serde_json::from_slice(&bytes)
                .map_err(|_| "Не удалось прочитать applications.json".to_string())?;
            let mut seen = HashSet::new();
            r.chosen
                .retain(|id| *id != AppId::Settings && seen.insert(*id));
            Ok((r, false))
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            let old = profile.try_exists().map_err(|e| e.to_string())?
                || profile
                    .with_file_name("workspace-7.9.json")
                    .try_exists()
                    .map_err(|e| e.to_string())?;
            let mut r = Record::default();
            if old {
                r.chosen = optional().collect()
            }
            // Claim the single presentation before drawing the first frame.
            // Closing the window or quitting without a selection means skip.
            write_record(&state, &r)?;
            Ok((r, !old))
        }
        Err(e) => Err(e.to_string()),
    }
}
fn write_record(path: &Path, r: &Record) -> Result<(), String> {
    atomic(
        path,
        &serde_json::to_vec_pretty(r).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}

type Delivery = (AppId, Result<Vec<u8>, String>);
pub struct Store {
    path: PathBuf,
    catalog: Catalog,
    record: Record,
    renderers: HashMap<AppId, Renderer>,
    queue: Vec<AppId>,
    worker: Option<Receiver<Delivery>>,
    pub first: bool,
    pub manual: bool,
    pub selection: HashSet<AppId>,
    pub failures: HashMap<AppId, String>,
    pub problem: Option<String>,
    pub total: usize,
}
impl Store {
    pub fn open(profile: &Path, catalog: Catalog) -> Self {
        let (record, first, problem) = match read_record(profile) {
            Ok((r, first)) => (r, first, None),
            Err(e) => (Record::default(), false, Some(e)),
        };
        let mut store = Self {
            path: profile.with_file_name("applications.json"),
            catalog,
            record,
            first,
            problem,
            renderers: HashMap::new(),
            queue: Vec::new(),
            worker: None,
            manual: false,
            selection: HashSet::new(),
            failures: HashMap::new(),
            total: 0,
        };
        let mut downloads = Vec::new();
        for id in store.record.chosen.clone() {
            match store.activate(id) {
                Ok(()) => {}
                Err(e) => {
                    if store
                        .catalog
                        .get(id)
                        .is_ok_and(|p| store.record.versions.get(id.key()) != Some(&p.sha256))
                    {
                        downloads.push(id)
                    } else {
                        store.failures.insert(id, e);
                    }
                }
            }
        }
        if !downloads.is_empty() {
            store.start(downloads)
        }
        store
    }
    pub fn has(&self, id: AppId) -> bool {
        id == AppId::Settings || self.renderers.contains_key(&id)
    }
    pub fn visible(&self) -> Vec<AppId> {
        ALL_APPS
            .iter()
            .copied()
            .filter(|id| self.has(*id))
            .collect()
    }
    pub fn busy(&self) -> bool {
        !self.queue.is_empty()
    }
    pub fn pending(&self, id: AppId) -> bool {
        self.queue.contains(&id)
    }
    pub fn remaining(&self) -> usize {
        self.queue.len()
    }
    pub fn size(&self, id: AppId) -> u64 {
        self.catalog.get(id).map(|p| p.size).unwrap_or_default()
    }
    pub fn sha256(&self, id: AppId) -> Option<&str> {
        self.catalog.get(id).ok().map(|p| p.sha256.as_str())
    }
    pub fn install_one(&mut self, id: AppId) -> Result<(), String> {
        if id == AppId::Settings {
            return Ok(());
        }
        if self.has(id) {
            return Err("Приложение уже установлено".into());
        }
        if self.busy() {
            return Err("Дождитесь завершения текущей установки".into());
        }
        if self.problem.is_some() {
            return Err("Хранилище приложений недоступно".into());
        }
        self.start(vec![id]);
        Ok(())
    }
    pub fn install_all(&mut self) -> Result<usize, String> {
        if self.busy() {
            return Err("Дождитесь завершения текущей установки".into());
        }
        let missing: Vec<AppId> = optional().filter(|id| !self.has(*id)).collect();
        let count = missing.len();
        if count > 0 {
            self.start(missing);
        }
        Ok(count)
    }
    pub fn uninstall(&mut self, id: AppId) -> Result<(), String> {
        if id == AppId::Settings {
            return Err("Настройки встроены в ядро и не могут быть удалены".into());
        }
        if !self.has(id) && !self.record.chosen.contains(&id) {
            return Err("Приложение не установлено".into());
        }
        self.renderers.remove(&id);
        self.record.chosen.retain(|x| *x != id);
        self.record.versions.remove(id.key());
        self.failures.remove(&id);
        write_record(&self.path, &self.record)?;
        if let Ok(dst) = self.destination(id) {
            let _ = fs::remove_file(dst);
        }
        Ok(())
    }
    pub fn verify_installed(&self) -> Vec<(AppId, Result<String, String>)> {
        optional()
            .filter(|id| self.has(*id))
            .map(|id| {
                let res = match (self.catalog.get(id), self.destination(id)) {
                    (Ok(pkg), Ok(path)) if path.is_file() => match fs::File::open(&path) {
                        Ok(f) => pkg.read(f).map(|_| pkg.sha256[..16].to_string()),
                        Err(e) => Err(e.to_string()),
                    },
                    (Ok(pkg), _) => Ok(format!("fixture:{}", &pkg.sha256[..12])),
                    (Err(_), _) => Ok("builtin/fixture".into()),
                };
                (id, res)
            })
            .collect()
    }
    fn destination(&self, id: AppId) -> Result<PathBuf, String> {
        Ok(self
            .path
            .with_file_name("Apps")
            .join(self.catalog.get(id)?.filename(id)))
    }
    fn activate(&mut self, id: AppId) -> Result<(), String> {
        let path = self.destination(id)?;
        if !path.is_file() {
            return Err("Установка не завершена".into());
        }
        let renderer = load(self.catalog.get(id)?, &path)?;
        self.renderers.insert(id, renderer);
        self.failures.remove(&id);
        Ok(())
    }
    fn start(&mut self, ids: Vec<AppId>) {
        if self.busy() || self.problem.is_some() {
            return;
        }
        for &id in &ids {
            if !self.record.chosen.contains(&id) {
                self.record.chosen.push(id)
            }
            if let Ok(pkg) = self.catalog.get(id) {
                self.record
                    .versions
                    .insert(id.key().into(), pkg.sha256.clone());
            }
        }
        if let Err(e) = write_record(&self.path, &self.record) {
            self.problem = Some(e);
            return;
        }
        self.first = false;
        self.selection.clear();
        for id in &ids {
            self.failures.remove(id);
        }
        self.total = ids.len();
        self.queue = ids.clone();
        if ids.is_empty() {
            self.manual = false;
            return;
        }
        let (tx, rx) = mpsc::channel();
        self.worker = Some(rx);
        let source = self.catalog.clone();
        std::thread::spawn(move || {
            for id in ids {
                if tx.send((id, source.fetch(id))).is_err() {
                    break;
                }
            }
        });
    }
    pub fn install_selected(&mut self) {
        let ids = optional()
            .filter(|id| self.selection.contains(id) && !self.has(*id))
            .collect();
        self.start(ids);
    }
    pub fn skip(&mut self) {
        self.first = false;
        self.manual = false;
        self.selection.clear();
    }
    fn accept(&mut self, id: AppId, bytes: Vec<u8>) -> Result<(), String> {
        let pkg = self.catalog.get(id)?;
        pkg.verify(&bytes)?;
        let dst = self.destination(id)?;
        let already_valid = fs::File::open(&dst).ok().is_some_and(|f| pkg.read(f).is_ok());
        if !already_valid {
            atomic(&dst, &bytes).map_err(|e| e.to_string())?;
        }
        self.activate(id)
    }
    pub fn poll(&mut self) {
        while let Some(rx) = &self.worker {
            let (id, delivery) = match rx.try_recv() {
                Ok(msg) => msg,
                Err(mpsc::TryRecvError::Empty) => return,
                Err(mpsc::TryRecvError::Disconnected) => {
                    for id in self.queue.drain(..) {
                        self.failures.insert(id, "Загрузка прервана".into());
                    }
                    self.worker = None;
                    break;
                }
            };
            let result = delivery.and_then(|bytes| self.accept(id, bytes));
            if let Err(e) = result {
                self.failures.insert(id, e);
            }
            self.queue.retain(|other| *other != id);
            if self.queue.is_empty() {
                self.worker = None;
            }
        }
    }
    pub fn render(app: &mut KarrentaApp, ui: &mut egui::Ui, id: AppId) {
        crate::panels::style(ui,id);
        if id == AppId::Settings {
            crate::apps::render_settings(app, ui)
        } else if let Some(draw) = app.store.renderers.get(&id).copied() {
            if draw(app, ui, id) {
                app.data.save();
            }
        } else if app.store.pending(id) {
            ui.label("Идёт установка…");
        }
    }
    /// In-process fixtures for UI tests and the inspection example only.
    #[doc(hidden)]
    pub(crate) fn fixture(
        &mut self,
        id: AppId,
        draw: fn(&mut KarrentaApp, &mut egui::Ui, AppId) -> bool,
    ) {
        if id != AppId::Settings {
            self.renderers.insert(id, draw);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{BufRead, BufReader, Write},
        net::TcpListener,
    };
    fn profile(case: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "karrenta-{}-{}-{case}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        dir.join("workspace-8.0.json")
    }

    #[test]
    fn first_is_consumed_even_when_closed_before_confirmation() {
        let path = profile("quit");
        let mut first = Store::open(&path, Catalog::default());
        assert!(first.first);
        assert_eq!(first.visible(), [AppId::Settings]);
        assert!(first.selection.is_empty() && !first.busy());
        first.selection.insert(AppId::Games);
        drop(first);
        assert!(!path.exists());
        for _ in 0..3 {
            let next = Store::open(&path, Catalog::default());
            assert!(!next.first && !next.busy() && next.selection.is_empty());
            assert_eq!(next.visible(), [AppId::Settings]);
        }
    }

    #[test]
    fn skipping_or_confirming_zero_never_reopens_setup() {
        for skip in [true, false] {
            let path = profile("skip");
            let mut s = Store::open(&path, Catalog::default());
            assert!(s.first);
            if skip {
                s.skip()
            } else {
                s.install_selected()
            }
            assert!(!s.first && !s.busy());
            assert!(!path.with_file_name("Apps").exists());
            let next = Store::open(&path, Catalog::default());
            assert!(!next.first && !next.manual && !next.busy());
            assert_eq!(next.visible(), [AppId::Settings]);
        }
    }

    #[test]
    fn existing_profiles_keep_previous_set_without_setup() {
        for old in ["workspace-7.9.json", "workspace-8.0.json"] {
            let path = profile("legacy");
            fs::write(path.with_file_name(old), b"{}").unwrap();
            let (r, first) = read_record(&path).unwrap();
            assert!(!first);
            assert_eq!(r.chosen, optional().collect::<Vec<_>>());
            assert!(!read_record(&path).unwrap().1);
            assert_eq!(fs::read(path.with_file_name(old)).unwrap(), b"{}");
        }
    }

    #[test]
    fn damaged_state_never_becomes_a_new_profile() {
        let path = profile("bad-record");
        let state = path.with_file_name("applications.json");
        fs::write(&state, b"{").unwrap();
        let s = Store::open(&path, Catalog::default());
        assert!(s.problem.is_some() && !s.first && !s.busy());
        assert_eq!(s.visible(), [AppId::Settings]);
        assert_eq!(fs::read(state).unwrap(), b"{");
    }

    fn catalog(path: &Path, bytes: &[u8]) -> Catalog {
        let pkg = Package {
            size: bytes.len() as u64,
            sha256: format!("{:x}", Sha256::digest(bytes)),
        };
        Catalog {
            specs: optional()
                .map(|id| (id.key().to_owned(), pkg.clone()))
                .collect(),
            mirror: path.with_file_name("mirror"),
            url: String::new(),
        }
    }

    #[test]
    fn only_selected_package_is_requested_and_interruption_does_not_repeat() {
        let path = profile("http");
        let bytes = b"test payload";
        let mut catalog = catalog(&path, bytes);
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        catalog.url = format!("http://{}", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let (mut client, _) = listener.accept().unwrap();
            let mut line = String::new();
            BufReader::new(&client).read_line(&mut line).unwrap();
            write!(
                client,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                bytes.len()
            )
            .unwrap();
            client.write_all(bytes).unwrap();
            line
        });
        let mut s = Store::open(&path, catalog.clone());
        assert!(s.first && !s.busy());
        s.selection.extend([AppId::Notes, AppId::Settings]);
        s.install_selected();
        assert_eq!(s.queue, [AppId::Notes]);
        assert!(!s.first);
        // Inspect transport without ever mapping a test payload as native code.
        let (id, delivery) = s
            .worker
            .take()
            .unwrap()
            .recv_timeout(Duration::from_secs(8))
            .unwrap();
        assert_eq!(id, AppId::Notes);
        assert_eq!(delivery.unwrap(), bytes);
        assert!(server.join().unwrap().starts_with("GET /kos-notes-"));
        drop(s);
        let next = Store::open(&path, catalog);
        assert_eq!(next.record.chosen, [AppId::Notes]);
        assert!(next.failures.contains_key(&AppId::Notes));
        assert!(!next.busy() && !next.first);
        assert_eq!(next.visible(), [AppId::Settings]);
    }

    #[test]
    fn rejects_corruption_and_retries_only_on_request() {
        let path = profile("bad");
        let cat = catalog(&path, b"good");
        let id = AppId::Focus;
        let pkg = cat.get(id).unwrap();
        assert!(pkg.read(&b"goodtoo long"[..]).is_err());
        assert!(pkg.read(&b"go"[..]).is_err());
        fs::create_dir(&cat.mirror).unwrap();
        fs::write(cat.mirror.join(pkg.filename(id)), b"oops").unwrap();
        for first in [true, false] {
            let mut s = Store::open(&path, cat.clone());
            assert_eq!(s.first, first);
            assert!(!s.busy());
            s.selection.insert(id);
            s.install_selected();
            for _ in 0..200 {
                s.poll();
                if !s.busy() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(5));
            }
            assert!(s.failures.contains_key(&id) && !s.busy());
            assert!(!s.destination(id).unwrap().exists());
            assert_eq!(s.visible(), [AppId::Settings]);
        }
    }
}
