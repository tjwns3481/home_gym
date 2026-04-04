# 04-database-design.md - Database Design

## 1. Entity Relationship Diagram (ERD)

### ASCII ERD

```
┌──────────────────────┐
│    exercises         │
├──────────────────────┤
│ id (PK)              │ 1
│ name (VARCHAR)       ├─────────────┐
│ category (VARCHAR)   │             │
│ created_at           │             │ N
│ updated_at           │             │
└──────────────────────┘             │
                                     │
                         ┌───────────┴──────────┐
                         │                      │
                    ┌────┴─────────────┐   ┌────┴─────────────┐
                    │      sets        │   │    sessions      │
                    ├──────────────────┤   ├──────────────────┤
                    │ id (PK)          │   │ id (PK)          │
                    │ session_id (FK)  │─┐ │ date             │
                    │ exercise_id (FK) ├─┼→│ total_volume_kg  │
                    │ set_number       │ │ │ duration_minutes │
                    │ reps             │ │ │ created_at       │
                    │ weight_kg        │ │ │ updated_at       │
                    │ estimated_at     │ │ │                  │
                    │ notes            │ │ └──────────────────┘
                    │ created_at       │ │         1
                    └──────────────────┘ │         │
                                         │         │
                                         │ N       │
                                         └─────────┘

┌──────────────────────┐      ┌──────────────────────┐
│    equipment         │      │    settings          │
├──────────────────────┤      ├──────────────────────┤
│ id (PK)              │      │ key (PK)             │
│ name (VARCHAR)       │      │ value (TEXT)         │
│ category (VARCHAR)   │      │ data_type (VARCHAR)  │
│ description (TEXT)   │      │ updated_at           │
│ created_at           │      └──────────────────────┘
│ updated_at           │
└──────────────────────┘

┌──────────────────────────┐
│   equipment_plates       │
├──────────────────────────┤
│ id (PK)                  │
│ equipment_id (FK)        │
│ weight_kg (REAL)         │
│ color (VARCHAR)          │
│ size_pixels (INT)        │ ← OCR 캘리브레이션용
│ barcode (VARCHAR)        │ ← 향후
│ created_at               │
│ updated_at               │
└──────────────────────────┘

Legend:
PK = Primary Key
FK = Foreign Key
1:N = One-to-Many
M:N = Many-to-Many (not shown)
```

---

## 2. 테이블 설계

### 2.1 exercises 테이블 (운동 종류 마스터)

**목적**: 운동 종류의 메타데이터 저장

```sql
CREATE TABLE exercises (
    id TEXT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    category VARCHAR(50) NOT NULL,
    description TEXT,
    muscle_groups TEXT, -- JSON: ["chest", "triceps", "shoulders"]
    equipment_required TEXT, -- JSON: ["barbell", "rack"]
    instructions TEXT,
    ai_model_name VARCHAR(100), -- "mediapipe_v1", "custom_classifier_v2"
    difficulty INT, -- 1-5
    is_active BOOLEAN DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO exercises VALUES
('bench_press', 'Bench Press', 'chest', 'Barbell bench press with rack', '["chest","triceps","shoulders"]', '["barbell","rack"]', NULL, 'mediapipe_v1', 3, 1, datetime('now'), datetime('now')),
('squat', 'Squat', 'legs', 'Barbell back squat with rack', '["quads","glutes","hamstrings"]', '["barbell","rack"]', NULL, 'mediapipe_v1', 4, 1, datetime('now'), datetime('now')),
('deadlift', 'Deadlift', 'back', 'Barbell deadlift', '["back","glutes","hamstrings"]', '["barbell","plates"]', NULL, 'mediapipe_v1', 5, 1, datetime('now'), datetime('now')),
('overhead_press', 'Overhead Press', 'shoulders', 'Standing barbell overhead press', '["shoulders","triceps","chest"]', '["barbell","rack"]', NULL, 'mediapipe_v1', 3, 1, datetime('now'), datetime('now')),
('barbell_row', 'Barbell Row', 'back', 'Barbell bent-over row', '["back","biceps"]', '["barbell"]', NULL, 'mediapipe_v1', 3, 1, datetime('now'), datetime('now'));
```

**설명**:
- `id`: 머신에서 읽을 수 있는 고유 식별자
- `category`: 운동 부위 분류
- `muscle_groups`: JSON 배열로 근육군 저장
- `equipment_required`: 필요한 기구 (기구 등록과 연동)
- `ai_model_name`: AI 모델 버전 추적 (모델 업데이트 시 역호환성)
- `is_active`: 소프트 삭제 (비활성 운동은 기록에 남지만 새로 선택 불가)

---

### 2.2 sessions 테이블 (운동 세션)

**목적**: 운동 세션의 전체 기록

```sql
CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    date DATE NOT NULL,
    start_time TIME,
    end_time TIME,
    duration_minutes INT,
    total_volume_kg REAL,
    total_reps INT,
    notes TEXT,
    is_finalized BOOLEAN DEFAULT 0, -- 편집 가능한 상태인지 확인
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 예시 데이터
INSERT INTO sessions VALUES
('sess_20240404_001', '2024-04-04', '06:00', '06:35', 35, 4000.0, 40, 'Good morning session', 1, datetime('now'), datetime('now')),
('sess_20240403_001', '2024-04-03', '18:00', '18:45', 45, 3500.0, 38, 'Evening session', 1, datetime('now'), datetime('now'));
```

**설명**:
- `id`: 고유 세션 ID (형식: `sess_YYYYMMDD_NNN`)
- `date`: 세션 날짜 (검색 및 히스토리 정렬용)
- `total_volume_kg`: 모든 세트의 볼륨 합계 (캐시)
- `is_finalized`: 0이면 편집 가능, 1이면 확정 (편집 불가)

---

### 2.3 sets 테이블 (세트 기록)

**목적**: 각 세션의 개별 세트 기록

```sql
CREATE TABLE sets (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    exercise_id TEXT NOT NULL,
    set_number INT NOT NULL,
    reps INT NOT NULL,
    weight_kg REAL NOT NULL,
    weight_estimated BOOLEAN DEFAULT 1, -- 0: 사용자 입력, 1: AI 추정
    volume_kg REAL, -- reps × weight_kg (캐시)
    rir INT, -- Reps In Reserve (추후)
    rpe REAL, -- Rate of Perceived Exertion 1-10 (추후)
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (exercise_id) REFERENCES exercises(id)
);

CREATE INDEX idx_sets_session_id ON sets(session_id);
CREATE INDEX idx_sets_exercise_id ON sets(exercise_id);
CREATE INDEX idx_sets_date ON sets(created_at);

-- 예시 데이터
INSERT INTO sets VALUES
('set_sess_20240404_001_bench_1', 'sess_20240404_001', 'bench_press', 1, 10, 100.0, 1, 1000.0, NULL, NULL, NULL, datetime('now'), datetime('now')),
('set_sess_20240404_001_bench_2', 'sess_20240404_001', 'bench_press', 2, 10, 100.0, 1, 1000.0, NULL, NULL, NULL, datetime('now'), datetime('now')),
('set_sess_20240404_001_bench_3', 'sess_20240404_001', 'bench_press', 3, 8, 100.0, 1, 800.0, NULL, NULL, NULL, datetime('now'), datetime('now')),
('set_sess_20240404_001_bench_4', 'sess_20240404_001', 'bench_press', 4, 7, 100.0, 1, 700.0, NULL, NULL, NULL, datetime('now'), datetime('now')),
('set_sess_20240404_001_bench_5', 'sess_20240404_001', 'bench_press', 5, 5, 100.0, 1, 500.0, NULL, NULL, NULL, datetime('now'), datetime('now'));
```

**설명**:
- `id`: 고유 세트 ID (형식: `set_sess_{SESSION_ID}_{EXERCISE}_{SET_NUMBER}`)
- `weight_estimated`: 무게 추정 방식 추적 (AI vs 수동 입력)
- `volume_kg`: 계산된 볼륨 (캐시로 조회 성능 향상)
- `rir`, `rpe`: 향후 기능 (RPE 기반 훈련 강도 추적)

---

### 2.4 equipment 테이블 (기구 마스터)

**목적**: 사용자가 등록한 홈짐 기구

```sql
CREATE TABLE equipment (
    id TEXT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    category VARCHAR(50) NOT NULL, -- "barbell", "dumbbell", "plate", "machine"
    description TEXT,
    weight_kg REAL, -- 기구 자체 무게 (e.g., 바벨 20kg)
    color VARCHAR(50),
    status VARCHAR(20) DEFAULT 'active', -- "active", "damaged", "removed"
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 예시 데이터
INSERT INTO equipment VALUES
('eq_barbell_01', 'Barbell (Olympic)', 'barbell', 'Standard 45lb Olympic bar', 20.0, 'black', 'active', NULL, datetime('now'), datetime('now')),
('eq_barbell_02', 'EZ Curl Bar', 'barbell', 'EZ Curl bar', 12.0, 'red', 'active', NULL, datetime('now'), datetime('now'));
```

---

### 2.5 equipment_plates 테이블 (플레이트 마스터)

**목적**: 바벨에 사용되는 플레이트 기록

```sql
CREATE TABLE equipment_plates (
    id TEXT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    weight_kg REAL NOT NULL,
    color VARCHAR(50),
    size_mm INT, -- 플레이트 직경 (mm)
    ocr_calibration_pixels INT, -- 카메라에서의 픽셀 크기
    quantity INT DEFAULT 1, -- 보유 개수
    barcode VARCHAR(50),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 예시 데이터 (국제 표준)
INSERT INTO equipment_plates VALUES
('plate_2_5', 'Plate 2.5kg', 2.5, 'red', 175, 45, 2, NULL, NULL, datetime('now'), datetime('now')),
('plate_5', 'Plate 5kg', 5.0, 'blue', 205, 65, 4, NULL, NULL, datetime('now'), datetime('now')),
('plate_10', 'Plate 10kg', 10.0, 'yellow', 280, 125, 4, NULL, NULL, datetime('now'), datetime('now')),
('plate_20', 'Plate 20kg', 20.0, 'red', 340, 210, 4, NULL, NULL, datetime('now'), datetime('now')),
('plate_25', 'Plate 25kg', 25.0, 'red', 370, 250, 8, NULL, NULL, datetime('now'), datetime('now'));
```

**설명**:
- `weight_kg`: 플레이트 무게
- `size_mm`: 플레이트 직경 (사이즈 분류용)
- `ocr_calibration_pixels`: 카메라 영상에서의 픽셀 크기 (사이즈 분류 모델 학습용)
- `quantity`: 보유 개수

---

### 2.6 settings 테이블 (앱 설정)

**목적**: 사용자 환경 설정 저장

```sql
CREATE TABLE settings (
    key VARCHAR(100) PRIMARY KEY,
    value TEXT NOT NULL,
    data_type VARCHAR(20), -- "string", "int", "float", "boolean", "json"
    description TEXT,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 예시 데이터
INSERT INTO settings VALUES
('app_version', '1.0.0', 'string', 'Current app version', datetime('now')),
('camera_device_id', 'default', 'string', 'Selected camera device', datetime('now')),
('camera_resolution', '{"width": 1920, "height": 1080}', 'json', 'Camera resolution', datetime('now')),
('camera_brightness', '127', 'int', 'Camera brightness (0-255)', datetime('now')),
('camera_fps', '30', 'int', 'Camera FPS target', datetime('now')),
('exercise_confidence_threshold', '0.7', 'float', 'Exercise classification confidence threshold', datetime('now')),
('rep_detection_enabled', '1', 'boolean', 'Enable automatic rep counting', datetime('now')),
('weight_detection_method', 'ocr_and_size_classification', 'string', 'Weight detection strategy', datetime('now')),
('ui_theme', 'dark', 'string', 'UI theme (dark/light)', datetime('now')),
('data_backup_enabled', '0', 'boolean', 'Enable automatic backups', datetime('now')),
('data_backup_path', '', 'string', 'Backup directory path', datetime('now'));
```

**설명**:
- `key`: 설정 키 (고유)
- `value`: JSON 문자열로 저장 (유연성)
- `data_type`: 값의 데이터 타입 (재직렬화용)
- 변경 시 `updated_at` 갱신하여 버전 관리

---

## 3. 데이터 정규화 및 일관성

### 3.1 정규화 수준 (Third Normal Form - 3NF)

```
exercises (PK: id)
    ↓ (1:N)
sets (PK: id, FK: session_id, exercise_id)

sessions (PK: id)
    ↓ (1:N)
sets (PK: id, FK: session_id, exercise_id)

equipment (PK: id)
    ↓ (1:N)
equipment_plates (PK: id)

settings (PK: key)
```

**특징**:
- No transitive dependencies
- All attributes depend on primary key only
- Suitable for relational database

---

### 3.2 데이터 무결성 제약

```sql
-- Foreign Key Constraints
ALTER TABLE sets ADD CONSTRAINT fk_session FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE;
ALTER TABLE sets ADD CONSTRAINT fk_exercise FOREIGN KEY (exercise_id) REFERENCES exercises(id) ON DELETE RESTRICT;

-- Unique Constraints
CREATE UNIQUE INDEX idx_exercises_name ON exercises(name);
CREATE UNIQUE INDEX idx_equipment_plates_weight_color ON equipment_plates(weight_kg, color);

-- Check Constraints (SQLite 3.32+)
CREATE TABLE sessions (
    -- ...
    duration_minutes INT CHECK (duration_minutes > 0),
    total_volume_kg REAL CHECK (total_volume_kg >= 0),
    -- ...
);

CREATE TABLE sets (
    -- ...
    reps INT CHECK (reps > 0),
    weight_kg REAL CHECK (weight_kg > 0),
    set_number INT CHECK (set_number > 0),
    -- ...
);
```

---

## 4. 인덱스 전략

### 4.1 인덱스 설계

```sql
-- 세션 조회 (날짜별 필터링)
CREATE INDEX idx_sessions_date ON sessions(date DESC);
CREATE INDEX idx_sessions_created_at ON sessions(created_at DESC);

-- 세트 조회 (세션별, 운동별)
CREATE INDEX idx_sets_session_id ON sets(session_id);
CREATE INDEX idx_sets_exercise_id ON sets(exercise_id);
CREATE INDEX idx_sets_session_exercise ON sets(session_id, exercise_id);

-- 운동 조회 (카테고리별)
CREATE INDEX idx_exercises_category ON exercises(category);
CREATE INDEX idx_exercises_is_active ON exercises(is_active);

-- 통계 쿼리 최적화
CREATE INDEX idx_sets_created_at_exercise ON sets(created_at DESC, exercise_id);
CREATE INDEX idx_sets_weight_kg ON sets(weight_kg DESC);

-- 기구 조회
CREATE INDEX idx_equipment_category ON equipment(category);
CREATE INDEX idx_equipment_plates_weight ON equipment_plates(weight_kg);

-- 설정 조회 (거의 모든 조회가 PK이므로 추가 인덱스 불필요)
```

### 4.2 쿼리 성능

| 쿼리 | 예상 시간 | 인덱스 |
|------|---------|--------|
| 세션 목록 (최근순) | < 100ms | idx_sessions_created_at |
| 특정 운동 이력 | < 100ms | idx_sets_exercise_id |
| 주간 통계 | < 200ms | idx_sets_created_at_exercise |
| 월간 기록 내보내기 | < 500ms | idx_sets_session_id |
| 플레이트 목록 | < 50ms | idx_equipment_plates_weight |

---

## 5. SQLite 특화 고려사항

### 5.1 SQLite vs 관계형 DB

**SQLite 선택 이유**:
- 파일 기반 (설정 불필요)
- 트랜잭션 지원 (데이터 무결성)
- 풍부한 함수 (JSON 지원)
- 가볍고 빠름

**SQLite 제한사항**:
- 동시성 낮음 (쓰기 잠금) → 개인 앱이므로 문제 없음
- 대규모 데이터셋 성능 저하 → 1년 데이터 < 100MB이므로 문제 없음

### 5.2 JSON 활용

```sql
-- 설정 저장 (JSON)
INSERT INTO settings (key, value, data_type) VALUES 
('camera_settings', '{"device":"default","fps":30,"resolution":"1920x1080","brightness":127}', 'json');

-- 쿼리
SELECT json_extract(value, '$.device') AS device 
FROM settings 
WHERE key = 'camera_settings';

-- 업데이트
UPDATE settings 
SET value = json_set(value, '$.brightness', 150)
WHERE key = 'camera_settings';

-- 운동별 근육군 추출
SELECT id, name, json_each.value AS muscle_group
FROM exercises, json_each(muscle_groups)
WHERE category = 'chest';
```

### 5.3 타임존 처리

```sql
-- UTC 기반 저장 (SQLite 권장)
INSERT INTO sessions (id, date, created_at)
VALUES ('sess_...', date('2024-04-04'), datetime('2024-04-04 06:00:00'));

-- 로컬 시간대로 변환 (필요시)
SELECT datetime(created_at, 'localtime') AS local_time
FROM sessions;

-- OR 애플리케이션에서 처리 (권장)
datetime.fromisoformat(db_value).astimezone()
```

### 5.4 트랜잭션 관리

```sql
-- Python에서의 트랜잭션 예시
BEGIN TRANSACTION;
  INSERT INTO sessions VALUES (...);
  INSERT INTO sets VALUES (...);
  INSERT INTO sets VALUES (...);
COMMIT;

-- 롤백
ROLLBACK;
```

---

## 6. 데이터 마이그레이션 & 백업

### 6.1 스키마 버전 관리

```sql
CREATE TABLE schema_version (
    version INT PRIMARY KEY,
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    description TEXT
);

INSERT INTO schema_version VALUES (1, datetime('now'), 'Initial schema with exercises, sessions, sets, equipment, settings');
INSERT INTO schema_version VALUES (2, datetime('now'), 'Added equipment_plates table');
```

### 6.2 백업 전략

**자동 백업** (향후 기능):
```
~\AppData\Local\HomeLift\
├── sessions.db (메인 DB)
├── backups/
│   ├── sessions.db.backup.20240404-060000
│   ├── sessions.db.backup.20240403-235959
│   └── ... (최근 7개 유지)
```

**수동 내보내기**:
```python
# 데이터베이스 전체 내보내기 (SQL)
with open('backup.sql', 'w') as f:
    for line in conn.iterdump():
        f.write('%s\n' % line)

# CSV 내보내기 (통계용)
import csv
cursor = conn.execute('SELECT * FROM sessions')
writer = csv.writer(open('sessions.csv', 'w'))
writer.writerows(cursor.fetchall())
```

---

## 7. 쿼리 예시

### 7.1 세션 조회

```sql
-- 최근 10개 세션 조회
SELECT id, date, duration_minutes, total_volume_kg, total_reps
FROM sessions
ORDER BY date DESC
LIMIT 10;

-- 특정 날짜의 세션 조회
SELECT * FROM sessions
WHERE date = '2024-04-04'
ORDER BY created_at DESC;
```

### 7.2 세트 상세 조회

```sql
-- 특정 세션의 모든 세트
SELECT s.set_number, e.name, s.reps, s.weight_kg, s.volume_kg
FROM sets s
JOIN exercises e ON s.exercise_id = e.id
WHERE s.session_id = 'sess_20240404_001'
ORDER BY s.set_number;

-- 특정 운동의 이력 (최근 5회)
SELECT s.date, COUNT(DISTINCT s.id) AS total_sets, 
       SUM(s.volume_kg) AS total_volume, 
       MAX(s.weight_kg) AS max_weight
FROM sets s
JOIN sessions ss ON s.session_id = ss.id
WHERE s.exercise_id = 'bench_press'
GROUP BY s.session_id, ss.date
ORDER BY ss.date DESC
LIMIT 5;
```

### 7.3 통계 쿼리

```sql
-- 주간 통계
SELECT 
  strftime('%Y-W%W', ss.date) AS week,
  COUNT(DISTINCT ss.id) AS session_count,
  SUM(s.reps) AS total_reps,
  SUM(s.volume_kg) AS total_volume_kg,
  COUNT(DISTINCT s.exercise_id) AS exercise_count
FROM sessions ss
JOIN sets s ON ss.id = s.session_id
WHERE ss.date >= date('now', '-30 days')
GROUP BY week
ORDER BY week DESC;

-- 운동별 최대 무게 추이
SELECT 
  ss.date,
  e.name,
  MAX(s.weight_kg) AS max_weight,
  SUM(s.volume_kg) AS session_volume
FROM sessions ss
JOIN sets s ON ss.id = s.session_id
JOIN exercises e ON s.exercise_id = e.id
WHERE e.id = 'bench_press' AND ss.date >= date('now', '-90 days')
GROUP BY ss.date
ORDER BY ss.date;

-- 총 PR 달성 현황
SELECT 
  e.name,
  MAX(s.weight_kg) AS pr_weight,
  COUNT(DISTINCT ss.id) AS total_sessions,
  SUM(s.volume_kg) AS total_volume
FROM sets s
JOIN exercises e ON s.exercise_id = e.id
JOIN sessions ss ON s.session_id = ss.id
GROUP BY s.exercise_id
ORDER BY pr_weight DESC;
```

---

## 8. 성능 최적화

### 8.1 쿼리 최적화

```sql
-- EXPLAIN QUERY PLAN 사용하여 쿼리 계획 확인
EXPLAIN QUERY PLAN
SELECT * FROM sets
WHERE session_id = 'sess_20240404_001'
ORDER BY set_number;

-- 결과: SEARCH sets USING idx_sets_session_id (정상)
```

### 8.2 데이터베이스 최적화

```sql
-- PRAGMA 설정 (성능 향상)
PRAGMA journal_mode = WAL;           -- Write-Ahead Logging
PRAGMA synchronous = NORMAL;         -- 동기화 수준 조정
PRAGMA cache_size = 10000;           -- 캐시 크기 (페이지 수)
PRAGMA foreign_keys = ON;            -- 외래키 제약 활성화

-- 정기 유지보수
PRAGMA optimize;                      -- 인덱스 최적화
VACUUM;                               -- 데이터베이스 재정렬
ANALYZE;                              -- 통계 갱신
```

### 8.3 연결 풀 (Tauri에서 구현)

```rust
// Tauri Command에서 연결 재사용
let conn = Connection::open("sessions.db")?;
// 다중 요청에서 연결 재사용 (Mutex로 보호)
```

---

## 9. 데이터 보안

### 9.1 현재 (MVP)

```
SQLite 파일 저장 위치:
C:\Users\{USERNAME}\AppData\Local\HomeLift\sessions.db

권한:
- 사용자 본인만 접근 (OS 파일 권한)
- 다른 사용자/앱은 접근 불가
```

### 9.2 향후 (v2)

```
AES-256 암호화 (SQLCipher)
PRAGMA key = 'user_password';

또는 Windows DPAPI 암호화
```

---

## 10. 초기 데이터셋

### 10.1 기본 운동 데이터

```sql
-- 홈짐 기본 운동 5가지
INSERT INTO exercises (id, name, category, description, muscle_groups, equipment_required, ai_model_name, difficulty)
VALUES
('bench_press', 'Bench Press', 'chest', 'Barbell bench press', '["chest","triceps","shoulders"]', '["barbell","rack"]', 'mediapipe_v1', 3),
('squat', 'Squat', 'legs', 'Barbell back squat', '["quads","glutes","hamstrings","back"]', '["barbell","rack"]', 'mediapipe_v1', 4),
('deadlift', 'Deadlift', 'back', 'Barbell deadlift', '["back","glutes","hamstrings"]', '["barbell","plates"]', 'mediapipe_v1', 5),
('overhead_press', 'Overhead Press', 'shoulders', 'Standing barbell overhead press', '["shoulders","triceps","chest"]', '["barbell","rack"]', 'mediapipe_v1', 3),
('barbell_row', 'Barbell Row', 'back', 'Barbell bent-over row', '["back","biceps","shoulders"]', '["barbell"]', 'mediapipe_v1', 3);
```

---

## 문서 이력

| 버전 | 작성일 | 작성자 | 변경 내용 |
|------|--------|--------|---------|
| 1.0 | 2026-04-04 | Documentation Specialist | 초기 작성 |
