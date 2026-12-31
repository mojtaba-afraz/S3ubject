mod capacity;
mod commands;
mod credentials;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            commands::list_buckets,
            commands::list_objects,
            commands::upload_object,
            commands::delete_object,
            commands::get_presigned_url,
            commands::test_connection,
            commands::create_bucket,
            commands::create_folder,
            commands::file_sizes,
            commands::objects_exist,
            commands::scan_usage,
            commands::preview_object_text,
            capacity::server_capacity,
            credentials::save_credentials,
            credentials::delete_credentials,
            credentials::has_credentials,
        ])
        .setup(|app| {
            // Debug builds: S3UBJECT_DEVTOOLS=1 opens the web inspector at start.
            #[cfg(debug_assertions)]
            if std::env::var_os("S3UBJECT_DEVTOOLS").is_some() {
                if let Some(window) = app.get_webview_window("main") {
                    window.open_devtools();
                }
            }
            #[cfg(not(debug_assertions))]
            let _ = app;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
