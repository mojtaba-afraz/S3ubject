mod commands;
mod credentials;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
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
            credentials::save_credentials,
            credentials::delete_credentials,
            credentials::has_credentials,
        ])
        .setup(|app| {
            #[cfg(debug_assertions)]
            {
                let window = app.get_webview_window("main").unwrap();
                window.open_devtools();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
