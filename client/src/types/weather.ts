// ─────────────────────────────────────────────
// 서버 API 응답 타입
// server/types/weather.ts 와 같은 모양이어야 한다 (서버가 이 모양으로 내려준다)
// Java로 치면 응답 DTO 클래스
// ─────────────────────────────────────────────

// GET /api/weather-kma/current 응답 (초단기실황)
export interface CurrentWeather {
  baseDate: string; // 발표 날짜 'YYYYMMDD'
  baseTime: string; // 발표 시각 'HHMM'
  nx: number; // 격자 X
  ny: number; // 격자 Y
  temperature: number; // 기온 (℃)
  humidity: number; // 습도 (%)
  windSpeed: number; // 풍속 (m/s)
  feelsLikeTemperature: number; // 체감온도 (℃, 기상청 산출식. 바람·습도 조건이 안 맞으면 기온과 같음)
  rainfall1h: number; // 1시간 강수량 (mm)
  precipitationTypeCode: number; // 강수형태 코드 (0 없음, 1 비, 2 비/눈, 3 눈, 5 빗방울, 6 빗방울눈날림, 7 눈날림)
  precipitationType: string; // 강수형태 설명
}

// 단기예보의 한 시각
export interface HourlyForecast {
  date: string; // 'YYYYMMDD'
  time: string; // 'HHMM'
  temperature: number; // 기온 (℃)
  skyCode: number; // 하늘상태 코드 (1 맑음, 3 구름많음, 4 흐림)
  sky: string; // 하늘상태 설명
  precipitationTypeCode: number; // 강수형태 코드 (0 없음, 1 비, 2 비/눈, 3 눈, 4 소나기)
  precipitationType: string; // 강수형태 설명
  precipitationProbability: number; // 강수확률 (%)
  humidity: number; // 습도 (%)
  windSpeed: number; // 풍속 (m/s)
}

// 단기예보의 하루 요약
export interface DailyForecast {
  date: string; // 'YYYYMMDD'
  dayLabel: '오늘' | '내일' | '모레';
  minTemperature: number; // 최저기온 (℃)
  maxTemperature: number; // 최고기온 (℃)
  maxPrecipitationProbability: number; // 그날 최대 강수확률 (%)
  skyCode: number; // 대표 하늘상태 코드
  sky: string; // 대표 하늘상태 설명
  precipitationTypeCode: number; // 대표 강수형태 코드
  precipitationType: string; // 대표 강수형태 설명
}

// GET /api/weather-kma/forecast 응답 (단기예보)
export interface Forecast {
  baseDate: string;
  baseTime: string;
  nx: number;
  ny: number;
  daily: DailyForecast[]; // 오늘, 내일, 모레
  hourly: HourlyForecast[]; // 앞으로 24시간
}

// 위경도 (현재 위치)
export interface GeoLocation {
  latitude: number;
  longitude: number;
}

// ─────────────────────────────────────────────
// 미세먼지 (에어코리아)
// ─────────────────────────────────────────────

// 미세먼지 한 종류(PM10 또는 PM2.5)의 측정값
export interface DustMeasurement {
  value: number | null; // 농도 (㎍/㎥). 측정소 점검 중이면 null
  gradeCode: number | null; // 등급 코드 (1 좋음, 2 보통, 3 나쁨, 4 매우나쁨). 모르면 null
  grade: string; // 등급 설명 ('좋음' 등, 모르면 '정보 없음')
}

// GET /api/air-korea/dust 응답
export interface Dust {
  stationName: string; // 측정소 이름 (예: '종로구')
  dataTime: string; // 측정 시각 (예: '2026-12-12 15:00')
  pm10: DustMeasurement; // 미세먼지
  pm25: DustMeasurement; // 초미세먼지
  worstGradeCode: number | null; // 둘 중 더 나쁜 등급 코드 (옷차림 마스크 안내에 사용)
  worstGrade: string; // 둘 중 더 나쁜 등급 설명
}

// ─────────────────────────────────────────────
// 꽃가루 (기상청 보건기상지수)
// ─────────────────────────────────────────────

// 꽃가루 종류 하나의 위험도
export interface PollenRisk {
  pollenType: 'oak' | 'pine' | 'weeds'; // 종류 키
  label: string; // 화면 이름 ('참나무' 등)
  riskCode: number; // 위험 코드 (0 낮음, 1 보통, 2 높음, 3 매우높음)
  risk: string; // 위험 설명
}

// GET /api/pollen-kma 응답
export interface Pollen {
  inSeason: boolean; // 지금이 꽃가루 시즌인지 (아니면 risks가 비어 있다)
  areaName: string; // 조회한 지역 (시·도)
  dayLabel: '오늘' | '내일' | null; // risks가 어느 날짜의 값인지
  risks: PollenRisk[]; // 종류별 위험도 (시즌이 아니거나 아직 발표 전이면 빈 배열)
  maxRiskCode: number | null; // 가장 높은 위험 코드 (옷차림 안내에 사용, 없으면 null)
  message: string | null; // 비시즌 등 안내 문구
}

// ─────────────────────────────────────────────
// 동네 이름 (카카오 로컬 API, 행정동)
// ─────────────────────────────────────────────

// GET /api/location/region 응답
export interface Region {
  province: string; // 시·도 (예: '서울특별시')
  district: string; // 시·군·구 (예: '종로구')
  town: string; // 읍·면·동 (예: '삼청동')
  label: string; // 화면용 이름 (예: '서울 삼청동')
}
