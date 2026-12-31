use super::*;
use reqwest::{blocking::Client, Url};
use std::io::Seek;
use tauri::webview::DownloadEvent;

fn client(seconds: u64) -> Result<Client> {
    Client::builder()
        .user_agent("BeatPort/1.1")
        .timeout(Duration::from_secs(seconds))
        .connect_timeout(Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(err)
}
fn get(c: &Client, url: Url) -> Result<Value> {
    let response = c
        .get(url)
        .send()
        .and_then(|r| r.error_for_status())
        .map_err(err)?;
    serde_json::from_reader(response.take(24_000_000)).map_err(err)
}
fn list(source: &str, page: u32, query: &str, sort: &str, ranked: &str) -> Result<Value> {
    let c = client(25)?;
    let mut items = vec![];
    let mut pages = 1;
    let invalid = "Неожиданный ответ каталога";
    match source {
        "mods" => {
            let mut url = Url::parse("https://beatmods.com/api/trpc/v3.assets.getAssets").unwrap();
            url.query_pairs_mut()
                .append_pair("batch", "1")
                .append_pair("input", r#"{"0":{"json":{}}}"#);
            let data = get(&c, url)?;
            for a in data[0]["result"]["data"]["json"]["assets"]
                .as_array()
                .ok_or(invalid)?
            {
                if a["status"] != "verified" {
                    continue;
                }
                items.push(json!({
                    "id": format!("bm-{}", a["id"]),
                    "type": a["type"], "title": a["name"],
                    "author": a["uploader"]["displayName"].as_str().or(a["uploader"]["username"].as_str()),
                    "image": a["iconUrls"][0], "url": a["downloadUrl"],
                    "size": a["fileSize"], "tags": a["tags"], "license": a["license"]
                }));
            }
        }
        "ree" => {
            let mut url = Url::parse("https://api.beatleader.com/reepresets").unwrap();
            url.query_pairs_mut()
                .append_pair("count", "24")
                .append_pair("page", &page.to_string())
                .append_pair("search", query);
            let data = get(&c, url)?;
            pages = data["metadata"]["total"]
                .as_u64()
                .ok_or(invalid)?
                .div_ceil(24);
            for a in data["data"].as_array().ok_or(invalid)? {
                for f in a["files"].as_array().into_iter().flatten() {
                    let title = if a["filesCount"] == 1 {
                        a["name"].clone()
                    } else {
                        json!(format!(
                            "{} · {}",
                            a["name"].as_str().unwrap_or_default(),
                            f["name"].as_str().unwrap_or_default()
                        ))
                    };
                    items.push(json!({
                        "id": format!("ree-{}",f["id"]), "type":"ree",
                        "title": title, "author": a["owner"]["name"],
                        "image": a["previewStill"].as_str().or(a["coverLink"].as_str()),
                        "url": f["link"], "size": f["size"]
                    }));
                }
            }
        }
        "maps" => {
            let mut url = Url::parse(&format!(
                "https://api.beatsaver.com/search/text/{}",
                page.saturating_sub(1)
            ))
            .unwrap();
            url.query_pairs_mut()
                .append_pair("q", query)
                .append_pair("sortOrder", sort);
            const BATCH_SIZE: u64 = 100;
            if !query.is_empty() {
                url.query_pairs_mut()
                    .append_pair("pageSize", &BATCH_SIZE.to_string());
            }
            if !ranked.is_empty() {
                url.query_pairs_mut().append_pair("ranked", ranked);
            }
            let data = get(&c, url)?;
            pages = if query.is_empty() {
                data["info"]["pages"].as_u64().ok_or(invalid)?
            } else {
                data["info"]["total"]
                    .as_u64()
                    .ok_or(invalid)?
                    .div_ceil(BATCH_SIZE)
            };
            for a in data["docs"].as_array().ok_or(invalid)? {
                let m = &a["metadata"];
                let Some(v) = a["versions"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .find(|v| v["state"] == "Published" && v["downloadURL"].is_string())
                else {
                    continue;
                };
                let mut tags = vec![];
                for d in v["diffs"].as_array().into_iter().flatten() {
                    if !tags.contains(&d["difficulty"]) {
                        tags.push(d["difficulty"].clone());
                    }
                }
                items.push(json!({
                    "id": format!("bs-{}",a["id"].as_str().ok_or(invalid)?),
                    "type":"maps", "title":m["songName"], "author":m["songAuthorName"],
                    "mapper":m["levelAuthorName"], "image":v["coverURL"], "url":v["downloadURL"],
                    "bpm":m["bpm"], "duration":m["duration"], "tags":tags
                }));
            }
        }
        _ => return Err(invalid.into()),
    }
    Ok(json!({"items":items,"pages":pages}))
}
#[tauri::command]
pub async fn catalog(
    source: String,
    page: u32,
    query: String,
    sort: String,
    ranked: String,
) -> Result<Value> {
    blocking(move || list(&source, page, &query, &sort, &ranked)).await
}

fn folder(app: &AppHandle, name: &str) -> Result<PathBuf> {
    let dir = data(app)?.join(name);
    fs::create_dir_all(&dir).map_err(err)?;
    if dir.canonicalize().map_err(err)?.parent()
        != Some(data(app)?.canonicalize().map_err(err)?.as_path())
    {
        return Err("Проверьте папку назначения".into());
    }
    Ok(dir)
}
fn save(
    base: &std::path::Path,
    mut input: impl Read,
    ext: &str,
    id: &str,
    title: &str,
    size: Option<u64>,
) -> Result<String> {
    if !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') || id.len() > 32 {
        return Err("Некорректный ID".into());
    }
    let title: String = title
        .chars()
        .filter(|c| c.is_alphanumeric() || " -_".contains(*c))
        .take(38)
        .collect();
    let path = base.join(format!("{id} {}.{ext}", title.trim()));
    let limit = if ext == "zip" {
        100_000_000
    } else {
        400_000_000
    };
    let max = size.unwrap_or(limit);
    if max == 0 || max > limit {
        return Err("Недопустимый размер файла".into());
    }
    let mut tmp = tempfile::Builder::new()
        .suffix(&format!(".{ext}"))
        .tempfile_in(path.parent().unwrap())
        .map_err(err)?;
    let n = io::copy(&mut (&mut input).take(max + 1), &mut tmp).map_err(err)?;
    if n == 0 || n > limit || size.is_some_and(|expected| n != expected) {
        return Err("Размер файла не совпал. Повторите загрузку.".into());
    }
    if ext == "zip" {
        tmp.rewind().map_err(err)?;
        let mut signature = [0; 4];
        if tmp.read_exact(&mut signature).is_err() || &signature != b"PK\x03\x04" {
            return Err("BeatSaver не вернул ZIP-архив карты.".into());
        }
    }
    if let Err(e) = tmp.persist_noclobber(&path) {
        if e.error.kind() != io::ErrorKind::AlreadyExists {
            return Err(err(e.error));
        }
        if describe(path.to_str().ok_or("Ошибка пути")?)?["hash"]
            != describe(e.file.path().to_str().ok_or("Ошибка пути")?)
                .map(|v| v["hash"].clone())
                .unwrap_or_default()
        {
            return Err("Уже есть файл с таким именем. Проверьте папку.".into());
        }
    }
    Ok(path.to_string_lossy().into_owned())
}
fn destination(id: &str, url: &Url) -> Result<(&'static str, &'static str)> {
    if url.scheme() != "https"
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Недопустимый адрес".into());
    }
    if id.starts_with("bs-") {
        let hash = url
            .path()
            .strip_prefix('/')
            .and_then(|p| p.strip_suffix(".zip"));
        if matches!(
            url.host_str(),
            Some("r2cdn.beatsaver.com" | "cdn.beatsaver.com")
        ) && hash.is_some_and(|h| h.len() == 40 && h.bytes().all(|b| b.is_ascii_hexdigit()))
        {
            return Ok(("maps", "zip"));
        }
        return Err("Недопустимая ссылка на карту BeatSaver".into());
    }
    if !url.path().starts_with("/files/") {
        return Err("Недопустимый адрес".into());
    }
    let ext = url
        .path()
        .rsplit('.')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    match (url.host_str(), ext.as_str()) {
        (Some("beatmods.com"), "saber") => Ok(("sabers", "saber")),
        (Some("beatmods.com"), "plat") => Ok(("stages", "plat")),
        (Some("beatmods.com"), "avatar") => Ok(("characters", "avatar")),
        (Some("beatmods.com"), "bloq") => Ok(("notes", "bloq")),
        (Some("cdn.reepresets.beatleader.com"), "reesaber") => Ok(("sabers", "reesaber")),
        _ => Err("Источник или формат не поддерживается".into()),
    }
}
#[tauri::command]
pub async fn acquire(
    app: AppHandle,
    id: String,
    title: String,
    url: String,
    size: u64,
) -> Result<String> {
    blocking(move || {
        let url = Url::parse(&url).map_err(err)?;
        let (dir, ext) = destination(&id, &url)?;
        let r = client(180)?
            .get(url)
            .send()
            .and_then(|r| r.error_for_status())
            .map_err(err)?;
        if !r.status().is_success() {
            return Err("Источник перенаправил запрос".into());
        }
        let expected = if ext == "zip" {
            r.content_length()
        } else {
            Some(size)
        };
        save(&folder(&app, dir)?, r, ext, &id, &title, expected)
    })
    .await
}
#[tauri::command]
pub async fn vroid(app: AppHandle) -> Result<()> {
    if let Some(w) = app.get_webview_window("vroid") {
        w.unminimize().map_err(err)?;
        return w.set_focus().map_err(err);
    }
    blocking(|| {
        let response = client(10)?
            .get("https://hub.vroid.com/en/")
            .send()
            .map_err(err)?;
        if response.status().is_server_error() {
            return Err("VRoid Hub временно недоступен".into());
        }
        Ok(())
    })
    .await?;
    let dir = folder(&app, "characters")?;
    tauri::WebviewWindowBuilder::new(
        &app,
        "vroid",
        tauri::WebviewUrl::External("https://hub.vroid.com/en/".parse().unwrap()),
    )
    .title("VRoid Hub — BeatPort")
    .inner_size(1000., 720.)
    .on_navigation(|u| {
        u.scheme() == "https"
            && u.host_str().is_some_and(|h| {
                h == "hub.vroid.com" || h.ends_with(".pixiv.net") || h.ends_with(".vroid.com")
            })
    })
    .on_download(move |w, event| {
        match event {
            DownloadEvent::Requested { destination, .. } => {
                if !destination
                    .extension()
                    .is_some_and(|e| e.eq_ignore_ascii_case("vrm"))
                {
                    let _ = w.emit_to("main", "vroid-error", ());
                    return false;
                }
                *destination = dir.join(format!(
                    "VRoid-{}.vrm",
                    SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .unwrap()
                        .as_nanos()
                ));
            }
            DownloadEvent::Finished {
                path: Some(path),
                success: true,
                ..
            } if path.starts_with(&dir) => {
                let _ = w.emit_to("main", "vroid-file", path);
            }
            _ => {
                let _ = w.emit_to("main", "vroid-error", ());
            }
        }
        true
    })
    .build()
    .map_err(err)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn maps_only_use_beatsaver_zip_links() {
        let hash = "a".repeat(40);
        let check = |url: &str| destination("bs-123", &Url::parse(url).unwrap());
        let link = format!("https://r2cdn.beatsaver.com/{hash}.zip");
        assert_eq!(check(&link).unwrap(), ("maps", "zip"));
        assert!(check(&link.replace("https:", "http:")).is_err());
        assert!(check(&link.replace("beatsaver.com", "beatsaver.com.example.org")).is_err());
        assert!(check(&link.replace(".zip", ".exe")).is_err());
        assert!(check("file:///C:/maps/local.zip").is_err());
        assert!(check("https://beatmods.com/files/test.saber").is_err());
        assert!(destination("bm-123", &Url::parse(&link).unwrap()).is_err());
    }

    #[test]
    fn maps_check_signature_and_size_even_without_content_length() {
        let dir = tempfile::tempdir().unwrap();
        let write = |bytes: &[u8], size| save(dir.path(), bytes, "zip", "bs-123", "Test", size);
        let bytes = b"PK\x03\x04test";
        assert!(write(b"<html>error</html>", None).is_err());
        assert!(write(b"", None).is_err());
        assert!(write(bytes, Some(100_000_001)).is_err());
        assert!(write(bytes, Some(9)).is_err());
        assert_eq!(dir.path().read_dir().unwrap().count(), 0);
        let path = write(bytes, None).unwrap();
        assert_eq!(path, write(bytes, Some(8)).unwrap());
        assert_eq!(describe(&path).unwrap()["kind"], "Карта");
        assert_eq!(fs::read(path).unwrap(), bytes);
    }

    #[test]
    fn save_checks_size_and_preserves_existing_files() {
        let dir = tempfile::tempdir().unwrap();
        let write = |bytes: &[u8]| save(dir.path(), bytes, "saber", "bm-123", "../Test", Some(3));
        assert!(write(b"ab").is_err());
        assert!(write(b"abcd").is_err());
        assert_eq!(dir.path().read_dir().unwrap().count(), 0);
        let file = write(b"abc").unwrap();
        assert_eq!(file, write(b"abc").unwrap());
        assert!(write(b"xyz").is_err());
        assert_eq!(fs::read(file).unwrap(), b"abc");
    }
    #[test]
    #[ignore]
    fn feeds() {
        for source in ["maps", "ree", "mods"] {
            let data = list(source, 1, "", "Latest", "").unwrap();
            let items = data["items"].as_array().unwrap();
            assert!(!items.is_empty());
            if source == "maps" {
                for item in items {
                    let url = Url::parse(item["url"].as_str().unwrap()).unwrap();
                    assert_eq!(
                        destination(item["id"].as_str().unwrap(), &url).unwrap(),
                        ("maps", "zip")
                    );
                }
            } else {
                let asset = items
                    .iter()
                    .find(|item| source == "ree" || item["type"] == "saber_saber")
                    .unwrap();
                let response = client(30)
                    .unwrap()
                    .get(asset["url"].as_str().unwrap())
                    .send()
                    .unwrap()
                    .error_for_status()
                    .unwrap();
                let dir = tempfile::tempdir().unwrap();
                let ext = if source == "ree" { "reesaber" } else { "saber" };
                let path = save(
                    dir.path(),
                    response,
                    ext,
                    asset["id"].as_str().unwrap(),
                    "Test",
                    asset["size"].as_u64(),
                )
                .unwrap();
                assert_eq!(describe(&path).unwrap()["size"], asset["size"]);
            }
        }
    }
}
