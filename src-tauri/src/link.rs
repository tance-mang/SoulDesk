use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{BufRead, BufReader, Seek, SeekFrom},
    path::PathBuf,
    time::{Duration, Instant, SystemTime},
};
use windows_sys::Win32::{
    Foundation::*, Graphics::Gdi::*, System::Threading::*, UI::WindowsAndMessaging::*,
};

#[derive(Default)]
struct Entry {
    offset: u64,
    state: String,
    modified: Option<SystemTime>,
}
#[derive(Default)]
pub struct Link {
    files: HashMap<PathBuf, Entry>,
    last: Option<Instant>,
    windows: HashSet<isize>,
}
fn event(line: &[u8]) -> Option<&'static str> {
    let s = String::from_utf8_lossy(line);
    let head = s.split_once("\"type\":\"event_msg\",\"payload\":{\"type\":\"")?;
    if !head.0.starts_with("{\"timestamp\":") || head.0.len() > 96 {
        return None;
    }
    match head.1.split('"').next()? {
        "task_started" | "exec_command_begin" => Some("busy"),
        "task_complete" => Some("done"),
        "turn_aborted" => Some("paused"),
        "task_failed" => Some("failed"),
        "exec_approval_request" | "apply_patch_approval_request" | "request_user_input" => {
            Some("approval")
        }
        _ => None,
    }
}
fn read(p: &PathBuf, e: &mut Entry) -> std::io::Result<Option<(SystemTime, String)>> {
    let meta = fs::metadata(p)?;
    let t = meta.modified()?;
    if e.offset == meta.len() && Some(t) == e.modified {
        return Ok(None);
    }
    let initial = e.modified.is_none();
    let mut f = BufReader::with_capacity(65536, File::open(p)?);
    let mut pos = if e.offset > meta.len() {
        e.state.clear();
        0
    } else {
        e.offset
    };
    f.seek(SeekFrom::Start(pos))?;
    let mut new = None;
    while pos < meta.len() {
        let mut h = Vec::with_capacity(192);
        loop {
            let b = f.fill_buf()?;
            if b.is_empty() {
                return Ok(new);
            }
            let len = b.iter().position(|x| *x == 10).map_or(b.len(), |i| i + 1);
            h.extend_from_slice(&b[..len.min(192 - h.len())]);
            let done = b[len - 1] == 10;
            f.consume(len);
            pos += len as u64;
            if done {
                break;
            }
        }
        e.offset = pos;
        if let Some(a) = event(&h) {
            e.state = a.into();
            if !initial || t.elapsed().unwrap_or_default().as_secs() < 10 {
                new = Some((t, a.into()))
            }
        }
    }
    e.modified = Some(t);
    Ok(new)
}
fn scan(dir: PathBuf, n: usize, files: &mut HashMap<PathBuf, Entry>) {
    if let Ok(list) = fs::read_dir(dir) {
        for f in list.flatten() {
            let Ok(ty) = f.file_type() else { continue };
            if ty.is_symlink() {
                continue;
            }
            if n > 0 && ty.is_dir() {
                scan(f.path(), n - 1, files)
            } else if ty.is_file()
                && f.file_name().to_string_lossy().starts_with("rollout-")
                && f.path().extension().is_some_and(|v| v == "jsonl")
            {
                if f.metadata()
                    .and_then(|m| m.modified())
                    .ok()
                    .is_some_and(|t| t.elapsed().unwrap_or_default().as_secs() < 7200)
                {
                    files.entry(f.path()).or_default();
                }
            }
        }
    }
}
unsafe extern "system" fn visit(h: HWND, arg: LPARAM) -> BOOL {
    if IsWindowVisible(h) == 0 || IsIconic(h) != 0 {
        return 1;
    }
    let mut class = [0u16; 64];
    let n = GetClassNameW(h, class.as_mut_ptr(), 64);
    if !String::from_utf16_lossy(&class[..n as usize]).starts_with("Chrome_WidgetWin") {
        return 1;
    }
    let mut rect = std::mem::zeroed::<RECT>();
    GetWindowRect(h, &mut rect);
    let (w, b) = (rect.right - rect.left, rect.bottom - rect.top);
    if w < 76
        || b < 76
        || ((w < 420 || b < 340) && GetWindowLongW(h, GWL_EXSTYLE) & WS_EX_TOPMOST as i32 == 0)
    {
        return 1;
    }
    let mut pid = 0;
    GetWindowThreadProcessId(h, &mut pid);
    let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
    if !process.is_null() {
        let mut name = [0u16; 1024];
        let mut size = 1024;
        if QueryFullProcessImageNameW(process, 0, name.as_mut_ptr(), &mut size) != 0 {
            let s = String::from_utf16_lossy(&name[..size as usize]).to_lowercase();
            if s.ends_with("\\chatgpt.exe") || s.ends_with("\\codex.exe") {
                (*(arg as *mut HashSet<isize>)).insert(h as isize);
            }
        }
        CloseHandle(process);
    }
    1
}
pub fn full() -> bool {
    unsafe {
        let h = GetForegroundWindow();
        if h.is_null() || h == GetShellWindow() {
            return false;
        }
        let mut rect = std::mem::zeroed::<RECT>();
        let mut m: MONITORINFO = std::mem::zeroed();
        m.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if GetWindowRect(h, &mut rect) == 0 || GetMonitorInfoW(MonitorFromWindow(h, 2), &mut m) == 0
        {
            return false;
        }
        let r = m.rcMonitor;
        rect.left == r.left && rect.right == r.right && rect.bottom == r.bottom && rect.top == r.top
    }
}
impl Link {
    pub fn poll(&mut self, fixture: Option<&std::path::Path>) -> (bool, String) {
        let mut windows = HashSet::<isize>::new();
        if fixture.is_none() {
            unsafe {
                EnumWindows(Some(visit), &mut windows as *mut _ as isize);
            }
        }
        let opened = windows.difference(&self.windows).next().is_some();
        self.windows = windows;
        if self
            .last
            .is_none_or(|t| t.elapsed() > Duration::from_secs(2))
        {
            let dir = std::env::var_os("CODEX_HOME")
                .map(PathBuf::from)
                .unwrap_or_else(|| {
                    PathBuf::from(std::env::var_os("USERPROFILE").unwrap_or_default())
                        .join(".codex")
                });
            scan(fixture.unwrap_or(&dir).join("sessions"), 3, &mut self.files);
            self.last = Some(Instant::now());
        }
        let mut latest = None;
        let mut state = "";
        self.files.retain(|p, e| {
            if let Ok(Some(r)) = read(p, e) {
                if latest.as_ref().is_none_or(|t| &r > t) {
                    latest = Some(r)
                }
            }
            if e.modified
                .is_none_or(|t| t.elapsed().unwrap_or_default().as_secs() > 7200)
            {
                return false;
            }
            if e.state == "approval" {
                state = "approval"
            } else if e.state == "busy" && state.is_empty() {
                state = "busy"
            }
            true
        });
        (
            opened,
            if state.is_empty() {
                latest.map(|x| x.1).unwrap_or_default()
            } else {
                state.into()
            },
        )
    }
}
#[test]
fn transitions() {
    assert_eq!(event(br#"{"timestamp":"x","ordinal":2,"type":"event_msg","payload":{"type":"task_complete"}}"#),Some("done"));
    assert_eq!(event(b"task_started"), None);
}

#[test]
fn restart_during_large_turn() {
    use std::io::Write;
    let path = std::env::temp_dir().join(format!("souldesk-long-{}.jsonl", std::process::id()));
    let mut f = File::create(&path).unwrap();
    writeln!(
        f,
        "{}",
        r#"{"timestamp":"x","type":"event_msg","payload":{"type":"task_started"}}"#
    )
    .unwrap();
    f.write_all(&vec![b'x'; 3 * 1024 * 1024]).unwrap();
    writeln!(f).unwrap();
    let mut e = Entry::default();
    read(&path, &mut e).unwrap();
    assert_eq!(e.state, "busy");
    writeln!(
        f,
        "{}",
        r#"{"timestamp":"x","type":"event_msg","payload":{"type":"task_complete"}}"#
    )
    .unwrap();
    assert_eq!(read(&path, &mut e).unwrap().unwrap().1, "done");
    drop(f);
    fs::remove_file(path).unwrap();
}
