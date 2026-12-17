use super::*;
use sha2::{Digest, Sha256};
use std::os::windows::process::CommandExt;
use tauri::image::Image;

fn avatar(bytes: &[u8]) -> R<(Vec<u8>, Vec<u8>)> {
    let digest = hex(bytes);
    let default = bytes == include_bytes!("../icons/icon.png").as_slice()
        || digest == "146e736acfe1f225568e6c06a355228ebae521bb5d1bd06ddf255cc689d4ccbc";
    let source = if default {
        include_bytes!("../icons/icon.png").as_slice()
    } else {
        bytes
    };
    let mut reader = png::Decoder::new(source).read_info().map_err(err)?;
    let mut raw = vec![0; reader.output_buffer_size()];
    let info = reader.next_frame(&mut raw).map_err(err)?;
    if info.width != info.height
        || info.width != (if default { 256 } else { 512 })
        || info.color_type != png::ColorType::Rgba
    {
        return Err("icon format".into());
    }
    if default {
        return Ok((raw, include_bytes!("../icons/icon.ico").to_vec()));
    }
    // Pack validation guarantees 512x512 RGBA. Average in premultiplied alpha.
    let mut rgba = Vec::with_capacity(256 * 256 * 4);
    for y in 0..256 {
        for x in 0..256 {
            let i = (y * 512 + x) * 8;
            let mut sum = [0u32; 4];
            for k in [i, i + 4, i + 2048, i + 2052] {
                let a = raw[k + 3] as u32;
                for c in 0..3 {
                    sum[c] += raw[k + c] as u32 * a
                }
                sum[3] += a;
            }
            for c in 0..3 {
                rgba.push((sum[c] / sum[3].max(1)) as u8)
            }
            rgba.push((sum[3] / 4) as u8)
        }
    }
    let mut ico = vec![0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 32, 0];
    ico.extend(0u32.to_le_bytes());
    ico.extend(22u32.to_le_bytes());
    // PNG icon directory entries use zero to represent 256px.

    let mut buf = Vec::new();
    let mut encoder = png::Encoder::new(&mut buf, 256, 256);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    encoder
        .write_header()
        .map_err(err)?
        .write_image_data(&rgba)
        .map_err(err)?;
    ico[14..18].copy_from_slice(&(buf.len() as u32).to_le_bytes());
    ico.extend(buf);
    Ok((rgba, ico))
}

static SERIAL: Mutex<()> = Mutex::new(());
pub fn refresh(app: &AppHandle) {
    let handle = app.clone();
    std::thread::spawn(move || {
        let _guard = SERIAL.lock().unwrap();
        if let Err(e) = update(&handle) {
            eprintln!("Avatar: {e}")
        }
    });
}
fn update(app: &AppHandle) -> R<()> {
    let store = app.state::<Store>();
    let p = store.settings();
    let pack = pack::load(&store.root, p["current"].as_str().ok_or("pet")?)?;
    let bytes = B64
        .decode(pack.frames.get("idle-000.png").ok_or("idle")?)
        .map_err(err)?;
    let (pixels, ico) = avatar(&bytes)?;
    let image = Image::new_owned(pixels, 256, 256);
    if let Some(tray) = app.tray_by_id("pet") {
        tray.set_icon(Some(image.clone())).map_err(err)?
    }
    for w in app.webview_windows().values() {
        let _ = w.set_icon(image.clone());
    }
    let dir = store.root.join("icons");
    fs::create_dir_all(&dir).map_err(err)?;
    let path = dir.join(format!("{}.ico", hex(&ico)));
    if !path.exists() {
        atomic(&path, &ico)?;
    }
    if !store.smoke {
        let shell = PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows")?)
            .join("System32/WindowsPowerShell/v1.0/powershell.exe");
        std::process::Command::new(shell)
            .creation_flags(0x08000000)
            .env("SOUL_EXE", std::env::current_exe().map_err(err)?)
            .env("SOUL_ICON", path)
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                include_str!("shortcut.ps1"),
            ])
            .status()
            .map_err(err)?;
    }
    Ok(())
}

#[test]
fn bundled_icon() {
    let (rgba, ico) = avatar(include_bytes!("../icons/icon.png")).unwrap();
    assert_eq!(rgba.len(), 256 * 256 * 4);
    assert_eq!(&ico[..4], &[0, 0, 1, 0]);
}
fn hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
