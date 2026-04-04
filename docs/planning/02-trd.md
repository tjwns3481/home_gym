# 02-trd.md - Technical Requirements Document

## 1. 시스템 아키텍처

### 높은 수준의 아키텍처 다이어그램

```
┌─────────────────────────────────────────────────────────────────┐
│                        Windows Desktop                           │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │                   Tauri Application                       │ │
│  │  ┌────────────────────────────────────────────────────┐  │ │
│  │  │           React Frontend (TypeScript)              │  │ │
│  │  │  ┌──────────────────────────────────────────────┐  │  │ │
│  │  │  │  SCR-1: Dashboard                            │  │  │ │
│  │  │  │  SCR-2: Camera View (Canvas + Side Panel)    │  │  │ │
│  │  │  │  SCR-3: Session Summary                      │  │  │ │
│  │  │  │  SCR-4: History & Charts                     │  │  │ │
│  │  │  │  SCR-5: Settings                             │  │  │ │
│  │  │  └──────────────────────────────────────────────┘  │  │ │
│  │  │                                                    │  │ │
│  │  │  State Management: TanStack Query / Zustand       │  │ │
│  │  │  Styling: Tailwind CSS                           │  │ │
│  │  │  Charts: Recharts                                │  │ │
│  │  └────────────────────────────────────────────────┘  │ │
│  │                                                       │ │
│  │  ┌────────────────────────────────────────────────┐  │ │
│  │  │        Tauri Core (Rust)                       │  │ │
│  │  │  - Window management                           │  │ │
│  │  │  - IPC (Invoke & Event)                        │  │ │
│  │  │  - SQLite wrapper (rusqlite)                   │  │ │
│  │  │  - Sidecar process management                  │  │ │
│  │  └────────────────────────────────────────────────┘  │ │
│  │                                                       │ │
│  └───────────────────────────────────────────────────────┘ │
│                                                             │
│              ↕ (stdin/stdout JSON protocol)                │
│                                                             │
│  ┌───────────────────────────────────────────────────────┐ │
│  │      Python Sidecar (PyInstaller exe)                │ │
│  │  ┌────────────────────────────────────────────────┐  │ │
│  │  │  Camera Input                                 │  │ │
│  │  │  └─→ OpenCV (frame preprocessing)             │  │ │
│  │  │      └─→ MediaPipe (pose estimation)          │  │ │
│  │  │          └─→ Exercise Classifier (custom)     │  │ │
│  │  │              └─→ Rep Counter                  │  │ │
│  │  │                  └─→ PaddleOCR (weight)       │  │ │
│  │  │                      └─→ JSON response        │  │ │
│  │  └────────────────────────────────────────────────┘  │ │
│  │                                                       │ │
│  │  Dependencies:                                        │ │
│  │  - opencv-python                                      │ │
│  │  - mediapipe                                          │ │
│  │  - paddleocr                                          │ │
│  │  - numpy, scipy                                       │ │
│  │  - pydantic (schema validation)                       │ │
│  └───────────────────────────────────────────────────────┘ │
│                                                             │
│  ┌───────────────────────────────────────────────────────┐ │
│  │          SQLite Database (Local File)                │ │
│  │  sessions.db (< 100MB/year)                          │ │
│  └───────────────────────────────────────────────────────┘ │
│                                                             │
└─────────────────────────────────────────────────────────────────┘
```

### 데이터 흐름 다이어그램

```
Camera Input (USB/Built-in)
    ↓
[OpenCV] - Frame preprocessing (resize, color correct)
    ↓
[MediaPipe] - Pose landmarks extraction (33 points)
    ↓
[Exercise Classifier] - Detect exercise type (Squat, Bench, Deadlift, etc.)
    ↓
[Rep Counter] - Count reps (motion state machine)
    ↓
[Weight Detector] - OCR on plates + Size classification
    ↓
JSON Response to Tauri
    ↓
React UI Update (real-time display)
    ↓
SQLite Storage (on command)
```

---

## 2. 권장 기술 스택 (상세 표)

### Desktop Shell & UI Framework

| 계층 | 기술 | 버전 | 이유 |
|------|------|------|------|
| **Desktop Shell** | Tauri | v2.0+ | 가볍고, Rust + WebView, 바이너리 크기 작음, Windows 완벽 지원 |
| **Web Framework** | React | 18.x+ | 상태 관리 용이, 컴포넌트 기반, 풍부한 라이브러리 생태계 |
| **언어 (Frontend)** | TypeScript | 5.x+ | 타입 안전성, 개발 생산성 향상, 런타임 오류 감소 |
| **빌드 도구** | Vite | 4.x+ | 빠른 빌드, HMR 지원, Tauri와 완벽 호환 |
| **스타일링** | Tailwind CSS | 3.x+ | 유틸리티 기반, 빠른 UI 구축, 다크 모드 지원 |
| **상태 관리** | Zustand | 4.x+ | 가볍고, 간단한 API, 보일러플레이트 최소화 |
| **데이터 페칭** | TanStack Query | 5.x+ | 자동 캐싱, 백그라운드 동기화, 에러 핸들링 |
| **차트** | Recharts | 2.x+ | React 기반, 반응형, 운동 통계에 최적 |

### Backend (Python Sidecar)

| 계층 | 기술 | 버전 | 이유 |
|------|------|------|------|
| **언어** | Python | 3.11+ | AI/ML 라이브러리 풍부, 빠른 개발, MediaPipe 공식 지원 |
| **카메라** | OpenCV | 4.8+ | 이미지 처리, 프레임 전처리, 산업 표준 |
| **포즈 추정** | MediaPipe | 0.10+ | 가볍고, 실시간, 높은 정확도, 로컬 처리 가능 |
| **가중치 OCR** | PaddleOCR | 2.7+ | 한국어 텍스트 인식, 다국어 지원, 로컬 모델 |
| **수치 계산** | NumPy, SciPy | 1.24+ | 벡터 연산, 신호 처리 (rep counting) |
| **데이터 검증** | Pydantic | 2.x+ | JSON 스키마 검증, 타입 안전성 |
| **배포** | PyInstaller | 6.0+ | Python → exe 변환, 단일 실행 파일 |

### 데이터베이스

| 계층 | 기술 | 버전 | 이유 |
|------|------|------|------|
| **Database** | SQLite | 3.40+ | 파일 기반, 설정 불필요, 가볍고, 100MB 미만 용량 |
| **Tauri Wrapper** | rusqlite | 0.30+ | Rust 네이티브, 동기식, Tauri와 통합 용이 |

### 통신 & IPC

| 계층 | 기술 | 방식 | 이유 |
|------|------|------|------|
| **Tauri ↔ React** | Tauri Invoke | JSON RPC | 타입 안전성, 기본 제공 |
| **Tauri ↔ Python** | Sidecar (stdin/stdout) | JSON over stdio | 독립적 프로세스, 리소스 격리 |

### 개발 환경

| 도구 | 버전 | 용도 |
|------|------|------|
| **Node.js** | 18.x+ | npm, Vite, React 빌드 |
| **Rust** | 1.70+ | Tauri 컴파일 |
| **Git** | 2.40+ | 버전 관리 |
| **pytest** | 7.x+ | Python 단위 테스트 |
| **ESLint + Prettier** | 최신 | 코드 품질 |

---

## 3. Decision Log

### D1: Tauri vs Electron vs PyQt

**결정**: **Tauri v2 선택**

**검토 대상**:
1. Tauri v2 (Rust + WebView)
2. Electron (Node.js + Chromium)
3. PyQt (Python + Qt)

**비교 표**:

| 항목 | Tauri | Electron | PyQt |
|------|-------|----------|------|
| **번들 크기** | ~10MB | ~150MB | ~50MB |
| **메모리 사용** | ~100MB | ~300MB | ~150MB |
| **개발 속도** | 중간 (Rust 학습곡선) | 빠름 (JavaScript) | 중간 |
| **크로스 플랫폼** | Windows/Mac/Linux | Windows/Mac/Linux | Windows/Mac/Linux |
| **Python 통합** | 쉬움 (Sidecar) | 어려움 | 기본 지원 |
| **보안** | 높음 (Rust) | 중간 | 중간 |
| **커뮤니티** | 성장 중 | 매우 큼 | 성숙 |

**선택 이유**:
- 번들 크기 최소화 (개인 앱 배포 시 다운로드 빠름)
- Python sidecar 통합 최적 (ML 파이프라인 구현 용이)
- Windows 네이티브 성능 (DirectX, WASAPI)
- 메모리 효율성 (카메라 실시간 처리에 중요)

---

### D2: Python Sidecar vs Electron Addon vs WASM

**결정**: **Python Sidecar (stdin/stdout JSON) 선택**

**검토 대상**:
1. Python Sidecar (별도 프로세스, JSON 통신)
2. Node.js Addon (C++ 바인딩)
3. WebAssembly (WASM)

**비교 표**:

| 항목 | Python Sidecar | Node Addon | WASM |
|------|----------------|-----------|------|
| **개발 편의성** | 높음 (Python) | 중간 (C++) | 낮음 (러스트/C) |
| **ML 라이브러리** | 최고 (MediaPipe, PaddleOCR) | 제한적 | 제한적 |
| **성능** | 좋음 (NumPy 최적화) | 매우 좋음 | 좋음 |
| **유지보수** | 용이 | 어려움 (C++ 버전 관리) | 중간 |
| **배포 복잡도** | 중간 (PyInstaller) | 낮음 | 낮음 |

**선택 이유**:
- MediaPipe, PaddleOCR, OpenCV는 Python 기본 지원
- 개발 속도 및 유지보수성 우수
- PyInstaller로 단일 exe 파일 생성 가능
- 리소스 격리 (Python 크래시 → Tauri 영향 없음)

---

### D3: MediaPipe vs Detectron2 vs OpenPose

**결정**: **MediaPipe 선택**

**검토 대상**:
1. MediaPipe (Google, 경량)
2. Detectron2 (Meta, 정확도)
3. OpenPose (CMU, 상세)

**비교 표**:

| 항목 | MediaPipe | Detectron2 | OpenPose |
|------|-----------|-----------|----------|
| **모델 크기** | ~5MB | ~200MB | ~80MB |
| **실시간 성능** | 30+ FPS | 10 FPS | 20 FPS |
| **정확도** | 좋음 | 매우 좋음 | 좋음 |
| **설정 난이도** | 낮음 | 높음 | 중간 |
| **홈짐 최적화** | 우수 (사람 중심) | 중간 | 중간 |

**선택 이유**:
- 실시간 처리 (30+ FPS) → 부드러운 피드백
- 경량 모델 (메모리/배터리 효율)
- 홈짐 환경 (사람 포즈 인식)에 최적화
- 공식 문서 및 커뮤니티 풍부

---

### D4: SQLite vs PostgreSQL vs NoSQL

**결정**: **SQLite 선택**

**검토 대상**:
1. SQLite (파일 기반)
2. PostgreSQL (서버 기반)
3. MongoDB (문서 기반)

**비교 표**:

| 항목 | SQLite | PostgreSQL | MongoDB |
|------|--------|-----------|---------|
| **설정** | 설정 불필요 | 설정 필요 | 설정 필요 |
| **용량** | < 1MB | 수십 MB | 수십 MB |
| **동시성** | 낮음 | 높음 | 높음 |
| **쿼리 복잡도** | 중간 | 높음 | 낮음 |
| **개인 앱 적합도** | 최고 | 과도 | 과도 |
| **배포 자동화** | 최고 | 어려움 | 어려움 |

**선택 이유**:
- 개인 앱이므로 동시성 요구 없음
- 설정 최소화 (사용자 편의)
- 백업 간단 (파일 복사)
- 데이터 구조 (정형) → SQL 최적

---

### D5: 실시간 통신 방식 (WebSocket vs stdin/stdout vs IPC)

**결정**: **stdin/stdout JSON (Request-Response) + WebSocket (선택적 streaming)**

**검토 대상**:
1. stdin/stdout (동기식)
2. WebSocket (양방향)
3. Windows Named Pipes (IPC)

**사용 시나리오**:

| 시나리오 | 통신 방식 | 이유 |
|--------|---------|------|
| 카메라 프레임 처리 (streaming) | stdin/stdout (한 줄 JSON) | 단순하고, 프레임 단위 처리 |
| 세션 저장 (요청-응답) | stdin/stdout JSON | 동기식, 신뢰성 높음 |
| 설정 변경 (실시간 반영) | stdin/stdout + 이벤트 | 낮은 지연 시간 |

**선택 이유**:
- 프로토콜 단순 (JSON)
- 크로스 플랫폼 호환 (Windows/Mac/Linux)
- 디버깅 용이 (로그 파일 저장)
- Tauri sidecar API 네이티브 지원

---

## 4. Tauri ↔ Python Sidecar 통신 프로토콜

### 프로토콜 설계

#### 4.1 Request Format (Tauri → Python)

```json
{
  "request_id": "camera_frame_001",
  "command": "process_frame",
  "timestamp": 1712275200000,
  "payload": {
    "frame_base64": "iVBORw0KGgoAAAANSUhEUg...",
    "session_id": "sess_20240404_001",
    "exercise_type": "bench_press",
    "settings": {
      "confidence_threshold": 0.7,
      "equipment_registry": [
        {"plate_id": "p25", "weight_kg": 25.0, "color": "red"}
      ]
    }
  }
}
```

#### 4.2 Response Format (Python → Tauri)

```json
{
  "request_id": "camera_frame_001",
  "status": "success",
  "timestamp": 1712275200050,
  "data": {
    "exercise": "bench_press",
    "rep_count": 5,
    "estimated_weight_kg": 100,
    "confidence": 0.92,
    "landmarks": [
      {"x": 0.5, "y": 0.3, "z": 0.1, "confidence": 0.99}
    ],
    "frame_processed_ms": 45,
    "alerts": []
  }
}
```

#### 4.3 Error Response

```json
{
  "request_id": "camera_frame_001",
  "status": "error",
  "error_code": "CAMERA_NOT_FOUND",
  "error_message": "Camera device not accessible",
  "timestamp": 1712275200050
}
```

### 4.4 주요 Commands

| Command | 파라미터 | 응답 | 설명 |
|---------|---------|------|------|
| `init_camera` | device_id | camera_ready | 카메라 초기화 |
| `process_frame` | frame_base64, settings | exercise_data | 프레임 처리 |
| `recognize_exercise` | landmarks, motion_history | exercise_type | 운동 종류 판별 |
| `count_reps` | landmarks_sequence | rep_count | 횟수 계산 |
| `detect_weight` | frame_base64, equipment_registry | weight_kg | 무게 추정 |
| `save_session` | session_data | session_id | 세션 저장 |
| `close_camera` | - | camera_closed | 카메라 종료 |

---

## 5. ML 파이프라인

### 5.1 전체 파이프라인

```
Input: Camera Frame (1920×1080, 30 FPS)
    ↓
[1] OpenCV Preprocessing
    - Resize to 640×480 (성능 최적화)
    - Color space normalization (조명 보정)
    - Brightness/contrast adjustment
    ↓ (Output: preprocessed frame)
    
[2] MediaPipe Pose Estimation
    - 33 landmark detection (body + hands)
    - Confidence scores per landmark
    ↓ (Output: 33 landmarks with xyz coords)
    
[3] Exercise Classifier
    - Compute joint angles (elbow, knee, hip, shoulder, etc.)
    - Feature vector: [angles + velocities]
    - Neural network: Exercise type classification
    - Input: 15 features (joint angles)
    - Output: Exercise type (Squat, Bench, Deadlift, etc.)
    - Confidence threshold: 0.7 (수동 보정 유도)
    ↓ (Output: exercise_type, confidence)
    
[4] Rep Counter (State Machine)
    - Current state: Rest / Ascending / Descending
    - Transition condition: joint angle thresholds
    - Rep = one full cycle (Down → Up → Down)
    - Velocity detection: smooth motion vs. jerky
    ↓ (Output: rep_count, current_phase)
    
[5] Weight Detection (Multi-method)
    Method A: PaddleOCR
    - Detect plate images in frame
    - OCR text (2.5, 5.0, 10, 20, 25, etc.)
    - Extract number and unit
    
    Method B: Size Classification
    - Measure plate pixel width in frame
    - Mapping: pixel_width → weight (from calibration)
    - Fallback if OCR fails
    
    Method C: User Registry
    - Compare detected plates to pre-registered plates
    - Use registered weight if match found
    
    Output: estimated_weight_kg, confidence, method_used
    ↓ (Output: weight_kg, method)
    
[6] Format Response (JSON)
    {
      "exercise": "bench_press",
      "rep_count": 5,
      "estimated_weight_kg": 100.0,
      "confidence": 0.92,
      "phase": "ascending",
      "weight_method": "ocr",
      "processed_ms": 45
    }
```

### 5.2 운동별 특징 (Feature Engineering)

#### Bench Press
- **주요 관절**: Shoulder, Elbow, Wrist
- **핵심 각도**: Elbow angle (180° → 90° → 180°)
- **자세**: 누운 자세, 양팔 대칭
- **Rep 판정**: Elbow angle 변화

#### Squat
- **주요 관절**: Hip, Knee, Ankle
- **핵심 각도**: Knee angle (180° → 90° → 180°)
- **자세**: 서있는 자세, 수직 이동
- **Rep 판정**: Knee angle + Hip height 변화

#### Deadlift
- **주요 관절**: Hip, Knee, Back (Shoulder)
- **핵심 각도**: Hip angle, Back angle
- **자세**: 서있는 자세, 수평 → 수직
- **Rep 판정**: Hip 높이 변화

#### Overhead Press
- **주요 관절**: Shoulder, Elbow
- **핵심 각도**: Shoulder angle (90° → 180° → 90°)
- **자세**: 서있는 자세, 수직 이동
- **Rep 판정**: Shoulder angle + Arm height

### 5.3 모델 학습 전략

**Phase 1: Pre-trained 모델 사용**
- MediaPipe: 공식 제공 (학습 불필요)
- Exercise Classifier: 작은 CNN (< 1MB)
- Rep Counter: 규칙 기반 상태 머신

**Phase 2: 사용자 데이터 기반 파인튜닝 (v2)**
- 사용자의 운동 영상 수집 (선택적)
- 운동별 분류 모델 재학습
- 무게 추정 정확도 향상

---

## 6. 성능 요구사항

### 6.1 Throughput & Latency

| 지표 | 요구사항 | 측정 방법 |
|------|---------|---------|
| **프레임 처리 지연** | < 100ms | 프레임 입력 → JSON 응답 시간 |
| **카메라 프레임률** | ≥ 30 FPS | 초당 처리 가능 프레임 수 |
| **UI 응답 시간** | < 500ms | 사용자 액션 → 화면 업데이트 |
| **세션 저장 시간** | < 2초 | 저장 버튼 클릭 → 완료 |

### 6.2 메모리 & 저장소

| 지표 | 요구사항 | 참고 |
|------|---------|------|
| **UI 메모리** | < 150MB | React + 차트 렌더링 |
| **Python 메모리** | < 400MB | MediaPipe + OpenCV + 버퍼 |
| **총 메모리** | < 600MB | 두 프로세스 합계 |
| **데이터베이스 크기/년** | < 100MB | 1년 데이터 (50세션/주 기준) |
| **디스크 여유** | ≥ 500MB | 배포 및 런타임 |

### 6.3 정확도 (Functional Non-Functional Requirement)

| 지표 | 요구사항 | 목표 용도 |
|------|---------|---------|
| **운동 인식 정확도** | ≥ 80% | 운동 종류 판별 |
| **횟수 계산 정확도** | ≥ 85% | Rep count (수동 보정으로 보완) |
| **무게 추정 오차** | ≤ ±5kg | 참고용 (수동 입력 가능) |
| **포즈 감지율** | ≥ 90% | 최소 한 번은 인식해야 함 |

---

## 7. 배포 전략

### 7.1 빌드 프로세스

```
Frontend Build (React)
  npm install
  npm run build (Vite)
  → dist/ (최소화 번들)
        ↓
Tauri Build (Rust)
  npm run tauri build
  → Tauri core 컴파일
  → Dist 포함
  → Python sidecar 준비
        ↓
Python Sidecar Build (PyInstaller)
  python -m pip install -r requirements.txt
  pyinstaller --onefile ml_pipeline.py
  → dist/ml_pipeline.exe
        ↓
Bundling
  /src-tauri/tauri.conf.json 설정
  sidecar: "ml_pipeline.exe"
  → HomeLift.exe (최종 실행 파일)
```

### 7.2 배포 파일 구조

```
HomeLift-v1.0.0-windows-x64.msi (또는 .exe)
  └─ HomeLift.exe
  └─ resources/
      ├─ ml_pipeline.exe (sidecar)
      ├─ assets/
      └─ app.js
  └─ vcruntime_140.dll (VC++ runtime)
  └─ webview2-runtime (필요시)
```

### 7.3 배포 체크리스트

- [ ] 프론트엔드 빌드 및 최소화
- [ ] Python sidecar 테스트 (모든 운동, 다양한 환경)
- [ ] 메모리 누수 테스트 (2시간 연속 사용)
- [ ] 데이터베이스 마이그레이션 스크립트 준비
- [ ] Windows Defender 스캔 통과 (거짓 양성 체크)
- [ ] 설치 프로그램 (MSI) 테스트
- [ ] GitHub Release 준비 (빌드 아티팩트)

---

## 8. 보안 고려사항

### 8.1 로컬 데이터 보호

| 항목 | 현재 | 향후 (v2) |
|------|------|---------|
| **데이터베이스** | 평문 (SQLite) | AES-256 암호화 (SQLCipher) |
| **저장 위치** | %APPDATA%/HomeLift/ | 기본 또는 사용자 지정 경로 |
| **파일 권한** | 사용자 전용 | 사용자 전용 (OS 기본) |
| **백업** | 수동 (파일 복사) | 자동 백업 (선택적) |

### 8.2 카메라 및 입출력

| 항목 | 대책 |
|------|------|
| **카메라 권한** | Windows Camera Permission API 사용 |
| **프레임 버퍼** | 메모리 내 (디스크 저장 없음) |
| **OCR 결과** | 메모리 내 처리, 디스크 캐시 없음 |

### 8.3 통신 보안

| 항목 | 대책 |
|------|------|
| **Tauri ↔ React** | IPC (같은 프로세스) |
| **Tauri ↔ Python** | stdin/stdout (로컬 프로세스 간) |
| **외부 통신** | 없음 (100% 로컬) |

### 8.4 코드 보안

- [ ] No hardcoded secrets
- [ ] Input validation (JSON schema)
- [ ] SQL injection 방지 (prepared statements)
- [ ] Buffer overflow 방지 (Rust 타입 시스템)

---

## 9. 개발 환경 & 도구

### 9.1 필수 설치

```bash
# Node.js & npm
https://nodejs.org/ (v18+)

# Rust
https://rustup.rs/

# Python
https://www.python.org/ (3.11+)

# Git
https://git-scm.com/

# VS Code (optional but recommended)
https://code.visualstudio.com/
```

### 9.2 프로젝트 구조 (Monorepo)

```
HomeLift/
├── frontend/              (React + TypeScript)
│   ├── src/
│   │   ├── pages/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── stores/        (Zustand)
│   │   └── main.tsx
│   ├── package.json
│   └── vite.config.ts
├── python/                (Python ML Pipeline)
│   ├── ml_pipeline.py
│   ├── models/
│   ├── utils/
│   ├── requirements.txt
│   └── build.py           (PyInstaller)
├── src-tauri/             (Tauri Rust)
│   ├── src/
│   │   └── main.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
├── db/                    (Database)
│   ├── schema.sql
│   └── migrations/
└── docs/
    ├── planning/          (이 문서들)
    ├── architecture/
    └── api/
```

---

## 10. 개발 로드맵 & 마일스톤

### Phase 1: 기초 (4주)
- [ ] Tauri + React 프로젝트 초기화
- [ ] SQLite 스키마 설계
- [ ] 대시보드 UI (SCR-1)
- [ ] Python sidecar 기본 구조

### Phase 2: ML 파이프라인 (6주)
- [ ] OpenCV + MediaPipe 통합
- [ ] 포즈 인식 테스트
- [ ] 운동 분류 모델 학습
- [ ] 카메라 뷰 UI (SCR-2)

### Phase 3: Rep Counting & Weight Detection (4주)
- [ ] Rep counter 구현 (상태 머신)
- [ ] PaddleOCR 통합
- [ ] 무게 추정 로직
- [ ] 프레임 처리 최적화

### Phase 4: 세션 관리 (3주)
- [ ] 세션 저장 로직
- [ ] 세션 요약 UI (SCR-3)
- [ ] 히스토리 UI (SCR-4)
- [ ] 설정 UI (SCR-5)

### Phase 5: 통계 & 차트 (2주)
- [ ] 통계 쿼리 (주간, 월간, 운동별)
- [ ] Recharts 통합
- [ ] 성장 추이 시각화

### Phase 6: 테스트 & 최적화 (3주)
- [ ] 단위 테스트 (React, Python)
- [ ] 통합 테스트
- [ ] 성능 프로파일링
- [ ] 메모리 누수 테스트

### Phase 7: 배포 (2주)
- [ ] PyInstaller 빌드
- [ ] Tauri 빌드
- [ ] MSI 설치 프로그램
- [ ] 릴리즈 준비

**총 예상 기간**: 24주 (6개월)

---

## 문서 이력

| 버전 | 작성일 | 작성자 | 변경 내용 |
|------|--------|--------|---------|
| 1.0 | 2026-04-04 | Documentation Specialist | 초기 작성 |
