#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod catalog;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, TcpStream, UdpSocket},
    path::PathBuf,
    process::{ChildStdin, Command, Stdio},
    sync::Mutex,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};

type Result<T> = std::result::Result<T, String>;
static BUSY: Mutex<bool> = Mutex::new(false);
static CANCELLED: Mutex<bool> = Mutex::new(false);
struct Reservation;
impl Drop for Reservation {
    fn drop(&mut self) {
        *BUSY.lock().unwrap() = false
    }
}
static JOB: Mutex<Option<ChildStdin>> = Mutex::new(None);
fn err(e: impl ToString) -> String {
    e.to_string()
}
fn private(ip: &str) -> Result<Ipv4Addr> {
    ip.parse::<Ipv4Addr>()
        .ok()
        .filter(|a| a.is_private())
        .ok_or("Введите локальный IPv4 консоли".into())
}
fn data(app: &AppHandle) -> Result<PathBuf> {
    let exe = std::env::current_exe().map_err(err)?;
    let parent = exe.parent().ok_or("Ошибка пути")?;
    let root = if parent.join("portable.txt").is_file() {
        parent.join("data")
    } else {
        app.path().app_data_dir().map_err(err)?
    };
    fs::create_dir_all(&root).map_err(err)?;
    Ok(root)
}
fn history(app: &AppHandle) -> Result<Vec<Value>> {
    let path = data(app)?.join("history.json");
    if !path.exists() {
        return Ok(vec![]);
    }
    serde_json::from_slice(&fs::read(path).map_err(err)?).map_err(err)
}
#[tauri::command]
fn settings(app: AppHandle) -> Result<Value> {
    Ok(
        json!({"ip":fs::read_to_string(data(&app)?.join("console.txt")).unwrap_or_default(),"history":history(&app)?}),
    )
}
#[tauri::command]
fn save_ip(app: AppHandle, ip: String) -> Result<()> {
    if !ip.is_empty() {
        private(&ip)?;
    }
    fs::write(data(&app)?.join("console.txt"), ip).map_err(err)
}
fn ftp(ip: Ipv4Addr, ms: u64) -> Option<u128> {
    let now = Instant::now();
    let wait = Duration::from_millis(ms);
    let mut s = TcpStream::connect_timeout(&(ip, 2121).into(), wait).ok()?;
    s.set_read_timeout(Some(Duration::from_millis(800))).ok()?;
    let mut banner = [0; 3];
    s.read_exact(&mut banner).ok()?;
    (banner == *b"220").then(|| now.elapsed().as_millis().max(1))
}
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(err)?
}
#[tauri::command]
async fn ping(ip: String) -> Result<Option<u128>> {
    blocking(move || Ok(ftp(private(&ip)?, 1000))).await
}
#[tauri::command]
async fn scan() -> Result<Vec<String>> {
    blocking(|| {
        let sock = UdpSocket::bind("0.0.0.0:0").map_err(err)?;
        sock.connect("192.0.2.1:80").map_err(err)?;
        let local = private(&sock.local_addr().map_err(err)?.ip().to_string())?;
        let [a, b, c, _] = local.octets();
        let hits = Mutex::new(vec![]);
        std::thread::scope(|scope| {
            for i in 1..=16 {
                let hits = &hits;
                scope.spawn(move || {
                    for n in (i..=254).step_by(16) {
                        let addr = Ipv4Addr::new(a, b, c, n);
                        if addr != local && ftp(addr, 300).is_some() {
                            hits.lock().unwrap().push(addr.to_string());
                        }
                    }
                });
            }
        });
        Ok(hits.into_inner().unwrap())
    })
    .await
}

fn describe(path: &str) -> Result<Value> {
    let p = PathBuf::from(path);
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let kind = match ext.as_str() {
        "zip" => "Карта",
        "saber" | "whacker" | "reesaber" | "json" => "Меч",
        "plat" => "Сцена",
        "avatar" | "vrm" => "Персонаж",
        "bloq" | "cyoob" => "Блоки",
        _ => return Err("Неподдерживаемый формат".into()),
    };
    if !p.is_absolute() || !p.is_file() || p.is_symlink() {
        return Err("Выберите обычный файл".into());
    }
    let mut file = fs::File::open(&p).map_err(err)?;
    let size = file.metadata().map_err(err)?.len();
    let max = if ext == "zip" { 100 } else { 400 };
    if size == 0 || size > max * 1000000 {
        return Err(format!("Нужен непустой файл до {max} МБ"));
    }
    let mut hash = Sha256::new();
    io::copy(&mut file, &mut hash).map_err(err)?;
    Ok(
        json!({"path":path,"name":p.file_name().and_then(|s|s.to_str()),"size":size,"kind":kind,"hash":format!("{:x}",hash.finalize())}),
    )
}
#[tauri::command]
async fn inspect(paths: Vec<String>) -> Result<Vec<Value>> {
    blocking(move || {
        Ok(paths
            .iter()
            .map(|p| describe(p).unwrap_or_else(|e| json!({"error":format!("{} • {}",p,e)})))
            .collect())
    })
    .await
}
#[tauri::command]
fn cancel() -> Result<()> {
    *CANCELLED.lock().unwrap() = true;
    if let Some(stdin) = JOB.lock().unwrap().as_mut() {
        stdin.write_all(b"x\n").map_err(err)?;
    }
    Ok(())
}
fn worker(app: &AppHandle) -> Result<PathBuf> {
    let name = format!("beatport-worker{}", std::env::consts::EXE_SUFFIX);
    let path = app
        .path()
        .resource_dir()
        .map_err(err)?
        .join("runtime")
        .join(name);
    if !path.is_file() {
        return Err("Не найден модуль передачи. Переустановите BeatPort.".into());
    }
    Ok(path)
}
fn run(app: &AppHandle, ip: &str, path: &str, hash: &str, repeat: bool) -> Result<Value> {
    let mut child = {
        let mut job = JOB.lock().unwrap();
        if *CANCELLED.lock().unwrap() {
            return Ok(json!({"cancelled":true}));
        }
        if job.is_some() {
            return Err("Передача уже идёт".into());
        }
        let mut command = Command::new(worker(app)?);
        #[cfg(windows)]
        std::os::windows::process::CommandExt::creation_flags(&mut command, 0x08000000);
        let mut child = command
            .env("BEATPORT_DATA", data(app)?)
            .args([ip, path, hash, if repeat { "yes" } else { "no" }])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(err)?;
        *job = child.stdin.take();
        child
    };
    let mut result = json!({"error":"Не удалось запустить импорт. Переустановите BeatPort."});
    for line in BufReader::new(child.stdout.take().unwrap())
        .lines()
        .map_while(|r| r.ok())
    {
        if let Ok(msg) = serde_json::from_str::<Value>(&line) {
            if msg.get("phase").is_some() {
                let _ = app.emit("meter", msg);
            } else {
                result = msg;
            }
        }
    }
    let status = child.wait();
    *JOB.lock().unwrap() = None;
    status.map_err(err)?;
    Ok(result)
}
#[tauri::command]
async fn transfer(
    app: AppHandle,
    ip: String,
    path: String,
    hash: String,
    repeat: bool,
) -> Result<Value> {
    blocking(move || {
        private(&ip)?;
        let _reservation = {
            let mut busy = BUSY.lock().unwrap();
            if *busy {
                return Err("Передача уже идёт".into());
            }
            *busy = true;
            *CANCELLED.lock().unwrap() = false;
            Reservation
        };
        let lock = fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(data(&app)?.join("transfer.lock"))
            .map_err(err)?;
        lock.try_lock()
            .map_err(|_| "Передача уже идёт в другом окне")?;
        let mut item = describe(&path)?;
        if item["hash"] != hash {
            return Err("Файл изменился. Добавьте заново.".into());
        }
        let mut records = history(&app)?;
        if !repeat && records.iter().any(|r| r["ip"] == ip && r["hash"] == hash) {
            return Ok(json!({"duplicate":true}));
        }
        let result = run(&app, &ip, &path, &hash, repeat)?;
        if result["ok"] == true {
            item["ip"] = json!(ip);
            item["date"] = json!(SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_millis());
            records.insert(0, item.clone());
            let root = data(&app)?;
            let tmp = root.join("history.tmp");
            fs::write(&tmp, serde_json::to_vec(&records).map_err(err)?)
                .and_then(|_| fs::rename(tmp, root.join("history.json")))
                .map_err(|e| format!("Передано, но история не сохранена: {e}"))?;
            return Ok(json!({"receipt":item}));
        }
        Ok(result)
    })
    .await
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                if *BUSY.lock().unwrap() {
                    api.prevent_close();
                    let _ = w.emit("busy", ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            settings,
            save_ip,
            inspect,
            transfer,
            cancel,
            ping,
            scan,
            catalog::catalog,
            catalog::acquire,
            catalog::vroid
        ])
        .run(tauri::generate_context!())
        .expect("BeatPort");
}
