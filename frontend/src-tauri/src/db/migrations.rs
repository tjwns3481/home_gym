/// Embedded SQL migrations in order.
/// Each entry is (version, description, sql).
/// Migrations are applied in version order and tracked in the
/// `schema_migrations` table so each runs exactly once.
pub const MIGRATIONS: &[(u32, &str, &str)] = &[
    (
        1,
        "initial_schema",
        include_str!("../../../../db/migrations/001_initial_schema.sql"),
    ),
    (
        2,
        "seed_data",
        include_str!("../../../../db/migrations/002_seed_data.sql"),
    ),
];
