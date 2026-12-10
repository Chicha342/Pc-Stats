//! Goal / limit notifications (every 30 s) and the weekly automatic backup (checked hourly).

use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::Duration;

use anyhow::Result;
use chrono::{Local, Utc};

use super::Shared;
use crate::db::{self, goals::Alert};

const EVERY: Duration = Duration::from_secs(30);

pub fn spawn(db_path: PathBuf, backup_dir: PathBuf, shared: Arc<Shared>, notify: impl Fn(&Alert) + Send + 'static) -> Result<JoinHandle<()>> {
    let conn = db::open(&db_path)?;
    Ok(std::thread::Builder::new().name("alerts".into()).spawn(move || {
        // First check shortly after start (the tracker needs a moment for the live session).
        let mut wait = Duration::from_secs(10);
        let mut rounds: u64 = 0;
        loop {
            let step = Duration::from_millis(500);
            let mut waited = Duration::ZERO;
            while waited < wait {
                if shared.stop.load(Ordering::Relaxed) {
                    return;
                }
                std::thread::sleep(step);
                waited += step;
            }
            wait = EVERY;
            // Weekly backup: shortly after start, then checked every hour.
            if rounds % 120 == 0 && shared.settings.read().unwrap().auto_backup {
                match db::data::auto_backup(&conn, &Local, &backup_dir, Utc::now().timestamp_millis()) {
                    Ok(Some(p)) => log::info!("auto backup: {}", p.display()),
                    Ok(None) => {}
                    Err(e) => log::error!("auto backup: {e:#}"),
                }
            }
            rounds += 1;
            let enabled = {
                let s = shared.settings.read().unwrap();
                s.notifications && !s.paused
            };
            if !enabled {
                continue;
            }
            let live = *shared.live.lock().unwrap();
            match db::goals::due_alerts(&conn, &Local, Utc::now().timestamp_millis(), live) {
                Ok(alerts) => alerts.iter().for_each(&notify),
                Err(e) => log::error!("goal alerts: {e:#}"),
            }
        }
    })?)
}
