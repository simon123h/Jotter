// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{Manager, RunEvent, Url};

struct SidecarState(Mutex<Option<Child>>);

fn pick_free_port() -> u16 {
    TcpListener::bind("127.0.0.1:0")
        .and_then(|listener| listener.local_addr())
        .map(|addr| addr.port())
        .expect("failed to bind ephemeral loopback port")
}

fn sidecar_path() -> PathBuf {
    let exe = std::env::current_exe().expect("failed to locate current executable");
    let dir = exe.parent().expect("executable has no parent directory");
    let name = if cfg!(windows) {
        "jotter-server.exe"
    } else {
        "jotter-server"
    };
    dir.join(name)
}

fn wait_for_server(port: u16, timeout: Duration) -> bool {
    let addr = format!("127.0.0.1:{port}");
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if TcpStream::connect(&addr).is_ok() {
            return true;
        }
        thread::sleep(Duration::from_millis(100));
    }
    false
}

fn stop_sidecar(state: &SidecarState) {
    if let Ok(mut guard) = state.0.lock() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn main() {
    let port = pick_free_port();
    let binary = sidecar_path();
    let child = Command::new(&binary)
        .args(["--host", "127.0.0.1", "--port", &port.to_string(), "--no-browser"])
        .spawn()
        .unwrap_or_else(|err| panic!("failed to start sidecar at {}: {err}", binary.display()));

    let app = tauri::Builder::default()
        .manage(SidecarState(Mutex::new(Some(child))))
        .setup(move |app| {
            let handle = app.handle().clone();
            thread::spawn(move || {
                if !wait_for_server(port, Duration::from_secs(15)) {
                    eprintln!("Jotter Python backend did not become ready in time");
                    stop_sidecar(handle.state::<SidecarState>().inner());
                    handle.exit(1);
                    return;
                }
                match format!("http://127.0.0.1:{port}").parse::<Url>() {
                    Ok(url) => {
                        if let Some(window) = handle.get_webview_window("main") {
                            if let Err(err) = window.navigate(url) {
                                eprintln!("Failed to navigate main window: {err}");
                                stop_sidecar(handle.state::<SidecarState>().inner());
                                handle.exit(1);
                            }
                        }
                    }
                    Err(err) => {
                        eprintln!("Invalid backend URL: {err}");
                        stop_sidecar(handle.state::<SidecarState>().inner());
                        handle.exit(1);
                    }
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Jotter desktop application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit) {
            stop_sidecar(app_handle.state::<SidecarState>().inner());
        }
    });
}
