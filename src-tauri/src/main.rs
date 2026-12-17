#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod avatar;
mod chat;
mod link;
mod pack;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{atomic::Ordering, Mutex},
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder,
};
type R<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn atomic(p: &Path, b: &[u8]) -> R<()> {
    let t = p.with_extension("writing");
    fs::write(&t, b).map_err(err)?;
    fs::rename(t, p).map_err(err)
}
pub struct Store {
    root: PathBuf,
    config: Mutex<Value>,
    link: Mutex<link::Link>,
    smoke: bool,
    io: Mutex<()>,
}
impl Store {
    fn settings(&self) -> Value {
        self.config.lock().unwrap().clone()
    }
    fn new(root: PathBuf, old: Option<PathBuf>, smoke: bool) -> R<Self> {
        let pets = root.join("pets");
        fs::create_dir_all(&pets).map_err(err)?;
        let cfg = root.join("settings.json");
        if !cfg.exists() {
            if let Some(old) = old.filter(|p| p.join("settings.json").is_file()) {
                if let Ok(list) = fs::read_dir(old.join("pets")) {
                    for f in list.flatten() {
                        if f.path().extension().is_some_and(|v| v == "petpack") {
                            if let Some(id) = f.path().file_stem().and_then(|v| v.to_str()) {
                                if let Ok(mut p) = pack::load(&old, id) {
                                    // Qt keyed history by filename even for renamed packs.
                                    p.manifest["id"] = id.into();
                                    p.save(&root)?;
                                }
                            }
                        }
                    }
                }
                if old.join("local.db").exists() && !root.join("local.db").exists() {
                    rusqlite::Connection::open_with_flags(
                        old.join("local.db"),
                        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
                    )
                    .map_err(err)?
                    .execute(
                        "VACUUM INTO ?",
                        [root.join("local.db").to_string_lossy().as_ref()],
                    )
                    .map_err(err)?;
                }
                if old.join("secret").is_file() {
                    fs::copy(old.join("secret"), root.join("secret")).map_err(err)?;
                }
                fs::copy(old.join("settings.json"), &cfg).map_err(err)?;
            }
        }
        for (id, data) in [("zixi", pack::DEFAULT), ("miso", pack::CAT)] {
            let file = pack::path(&root, id)?;
            if !file.exists() && !file.with_extension("removed").exists() {
                let mut p = pack::Pack::read(data)?;
                p.manifest["id"] = id.into();
                p.save(&root)?
            }
        }
        if pack::path(&root, "zixi")?.exists() {
            let _ = pack::upgrade_gait(&root);
        }
        let mut config: Value = fs::read(&cfg)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .filter(Value::is_object)
            .unwrap_or_else(|| json!({}));
        let current = config["current"].as_str().unwrap_or("");
        if pack::load(&root, current).is_err() {
            let id = fs::read_dir(&pets)
                .map_err(err)?
                .flatten()
                .filter_map(|f| f.path().file_stem()?.to_str().map(str::to_owned))
                .find(|id| pack::load(&root, id).is_ok())
                .ok_or("No readable pets")?;
            config["current"] = if current.is_empty() && pack::load(&root, "zixi").is_ok() {
                "zixi".into()
            } else {
                id.into()
            };
        }
        for (k, v) in [
            ("max", 400),
            ("context", 6),
            ("budget", 6000),
            ("limit", 3),
            ("mode", 0),
        ] {
            if config[k].is_null() {
                config[k] = v.into()
            }
        }
        if config["base"].is_null() {
            config["base"] = "http://localhost:11434/v1".into()
        }
        if config["model"].is_null() {
            config["model"] = "llama3.2".into()
        }
        if smoke {
            config["ai"] = false.into();
            config["mode"] = 0.into();
            config["codex_link"] = true.into();
            config["fullscreen"] = false.into();
            config["roam"] = false.into();
            config["ghost"] = false.into();
        }
        atomic(&cfg, &serde_json::to_vec(&config).map_err(err)?)?;
        chat::db(&root)?;
        Ok(Self {
            root,
            config: Mutex::new(config),
            link: Mutex::default(),
            smoke,
            io: Mutex::new(()),
        })
    }
}
fn window(app: &AppHandle, label: &str) -> R<()> {
    if !matches!(label, "studio" | "chat") {
        return Err("Window".into());
    }
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.unminimize();
        w.show().map_err(err)?;
        w.set_focus().map_err(err)?;
        return Ok(());
    }
    let studio = label == "studio";
    WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title(if studio {
            "SoulDesk · Studio"
        } else {
            "SoulDesk · Chat"
        })
        .inner_size(
            if studio { 950. } else { 480. },
            if studio { 690. } else { 610. },
        )
        .min_inner_size(if studio { 650. } else { 360. }, 420.)
        .center()
        .disable_drag_drop_handler()
        .build()
        .map_err(err)?;
    avatar::refresh(app);
    Ok(())
}
#[tauri::command]
async fn open(app: AppHandle, label: String) -> R<()> {
    window(&app, &label)
}
#[tauri::command]
async fn pet(s: tauri::State<'_, Store>, id: String) -> R<pack::Pack> {
    pack::load(&s.root, &id)
}
#[tauri::command]
async fn validate(data: String) -> R<pack::Pack> {
    if data.len() > 67_000_000 {
        return Err("Too large".into());
    }
    pack::Pack::read(&B64.decode(data).map_err(err)?)
}
#[tauri::command]
async fn save(
    s: tauri::State<'_, Store>,
    app: AppHandle,
    pack: pack::Pack,
    export: bool,
) -> R<String> {
    let _guard = s.io.lock().unwrap();
    if export {
        return Ok(B64.encode(pack.encode()?));
    }
    pack.save(&s.root)?;
    if s.settings()["current"] == pack.manifest["id"] {
        avatar::refresh(&app);
    }
    let _ = app.emit("changed", &pack.manifest["id"]);
    Ok(String::new())
}
#[tauri::command]
fn settings(s: tauri::State<Store>, app: AppHandle, mut patch: Value) -> R<Value> {
    let mut p = s.config.lock().unwrap();
    let updates = patch.as_object_mut().ok_or("Object")?;
    if updates.contains_key("current") && chat::BUSY.load(Ordering::SeqCst) {
        return Err("Stop the active chat first".into());
    }
    if let Some(id) = updates.get("current") {
        if !pack::path(&s.root, id.as_str().ok_or("id")?)?.exists() {
            return Err("Missing pet".into());
        }
    }
    if updates.get("base").is_some_and(|b| b != &p["base"]) {
        let file = s.root.join("secret");
        if file.exists() {
            fs::remove_file(file).map_err(err)?
        }
        updates.insert("ai".into(), false.into());
    }
    if updates.get("ai") == Some(&Value::Bool(false)) {
        chat::CANCEL.store(true, Ordering::SeqCst)
    }
    for (k, v) in updates.iter() {
        if k == "secret" || k == "key" {
            return Err("Private".into());
        }
        p[k] = v.clone()
    }
    if !updates.is_empty() {
        atomic(
            &s.root.join("settings.json"),
            &serde_json::to_vec(&*p).map_err(err)?,
        )?;
        if patch.get("current").is_some() {
            avatar::refresh(&app);
        }
        let _ = app.emit("prefs", &patch);
    }
    Ok(p.clone())
}
#[tauri::command]
async fn local(s: tauri::State<'_, Store>, app: AppHandle, op: String, arg: Value) -> R<Value> {
    let p = s.settings();
    let id = p["current"].as_str().ok_or("No pet")?;
    let root = &s.root;
    let text = arg.as_str().unwrap_or("");
    match op.as_str() {
        "flags" => {
            return Ok(
                json!({"smoke":s.smoke,"follow":std::env::args().any(|a|a=="--follow"),"key":root.join("secret").exists()}),
            )
        }
        "quit" => app.exit(0),
        "folder" => {
            std::process::Command::new("explorer.exe")
                .arg(root)
                .spawn()
                .map_err(err)?;
        }
        "list" => {
            let mut list = Vec::new();
            for f in fs::read_dir(root.join("pets")).map_err(err)?.flatten() {
                if f.path().extension().is_some_and(|a| a == "petpack") {
                    if let Some(name) = f.path().file_stem().and_then(|v| v.to_str()) {
                        if let Ok(q) = pack::load(root, name) {
                            list.push(q.manifest)
                        }
                    }
                }
            }
            return Ok(json!(list));
        }
        "remove" => {
            if text == id {
                return Err("Active pet".into());
            }
            let path = pack::path(root, text)?;
            fs::rename(&path, path.with_extension("removed")).map_err(err)?;
        }
        "secret" => {
            let file = root.join("secret");
            if text.is_empty() {
                if file.exists() {
                    fs::remove_file(file).map_err(err)?
                }
            } else {
                atomic(&file, &chat::crypt(text.as_bytes(), true)?)?
            }
        }
        "cancel" => chat::CANCEL.store(true, Ordering::SeqCst),
        "poll" => {
            let (open, mut state) = if p["codex_link"] == true {
                s.link.lock().unwrap().poll(s.smoke.then_some(root))
            } else {
                (false, String::new())
            };
            let event = root.join("event.txt");
            if p["events"] == true && fs::metadata(&event).is_ok_and(|m| m.len() <= 32) {
                if let Ok(v) = fs::read_to_string(&event) {
                    if state.is_empty() {
                        state = match v.trim() {
                            "start" => "busy",
                            "done" => "done",
                            "failed" => "failed",
                            "approval" => "approval",
                            _ => &state,
                        }
                        .into();
                    }
                    let _ = fs::remove_file(event);
                }
            }
            return Ok(
                json!({"open":open,"state":state,"full":p["fullscreen"]!=false&&link::full()}),
            );
        }
        "fixture" if s.smoke => {
            use std::io::Write;
            let dir = root.join("sessions/2026/01/01");
            fs::create_dir_all(&dir).map_err(err)?;
            let mut f = fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(dir.join("rollout-check.jsonl"))
                .map_err(err)?;
            writeln!(f,"{{\"timestamp\":\"2026-01-01\",\"ordinal\":4,\"type\":\"event_msg\",\"payload\":{{\"type\":{}}}}}",arg).map_err(err)?;
        }
        "ready" if s.smoke => {
            return Ok(json!(
                root.join("studio.json").exists() && root.join("chat.json").exists()
            ))
        }
        "smoke" if s.smoke => {
            let stage = arg["stage"].as_str().unwrap_or("");
            if matches!(stage, "canvas" | "studio" | "chat" | "pass" | "fail") {
                if stage == "canvas" {
                    fs::write(
                        root.join("preview.png"),
                        B64.decode(arg["png"].as_str().ok_or("PNG")?).map_err(err)?,
                    )
                    .map_err(err)?;
                }
                fs::write(root.join(format!("{stage}.json")), arg.to_string()).map_err(err)?;
                if stage == "pass" || stage == "fail" {
                    app.exit(if stage == "pass" { 0 } else { 1 })
                }
            }
        }
        _ => {
            let c = chat::db(root)?;
            match op.as_str() {
                "usage" => return Ok(json!(chat::usage(&c)?)),
                "log" | "memory" => return Ok(json!(chat::history(&c, id, op == "memory", -1)?)),
                "remember" => chat::record(&c, id, "memory", text)?,
                "offline" => {
                    chat::record(&c, id, "user", arg[0].as_str().ok_or("text")?)?;
                    chat::record(&c, id, "assistant", arg[1].as_str().ok_or("reply")?)?;
                }
                "delete" => {
                    c.execute(
                        "DELETE FROM log WHERE pet=? AND rowid=?",
                        rusqlite::params![id, arg.as_i64().ok_or("row")?],
                    )
                    .map_err(err)?;
                }
                "edit" => {
                    c.execute(
                        "UPDATE log SET body=? WHERE pet=? AND rowid=? AND role='memory'",
                        rusqlite::params![arg[1].as_str(), id, arg[0].as_i64()],
                    )
                    .map_err(err)?;
                }
                _ => return Err("Unknown operation".into()),
            }
        }
    }
    Ok(Value::Null)
}
#[test]
fn migrate_then_reopen() {
    let tmp = std::env::temp_dir().join(format!(
        "souldesk-migration-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let old = tmp.join("qt");
    let new = tmp.join("native");
    fs::create_dir_all(old.join("pets")).unwrap();
    fs::write(old.join("pets/miso.petpack"), pack::CAT).unwrap();
    fs::write(
        old.join("settings.json"),
        br#"{"current":"miso","size":207,"codex_link":true}"#,
    )
    .unwrap();
    chat::record(&chat::db(&old).unwrap(), "miso", "memory", "example").unwrap();
    let first = Store::new(new.clone(), Some(old.clone()), false).unwrap();
    assert_eq!(first.settings()["current"], "miso");
    assert_eq!(
        chat::history(&chat::db(&new).unwrap(), "miso", true, -1)
            .unwrap()
            .len(),
        1
    );
    assert!(chat::history(&chat::db(&new).unwrap(), "zixi", true, -1)
        .unwrap()
        .is_empty());
    let mut pet = pack::load(&new, "miso").unwrap();
    pet.manifest["logic"] = 91.into();
    pet.save(&new).unwrap();
    let second = Store::new(new.clone(), Some(old.clone()), false).unwrap();
    assert_eq!(second.settings()["size"], 207);
    assert_eq!(pack::load(&new, "miso").unwrap().manifest["logic"], 91);
    assert_ne!(pack::load(&old, "miso").unwrap().manifest["logic"], 91);
    fs::remove_dir_all(tmp).unwrap();
}
fn main() {
    let args: Vec<_> = std::env::args().collect();
    let smoke = args.iter().any(|v| v == "--smoke");
    let base = PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap());
    let root = if smoke {
        std::env::current_dir().unwrap().join("smoke-data")
    } else {
        base.join("SoulDeskNative")
    };
    fs::create_dir_all(&root).unwrap();
    use std::os::windows::fs::OpenOptionsExt;
    let Ok(_lock) = fs::OpenOptions::new()
        .share_mode(0)
        .create(true)
        .write(true)
        .open(root.join("instance.lock"))
    else {
        return;
    };
    let store =
        Store::new(root, (!smoke).then(|| base.join("SoulDesk")), smoke).expect("Local storage");
    tauri::Builder::default()
        .manage(store)
        .invoke_handler(tauri::generate_handler![
            settings,
            local,
            pet,
            save,
            validate,
            open,
            chat::ask
        ])
        .setup(|app| {
            let mut items = Vec::new();
            for (key, label) in [
                ("restore", "显示 / 恢复交互 · Show"),
                ("studio", "工坊 · Studio"),
                ("chat", "聊天 · Chat"),
                ("hide", "隐藏 · Hide"),
                ("quit", "退出 · Quit"),
            ] {
                items.push(MenuItem::with_id(app, key, label, true, None::<&str>)?);
            }
            let menu = Menu::new(app)?;
            for item in &items {
                menu.append(item)?;
            }
            TrayIconBuilder::with_id("pet")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("SoulDesk")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, e| {
                    let k = e.id().as_ref();
                    match k {
                        "quit" => app.exit(0),
                        "studio" | "chat" => {
                            let _ = window(app, k);
                        }
                        _ => {
                            let _ = app.emit_to("main", "control", k);
                        }
                    }
                })
                .build(app)?;
            avatar::refresh(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("SoulDesk");
}
