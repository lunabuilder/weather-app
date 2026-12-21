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
| 미세먼지 | 에어코리아 측정소정보 `getNearbyMsrstnList` + 대기오염정보 `getMsrstnAcctoRltmMesureDnsty` | 공공데이터포털 (data.go.kr) | ✅ 코드 완료 (활용신청 필요) |
| 꽃가루 | 기상청 보건기상지수 조회서비스(3.0) 꽃가루농도위험지수 (참나무/소나무/잡초류) | 공공데이터포털 (data.go.kr) | ✅ 코드 완료 (활용신청 필요) |
| 동네 이름 | 카카오 로컬 API 좌표→행정구역 `coord2regioncode` (행정동) | 카카오 개발자 (developers.kakao.com) | ✅ 연동 |

- 기상청 API허브는 API마다 **활용신청을 따로** 해야 한다. (초단기실황만 신청하면 단기예보는 403)
- 미세먼지는 측정소 이름 기반 조회라, 위치에서 근처 측정소를 찾는 API를 먼저 거쳐야 한다. 이때 위경도가 아니라 TM 좌표를 쓴다 (`server/utils/tmCoordinate.ts`, proj4 라이브러리). 가장 가까운 측정소가 점검 중(`-`)이면 다음 측정소로 넘어간다.
- 꽃가루는 나무(참나무·소나무) 4~6월, 잡초류 8~10월에만 데이터가 있다. 비시즌에는 API를 부르지 않고 `inSeason: false`로 응답한다.
- 꽃가루는 행정구역코드(`areaNo`)로 조회 → 위경도에서 가장 가까운 시·도 대표 지점을 골라 코드를 정한다 (`server/utils/pollenArea.ts`).
- 미세먼지 등급은 에어코리아 등급(환경부 기준) 대신 **WHO 2021 대기질 가이드라인**(24시간 기준)을 참고한 자체 기준으로 직접 계산한다.

  | 등급 | 초미세먼지 PM2.5 | 미세먼지 PM10 | 근거 |
  |---|---|---|---|
  | 좋음 | ~15 | ~30 | WHO 권고기준 |
  | 보통 | 16~25 | 31~50 | WHO 중간목표 4단계 |
  | 나쁨 | 26~50 | 51~100 | WHO 중간목표 2단계 |
  | 매우나쁨 | 51~ | 101~ | |

  - PM10은 WHO 중간목표처럼 PM2.5의 2배로 맞췄다. WHO 권고기준(45)을 그대로 쓰면 '보통'이 46~50으로 너무 좁아지고 환경부 기준(30)보다 느슨해져서, 좋음만 30으로 뒀다.
  - 모든 경계가 환경부 기준(PM2.5 15/35/75, PM10 30/80/150)과 같거나 더 엄격하다.
  - WHO 수치는 24시간 평균 기준이지만, 지금 상태를 보여주기 위해 1시간 측정값에 적용한다.
- 동네 이름은 카카오 **REST API 키**(`KAKAO_REST_API_KEY`)로 조회한다. 권한이 가장 넓은 Admin 키는 쓰지 않는다. 실패하면 화면은 미세먼지 측정소 이름("종로구 부근")으로 대신한다. 같은 좌표(약 100m 단위)는 서버에서 하루 동안 캐시한다.
- 미세먼지·꽃가루는 기상청 API허브 키가 아니라 **공공데이터포털 키**(`DATA_GO_KR_SERVICE_KEY`)를 쓴다.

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
├── vercel.json                   # Vercel 배포 설정 (빌드 명령, /api → 서버리스 함수)
├── api/
│   └── index.ts                  # Vercel 서버리스 함수 진입점 (server/app.ts를 그대로 내보냄)
├── client/                       # 프론트엔드 (React + Vite + TypeScript)
│   ├── tsconfig.json             # 타입 검사 설정 (strict)
│   ├── vite.config.ts            # 개발 중 /api 요청을 localhost:5000으로 프록시
│   ├── .env.example              # VITE_API_URL (비워두면 /api)
│   └── src/
│       ├── App.tsx               # 화면 조립: 현재 날씨 → 옷차림 → 예보 → 미세먼지 → 꽃가루
│       ├── types/
│       │   └── weather.ts        # 서버 응답 타입 (CurrentWeather, Forecast 등)
│       ├── components/           # UI 컴포넌트 (컴포넌트마다 폴더, .tsx + .css)
│       │   ├── WeatherCard/      # 현재 날씨
│       │   ├── OutfitCard/       # 옷차림 추천
│       │   ├── ForecastCard/     # 시간별 + 3일 예보
│       │   ├── DustCard/         # 미세먼지 (PM10/PM2.5 농도와 등급)
│       │   ├── PollenCard/       # 꽃가루 위험지수 (비시즌 안내)
│       │   └── SearchBar/        # (미사용, 보관 중 — JavaScript 그대로)
│       ├── hooks/
│       │   └── useWeather.ts     # 위치 → 날씨·예보·미세먼지·꽃가루 병렬 조회, 로딩/에러 상태
│       ├── services/             # 외부와 통신하는 코드
│       │   ├── weatherApi.ts     # 서버 API 호출
│       │   └── location.ts       # 현재 위치 (앱 전환 시 Capacitor 플러그인으로 교체)
│       └── utils/
│           └── outfit.ts         # 옷차림 추천 로직 (순수 함수)
└── server/                       # 백엔드 (Express + TypeScript) — API 키 보관 + 공공 API 프록시
    ├── tsconfig.json             # 타입 검사 설정 (strict)
    ├── app.ts                    # Express 앱 조립 (라우트 등록) — 로컬과 Vercel이 같이 씀
    ├── index.ts                  # 로컬 개발용 실행 (5000번 포트)
    ├── .env.example              # PORT, WEATHER_HUB_SERVICE_KEY, DATA_GO_KR_SERVICE_KEY, KAKAO_REST_API_KEY
    ├── types/
    │   └── weather.ts            # 응답 타입 (client/src/types/weather.ts와 같은 모양)
    ├── routes/
    │   ├── weatherKma.ts         # 기상청: /current(초단기실황), /forecast(단기예보)
    │   ├── airKorea.ts           # 에어코리아: /dust (근처 측정소 → 실시간 미세먼지)
    │   ├── pollenKma.ts          # 기상청 꽃가루 위험지수
    │   ├── kakaoLocal.ts         # 카카오: /region (위경도 → 동네 이름)
│   └── weather.js            # (미사용, 보관 중 — OpenWeatherMap, JavaScript 그대로)
    └── utils/
        ├── kmaTime.ts            # 발표 시각 계산 (단기예보, 꽃가루)
        ├── kmaGrid.ts            # 위경도 → 기상청 격자좌표 변환
        ├── tmCoordinate.ts       # 위경도 → TM 좌표 변환 (에어코리아 근처 측정소용)
        ├── pollenArea.ts         # 위경도 → 꽃가루 지역코드(시·도)
        └── location.ts           # 쿼리의 lat/lon 읽기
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

추가 안내:

| 조건 | 안내 |
|---|---|
| 지금 비가 옴 | ☔ 지금 비가 와요, 우산 챙기세요 (12시간 내 최대 N%) |
| 지금 눈이 옴 | ☃️ 지금 눈이 와요 (12시간 내 최대 N%) |
| 앞으로 12시간 강수확률 60% 이상 | ☂️ 비 올 확률 N%, 우산 챙기세요 |
| 앞으로 12시간 강수확률 30~59% | 🌂 비 올 확률 N%, 작은 우산 있으면 좋아요 |
| 일교차 10°C 이상 | 🧥 일교차 N°C, 겉옷 챙기세요 |
| 미세먼지 등급 나쁨(3) 이상 | 😷 미세먼지 나쁨, 마스크 챙기세요 |
| 꽃가루 위험 높음(2) 이상 | 🌼 꽃가루 많음, 안경이나 마스크 챙기세요 |

- 강수확률은 "오늘 하루 최대값"이 아니라 **앞으로 12시간** 기준이다. 밤 11시 이후 "오늘" 예보가 없어도 동작하고, 이미 지나간 비 때문에 안내가 뜨지 않는다.
- 확률을 문구에 같이 보여주고, 우산을 챙길지는 사용자가 판단하게 한다.
- 기준값은 `client/src/utils/outfit.ts` 위쪽 상수로 관리한다.

## 설치 및 실행

### 1. 의존성 설치

```bash
npm run install:all
```

### 2. 환경변수 설정

```bash
cp server/.env.example server/.env
```

`server/.env`에 인증키 입력:
```
PORT=5000
WEATHER_HUB_SERVICE_KEY=기상청_API허브_인증키
DATA_GO_KR_SERVICE_KEY=공공데이터포털_일반인증키_Decoding
KAKAO_REST_API_KEY=카카오_REST_API_키
```

- 기상청 API허브(apihub.kma.go.kr): 단기예보 조회서비스(2.0)의 **초단기실황**, **단기예보** 활용신청
- 공공데이터포털(data.go.kr): **한국환경공단_에어코리아_측정소정보**, **한국환경공단_에어코리아_대기오염정보**, **기상청_보건기상지수 조회서비스(3.0)** 활용신청 (키 1개를 셋이 같이 씀)
- 카카오 개발자(developers.kakao.com): 애플리케이션 추가 → **REST API 키** → 앱 설정에서 **카카오맵 사용 설정 ON** (안 켜면 403 `disabled OPEN_MAP_AND_LOCAL service`)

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
| GET | `/api/air-korea/dust?lat={위도}&lon={경도}` | 가까운 측정소의 미세먼지·초미세먼지 농도와 등급 (위치 없으면 종로구 측정소) |
| GET | `/api/pollen-kma?lat={위도}&lon={경도}` | 꽃가루 위험지수 (06시 발표 → 오늘, 18시 발표 → 내일). 비시즌이면 `inSeason: false` |
| GET | `/api/location/region?lat={위도}&lon={경도}` | 동네 이름 (행정동, 예: `서울 삼청동`, 도 지역은 `수원 영통1동`). 위치 필수 |
| GET | `/api/health` | 서버 동작 확인 |

실패 시 `{ "error": "메시지" }` 형태로 응답한다.

- 외부 API(기상청·에어코리아) 요청은 **5초 시간 제한**이 있다 (`server/utils/httpClient.ts`). 응답이 없으면 `504`와 "응답이 늦어요" 메시지를 돌려줘서, 화면이 무한 로딩에 빠지지 않고 해당 카드에만 안내가 뜬다.

## 구현 현황

- [x] 기상청 초단기실황 연동 (발표 시각 자동 계산, 격자 변환)
- [x] 현재 위치 기반 조회 (실패 시 기본 위치)
- [x] 기상청 단기예보 연동 (시간별 + 3일 예보)
- [x] 모바일 기준 화면 (현재 날씨 / 옷차림 / 예보 카드)
- [x] TypeScript 전환 (client, server 모두 strict)
- [x] 옷차림 추천 로직 (`outfit.ts`: 기온 구간, 우산, 일교차)
- [x] 미세먼지 (에어코리아, 근처 측정소 자동 선택)
- [x] 꽃가루 지수 (비시즌 처리)
- [x] Vercel 배포 구조 (`api/index.ts` + `vercel.json`, 로컬 `vercel build`로 확인)
- [x] 홈 화면에 추가 (manifest + 아이콘)
- [x] 옷차림: 미세먼지 나쁨 이상 마스크, 꽃가루 높음 이상 안경·마스크 안내
- [x] 동네 이름 표시 (카카오 로컬 API, 실패 시 측정소 이름)
- [ ] 실제 Vercel 배포 + 폰에서 확인
- [ ] 서비스 워커(오프라인) → Capacitor 안드로이드 → iOS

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

## Vercel 배포

1. GitHub에 push → [vercel.com](https://vercel.com)에서 저장소 Import (설정은 `vercel.json`이 알아서 함, Root Directory는 비워 둔다)
2. Settings → Environment Variables에 `WEATHER_HUB_SERVICE_KEY`, `DATA_GO_KR_SERVICE_KEY`, `KAKAO_REST_API_KEY` 추가 → Redeploy
3. 폰에서 배포 주소 접속 → 위치 권한 허용 → 공유 버튼 → **홈 화면에 추가**

구조: 화면(`client/dist`)은 정적 파일로, `/api/*` 요청은 `api/index.ts` 서버리스 함수 하나로 들어가 Express(`server/app.ts`)가 라우트를 나눈다. 함수는 서울 리전(`icn1`)에서 실행된다.
