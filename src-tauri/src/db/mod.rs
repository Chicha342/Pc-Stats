//! SQLite storage: connection setup, migrations, and write/read helpers.

pub mod apps;
pub mod background;
pub mod data;
pub mod demo;
pub mod games;
pub mod goals;
pub mod music;
pub mod queries;
pub mod reports;
pub mod sites;
pub mod store;

use anyhow::{Context, Result};
use rusqlite::Connection;
use std::path::Path;

/// Ordered migrations; index + 1 == schema version stored in `PRAGMA user_version`.
const MIGRATIONS: &[&str] = &[
    include_str!("migrations/0001_init.sql"),
    include_str!("migrations/0002_icons.sql"),
    include_str!("migrations/0003_fix_names.sql"),
    include_str!("migrations/0004_sites.sql"),
    include_str!("migrations/0005_music.sql"),
    include_str!("migrations/0006_goals.sql"),
    include_str!("migrations/0007_background_afk.sql"),
    include_str!("migrations/0008_merge_app_versions.sql"),
    include_str!("migrations/0009_game_completed.sql"),
];

/// Schema version this build creates (number of migrations).
pub fn schema_version() -> usize {
    MIGRATIONS.len()
}

pub fn open(path: &Path) -> Result<Connection> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).with_context(|| format!("create {}", dir.display()))?;
    }
    let mut conn = Connection::open(path).with_context(|| format!("open {}", path.display()))?;
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

pub fn open_in_memory() -> Result<Connection> {
    let mut conn = Connection::open_in_memory()?;
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

fn configure(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 5000;
         PRAGMA cache_size = -4000;",
    )?;
    Ok(())
}

fn migrate(conn: &mut Connection) -> Result<()> {
    let current: usize = conn.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? as usize;
    if current > MIGRATIONS.len() {
        anyhow::bail!("database schema v{current} is newer than this app (v{})", MIGRATIONS.len());
    }
    for (i, sql) in MIGRATIONS.iter().enumerate().skip(current) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql).with_context(|| format!("migration {}", i + 1))?;
        tx.pragma_update(None, "user_version", (i + 1) as i64)?;
        tx.commit()?;
        log::info!("applied migration {}", i + 1);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn migrations_apply_and_seed_categories() {
        let c = super::open_in_memory().unwrap();
        let n: i64 = c.query_row("SELECT COUNT(*) FROM categories", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 6);
        let v: i64 = c.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(v as usize, super::MIGRATIONS.len());
    }
}
