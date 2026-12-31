//! MCP over stdio. The GUI owns all state. Only an explicitly enabled
//! session accepts authenticated, bounded loopback calls from the bridge.
use crate::{
    desktop::KarrentaApp,
    knfs::{self, FileKind, WorkspaceData},
    soul::VERSION,
};
use eframe::egui;
use serde_json::{json, Value};
use std::{
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, TcpListener, TcpStream},
    path::PathBuf,
    sync::mpsc,
    time::{Duration, Instant},
};
const LIMIT: u64 = 2 * 1024 * 1024;
const WAIT: Duration = Duration::from_secs(8);
type Answer = Result<Value, String>;
type Call = (Value, mpsc::Sender<Answer>, Instant);

fn endpoint() -> io::Result<PathBuf> {
    WorkspaceData::storage_path()
        .map(|p| p.with_file_name("mcp-session.json"))
        .ok_or_else(|| io::Error::other("No profile"))
}
fn read_message(stream: &TcpStream) -> io::Result<Value> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    let mut buf = Vec::new();
    BufReader::new(stream.take(LIMIT * 4)).read_until(b'\n', &mut buf)?;
    if buf.last() != Some(&b'\n') {
        return Err(io::Error::other("Incomplete or oversized desktop message"));
    }
    Ok(serde_json::from_slice(&buf)?)
}
fn forward(req: &Value) -> io::Result<Value> {
    let (port, key): (u16, String) = serde_json::from_slice(&fs::read(endpoint()?)?)?;
    let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port))?;
    stream.set_write_timeout(Some(WAIT))?;
    writeln!(stream, "{}", json!([key, req]))?;
    read_message(&stream)
}
#[derive(Default)]
pub struct Bridge {
    session: Option<Session>,
    write: bool,
}
struct Session {
    rx: mpsc::Receiver<Call>,
    stop: mpsc::Sender<()>,
    path: PathBuf,
}
impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.stop.send(());
        let _ = fs::remove_file(&self.path);
    }
}
impl Session {
    fn start(ctx: egui::Context) -> io::Result<Self> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
        listener.set_nonblocking(true)?;
        let key = format!("{:032x}", rand::random::<u128>());
        let path = endpoint()?;
        knfs::atomic(
            &path,
            &serde_json::to_vec(&(listener.local_addr()?.port(), &key))?,
        )?;
        let (tx, rx) = mpsc::channel();
        let (stop, signal) = mpsc::channel();
        std::thread::spawn(move || {
            while signal.recv_timeout(Duration::from_millis(40))
                == Err(mpsc::RecvTimeoutError::Timeout)
            {
                let Ok((mut stream, _)) = listener.accept() else {
                    continue;
                };
                if stream.set_nonblocking(false).is_err()
                    || stream.set_write_timeout(Some(WAIT)).is_err()
                {
                    continue;
                }
                let Ok(msg) = read_message(&stream) else {
                    continue;
                };
                if msg[0].as_str() != Some(&key) {
                    continue;
                }
                let (reply, received) = mpsc::channel();
                if tx.send((msg[1].clone(), reply, Instant::now())).is_err() {
                    break;
                }
                ctx.request_repaint();
                let result = received
                    .recv_timeout(WAIT)
                    .unwrap_or_else(|_| Err("Session timed out".into()));
                let Ok(mut response) = serde_json::to_vec(&result) else {
                    continue;
                };
                if response.len() >= LIMIT as usize * 4 {
                    response = br#"{"Err":"Result exceeds 8 MiB"}"#.to_vec();
                }
                response.push(b'\n');
                let _ = stream.write_all(&response);
            }
        });
        Ok(Self { rx, stop, path })
    }
}
pub fn settings(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    ui.horizontal_wrapped(|ui| {
        ui.label("MCP · до выхода");
        if app.mcp.session.is_some() {
            if ui.button("Отключить MCP").clicked() {
                app.mcp = Bridge::default();
            } else {
                ui.checkbox(&mut app.mcp.write, "Разрешить изменения и команды krsh");
            }
        } else if ui.button("Включить чтение").clicked() {
            match Session::start(ui.ctx().clone()) {
                Ok(s) => app.mcp.session = Some(s),
                Err(e) => app.push_toast(e.to_string()),
            }
        }
        if ui.button("Копировать путь к EXE").clicked() {
            if let Ok(p) = std::env::current_exe() {
                ui.ctx().copy_text(p.display().to_string());
            }
        }
    });
    ui.small(
        "Локальные агенты смогут читать файлы KNFS, задачи и заметки. Запуск с аргументом --mcp.",
    );
}
pub fn poll(app: &mut KarrentaApp, _ctx: &egui::Context) {
    let Some(session) = &app.mcp.session else {
        return;
    };
    if let Ok((req, reply, start)) = session.rx.try_recv() {
        let result = if start.elapsed() >= WAIT
            || app.restore.is_some()
            || app.store.first
            || app.store.manual
        {
            Err("Desktop unavailable".into())
        } else {
            execute(app, &req)
        };
        let _ = reply.send(result);
    }
}

// Each parameter is a required string. Read permissions are enforced again in the GUI.
struct Tool(&'static str, &'static str, &'static [&'static str], bool);
const TOOLS: &[Tool] = &[
    Tool(
        "status",
        "Version, installed apps, open windows, settings and desktop layout",
        &[],
        true,
    ),
    Tool(
        "files",
        "KNFS metadata including trash. Root id is home",
        &[],
        true,
    ),
    Tool(
        "read_text",
        "Read live KNFS UTF-8 text by id",
        &["id"],
        true,
    ),
    Tool("notes", "List notes with bodies and ids", &[], true),
    Tool("tasks", "List tasks and ids", &[], true),
    Tool(
        "packages",
        "KPM list of available and installed packages",
        &[],
        true,
    ),
    Tool(
        "new_file",
        "Create KNFS UTF-8 file in a folder by id",
        &["parent", "name", "text"],
        false,
    ),
    Tool(
        "mkdir",
        "Create KNFS folder by parent id",
        &["parent", "name"],
        false,
    ),
    Tool(
        "write_text",
        "Replace KNFS text preserving revision history",
        &["id", "text"],
        false,
    ),
    Tool(
        "move",
        "Move or rename KNFS entry",
        &["id", "parent", "name"],
        false,
    ),
    Tool("trash", "Move live KNFS entry to trash", &["id"], false),
    Tool("restore", "Restore trashed entry", &["id"], false),
    Tool(
        "save_note",
        "Create (id=new) or edit a note",
        &["id", "title", "body"],
        false,
    ),
    Tool(
        "save_task",
        "Create (id=new) or edit task, done=true or false",
        &["id", "text", "done"],
        false,
    ),
    Tool(
        "open",
        "Open installed app using key from status",
        &["app"],
        false,
    ),
    Tool(
        "shortcut",
        "Position shortcut using x,y from 0 to 1 on full desktop",
        &["app", "x", "y"],
        false,
    ),
    Tool("shape", "Add random shape on full desktop", &[], false),
    Tool(
        "krsh",
        concat!("Run one KOS command. help, ps, snap ID left|right|full|free, min, max, tile, ",
 "theme, wallpaper, lang, accent, lamps, kpm install NAME, backup, sysinfo. No host shell."),
        &["command"],
        false,
    ),
];
fn validate(req: &Value) -> Result<bool, String> {
    let name = req["name"].as_str().ok_or("Missing name")?;
    let Tool(_, _, params, read) = TOOLS.iter().find(|t| t.0 == name).ok_or("Unknown tool")?;
    let args = &req["arguments"];
    if req.get("arguments").is_some_and(|v| !v.is_object())
        || params.iter().any(|k| !args[*k].is_string())
        || args.as_object().map_or(0, |v| v.len()) != params.len()
    {
        return Err("Invalid arguments".into());
    }
    Ok(*read)
}
fn execute(app: &mut KarrentaApp, req: &Value) -> Answer {
    let read = validate(req)?;
    if !read && (!app.mcp.write || app.locked) {
        return Err("Enable changes in KOS Settings first".into());
    }
    let name = req["name"].as_str().ok_or("Missing name")?;
    let arg = |k: &str| req["arguments"][k].as_str().unwrap_or("");
    let id = arg("id");
    let text = arg("text");
    let parent = arg("parent");
    let file = arg("name");
    let data = &mut app.data;
    if matches!(name, "read_text" | "write_text" | "move" | "trash")
        && (!data.live(id) || data.entry(id).is_none())
    {
        return Err("No such live entry".into());
    }
    match name {
        "status" => {
            let apps = app
                .store
                .visible()
                .iter()
                .map(|a| a.key())
                .collect::<Vec<_>>();
            let windows = app
                .panes
                .iter()
                .map(|p| {
                    json!({
                    "id":p.id,"app":p.kind.key(),"layout":p.mode,"minimized":p.minimized
                    })
                })
                .collect::<Vec<_>>();
            return Ok(json!({"version":VERSION,"settings":data.settings,
 "apps":apps,"windows":windows,"write":app.mcp.write && !app.locked}));
        }
        "files" => {
            return Ok(json!(data
                .files
                .iter()
                .map(|f| json!({
                "id":f.id,"parent":f.parent,"name":f.name,"kind":f.kind,"deleted":f.deleted
                }))
                .collect::<Vec<_>>()))
        }
        "notes" => return Ok(json!(data.notes)),
        "tasks" => return Ok(json!(data.tasks)),
        "packages" => return Ok(json!(crate::kpm::run_kpm_cli(app, &["list"]))),
        "read_text" | "write_text" => {
            let f = data
                .files
                .iter_mut()
                .find(|f| f.id == id && f.kind == FileKind::Text)
                .ok_or("Not a text file")?;
            if name == "read_text" {
                return Ok(json!(f.content));
            }
            if text.len() > 1048576 {
                return Err("Text exceeds 1 MiB".into());
            }
            f.edit(text.into(), true);
        }
        "new_file" | "mkdir" => {
            data.check(parent, file, "")?;
            if text.len() > 1048576 {
                return Err("Text exceeds 1 MiB".into());
            }
            let id = data.create_entry(
                parent,
                file,
                if name == "mkdir" {
                    FileKind::Folder
                } else {
                    FileKind::Text
                },
                text,
            );
            data.save();
            return Ok(json!({"id":id}));
        }
        "move" => data.relocate(id, parent, file)?,
        "trash" => data.soft_delete(id),
        "restore" => {
            if !data.entry(id).is_some_and(|f| f.deleted) {
                return Err("Not in trash".into());
            }
            data.restore(id);
        }
        "save_note" => {
            let now = chrono::Utc::now();
            let new = id == "new";
            let id = if new {
                format!("note_{}", rand::random::<u64>())
            } else {
                id.to_owned()
            };
            if new {
                data.notes.push(crate::notes::Note {
                    id: id.clone(),
                    title: String::new(),
                    body: String::new(),
                    pinned: false,
                    updated_at: 0,
                });
            }
            let note = data
                .notes
                .iter_mut()
                .find(|n| n.id == id)
                .ok_or("Unknown note")?;
            note.title = arg("title").into();
            note.body = arg("body").into();
            note.updated_at = now.timestamp();
            data.save();
            return Ok(json!({"id":id}));
        }
        "save_task" => {
            let done = arg("done").parse::<bool>().map_err(|_| "Invalid done")?;
            let new = id == "new";
            let id = if new {
                format!("t_{}", rand::random::<u64>())
            } else {
                id.to_owned()
            };
            if new {
                data.tasks.push(knfs::TaskItem {
                    id: id.clone(),
                    text: text.into(),
                    done,
                });
            } else {
                let t = data
                    .tasks
                    .iter_mut()
                    .find(|t| t.id == id)
                    .ok_or("Unknown task")?;
                t.text = text.into();
                t.done = done;
            }
            data.save();
            return Ok(json!({"id":id}));
        }
        "open" | "shortcut" => {
            let a = crate::kpm::app_by_name(arg("app"))
                .filter(|a| app.store.has(*a))
                .ok_or("App unavailable")?;
            if name == "open" {
                if data.settings.terminal_only {
                    return Err("GUI disabled".into());
                }
                app.open_app(a);
                return Ok(json!("queued"));
            }
            let coord = |k| {
                arg(k)
                    .parse::<f32>()
                    .ok()
                    .filter(|v| (0.0..=1.0).contains(v))
                    .ok_or("Invalid coordinate")
            };
            data.settings
                .canvas
                .icons
                .insert(a.key().into(), [coord("x")?, coord("y")?]);
        }
        "shape" => {
            if !data.settings.canvas.add() {
                return Err("Shape limit reached".into());
            }
        }
        "krsh" => {
            let raw = arg("command");
            let cmd = raw.split_whitespace().next().unwrap_or("");
            if raw.len() > 4096
                || raw.contains(['\n', '\r'])
                || !matches!(
                    cmd,
                    "help"
                        | "ps"
                        | "snap"
                        | "tile"
                        | "min"
                        | "max"
                        | "close"
                        | "theme"
                        | "wallpaper"
                        | "lang"
                        | "accent"
                        | "motion"
                        | "lamps"
                        | "frog"
                        | "name"
                        | "gui"
                        | "sysinfo"
                        | "kpm"
                        | "backup"
                        | "uptime"
                        | "calc"
                        | "date"
                        | "neofetch"
                        | "tree"
                        | "find"
                        | "stat"
                        | "ls"
                        | "whoami"
                )
            {
                return Err("Command unavailable through MCP".into());
            }
            let mut words = raw.split_whitespace().skip(1);
            let target = words.next().unwrap_or_default();
            if matches!(cmd, "min" | "max" | "snap" | "close")
                && !(cmd == "close" && target == "all")
            {
                let id = target.parse::<u64>().map_err(|_| "Expected window id")?;
                if !app.panes.iter().any(|pane| pane.id == id) {
                    return Err("Window not found".into());
                }
                if cmd == "snap"
                    && !matches!(words.next(), Some("left" | "right" | "full" | "free"))
                {
                    return Err("Invalid window layout".into());
                }
            }
            if cmd == "theme"
                && !matches!(
                    target,
                    "" | "toggle" | "dark" | "light" | "paper" | "obsidian"
                )
            {
                return Err("Invalid theme".into());
            }
            if cmd == "calc" {
                return crate::calc::evaluate(
                    raw.trim_start().strip_prefix("calc").unwrap_or("").trim(),
                    crate::calc::AngleMode::Deg,
                    0.,
                )
                .map(Value::String);
            }
            let out = crate::terminal::execute_and_capture(app, raw);
            if out.starts_with("Ошибка:") {
                return Err(out);
            }
            return Ok(json!(out));
        }
        _ => return Err("Unknown tool".into()),
    }
    data.save();
    Ok(json!("ok"))
}
#[derive(Default, PartialEq)]
enum Phase {
    #[default]
    New,
    Initializing,
    Ready,
}

fn rpc(req: Value, phase: &mut Phase) -> Option<Value> {
    let id = &req["id"];
    let valid_id = id.is_string() || id.is_i64() || id.is_u64();
    let error = |code: i32, message: &str| json!({"jsonrpc":"2.0","id":if valid_id{id}else{&Value::Null},"error":{"code":code,"message":message}});
    if req["jsonrpc"] != "2.0"
        || !req["method"].is_string()
        || (req.get("id").is_some() && !valid_id)
    {
        return Some(error(-32600, "Invalid request"));
    }
    let method = req["method"].as_str()?;
    if req.get("id").is_none() {
        if method == "notifications/initialized" && *phase == Phase::Initializing {
            *phase = Phase::Ready;
        }
        return None;
    }
    let params = &req["params"];
    if req.get("params").is_some() && !params.is_object() {
        return Some(error(-32602, "Invalid params"));
    }
    if matches!(method, "tools/list" | "tools/call") && *phase != Phase::Ready {
        return Some(error(-32002, "Initialize MCP first"));
    }
    let result = match method {
        "initialize" => {
            if *phase != Phase::New {
                return Some(error(-32600, "Already initialized"));
            }
            if !params["protocolVersion"].is_string()
                || !params["capabilities"].is_object()
                || !params["clientInfo"]["name"].is_string()
                || !params["clientInfo"]["version"].is_string()
            {
                return Some(error(-32602, "Invalid initialize params"));
            }
            *phase = Phase::Initializing;
            let protocol = params["protocolVersion"]
                .as_str()
                .filter(|v| matches!(*v, "2024-11-05" | "2025-03-26" | "2025-06-18"))
                .unwrap_or("2025-11-25");
            json!({"protocolVersion":protocol,"capabilities":{"tools":{}},"serverInfo":{"name":"KarrentaOS","version":VERSION}})
        }
        "ping" => json!({}),
        "tools/list" => {
            let tools=TOOLS.iter().map(|Tool(name,desc,keys,read)|{
                let mut props=json!({});
                for key in *keys { props[*key]=json!({"type":"string"}); }
                json!({"name":name,"description":desc,
                       "inputSchema":{"type":"object","properties":props,"required":keys,"additionalProperties":false},
                       "annotations":{"readOnlyHint":read}})
            }).collect::<Vec<_>>();
            json!({"tools":tools})
        }
        "tools/call" => {
            if let Err(message) = validate(params) {
                return Some(error(-32602, &message));
            }
            let value = match forward(params) {
                Ok(v) => serde_json::from_value::<Answer>(v)
                    .unwrap_or_else(|_| Err("Invalid desktop reply".into())),
                Err(e)
                    if matches!(
                        e.kind(),
                        io::ErrorKind::NotFound | io::ErrorKind::ConnectionRefused
                    ) =>
                {
                    Err("Open KarrentaOS and enable MCP in Settings for this profile".into())
                }
                Err(e) => Err(format!("Desktop communication failed: {e}")),
            };
            let failed = value.is_err();
            let body = match value {
                Ok(Value::String(s)) => s,
                Ok(v) => v.to_string(),
                Err(e) => e,
            };
            json!({"isError":failed,"content":[{"type":"text","text":body}]})
        }
        _ => return Some(error(-32601, "Unknown method")),
    };
    Some(json!({"jsonrpc":"2.0","id":id,"result":result}))
}
pub fn serve() {
    run(io::stdin().lock(), io::stdout().lock());
}
fn run(mut input: impl BufRead, mut out: impl Write) {
    let mut phase = Phase::New;

    loop {
        let mut line = Vec::new();
        match input.by_ref().take(LIMIT).read_until(b'\n', &mut line) {
            Ok(0) | Err(_) => break,
            _ => {}
        }
        let result = if line.len() >= LIMIT as usize {
            if !line.ends_with(b"\n") && input.skip_until(b'\n').is_err() {
                break;
            }
            Some(
                json!({"jsonrpc":"2.0","id":null,"error":{"code":-32600,"message":"Request exceeds stdio limit"}}),
            )
        } else {
            match serde_json::from_slice(&line) {
                Ok(req) => rpc(req, &mut phase),
                Err(_) => Some(
                    json!({"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}),
                ),
            }
        };
        if let Some(msg) = result {
            if writeln!(out, "{msg}").and_then(|_| out.flush()).is_err() {
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const INIT: &str = r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"qa","version":"1"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}"#;

    #[test]
    fn invalid_frames_do_not_end_session() {
        let mut input = vec![b' '; LIMIT as usize + 7];
        writeln!(input, "\nnot json").unwrap();
        for msg in [
            json!({"jsonrpc":"2.0","id":3}),
            json!({"jsonrpc":"2.0","id":true,"method":"ping"}),
            json!({"jsonrpc":"2.0","id":4,"method":"tools/list"}),
            json!({"jsonrpc":"2.0","id":5,"method":"initialize","params":{}}),
        ] {
            writeln!(input, "{msg}").unwrap();
        }
        writeln!(input, "{INIT}").unwrap();
        writeln!(input,"{}",json!({"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"status","arguments":[]}})).unwrap();
        writeln!(
            input,
            "{}",
            json!({"jsonrpc":"2.0","id":"still alive","method":"ping"})
        )
        .unwrap();
        let mut out = Vec::new();
        run(&input[..], &mut out);
        let replies: Vec<Value> = out
            .lines()
            .map(|l| serde_json::from_str(&l.unwrap()).unwrap())
            .collect();
        assert_eq!(replies.len(), 9);
        let codes: Vec<_> = replies
            .iter()
            .filter_map(|v| v["error"]["code"].as_i64())
            .collect();
        assert_eq!(
            codes,
            [-32600, -32700, -32600, -32600, -32002, -32602, -32602]
        );
        assert_eq!(replies[8]["id"], "still alive");
        assert_eq!(replies[8]["result"], json!({}));
    }

    #[test]
    fn live_stdio_bridge_and_session_permissions() {
        let root = std::env::temp_dir().join(format!("kos-mcp-{}", rand::random::<u64>()));
        std::env::set_var("KOS_PROFILE", &root);
        let ctx = egui::Context::default();
        let mut app = KarrentaApp::inspection(&ctx);
        app.mcp.session = Some(Session::start(ctx.clone()).unwrap());
        let request = json!({"name":"new_file","arguments":{"parent":"home","name":"mcp.txt","text":"Привет\n8.2"}});
        assert!(execute(&mut app, &request).is_err());
        let client = std::thread::spawn(|| {
            let req = json!({"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"status","arguments":{}}});
            if let Ok(exe) = std::env::var("KOS_MCP_TEST_EXE") {
                use std::process::{Command, Stdio};
                let mut child = Command::new(exe)
                    .arg("--mcp")
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .spawn()
                    .unwrap();
                let mut pipe = child.stdin.take().unwrap();
                writeln!(pipe, "{INIT}").unwrap();
                writeln!(pipe, "{req}").unwrap();
                drop(pipe);
                let out = child.wait_with_output().unwrap();
                serde_json::from_slice::<Value>(
                    out.stdout.lines().last().unwrap().unwrap().as_bytes(),
                )
                .unwrap()
            } else {
                rpc(req, &mut Phase::Ready).unwrap()
            }
        });
        let start = Instant::now();
        while !client.is_finished() {
            assert!(start.elapsed() < Duration::from_secs(14));
            poll(&mut app, &ctx);
            std::thread::sleep(Duration::from_millis(10));
        }
        let reply = client.join().unwrap();
        assert_eq!(reply["result"]["isError"], false, "{reply}");
        assert!(reply["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .contains(VERSION));
        app.mcp.write = true;
        let id = execute(&mut app, &request).unwrap()["id"].clone();
        assert!(execute(&mut app, &request).is_err());
        let read = json!({"name":"read_text","arguments":{"id":id}});
        assert_eq!(execute(&mut app, &read).unwrap(), "Привет\n8.2");
        execute(&mut app, &json!({"name":"trash","arguments":{"id":id}})).unwrap();
        assert!(execute(&mut app, &read).is_err());
        execute(&mut app, &json!({"name":"restore","arguments":{"id":id}})).unwrap();
        assert!(execute(&mut app, &read).is_ok());
        assert!(execute(
            &mut app,
            &json!({"name":"krsh","arguments":{"command":"trash empty"}})
        )
        .is_err());
        let before = app.view.term_history.clone();
        let long = "test ".repeat(128);
        for i in 0..300 {
            app.data
                .create_entry("home", &format!("{i}.txt"), FileKind::Text, &long);
        }
        let ls = execute(
            &mut app,
            &json!({"name":"krsh","arguments":{"command":"ls -l"}}),
        )
        .unwrap();
        assert!(ls.as_str().unwrap().lines().count() >= 300);
        assert_eq!(app.view.term_history, before);
        drop(app);
        assert!(!endpoint().unwrap().exists());
        std::fs::remove_dir_all(root).unwrap();
    }
}
