# 날씨 옷차림 앱 (Weather App)

날씨, 미세먼지, 꽃가루, 기온별 옷차림 추천을 **한 화면에서** 볼 수 있는 앱.

## 프로젝트 목표

- **1차 목표 (현재)**: 웹에서 기능을 완성하고 배포하는 것.
- **2차 목표 (완성 후)**: 플레이스토어·앱스토어에 실제 출시.

단, API 키 보호(서버리스 프록시)와 기본적인 에러 처리는 1차 단계부터 습관으로 챙긴다.

## 데이터 흐름

```
사용자 위치 확인 → 위경도를 기상청 격자좌표/근처 측정소로 변환 → API 3개 병렬 호출(Promise.all) → 하나의 대시보드로 조합 + 옷차림 추천 로직 적용
```

## 기술 스택

| 구분 | 기술 |
|------|------|
| **언어** | TypeScript (client, server 모두 strict 모드) |
| **Frontend** | React 19, Vite 5 |
| **Backend** | Node.js, Express 5, tsx (TypeScript 바로 실행) |
| **HTTP Client** | Axios (서버), Fetch API (클라이언트) |
| **배포** | Vercel (서버리스 함수로 API 키 보호) |

### 확장 로드맵

React 웹앱 완성 → PWA(`vite-plugin-pwa`) → Capacitor로 안드로이드 앱 → (이후) iOS

- 홈 화면 **위젯은 네이티브 필수**: 안드로이드는 Kotlin(Glance/RemoteViews), iOS는 Swift(WidgetKit)
- PWA는 홈 화면 위젯 불가. 위젯이 핵심 기능이므로 최종 목적지는 Capacitor
- 앱↔위젯 데이터 공유: 안드로이드는 SharedPreferences, iOS는 App Groups

## 사용 API

| 데이터 | API | 제공처 | 상태 |
|---|---|---|---|
| 현재 날씨 | 기상청 단기예보 조회서비스(2.0) - 초단기실황 `getUltraSrtNcst` | 기상청 API허브 (apihub.kma.go.kr) | ✅ 연동 |
| 3일 예보 | 기상청 단기예보 조회서비스(2.0) - 단기예보 `getVilageFcst` | 기상청 API허브 | ✅ 코드 완료 (API 활용신청 필요) |
| 미세먼지 | 에어코리아 대기오염정보 조회서비스 | 공공데이터포털 (data.go.kr) | ⬜ 예정 |
| 꽃가루 | 기상청 생활기상지수 조회서비스 (꽃가루농도위험지수) | 기상청 | ⬜ 예정 |

- 기상청 API허브는 API마다 **활용신청을 따로** 해야 한다. (초단기실황만 신청하면 단기예보는 403)
- 미세먼지는 측정소 이름 기반 조회라, 위치에서 근처 측정소를 찾는 API를 먼저 거쳐야 한다. 이때 위경도가 아니라 TM 좌표를 쓴다.
- 꽃가루는 봄(4~6월)·가을(9~10월) 시즌에만 데이터가 있다.

### 기상청 API 주의사항

- `nx`, `ny`는 위경도가 아니라 **기상청 자체 5km 격자좌표** → 서버에서 공식 변환 공식(LCC 투영)으로 계산 (`server/utils/kmaGrid.ts`)
- `base_date`/`base_time`은 아무 시각이나 넣으면 안 됨 → 서버에서 한국 시간 기준으로 계산 (`server/utils/kmaTime.ts`)
  - 초단기실황: 매시 정각 발표, 매시 40분 이전이면 한 시간 전 자료 사용
  - 단기예보: 하루 8번(02, 05, 08, 11, 14, 17, 20, 23시) 발표, 발표 10분 후부터 조회
  - 자정 전후에는 날짜도 전날로 넘어감
- **HTTP 200이어도 실패일 수 있음** → `response.header.resultCode`가 `"00"`인지 확인
- 오늘의 공식 최저/최고기온(TMN/TMX)은 이른 시각 발표에만 포함 → 없으면 남은 시간 예보 기온으로 계산
- 인증키는 발급 직후 1~2시간 서버 반영 지연 가능

## 폴더 구조

```
weather-app/
├── package.json                  # 루트: client + server 동시 실행 스크립트
├── client/                       # 프론트엔드 (React + Vite + TypeScript)
│   ├── tsconfig.json             # 타입 검사 설정 (strict)
│   ├── vite.config.ts            # 개발 중 /api 요청을 localhost:5000으로 프록시
│   ├── .env.example              # VITE_API_URL (비워두면 /api)
│   └── src/
│       ├── App.tsx               # 화면 조립: 현재 날씨 → 옷차림 → 예보
│       ├── types/
│       │   └── weather.ts        # 서버 응답 타입 (CurrentWeather, Forecast 등)
│       ├── components/           # UI 컴포넌트 (컴포넌트마다 폴더, .tsx + .css)
│       │   ├── WeatherCard/      # 현재 날씨
│       │   ├── OutfitCard/       # 옷차림 추천
│       │   ├── ForecastCard/     # 시간별 + 3일 예보
│       │   └── SearchBar/        # (미사용, 보관 중 — JavaScript 그대로)
│       ├── hooks/
│       │   └── useWeather.ts     # 위치 → 현재 날씨 + 예보 병렬 조회, 로딩/에러 상태
│       ├── services/             # 외부와 통신하는 코드
│       │   ├── weatherApi.ts     # 서버 API 호출
│       │   └── location.ts       # 현재 위치 (앱 전환 시 Capacitor 플러그인으로 교체)
│       └── utils/
│           └── outfit.ts         # 옷차림 추천 로직 (순수 함수)
└── server/                       # 백엔드 (Express + TypeScript) — API 키 보관 + 공공 API 프록시
    ├── tsconfig.json             # 타입 검사 설정 (strict)
    ├── index.ts                  # 서버 진입점, 라우트 등록
    ├── .env.example              # PORT, WEATHER_HUB_SERVICE_KEY
    ├── types/
    │   └── weather.ts            # 응답 타입 (client/src/types/weather.ts와 같은 모양)
    ├── routes/
    │   ├── weatherKma.ts         # 기상청: /current(초단기실황), /forecast(단기예보)
│   └── weather.js            # (미사용, 보관 중 — OpenWeatherMap, JavaScript 그대로)
    └── utils/
        ├── kmaTime.ts            # 발표 시각(base_date, base_time) 계산
        └── kmaGrid.ts            # 위경도 → 기상청 격자좌표 변환
```

### 구조 원칙

- **API 키는 서버에만**: 클라이언트는 우리 서버(`/api`)만 부르고, 공공 API 호출과 인증키는 서버가 담당
- **응답 가공은 서버에서**: 기상청의 복잡한 응답을 화면에 필요한 필드만 정리해서 내려줌
- **응답 타입 공유**: 서버가 내려주는 모양을 `server/types/weather.ts`에 정의하고, 화면도 같은 모양(`client/src/types/weather.ts`)으로 받아서 필드 이름 오타나 누락을 컴파일 단계에서 잡음
- **로직과 화면 분리**: API 호출은 `services/`, 순수 계산은 `utils/`, 상태 관리는 `hooks/`, 그리기는 `components/`
- **앱 전환 대비**: 브라우저 전용 기능(위치 등)은 `services/` 한 파일에 감싸 두어 Capacitor 전환 시 그 파일만 교체

## 옷차림 추천 로직

기온 구간별 기본 추천:

| 기온 | 옷차림 |
|---|---|
| 28°C 이상 | 민소매, 반팔, 반바지, 린넨 소재 |
| 23~27°C | 반팔, 얇은 셔츠, 반바지, 면바지 |
| 17~22°C | 얇은 가디건, 긴팔, 면바지, 청바지 |
| 12~16°C | 자켓, 가디건, 맨투맨, 니트 |
| 5~11°C | 코트, 히트텍, 니트, 두꺼운 바지 |
| 5°C 미만 | 패딩, 두꺼운 코트, 목도리, 기모 |

추가 조건:
- 미세먼지 등급 나쁨(3) 이상 → "마스크 챙기세요"
- 강수확률 높음 → 우산
- 일교차 큼 → 겉옷
- 꽃가루 위험지수 높음 → 안경/마스크

## 설치 및 실행

### 1. 의존성 설치

```bash
npm run install:all
```

### 2. 환경변수 설정

```bash
cp server/.env.example server/.env
```

`server/.env`에 기상청 API허브 인증키 입력:
```
PORT=5000
WEATHER_HUB_SERVICE_KEY=발급받은_인증키
```

기상청 API허브(apihub.kma.go.kr)에서 단기예보 조회서비스(2.0)의 **초단기실황**, **단기예보**를 각각 활용신청해야 한다.

### 3. 개발 서버 실행

```bash
# 클라이언트 + 서버 동시 실행
npm run dev

# 개별 실행
npm run client  # 프론트엔드 (http://localhost:5173)
npm run server  # 백엔드 (http://localhost:5000)
```

클라이언트는 `/api`로 요청하고, Vite 프록시가 `localhost:5000`으로 전달한다.

### 4. 타입 검사

```bash
npm run typecheck --prefix client
npm run typecheck --prefix server
```

`client`의 `npm run build`는 타입 검사를 통과해야 빌드된다.

## API 엔드포인트

위치(`lat`, `lon`)를 생략하면 기본 위치(서울 종로, 격자 60,127)로 조회한다.

| Method | Endpoint | 설명 |
|--------|----------|------|
| GET | `/api/weather-kma/current?lat={위도}&lon={경도}` | 현재 날씨 (기온, 습도, 풍속, 1시간 강수량, 강수형태) |
| GET | `/api/weather-kma/forecast?lat={위도}&lon={경도}` | 오늘/내일/모레 요약(최저·최고기온, 강수확률, 대표 날씨) + 앞으로 24시간 예보 |

실패 시 `{ "error": "메시지" }` 형태로 응답한다.

## 구현 현황

- [x] 기상청 초단기실황 연동 (발표 시각 자동 계산, 격자 변환)
- [x] 현재 위치 기반 조회 (실패 시 기본 위치)
- [x] 기상청 단기예보 연동 (시간별 + 3일 예보)
- [x] 모바일 기준 화면 (현재 날씨 / 옷차림 / 예보 카드)
- [x] TypeScript 전환 (client, server 모두 strict)
- [x] 옷차림 추천 로직 (`outfit.ts`: 기온 구간, 우산, 일교차)
- [ ] 미세먼지 (에어코리아)
- [ ] 꽃가루 지수
- [ ] Vercel 배포 (서버리스 함수로 이전)
- [ ] PWA → Capacitor 안드로이드 → iOS

## 스토어 출시 준비 (2차 목표)

### 개발자 계정
- **Google Play**: 개발자 등록비 $25 (1회성). 비공개 테스트 요건 있음
- **Apple**: Apple Developer Program 연 $99. Mac/Xcode 필요
- 출시 순서: **안드로이드 먼저 → iOS 나중**

### 공공데이터포털 운영계정 전환
- 최초 발급 키는 개발계정 → 일일 트래픽 제한 낮음
- 실사용자 생기기 전에 **운영계정 전환 신청** 필요
- API 키는 반드시 서버리스 함수 뒤에 숨길 것

### 심사 필수 문서/요소
- **개인정보처리방침 URL 필수** (위치 정보 수집·이용 목적 명시)
- 위치 권한 요청 시 사용 목적 설명 문구 필요
- 앱 아이콘, 스토어 스크린샷, 앱 설명 준비
- iOS 심사: 단순 웹뷰 래핑 앱은 반려 위험 → 네이티브 기능 포함 권장

### 실서비스 품질 요구사항
- API 호출 실패 시 에러 화면/재시도 처리
- 로딩 상태 표시 (스켈레톤 또는 스피너)
- 꽃가루 비시즌(데이터 없음) 처리
- 다양한 화면 크기 대응 (반응형)
