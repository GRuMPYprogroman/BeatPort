use super::*;
use reqwest::{blocking::Client, Url};
use tauri::webview::DownloadEvent;

fn client(seconds: u64) -> Result<Client> {
    Client::builder()
        .user_agent("BeatPort/1.0")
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
            if !ranked.is_empty() {
                url.query_pairs_mut().append_pair("ranked", ranked);
            }
            let data = get(&c, url)?;
            pages = data["info"]["pages"].as_u64().ok_or(invalid)?;
            for a in data["docs"].as_array().ok_or(invalid)? {
                let m = &a["metadata"];
                let v = &a["versions"][0];
                let mut tags = vec![];
                for d in v["diffs"].as_array().into_iter().flatten() {
                    if !tags.contains(&d["difficulty"]) {
                        tags.push(d["difficulty"].clone());
                    }
                }
                items.push(json!({
                    "id": format!("bs-{}",a["id"].as_str().ok_or(invalid)?),
                    "type":"maps", "title":m["songName"], "author":m["songAuthorName"],
                    "mapper":m["levelAuthorName"], "image":v["coverURL"],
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

fn folder(name: &str) -> Result<PathBuf> {
    let dir = root()?.join(name);
    fs::create_dir_all(&dir).map_err(err)?;
    if dir.canonicalize().map_err(err)?.parent()
        != Some(root()?.canonicalize().map_err(err)?.as_path())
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
    size: u64,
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
    if size == 0 || size > limit {
        return Err("Недопустимый размер файла".into());
    }
    let mut tmp = tempfile::Builder::new()
        .suffix(&format!(".{ext}"))
        .tempfile_in(path.parent().unwrap())
        .map_err(err)?;
    let n = io::copy(&mut (&mut input).take(size + 1), &mut tmp).map_err(err)?;
    if n != size {
        return Err("Размер файла не совпал. Повторите загрузку.".into());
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
#[tauri::command]
pub async fn acquire(id: String, title: String, url: String, size: u64) -> Result<String> {
    blocking(move || {
        if id.starts_with("bs-") {
            let meta = describe(&url)?;
            if meta["kind"] != "Карта" {
                return Err("Выберите ZIP карты".into());
            }
            return save(
                &folder("maps")?,
                fs::File::open(&url).map_err(err)?,
                "zip",
                &id,
                &title,
                meta["size"].as_u64().unwrap(),
            );
        }
        let url = Url::parse(&url).map_err(err)?;
        let ext = url
            .path()
            .rsplit('.')
            .next()
            .unwrap_or("")
            .to_ascii_lowercase();
        let dir = match (url.host_str(), ext.as_str()) {
            (Some("beatmods.com"), "saber") => "sabers",
            (Some("beatmods.com"), "plat") => "stages",
            (Some("beatmods.com"), "avatar") => "characters",
            (Some("beatmods.com"), "bloq") => "notes",
            (Some("cdn.reepresets.beatleader.com"), "reesaber") => "sabers",
            _ => return Err("Источник или формат не поддерживается".into()),
        };
        if url.scheme() != "https" || url.port().is_some() || !url.path().starts_with("/files/") {
            return Err("Недопустимый адрес".into());
        }
        let r = client(180)?
            .get(url)
            .send()
            .and_then(|r| r.error_for_status())
            .map_err(err)?;
        if !r.status().is_success() {
            return Err("Источник перенаправил запрос".into());
        }
        save(&folder(dir)?, r, &ext, &id, &title, size)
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
    let dir = folder("characters")?;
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
    fn save_checks_size_and_preserves_existing_files() {
        let dir = tempfile::tempdir().unwrap();
        let write = |bytes: &[u8]| save(dir.path(), bytes, "saber", "bm-123", "../Test", 3);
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
            if source != "maps" {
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
                    asset["size"].as_u64().unwrap(),
                )
                .unwrap();
                assert_eq!(describe(&path).unwrap()["size"], asset["size"]);
            }
            assert!(!items.is_empty());
        }
    }
}
