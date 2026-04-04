-- Migration 002: Seed data
-- Default exercises and settings

INSERT OR IGNORE INTO exercises (id, name, category) VALUES
    ('ex_bench_press', 'Bench Press', 'chest'),
    ('ex_squat', 'Squat', 'legs'),
    ('ex_deadlift', 'Deadlift', 'back'),
    ('ex_overhead_press', 'Overhead Press', 'shoulders');

INSERT OR IGNORE INTO settings (key, value, data_type) VALUES
    ('confidence_threshold', '0.7', 'float'),
    ('theme', 'dark', 'string'),
    ('camera_fps', '30', 'integer');
