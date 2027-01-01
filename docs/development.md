# 개발 문서

[← README](../README.md)

## 데이터 흐름

```
사용자 위치 확인 → 위경도를 기상청 격자좌표/근처 측정소로 변환 → API 3개 병렬 호출(Promise.all) → 하나의 대시보드로 조합 + 옷차림 추천 로직 적용
```

## 사용 API

| 데이터 | API | 제공처 | 상태 |
|---|---|---|---|
| 현재 날씨 | 기상청 단기예보 조회서비스(2.0) - 초단기실황 `getUltraSrtNcst` | 기상청 API허브 (apihub.kma.go.kr) | ✅ 연동 |
| 시간별·일별 예보 | 기상청 단기예보 조회서비스(2.0) - 단기예보 `getVilageFcst` | 기상청 API허브 | ✅ 연동 |
| 미세먼지 | 에어코리아 측정소정보 `getNearbyMsrstnList` + 대기오염정보 `getMsrstnAcctoRltmMesureDnsty` | 공공데이터포털 (data.go.kr) | ✅ 연동 |
| 꽃가루 | 기상청 보건기상지수 조회서비스(3.0) 꽃가루농도위험지수 (참나무/소나무/잡초류) | 공공데이터포털 (data.go.kr) | ✅ 연동 |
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
- 오늘의 공식 최저/최고기온(TMN/TMX)은 이른 시각 발표에만 포함 → 그날 첫 발표(02시, 02:10 전이면 전날 23시)를 함께 받아 가져온다. 그것도 실패하면 남은 시간 예보 기온으로 대신한다
- 인증키는 발급 직후 1~2시간 서버 반영 지연 가능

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

## 폴더 구조

```
weather-app/
├── package.json                  # 루트: client + server 동시 실행 스크립트
├── vercel.json                   # Vercel 배포 설정 (빌드 명령, /api → 서버리스 함수)
├── docs/                         # 개발 문서, 로드맵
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
│       │   ├── ForecastCard/     # 시간별 + 일별 예보
│       │   ├── DustCard/         # 미세먼지 (PM10/PM2.5 농도와 등급)
│       │   ├── PollenCard/       # 꽃가루 위험지수 (비시즌 안내)
│       │   ├── CardStatus/       # 카드 공통 에러(다시 시도)·이전 정보 안내
│       │   ├── Skeleton/         # 처음 불러오는 동안 보여줄 회색 틀
│       │   └── SearchBar/        # (미사용, 보관 중 — JavaScript 그대로)
│       ├── hooks/
│       │   ├── useWeather.ts     # 위치 → 날씨·예보·미세먼지·꽃가루·동네 이름 병렬 조회, 로딩/에러 상태
│       │   └── useAutoRefresh.ts # 앱 복귀·10분 경과 시 자동 새로고침, "N분 전 업데이트"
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
        ├── httpClient.ts         # 외부 API 공통 axios (5초 시간 제한)
        ├── dustGrade.ts          # 미세먼지 등급 계산 (WHO 권고 참고 기준표)
        ├── feelsLike.ts          # 체감온도 (겨울 바람, 여름 습도)
        ├── regionLabel.ts        # 카카오 행정구역 → "서울 삼청동" 같은 이름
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

## 체감온도

서버가 초단기실황의 기온·습도·풍속으로 계산한다 (`server/utils/feelsLike.ts`, [기상청 기상자료개방포털 산출식](https://data.kma.go.kr/climate/windChill/selectWindChillChart.do)).

- **겨울철(10~4월)**: 기온 + 바람. `13.12 + 0.6215T − 11.37V^0.16 + 0.3965V^0.16·T` (V: km/h). 기온 10°C 이하, 풍속 1.3m/s 이상일 때만 쓰고 그 밖에는 기온 그대로
- **여름철(5~9월)**: 기온 + 습도. 습구온도(Stull 추정식)로 계산하는 2022.6.2. 개정식
- 화면은 체감온도가 기온과 1°C 이상 다를 때만 "체감 N°C"를 보여준다

## 옷차림 추천 로직

**체감온도** 구간별 기본 추천 (체감온도가 없으면 현재 기온):

| 체감온도 | 옷차림 |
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

### 내일 옷차림 미리보기

- 저녁 6시부터 자정 전까지 옷차림 카드 아래에 "🌙 내일 아침엔"을 붙인다
- 옷은 **내일 아침 최저기온** 기준 (출근길이 가장 추움). 최저가 없으면 최고기온
- 안내는 내일 최대 강수확률(우산)과 내일 최저·최고(일교차)로 만든다. 내일 미세먼지·꽃가루 값은 없어서 뺀다
- 추천 옷이 오늘과 같으면 태그 대신 "오늘과 비슷하게 입으면 돼요" 한 줄만 보여준다

## 설치 및 실행

### 1. 의존성 설치

Node.js **22.12 이상**이 필요하다. Vite 8의 번들러(rolldown)는 운영체제별 실행 파일을 쓰는데, Node가 낮으면 npm이 그 파일을 조용히 건너뛰어서 `Cannot find native binding` 에러가 난다.

```bash
nvm use               # .nvmrc에 적힌 Node 22로 맞춘다 (nvm 사용 시)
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

### 5. 테스트

```bash
npm test   # server + client 테스트 (Vitest)
```

- 테스트 파일은 대상 파일 옆에 `*.test.ts`로 둔다 (예: `server/utils/kmaTime.test.ts`).
- 외부 API를 부르지 않아서 인증키 없이, 오프라인에서도 돈다.
- 라우트 회귀 테스트(`routes/weatherKma.test.ts`): 가짜 기상청 응답으로 `/forecast`를 실제 호출해서, 저녁에도 오늘 최저/최고를 그날 첫 발표에서 가져오는지, 그 요청이 실패해도 응답하는지, 필요 없는 시간대엔 추가 요청을 안 하는지 확인
- 테스트는 타입 검사를 하지 않으므로 `npm run typecheck`(server)·`npm run build`(client)도 같이 돌린다
- GitHub Actions(`.github/workflows/ci.yml`)가 main push·PR마다 server(타입 검사 + 테스트), client(타입 검사·빌드 + 테스트)를 자동으로 돌린다
- 대상: 발표 시각 계산(`kmaTime`), 격자 변환(`kmaGrid`), 미세먼지 등급(`dustGrade`), 동네 이름(`regionLabel`), 체감온도(`feelsLike`), 옷차림 추천(`outfit`), 업데이트 시각 문구(`useAutoRefresh`)

## Vercel 배포

1. GitHub에 push → [vercel.com](https://vercel.com)에서 저장소 Import (설정은 `vercel.json`이 알아서 함, Root Directory는 비워 둔다)
2. Settings → Environment Variables에 `WEATHER_HUB_SERVICE_KEY`, `DATA_GO_KR_SERVICE_KEY`, `KAKAO_REST_API_KEY` 추가 → Redeploy
3. 폰에서 배포 주소 접속 → 위치 권한 허용 → 공유 버튼 → **홈 화면에 추가**

구조: 화면(`client/dist`)은 정적 파일로, `/api/*` 요청은 `api/index.ts` 서버리스 함수 하나로 들어가 Express(`server/app.ts`)가 라우트를 나눈다. 함수는 서울 리전(`icn1`)에서 실행된다.
