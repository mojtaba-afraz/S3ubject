mod clients;
mod commands;
mod credentials;
mod transfers;

use tauri::{Manager, RunEvent};

/// Every command the frontend can call. `src/lib/bindings.ts` is generated
/// from this list (see the `bindings` test), so the TypeScript types always
/// match the Rust ones.
fn specta() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::<tauri::Wry>::new()
        .commands(tauri_specta::collect_commands![
            commands::list_buckets,
            commands::list_objects,
            commands::delete_object,
            commands::get_presigned_url,
            commands::test_connection,
            commands::create_bucket,
            commands::create_folder,
            commands::file_sizes,
            commands::objects_exist,
            commands::scan_usage,
            commands::preview_object_text,
            commands::server_capacity,
            credentials::save_credentials,
            credentials::delete_credentials,
            credentials::has_credentials,
            transfers::start_upload,
            transfers::inspect_folder,
            transfers::start_download,
            transfers::cancel_transfer,
            transfers::retry_transfer,
            transfers::dismiss_transfer,
            transfers::clear_transfers,
            transfers::list_transfers,
            transfers::set_transfer_concurrency,
        ])
        .events(tauri_specta::collect_events![
            transfers::TransferBatchAdded,
            transfers::TransferChanged,
            transfers::TransfersProgress,
            transfers::TransfersRemoved,
        ])
        // Commands throw this; it is not part of any return type.
        .typ::<s3ubject_core::Error>()
        // Sizes are u64; no file or bucket comes near 2^53 bytes.
        .dangerously_cast_bigints_to_number()
        // One TypeScript type per Rust type: none of them is renamed
        // differently for sending and receiving.
        .disable_serde_phases()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let specta = specta();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(clients::ClientCache::default())
        .invoke_handler(specta.invoke_handler())
        .setup(move |app| {
            specta.mount_events(app)?;
            app.manage(transfers::engine(app.handle().clone()));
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
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Stop transfers on quit, so multipart uploads are aborted on
            // the server instead of left half done.
            if let RunEvent::ExitRequested { .. } = event {
                let engine = app.state::<s3ubject_core::TransferEngine>();
                if engine.is_busy() {
                    engine.cancel_all();
                    tauri::async_runtime::block_on(
                        engine.wait_idle(std::time::Duration::from_secs(2)),
                    );
                }
            }
        });
}

#[cfg(test)]
mod tests {
    /// Writes `src/lib/bindings.ts`. CI runs the tests and then fails if
    /// the file changed, so a command change must come with its bindings.
    #[test]
    fn bindings() {
        let header = "// Generated from the Rust commands by `cargo test -p s3ubject bindings`. Do not edit.\n";
        super::specta()
            .export(
                specta_typescript::Typescript::default().header(header),
                concat!(env!("CARGO_MANIFEST_DIR"), "/../src/lib/bindings.ts"),
            )
            .expect("export the TypeScript bindings");
    }
}
