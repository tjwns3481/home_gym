pub mod commands;
pub mod db;
pub mod models;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(commands::sidecar::SidecarState::new())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            // Initialize the SQLite database in the app data directory
            let app_data_dir = app
                .handle()
                .path()
                .app_data_dir()
                .expect("failed to resolve app data directory");
            std::fs::create_dir_all(&app_data_dir)
                .expect("failed to create app data directory");

            let db_path = app_data_dir.join("sessions.db");
            let conn = db::open(&db_path).expect("failed to initialize database");
            app.manage(db::DbState::new(conn));

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // exercises
            commands::exercises::get_exercises,
            commands::exercises::get_exercise,
            commands::exercises::create_exercise,
            commands::exercises::update_exercise,
            commands::exercises::delete_exercise,
            // sessions
            commands::sessions::get_sessions,
            commands::sessions::get_session_by_id,
            commands::sessions::get_sessions_by_date,
            commands::sessions::create_session,
            commands::sessions::update_session,
            commands::sessions::delete_session,
            // sets
            commands::sets::get_sets_by_session,
            commands::sets::create_set,
            commands::sets::update_set,
            commands::sets::delete_set,
            // equipment
            commands::equipment::get_equipment,
            commands::equipment::get_equipment_by_id,
            commands::equipment::create_equipment,
            commands::equipment::update_equipment,
            commands::equipment::delete_equipment,
            commands::equipment::get_plates_by_equipment,
            commands::equipment::create_plate,
            commands::equipment::delete_plate,
            commands::equipment::get_equipment_with_plates,
            // dashboard (derived queries)
            commands::dashboard::get_today_summary,
            commands::dashboard::get_weekly_stats,
            commands::dashboard::get_personal_records,
            // history / exercise stats / growth trend
            commands::history::get_exercise_stats,
            commands::history::get_growth_trend,
            // settings
            commands::settings::get_setting,
            commands::settings::get_all_settings,
            commands::settings::set_setting,
            // sidecar / camera
            commands::sidecar::init_camera,
            commands::sidecar::get_frame_result,
            commands::sidecar::process_frame,
            commands::sidecar::close_camera,
            commands::sidecar::list_camera_devices,
            commands::sidecar::reset_rep_counter,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
