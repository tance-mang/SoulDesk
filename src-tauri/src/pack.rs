use crate::{atomic, err, R};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs,
    io::{Cursor, Read, Write},
    path::{Path, PathBuf},
};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

pub const ACTIONS:&str="idle blink walk run sit sleep wake wave drag fall land happy sad angry shy surprised thinking talking reading typing eating stretch celebration error offline";
pub const DEFAULT: &[u8] = include_bytes!("../../examples/zixi/zixi.petpack");
pub const CAT: &[u8] = include_bytes!("../../examples/miso.petpack");

// Upgrade only the exact gait shipped with Beta 4, never user-authored tracks.
pub fn upgrade_gait(root: &Path) -> R<()> {
    use sha2::{Digest, Sha256};
    let mut p = load(root, "zixi")?;
    if p.frames
        .keys()
        .filter(|k| k.starts_with("walk-") || k.starts_with("run-"))
        .count()
        != 3
    {
        return Ok(());
    }
    for (k, expected) in [
        (
            "walk-000.png",
            "48ffca443a885b4f4c53001d157991ecc02c5040b9df2427595dc74fb736f005",
        ),
        (
            "walk-001.png",
            "168bd24abbf9c9175fb4a98bcea90371c04623524ab23aa996b3525d963e2e34",
        ),
        (
            "run-000.png",
            "182203ac21ccf0604f9fddcf9968a2336a4d88943ec271f7f64b3772906c4dc0",
        ),
    ] {
        let Some(bytes) = p.frames.get(k) else {
            return Ok(());
        };
        if Sha256::digest(B64.decode(bytes).map_err(err)?)
            .iter()
            .map(|x| format!("{x:02x}"))
            .collect::<String>()
            != expected
        {
            return Ok(());
        }
    }
    let official = Pack::read(DEFAULT)?;
    if p.frames.get("idle-000.png") != official.frames.get("idle-000.png") {
        return Ok(());
    }
    p.frames.extend(
        official
            .frames
            .into_iter()
            .filter(|(k, _)| k.starts_with("walk-") || k.starts_with("run-")),
    );
    let bytes = p.encode()?;
    let file = path(root, "zixi")?;
    let backup = file.with_extension("before-gait");
    if !backup.exists() {
        fs::copy(&file, backup).map_err(err)?;
    }
    atomic(&file, &bytes)
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct Pack {
    pub manifest: Value,
    pub frames: BTreeMap<String, String>,
}
pub fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 48
        && id.as_bytes()[0].is_ascii_lowercase()
        && id
            .bytes()
            .all(|x| x.is_ascii_lowercase() || x.is_ascii_digit() || x == b'_' || x == b'-')
}
pub fn path(root: &Path, id: &str) -> R<PathBuf> {
    if !valid_id(id) {
        return Err("Invalid id".into());
    }
    Ok(root.join("pets").join(format!("{id}.petpack")))
}
pub fn manifest(m: &Value) -> R<()> {
    if m.as_object().map(|o| o.len()) != Some(20)
        || m["schemaVersion"].as_u64() != Some(1)
        || !valid_id(m["id"].as_str().unwrap_or(""))
        || !(1..=24).contains(&m["fps"].as_u64().unwrap_or(0))
    {
        return Err("Invalid manifest".into());
    }
    for k in [
        "name",
        "gender",
        "species",
        "style",
        "appearance",
        "persona",
        "language",
        "address",
        "source",
    ] {
        let s = m[k].as_str().ok_or(k)?;
        if s.chars().count() > 1500
            || (k == "name" && !(1..=48).contains(&s.trim().chars().count()))
        {
            return Err(k.into());
        }
    }
    for k in [
        "gentle", "active", "logic", "shy", "humor", "curious", "talk",
    ] {
        if m[k].as_u64().unwrap_or(101) > 100 {
            return Err(k.into());
        }
    }
    let lines = m["lines"].as_array().ok_or("lines")?;
    if !(1..=80).contains(&lines.len())
        || lines
            .iter()
            .any(|v| !(1..=300).contains(&v.as_str().unwrap_or("").chars().count()))
    {
        return Err("lines".into());
    }
    Ok(())
}
fn check_png(b: &[u8]) -> R<()> {
    let mut reader = png::Decoder::new(b).read_info().map_err(err)?;
    let i = reader.info();
    if (i.width, i.height) != (512, 512)
        || i.color_type != png::ColorType::Rgba
        || i.bit_depth != png::BitDepth::Eight
        || i.animation_control.is_some()
    {
        return Err("Expected 512×512 RGBA PNG".into());
    }
    let mut pixels = vec![0; 512 * 512 * 4];
    reader.next_frame(&mut pixels).map_err(err)?;
    let (mut lo, mut hi, mut bottom, mut max) = (512usize, 0usize, 0, 0u8);
    for (j, a) in pixels.iter().skip(3).step_by(4).enumerate() {
        if *a > 0 {
            let x = j % 512;
            let y = j / 512;
            if x == 0 || y == 0 || x == 511 || y == 511 {
                return Err("Unsafe crop".into());
            }
            lo = lo.min(x);
            hi = hi.max(x + 1);
            bottom = bottom.max(y + 1);
            max = max.max(*a)
        }
    }
    if bottom < 340 || (lo + hi).abs_diff(512) >= 64 || max <= 64 {
        return Err("Invalid anchor or transparency".into());
    }
    Ok(())
}
fn frame(k: &str) -> R<(&str, usize)> {
    let (a, n) = k
        .strip_suffix(".png")
        .and_then(|s| s.split_once('-'))
        .ok_or("Unsafe entry")?;
    if !ACTIONS.split_whitespace().any(|v| v == a)
        || n.len() != 3
        || !n.bytes().all(|b| b.is_ascii_digit())
    {
        return Err("Invalid action".into());
    }
    Ok((a, n.parse().map_err(err)?))
}
impl Pack {
    fn structure(&self) -> R<()> {
        manifest(&self.manifest)?;
        if self.frames.len() > 128 || !self.frames.contains_key("idle-000.png") {
            return Err("Missing idle or too many frames".into());
        }
        for k in self.frames.keys() {
            let (a, n) = frame(k)?;
            if n > 0 && !self.frames.contains_key(&format!("{a}-{:03}.png", n - 1)) {
                return Err("Frame gap".into());
            }
        }
        Ok(())
    }
    pub fn read(raw: &[u8]) -> R<Self> {
        if raw.len() > 50_000_000 {
            return Err("Archive too large".into());
        }
        let mut z = ZipArchive::new(Cursor::new(raw)).map_err(err)?;
        if z.len() > 129
            || raw
                .windows(4)
                .rposition(|s| s == b"PK\x05\x06")
                .and_then(|i| raw.get(i + 10..i + 12))
                .map(|v| u16::from_le_bytes([v[0], v[1]]) as usize)
                != Some(z.len())
        {
            return Err("Duplicate or invalid directory".into());
        }
        let mut m = None;
        let mut frames = BTreeMap::new();
        let mut total = 0;
        for j in 0..z.len() {
            let f = z.by_index(j).map_err(err)?;
            let k = f.name().to_string();
            if f.is_symlink()
                || !f.is_file()
                || k.as_bytes() != f.name_raw()
                || f.size() > 49_000_000 - total
            {
                return Err("Unsafe entry".into());
            }
            if k != "manifest.json" {
                frame(&k)?;
            }
            let size = f.size();
            total += size;
            let mut b = Vec::new();
            f.take(size + 1).read_to_end(&mut b).map_err(err)?;
            if b.len() as u64 != size {
                return Err("Invalid size".into());
            }
            if k == "manifest.json" {
                if m.is_some() {
                    return Err("Duplicate manifest".into());
                }
                m = Some(serde_json::from_slice(&b).map_err(err)?);
            } else {
                check_png(&b)?;
                if frames.insert(k, B64.encode(b)).is_some() {
                    return Err("Duplicate".into());
                }
            }
        }
        let p = Self {
            manifest: m.ok_or("Missing manifest")?,
            frames,
        };
        p.structure()?;
        if p.frames
            .values()
            .map(|s| s.len() / 4 * 3 - s.bytes().rev().take_while(|b| *b == b'=').count())
            .sum::<usize>()
            > 48_000_000
        {
            return Err("Large pack".into());
        }
        Ok(p)
    }
    pub fn encode(&self) -> R<Vec<u8>> {
        self.structure()?;
        let mut z = ZipWriter::new(Cursor::new(Vec::new()));
        let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        z.start_file("manifest.json", opts).map_err(err)?;
        z.write_all(&serde_json::to_vec(&self.manifest).map_err(err)?)
            .map_err(err)?;
        let mut total = 0;
        for (k, v) in &self.frames {
            let b = B64.decode(v).map_err(err)?;
            total += b.len();
            if total > 48_000_000 {
                return Err("Large pack".into());
            }
            check_png(&b)?;
            z.start_file(k, opts).map_err(err)?;
            z.write_all(&b).map_err(err)?;
        }
        Ok(z.finish().map_err(err)?.into_inner())
    }
    pub fn save(&self, root: &Path) -> R<()> {
        let p = path(root, self.manifest["id"].as_str().ok_or("id")?)?;
        let data = self.encode()?;
        if p.exists() {
            fs::copy(&p, p.with_extension("bak")).map_err(err)?;
        }
        atomic(&p, &data)
    }
}
pub fn load(root: &Path, id: &str) -> R<Pack> {
    let p = path(root, id)?;
    if fs::metadata(&p).map_err(err)?.len() > 50_000_000 {
        return Err("Archive too large".into());
    }
    Pack::read(&fs::read(p).map_err(err)?)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn roundtrip() {
        for b in [DEFAULT, CAT] {
            let p = Pack::read(b).unwrap();
            let q = Pack::read(&p.encode().unwrap()).unwrap();
            assert_eq!(q.frames, p.frames);
        }
    }
    #[test]
    fn malicious() {
        let mut p = Pack::read(CAT).unwrap();
        p.manifest["apiKey"] = true.into();
        assert!(p.encode().is_err());
        p.manifest.as_object_mut().unwrap().remove("apiKey");
        p.frames.insert("../x.png".into(), "".into());
        assert!(p.encode().is_err());
        assert!(!valid_id("../x"));
        assert!(Pack::read(b"not zip").is_err());
    }
}
