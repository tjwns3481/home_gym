# 07-coding-convention.md - Coding Convention & Guidelines

## 1. 프로젝트 구조 (Tauri Monorepo)

### 1.1 디렉토리 레이아웃

```
HomeLift/
├── frontend/                           # React 앱
│   ├── src/
│   │   ├── pages/                      # 화면별 컴포넌트
│   │   │   ├── Dashboard.tsx
│   │   │   ├── CameraView.tsx
│   │   │   ├── SessionSummary.tsx
│   │   │   ├── History.tsx
│   │   │   └── Settings.tsx
│   │   ├── components/                 # 재사용 컴포넌트
│   │   │   ├── Button.tsx
│   │   │   ├── Card.tsx
│   │   │   ├── Modal.tsx
│   │   │   ├── Chart.tsx
│   │   │   └── SidePanel.tsx
│   │   ├── hooks/                      # 커스텀 훅
│   │   │   ├── useCamera.ts
│   │   │   ├── useSessions.ts
│   │   │   └── useSettings.ts
│   │   ├── stores/                     # Zustand 상태 관리
│   │   │   ├── cameraStore.ts
│   │   │   ├── sessionStore.ts
│   │   │   └── uiStore.ts
│   │   ├── services/                   # API 호출
│   │   │   ├── tauri.ts               # Tauri invoke 래퍼
│   │   │   ├── database.ts
│   │   │   └── camera.ts
│   │   ├── utils/                      # 유틸리티 함수
│   │   │   ├── format.ts
│   │   │   ├── calculate.ts
│   │   │   └── validation.ts
│   │   ├── types/                      # TypeScript 타입 정의
│   │   │   ├── exercise.ts
│   │   │   ├── session.ts
│   │   │   └── settings.ts
│   │   ├── styles/                     # 전역 스타일
│   │   │   ├── globals.css
│   │   │   ├── variables.css
│   │   │   └── dark-mode.css
│   │   └── main.tsx
│   ├── public/                         # 정적 자산
│   │   └── assets/
│   ├── package.json
│   ├── vite.config.ts
│   └── tsconfig.json
│
├── python/                             # ML Pipeline (Python sidecar)
│   ├── ml_pipeline.py                  # 메인 엔트리포인트
│   ├── models/
│   │   ├── exercise_classifier.py
│   │   ├── rep_counter.py
│   │   └── weight_detector.py
│   ├── utils/
│   │   ├── camera.py
│   │   ├── landmarks.py
│   │   ├── image.py
│   │   └── logging.py
│   ├── tests/
│   │   ├── test_classifier.py
│   │   ├── test_rep_counter.py
│   │   └── test_weight.py
│   ├── requirements.txt
│   ├── build.py                        # PyInstaller 빌드 스크립트
│   └── config.py                       # 설정 상수
│
├── src-tauri/                          # Tauri (Rust)
│   ├── src/
│   │   └── main.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
│
├── docs/
│   ├── planning/                       # 이 문서들
│   │   ├── 01-prd.md
│   │   ├── 02-trd.md
│   │   ├── 03-user-flow.md
│   │   ├── 04-database-design.md
│   │   ├── 05-design-system.md
│   │   ├── 06-screens.md
│   │   └── 07-coding-convention.md
│   ├── architecture/
│   │   └── adr.md                      # Architecture Decision Records
│   └── api/
│       └── ipc-protocol.md
│
├── db/
│   └── schema.sql
│
├── .gitignore
├── package.json                        # Root package.json (monorepo)
├── README.md
└── LICENSE
```

### 1.2 패키지 관리

```json
{
  "name": "homelift",
  "version": "1.0.0",
  "private": true,
  "workspaces": [
    "frontend"
  ],
  "scripts": {
    "dev": "cd frontend && npm run dev",
    "build": "cd frontend && npm run build",
    "tauri:build": "npm run build && tauri build",
    "tauri:dev": "npm run dev & tauri dev",
    "python:test": "cd python && pytest",
    "python:build": "cd python && python build.py"
  }
}
```

---

## 2. TypeScript 코딩 규칙

### 2.1 파일 네이밍

```
컴포넌트:       PascalCase.tsx
  Dashboard.tsx
  CameraView.tsx

훅:            camelCase.ts
  useCamera.ts
  useSessions.ts

서비스:        camelCase.ts
  database.ts
  tauri.ts

타입:          PascalCase.ts
  Exercise.ts → export type Exercise = { ... }
  Session.ts

유틸:          camelCase.ts
  format.ts
  validation.ts

상수:          UPPER_SNAKE_CASE.ts (또는 파일 내 상수)
  config.ts
```

### 2.2 컴포넌트 구조

```typescript
// components/Button.tsx

import React from 'react';
import styles from './Button.module.css';

// Props 인터페이스
interface ButtonProps {
  label: string;
  variant?: 'primary' | 'secondary' | 'danger';
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}

// 컴포넌트 정의
export const Button: React.FC<ButtonProps> = ({
  label,
  variant = 'primary',
  onClick,
  disabled = false,
  className = '',
}) => {
  return (
    <button
      className={`btn btn-${variant} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      {label}
    </button>
  );
};

// 선택: Storybook 스토리 (추후)
// export default {
//   title: 'Components/Button',
//   component: Button,
// };
```

### 2.3 상태 관리 (Zustand)

```typescript
// stores/sessionStore.ts

import { create } from 'zustand';
import type { Session, Set } from '../types/session';

interface SessionState {
  // 상태
  currentSession: Session | null;
  sets: Set[];
  isRecording: boolean;

  // 액션
  startSession: () => void;
  addSet: (set: Set) => void;
  endSession: () => void;
  saveSession: () => Promise<void>;
  resetSession: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  currentSession: null,
  sets: [],
  isRecording: false,

  startSession: () =>
    set((state) => ({
      currentSession: {
        id: `sess_${Date.now()}`,
        date: new Date(),
        sets: [],
      },
      isRecording: true,
    })),

  addSet: (newSet: Set) =>
    set((state) => ({
      sets: [...state.sets, newSet],
    })),

  endSession: () =>
    set({
      isRecording: false,
    }),

  saveSession: async () => {
    // DB 저장 로직
  },

  resetSession: () =>
    set({
      currentSession: null,
      sets: [],
      isRecording: false,
    }),
}));
```

### 2.4 타입 정의

```typescript
// types/session.ts

/**
 * 운동 세션
 */
export interface Session {
  id: string;
  date: Date;
  startTime?: string;
  endTime?: string;
  durationMinutes?: number;
  totalVolumeKg?: number;
  notes?: string;
  isFinalized: boolean;
}

/**
 * 세트 기록
 */
export interface Set {
  id: string;
  sessionId: string;
  exerciseId: string;
  setNumber: number;
  reps: number;
  weightKg: number;
  weightEstimated: boolean;
  volumeKg?: number;
  notes?: string;
}

/**
 * 운동 인식 결과
 */
export interface ExerciseDetectionResult {
  exercise: string;
  repCount: number;
  estimatedWeightKg: number;
  confidence: number;
  landmarks: Landmark[];
  frameProcessedMs: number;
  alerts: string[];
}

export interface Landmark {
  x: number;
  y: number;
  z: number;
  confidence: number;
}
```

### 2.5 훅 패턴

```typescript
// hooks/useCamera.ts

import { useState, useEffect } from 'react';
import { cameraService } from '../services/camera';

interface UseCameraOptions {
  autoStart?: boolean;
}

export const useCamera = (options: UseCameraOptions = {}) => {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // 카메라 시작
  const startCamera = async (deviceId?: string) => {
    setIsLoading(true);
    try {
      const mediaStream = await cameraService.getStream(deviceId);
      setStream(mediaStream);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      setStream(null);
    } finally {
      setIsLoading(false);
    }
  };

  // 카메라 정지
  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
  };

  // 초기화
  useEffect(() => {
    if (options.autoStart) {
      startCamera();
    }

    return () => {
      stopCamera();
    };
  }, [options.autoStart]);

  return {
    stream,
    error,
    isLoading,
    startCamera,
    stopCamera,
  };
};
```

### 2.6 코드 스타일

```typescript
// 좋은 예
const calculateVolume = (reps: number, weight: number): number => {
  return reps * weight;
};

const handleSessionSave = async (): Promise<void> => {
  try {
    const result = await db.saveSession(session);
    console.log('Session saved:', result.id);
  } catch (error) {
    console.error('Failed to save session:', error);
    throw error;
  }
};

// 피할 것
let vol = r * w; // 약자 사용 금지
function save() {
  // 타입 지정 없음
}

// 권장: 명확한 변수명 + 타입 지정
const volume: number = reps * weight;
```

### 2.7 ESLint & Prettier 설정

```json
{
  "extends": [
    "eslint:recommended",
    "plugin:react/recommended",
    "plugin:@typescript-eslint/recommended",
    "prettier"
  ],
  "rules": {
    "@typescript-eslint/explicit-function-return-types": "warn",
    "@typescript-eslint/no-unused-vars": "error",
    "react/react-in-jsx-scope": "off",
    "react/prop-types": "off",
    "no-console": ["warn", { "allow": ["warn", "error"] }]
  }
}
```

```json
{
  "printWidth": 100,
  "singleQuote": true,
  "trailingComma": "es5",
  "tabWidth": 2,
  "semi": true
}
```

---

## 3. Python 코딩 규칙

### 3.1 파일 네이밍

```
모듈:          snake_case.py
  exercise_classifier.py
  rep_counter.py

클래스:        PascalCase (파일 내)
  class ExerciseClassifier:
      pass

함수/메서드:   snake_case
  def classify_exercise(landmarks):
      pass

상수:          UPPER_SNAKE_CASE
  CONFIDENCE_THRESHOLD = 0.7
  MAX_FRAME_WIDTH = 1920
```

### 3.2 모듈 구조

```python
# models/exercise_classifier.py

"""
Exercise classification model using TensorFlow/PyTorch.

This module provides classification of exercise types from pose landmarks.
"""

import numpy as np
from typing import Dict, List, Tuple
import logging

logger = logging.getLogger(__name__)

# 상수
CONFIDENCE_THRESHOLD = 0.7
MODEL_VERSION = "mediapipe_v1"

# 타입 정의
LandmarkData = Dict[str, np.ndarray]


class ExerciseClassifier:
    """Classifies exercise type from pose landmarks."""

    def __init__(self, model_path: str = None):
        """
        Initialize the classifier.

        Args:
            model_path: Path to pre-trained model. If None, uses default.
        """
        self.model = self._load_model(model_path or "default")
        self.exercise_classes = [
            "bench_press",
            "squat",
            "deadlift",
            "overhead_press",
            "barbell_row",
        ]

    def _load_model(self, path: str):
        """Load pre-trained model from disk."""
        # 구현
        pass

    def classify(self, landmarks: LandmarkData) -> Tuple[str, float]:
        """
        Classify exercise from landmarks.

        Args:
            landmarks: Dictionary of landmark coordinates and confidence.

        Returns:
            Tuple of (exercise_type, confidence_score).

        Raises:
            ValueError: If landmarks are invalid.
        """
        if not landmarks:
            raise ValueError("Landmarks cannot be empty")

        features = self._extract_features(landmarks)
        prediction = self.model.predict(features)

        return self._parse_prediction(prediction)

    def _extract_features(self, landmarks: LandmarkData) -> np.ndarray:
        """Extract features from landmarks."""
        # 구현
        pass

    def _parse_prediction(
        self, prediction: np.ndarray
    ) -> Tuple[str, float]:
        """Parse model prediction."""
        max_idx = np.argmax(prediction)
        confidence = float(prediction[max_idx])

        return self.exercise_classes[max_idx], confidence


# 스탠드얼론 함수
def calculate_joint_angles(landmarks: LandmarkData) -> Dict[str, float]:
    """
    Calculate joint angles from landmarks.

    Args:
        landmarks: Pose landmarks from MediaPipe.

    Returns:
        Dictionary of joint angles in degrees.
    """
    angles = {}
    # 계산 로직
    return angles
```

### 3.3 타입 힌팅

```python
from typing import Dict, List, Optional, Union, Tuple

# 좋은 예
def process_frame(
    frame: np.ndarray,
    exercise_id: str,
    settings: Dict[str, any] = None,
) -> Dict[str, Union[str, float, List]]:
    """Process a video frame and return exercise detection results."""
    pass

# 나쁜 예
def process_frame(frame, exercise_id, settings=None):
    pass
```

### 3.4 에러 처리

```python
import logging

logger = logging.getLogger(__name__)


def load_model(path: str):
    """Load ML model with proper error handling."""
    try:
        model = tf.keras.models.load_model(path)
        logger.info(f"Model loaded successfully from {path}")
        return model
    except FileNotFoundError:
        logger.error(f"Model file not found: {path}")
        raise
    except Exception as e:
        logger.error(f"Failed to load model: {e}")
        raise


def get_camera_stream(device_id: int = 0) -> cv2.VideoCapture:
    """Initialize camera with fallback."""
    cap = cv2.VideoCapture(device_id)
    if not cap.isOpened():
        logger.warning(f"Camera {device_id} not found, trying default")
        cap = cv2.VideoCapture(0)
        if not cap.isOpened():
            logger.error("No camera devices available")
            raise RuntimeError("Camera initialization failed")

    return cap
```

### 3.5 로깅

```python
import logging
import sys

# 로거 설정
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('logs/app.log'),
        logging.StreamHandler(sys.stdout),
    ],
)

logger = logging.getLogger(__name__)

# 사용
logger.info("Processing frame %d", frame_count)
logger.warning("Confidence below threshold: %.2f", confidence)
logger.error("Failed to classify exercise", exc_info=True)
```

### 3.6 코드 스타일 (Black + Flake8)

```python
# .flake8
[flake8]
max-line-length = 100
exclude = venv,__pycache__,.git
ignore = E203,W503  # Black 호환성

# pyproject.toml (Black)
[tool.black]
line-length = 100
target-version = ['py311']
```

### 3.7 테스트 (pytest)

```python
# tests/test_exercise_classifier.py

import pytest
import numpy as np
from models.exercise_classifier import ExerciseClassifier


@pytest.fixture
def classifier():
    """Fixture: initialize classifier once."""
    return ExerciseClassifier()


@pytest.fixture
def sample_landmarks():
    """Fixture: sample pose landmarks."""
    return {
        'shoulder': np.array([0.5, 0.3, 0.1]),
        'elbow': np.array([0.4, 0.5, 0.1]),
        'wrist': np.array([0.3, 0.7, 0.1]),
    }


def test_classify_bench_press(classifier, sample_landmarks):
    """Test classification of bench press exercise."""
    exercise, confidence = classifier.classify(sample_landmarks)

    assert exercise in classifier.exercise_classes
    assert 0 <= confidence <= 1


def test_classify_with_empty_landmarks(classifier):
    """Test that empty landmarks raise ValueError."""
    with pytest.raises(ValueError):
        classifier.classify({})


def test_extract_features_shape(classifier, sample_landmarks):
    """Test feature extraction output shape."""
    features = classifier._extract_features(sample_landmarks)

    assert isinstance(features, np.ndarray)
    assert features.shape[0] == len(classifier.exercise_classes)
```

---

## 4. 네이밍 규칙 (통일)

### 4.1 변수명

```typescript
// TypeScript
const sessionId = 'sess_20240404_001';
const totalVolumeKg = 4000;
const isRecording = true;
const exerciseIds: string[] = ['bench_press', 'squat'];
const confidenceThreshold = 0.7;

// 약자는 피하기
// ❌ sess, vol, rec, exc, conf
// ✅ session, volume, isRecording, exercise, confidence
```

```python
# Python
session_id = 'sess_20240404_001'
total_volume_kg = 4000
is_recording = True
exercise_ids = ['bench_press', 'squat']
confidence_threshold = 0.7
```

### 4.2 함수/메서드명

```typescript
// 동사 + 명사 패턴
getSession(id: string): Session
setSessionId(id: string): void
calculateVolume(reps: number, weight: number): number
isValidExercise(exercise: string): boolean
```

```python
# snake_case + 동사
def get_session(session_id: str) -> Session:
    pass

def set_session_id(session_id: str) -> None:
    pass

def calculate_volume(reps: int, weight: float) -> float:
    pass

def is_valid_exercise(exercise: str) -> bool:
    pass
```

### 4.3 클래스명

```typescript
// PascalCase + 명사
class SessionManager {}
class ExerciseDetector {}
interface ExerciseDetectionResult {}
enum ExerciseType {}
```

```python
class SessionManager:
    pass

class ExerciseDetector:
    pass

class ExerciseDetectionResult:
    pass

# 또는
from enum import Enum

class ExerciseType(Enum):
    BENCH_PRESS = 'bench_press'
    SQUAT = 'squat'
```

### 4.4 상수명

```typescript
// 전역 상수
const MAX_FRAME_WIDTH = 1920;
const CONFIDENCE_THRESHOLD = 0.7;
const APP_VERSION = '1.0.0';
```

```python
# 전역 상수
MAX_FRAME_WIDTH = 1920
CONFIDENCE_THRESHOLD = 0.7
APP_VERSION = '1.0.0'

# 또는 config.py
class Config:
    MAX_FRAME_WIDTH = 1920
    CONFIDENCE_THRESHOLD = 0.7
```

---

## 5. Git 브랜치 전략 (Git Flow)

### 5.1 브랜치 이름 규칙

```
main                                    # 프로덕션 브랜치
├── develop                             # 개발 브랜치 (기본)
│   ├── feature/SCR-1-dashboard        # 기능 추가
│   ├── feature/FEAT-2-session-summary
│   ├── bugfix/camera-initialization   # 버그 수정
│   ├── refactor/improve-state-mgmt    # 리팩토링
│   └── docs/update-readme              # 문서
└── release/v1.0.0                     # 릴리스 브랜치
```

### 5.2 브랜치 네이밍 규칙

```
<type>/<issue-id>-<short-description>

type:
  feature/      # 새 기능
  bugfix/       # 버그 수정
  refactor/     # 코드 리팩토링
  docs/         # 문서
  test/         # 테스트
  chore/        # 유지보수

예시:
feature/SCR-2-camera-view
bugfix/fix-crash-on-camera-disconnect
refactor/extract-api-service
docs/update-setup-guide
```

### 5.3 개발 워크플로우

```
1. develop 브랜치 최신화
   git checkout develop
   git pull origin develop

2. 새 기능 브랜치 생성
   git checkout -b feature/SCR-1-dashboard

3. 코드 작성 & 커밋
   (여러 커밋)

4. PR 생성 (develop ← feature/...)
   - PR 제목: 명확한 설명
   - PR 본문: 변경사항, 테스트 방법, 스크린샷

5. 코드 리뷰 & 피드백 반영

6. PR 머지 (Squash & Merge 권장)
   - Squash: 커밋 히스토리 정리
   - Merge commit: 브랜치 병합 기록 남김

7. 로컬 브랜치 삭제
   git branch -d feature/SCR-1-dashboard
```

---

## 6. 커밋 메시지 규칙 (Conventional Commits)

### 6.1 커밋 메시지 형식

```
<type>(<scope>): <subject>

<body>

<footer>
```

### 6.2 예시

```
feat(camera): add real-time pose detection overlay

- Integrate MediaPipe for 30 FPS pose estimation
- Add visual feedback for keypoint confidence
- Implement skeleton drawing on canvas

Closes #42
```

```
fix(session): prevent duplicate sets on rapid clicks

Fixed race condition where clicking "Add Set" multiple times
created duplicate entries in the session log.

Reviewed-By: @reviewer
```

```
refactor(api): simplify database query logic

Extract common SQL patterns into reusable methods
for better maintainability.

BREAKING CHANGE: Changed signature of getSession()
```

### 6.3 타입 분류

```
feat:     새 기능
fix:      버그 수정
refactor: 코드 리팩토링 (기능 변화 없음)
style:    코드 스타일 (포맷, 세미콜론 등)
test:     테스트 추가/수정
docs:     문서 추가/수정
chore:    빌드, 의존성 업데이트 등
perf:     성능 개선
ci:       CI/CD 설정 변경
```

### 6.4 스코프 (scope)

```
camera       # 카메라 관련
session      # 세션 관련
ui           # UI 컴포넌트
db           # 데이터베이스
api          # API/IPC 통신
ml           # ML 모델
build        # 빌드 설정
deps         # 의존성
```

### 6.5 주의사항

```
❌ "Fixed stuff"
❌ "WIP"
❌ "Update"
❌ "asdf"

✅ "fix(camera): handle camera disconnection gracefully"
✅ "feat(ml): implement rep counter state machine"
✅ "refactor(ui): extract button component"
```

---

## 7. 코드 리뷰 규칙

### 7.1 리뷰 체크리스트

- [ ] 코드 스타일 준수 (ESLint/Black)
- [ ] 타입 정의 완료 (TypeScript/Python type hints)
- [ ] 테스트 추가됨
- [ ] 문서 업데이트됨
- [ ] 성능 영향 최소화
- [ ] 보안 고려됨
- [ ] 예외 처리 완벽함
- [ ] 하드코딩된 값 없음

### 7.2 리뷰 댓글 예시

```
// 승인
✅ Looks good! Clean implementation and good test coverage.

// 요청 변경
🤔 Can we extract this logic into a separate function?
The method is getting long and hard to follow.

Suggested refactoring:
```typescript
const validateExercise = (exercise: Exercise): boolean => {
  // validation logic
};
```

// 강제 요청
⚠️ BLOCKING: Memory leak detected!
This listener is never removed. Need to cleanup on unmount:

```typescript
useEffect(() => {
  eventEmitter.on('event', handler);
  return () => eventEmitter.off('event', handler); // Add this
}, []);
```
```

### 7.3 리뷰 승인 프로세스

```
1. PR 작성자: PR 설명 명확하게 작성
2. 코드 리뷰어: 체크리스트 확인 후 리뷰
3. 작성자: 피드백 반영
4. 리뷰어: 재검토 후 승인
5. 병합: PR 병합 (Squash recommended)
```

---

## 8. 테스트 규칙

### 8.1 테스트 범위

```
Unit Tests (단위 테스트) - 40%
  ├─ Utils 함수
  ├─ 상태 관리 로직
  └─ 데이터 변환 함수

Integration Tests (통합 테스트) - 40%
  ├─ API 호출
  ├─ 데이터베이스 저장/조회
  └─ Tauri ↔ Python 통신

E2E Tests (엔드투엔드) - 20%
  ├─ 전체 운동 플로우
  ├─ 세션 저장 및 조회
  └─ 사용자 인터랙션
```

### 8.2 테스트 파일 구조

```
frontend/
├── src/
│   └── __tests__/
│       ├── hooks/
│       │   └── useCamera.test.ts
│       ├── services/
│       │   └── database.test.ts
│       ├── stores/
│       │   └── sessionStore.test.ts
│       └── utils/
│           └── format.test.ts

python/
├── tests/
│   ├── test_exercise_classifier.py
│   ├── test_rep_counter.py
│   ├── test_weight_detector.py
│   └── integration/
│       └── test_pipeline.py
```

### 8.3 테스트 작성 예시

```typescript
// TypeScript
describe('useCamera', () => {
  it('should initialize camera stream', async () => {
    const { result } = renderHook(() => useCamera());

    await act(async () => {
      await result.current.startCamera();
    });

    expect(result.current.stream).toBeDefined();
    expect(result.current.error).toBeNull();
  });

  it('should handle camera not found error', async () => {
    const { result } = renderHook(() => useCamera());

    // Mock camera unavailable
    jest
      .spyOn(window.navigator.mediaDevices, 'getUserMedia')
      .mockRejectedValueOnce(new Error('NotFoundError'));

    await act(async () => {
      await result.current.startCamera();
    });

    expect(result.current.error).toContain('NotFoundError');
  });
});
```

---

## 9. 문서화 규칙

### 9.1 JSDoc (TypeScript)

```typescript
/**
 * Calculate the total volume lifted in a session.
 *
 * @param sets - Array of sets with reps and weight
 * @returns Total volume in kilograms
 * @throws {Error} If sets array is empty
 *
 * @example
 * ```typescript
 * const volume = calculateSessionVolume([
 *   { reps: 10, weight: 100 },
 *   { reps: 8, weight: 100 },
 * ]);
 * // Returns 1800
 * ```
 */
export const calculateSessionVolume = (
  sets: Array<{ reps: number; weight: number }>
): number => {
  if (sets.length === 0) {
    throw new Error('Sets array cannot be empty');
  }

  return sets.reduce((total, set) => total + set.reps * set.weight, 0);
};
```

### 9.2 Docstring (Python)

```python
def calculate_session_volume(sets: List[Dict[str, float]]) -> float:
    """
    Calculate the total volume lifted in a session.

    Args:
        sets: List of dicts with 'reps' and 'weight' keys.

    Returns:
        Total volume in kilograms.

    Raises:
        ValueError: If sets list is empty.

    Examples:
        >>> calculate_session_volume([
        ...     {'reps': 10, 'weight': 100},
        ...     {'reps': 8, 'weight': 100},
        ... ])
        1800
    """
    if not sets:
        raise ValueError('Sets list cannot be empty')

    return sum(s['reps'] * s['weight'] for s in sets)
```

### 9.3 인라인 댓글

```typescript
// 좋은 예: 왜인지 설명
// Skip validation for cached exercises to improve performance
if (isCached) {
  return getCachedExercise(id);
}

// 피할 것: 무엇인지만 설명 (코드로 이미 명확함)
// Check if id is valid
if (!id) {
  throw new Error('Invalid ID');
}
```

---

## 10. 성능 최적화 규칙

### 10.1 렌더링 최적화 (React)

```typescript
// useMemo: 비용이 많은 계산 캐싱
const sessionStats = useMemo(
  () => calculateSessionStats(session),
  [session]
);

// useCallback: 콜백 함수 메모이제이션
const handleAddSet = useCallback(
  (set: Set) => {
    setSessionStore((state) => ({
      sets: [...state.sets, set],
    }));
  },
  []
);

// React.memo: 컴포넌트 메모이제이션
export const SessionCard = React.memo(({ session }: Props) => {
  return <div>{session.id}</div>;
});
```

### 10.2 번들 크기 최적화

```typescript
// ❌ 전체 라이브러리 임포트
import _ from 'lodash';

// ✅ 필요한 함수만 임포트
import { debounce } from 'lodash-es';

// ✅ 동적 임포트 (코드 스플리팅)
const HeavyComponent = lazy(() =>
  import('./HeavyComponent').then((m) => ({
    default: m.HeavyComponent,
  }))
);
```

### 10.3 Python 성능

```python
# NumPy 벡터화
# ❌ 느림
result = []
for landmark in landmarks:
    x = landmark['x'] * width
    y = landmark['y'] * height
    result.append((x, y))

# ✅ 빠름 (NumPy)
landmarks_array = np.array(landmarks)
result = landmarks_array * np.array([width, height])
```

---

## 11. 보안 체크리스트

- [ ] No hardcoded secrets (API keys, credentials)
- [ ] SQL injection prevention (prepared statements)
- [ ] Input validation on all user inputs
- [ ] No console.log of sensitive data (passwords, tokens)
- [ ] HTTPS only (when applicable)
- [ ] CORS properly configured
- [ ] Rate limiting on API endpoints
- [ ] User authentication verified
- [ ] Database encryption at rest (future)

---

## 12. 체크리스트: 코드 완성도

```
코드 작성 완료 후:

[ ] ESLint/Black 통과
[ ] 타입 정의 완료
[ ] 테스트 작성 및 통과
[ ] 문서/주석 추가
[ ] 보안 체크
[ ] 성능 프로파일링
[ ] PR 생성
[ ] 코드 리뷰 받음
[ ] 변경사항 반영
[ ] PR 승인 & 머지
```

---

## 문서 이력

| 버전 | 작성일 | 작성자 | 변경 내용 |
|------|--------|--------|---------|
| 1.0 | 2026-04-04 | Documentation Specialist | 초기 작성 |
