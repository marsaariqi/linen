use std::path::{Path, PathBuf};
use tauri::{Emitter, Manager};

fn is_supported_doc(path: &Path) -> bool {
  path
    .extension()
    .and_then(|e| e.to_str())
    .map(|ext| matches!(ext.to_ascii_lowercase().as_str(), "md" | "markdown" | "mdx" | "txt"))
    .unwrap_or(false)
}

fn extract_supported_file_paths(args: &[String], cwd: Option<&str>) -> Vec<String> {
  let base_dir = cwd
    .map(PathBuf::from)
    .or_else(|| std::env::current_dir().ok());

  args
    .iter()
    .skip(1)
    .filter(|arg| !arg.starts_with('-'))
    .filter_map(|raw| {
      let p = PathBuf::from(raw);
      let resolved = if p.is_absolute() {
        p
      } else if let Some(ref dir) = base_dir {
        dir.join(p)
      } else {
        p
      };
      if resolved.is_file() && is_supported_doc(&resolved) {
        resolved
          .canonicalize()
          .unwrap_or(resolved)
          .to_str()
          .map(|s| s.strip_prefix(r"\\?\").unwrap_or(s).to_string())
      } else {
        None
      }
    })
    .collect()
}

#[tauri::command]
fn get_startup_files() -> Vec<String> {
  let args: Vec<String> = std::env::args().collect();
  extract_supported_file_paths(&args, None)
}

#[tauri::command]
async fn close_splashscreen(window: tauri::Window) {
  if let Some(splashscreen) = window.get_webview_window("splashscreen") {
    let _ = splashscreen.close();
  }
  if let Some(main) = window.get_webview_window("main") {
    let _ = main.maximize();
    let _ = main.show();
    let _ = main.set_focus();
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let mut builder = tauri::Builder::default();

  #[cfg(desktop)]
  {
    builder = builder
      .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        let paths = extract_supported_file_paths(&args, Some(&cwd));
        if !paths.is_empty() {
          let _ = app.emit("open-files", paths);
        }
        if let Some(main) = app.get_webview_window("main") {
          let _ = main.unminimize();
          let _ = main.show();
          let _ = main.set_focus();
        }
      }))
      .plugin(tauri_plugin_updater::Builder::new().build());
  }

  builder
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_process::init())
    .invoke_handler(tauri::generate_handler![close_splashscreen, get_startup_files])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
