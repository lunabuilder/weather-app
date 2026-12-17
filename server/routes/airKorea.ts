import express from 'express';
import type { Request, Response } from 'express';
import axios from 'axios';
import { httpClient, isTimeoutError } from '../utils/httpClient.js';
import { parseLatLon } from '../utils/location.js';
import type { LocationQuery } from '../utils/location.js';
import { convertLatLonToTm } from '../utils/tmCoordinate.js';
import type { Dust, DustMeasurement } from '../types/weather.js';

const router = express.Router();

// 공공데이터포털(data.go.kr) 인증키 (일반 인증키 Decoding 값)
// 에어코리아 "측정소정보", "대기오염정보" 두 서비스를 각각 활용신청해야 한다
const SERVICE_KEY = process.env.DATA_GO_KR_SERVICE_KEY;

// 근처 측정소 조회 (TM 좌표 → 가까운 측정소 목록)
const NEARBY_STATION_URL = 'https://apis.data.go.kr/B552584/MsrstnInfoInqireSvc/getNearbyMsrstnList';
// 측정소별 실시간 측정정보 조회 (측정소 이름 → 미세먼지 농도)
const MEASUREMENT_URL = 'https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty';

// 에어코리아는 갱신 시간대(정각 전후)에 3~5초씩 걸리기도 해서 기본 5초보다 넉넉하게
const AIRKOREA_TIMEOUT_MS = 10000;

// 근처 측정소 목록은 위치가 같으면 바뀌지 않으니 서버 메모리에 하루 동안 기억 (느린 호출 1번 절약)
const STATION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const stationCache = new Map<string, { stationNames: string[]; expiresAt: number }>();

// 위치가 없을 때 쓰는 기본 측정소 (날씨 기본 위치 '서울 종로'와 맞춤)
const DEFAULT_STATION_NAME = '종로구';

// 가까운 측정소를 몇 곳까지 시도할지 (가장 가까운 곳이 점검 중이면 다음 곳으로)
const MAX_STATIONS_TO_TRY = 3;

// 등급 코드 → 설명
const GRADE_LABELS: Record<number, string> = {
  1: '좋음',
  2: '보통',
  3: '나쁨',
  4: '매우나쁨',
};

// 등급을 모를 때 보여줄 문구
const UNKNOWN_GRADE_LABEL = '정보 없음';

// 농도로 등급을 계산하는 기준 (환경부 예보 등급, 단위 ㎍/㎥)
// API가 등급을 안 줄 때만 쓴다. [이 값 이하이면 그 등급]
const PM10_GRADE_LIMITS = [30, 80, 150]; // 좋음 ~30, 보통 ~80, 나쁨 ~150, 그 위는 매우나쁨
const PM25_GRADE_LIMITS = [15, 35, 75]; // 좋음 ~15, 보통 ~35, 나쁨 ~75, 그 위는 매우나쁨

// ─────────────────────────────────────────────
// 에어코리아 원본 응답 타입 (에어코리아가 보내주는 모양 그대로)
// 기상청과 달리 body.items가 바로 배열이다 (items.item 아님)
// ─────────────────────────────────────────────

// 근처 측정소 item 하나
interface AirKoreaStationItem {
  stationName: string; // 측정소 이름
  addr: string; // 주소
  tm: number; // 거리 (km)
}

// 실시간 측정정보 item 하나 (값은 문자열, 점검 중이면 '-'나 null)
interface AirKoreaMeasurementItem {
  dataTime: string | null; // 측정 시각
  pm10Value: string | null; // 미세먼지 농도
  pm25Value: string | null; // 초미세먼지 농도
  pm10Grade1h: string | null; // 미세먼지 1시간 등급 (ver 1.3 이상)
  pm25Grade1h: string | null; // 초미세먼지 1시간 등급 (ver 1.3 이상)
  pm10Grade: string | null; // 미세먼지 24시간 등급
  pm25Grade: string | null; // 초미세먼지 24시간 등급
}

// 에어코리아 공통 응답 껍데기
interface AirKoreaResponse<TItem> {
  response?: {
    header?: { resultCode: string; resultMsg: string };
    body?: { items?: TItem[] };
  };
}

// ─────────────────────────────────────────────
// 공용 함수
// ─────────────────────────────────────────────

// 에어코리아 응답에서 item 배열을 꺼낸다. 실패면 에러를 던진다
// 인증키 문제일 때는 JSON을 요청해도 XML 문자열로 오는 경우가 있어서 그것도 처리한다
function extractAirKoreaItems<TItem>(responseData: AirKoreaResponse<TItem> | string): TItem[] {
  // XML(문자열)로 온 경우: 대부분 인증키 오류
  if (typeof responseData === 'string') {
    // <returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg> 같은 부분을 찾는다
    const authMessageMatch = responseData.match(/<returnAuthMsg>([^<]+)<\/returnAuthMsg>/);
    if (authMessageMatch) {
      throw new Error(`에어코리아 API 오류: ${authMessageMatch[1]}`);
    }
    throw new Error('에어코리아 응답 형식이 올바르지 않습니다');
  }

  const header = responseData.response?.header;

  // HTTP 200이어도 실패일 수 있다 → resultCode가 '00'이어야 정상
  if (!header || header.resultCode !== '00') {
    let message = '응답 형식이 올바르지 않습니다';
    if (header) {
      message = header.resultMsg;
    }
    throw new Error(`에어코리아 API 오류: ${message}`);
  }

  // 정상이면 item 배열 (없으면 빈 배열)
  const items = responseData.response?.body?.items;
  if (!items) {
    return [];
  }
  return items;
}

// '35', '-', '', null 같은 값을 숫자 또는 null로 바꾼다
function parseNumberOrNull(rawValue: string | null): number | null {
  // 값이 없으면 null
  if (rawValue === null || rawValue === undefined) {
    return null;
  }
  // 점검 중 표시('-')나 빈 문자열이면 null
  const trimmed = rawValue.trim();
  if (trimmed === '' || trimmed === '-') {
    return null;
  }
  // 숫자로 바꿨는데 숫자가 아니면 null
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

// 등급 문자열('1'~'4')을 숫자 코드로. 범위 밖이거나 없으면 null
function parseGradeCode(rawGrade: string | null): number | null {
  const parsed = parseNumberOrNull(rawGrade);
  if (parsed === null) {
    return null;
  }
  if (parsed < 1 || parsed > 4) {
    return null;
  }
  return parsed;
}

// 농도와 등급 기준표로 등급 코드를 계산한다 (API가 등급을 안 줬을 때 사용)
function calculateGradeCode(value: number, gradeLimits: number[]): number {
  // 기준표를 앞에서부터 보면서 처음으로 "이하"가 되는 칸의 등급
  for (let index = 0; index < gradeLimits.length; index = index + 1) {
    if (value <= gradeLimits[index]) {
      return index + 1; // 0번 칸 = 1등급(좋음)
    }
  }
  // 모든 기준보다 크면 매우나쁨
  return 4;
}

// 측정값 하나(PM10 또는 PM2.5)를 화면용 모양으로 만든다
// 등급은 ① 1시간 등급 → ② 24시간 등급 → ③ 농도로 직접 계산 순서로 정한다
function buildMeasurement(
  rawValue: string | null,
  rawGrade1h: string | null,
  rawGrade24h: string | null,
  gradeLimits: number[],
): DustMeasurement {
  const value = parseNumberOrNull(rawValue);

  // ① 지금 상태에 가장 가까운 1시간 등급
  let gradeCode = parseGradeCode(rawGrade1h);
  // ② 없으면 24시간 등급
  if (gradeCode === null) {
    gradeCode = parseGradeCode(rawGrade24h);
  }
  // ③ 그것도 없으면 농도로 계산 (농도도 없으면 null로 남는다)
  if (gradeCode === null && value !== null) {
    gradeCode = calculateGradeCode(value, gradeLimits);
  }

  // 등급 설명
  let grade = UNKNOWN_GRADE_LABEL;
  if (gradeCode !== null) {
    grade = GRADE_LABELS[gradeCode];
  }

  return { value: value, gradeCode: gradeCode, grade: grade };
}

// 두 등급 중 더 나쁜(숫자가 큰) 것. 한쪽만 있으면 그쪽
function pickWorseGradeCode(firstGradeCode: number | null, secondGradeCode: number | null): number | null {
  if (firstGradeCode === null) {
    return secondGradeCode;
  }
  if (secondGradeCode === null) {
    return firstGradeCode;
  }
  return Math.max(firstGradeCode, secondGradeCode);
}

// ─────────────────────────────────────────────
// 에어코리아 호출
// ─────────────────────────────────────────────

// 위경도 근처의 측정소 이름 목록 (가까운 순)
async function fetchNearbyStationNames(latitude: number, longitude: number): Promise<string[]> {
  // 위경도 → TM 좌표
  const { tmX, tmY } = convertLatLonToTm(latitude, longitude);

  // 같은 동네(약 100m 단위)는 기억해 둔 측정소 목록을 그대로 쓴다
  const cacheKey = `${Math.round(tmX / 100)},${Math.round(tmY / 100)}`;
  const cached = stationCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.stationNames;
  }

  // 근처 측정소 조회
  const response = await httpClient.get<AirKoreaResponse<AirKoreaStationItem> | string>(NEARBY_STATION_URL, {
    timeout: AIRKOREA_TIMEOUT_MS,
    params: {
      serviceKey: SERVICE_KEY,
      returnType: 'json',
      tmX: tmX,
      tmY: tmY,
      ver: '1.1',
    },
  });
  const stations = extractAirKoreaItems(response.data);

  // 거리(tm)가 가까운 순서로 정렬해서 이름만 꺼낸다
  const sortedStations = [...stations].sort((first, second) => first.tm - second.tm);
  const stationNames = sortedStations.map((station) => station.stationName);
  stationCache.set(cacheKey, { stationNames: stationNames, expiresAt: Date.now() + STATION_CACHE_TTL_MS });
  return stationNames;
}

// 측정소 하나의 가장 최근 측정값 (없으면 null)
async function fetchLatestMeasurement(stationName: string): Promise<AirKoreaMeasurementItem | null> {
  const response = await httpClient.get<AirKoreaResponse<AirKoreaMeasurementItem> | string>(MEASUREMENT_URL, {
    timeout: AIRKOREA_TIMEOUT_MS,
    params: {
      serviceKey: SERVICE_KEY,
      returnType: 'json',
      stationName: stationName,
      dataTerm: 'DAILY', // 최근 24시간 (첫 번째가 가장 최근)
      pageNo: 1,
      numOfRows: 1, // 가장 최근 1건만
      ver: '1.3', // 1시간 등급(pm10Grade1h 등)이 포함되는 버전
    },
  });
  const measurements = extractAirKoreaItems(response.data);

  // 결과가 없으면 null
  if (measurements.length === 0) {
    return null;
  }
  return measurements[0];
}

// ─────────────────────────────────────────────
// 미세먼지 (가까운 측정소의 실시간 값)
// 사용 예: GET /api/air-korea/dust?lat=37.47&lon=126.63
// ─────────────────────────────────────────────

router.get('/dust', async (req: Request<object, unknown, unknown, LocationQuery>, res: Response) => {
  try {
    // 인증키가 없으면 바로 안내 (공공데이터포털 키는 날씨 키와 별개)
    if (!SERVICE_KEY) {
      res.status(500).json({ error: '서버에 DATA_GO_KR_SERVICE_KEY가 설정되지 않았습니다' });
      return;
    }

    // 1단계: 조회할 측정소 후보 정하기
    const location = parseLatLon(req.query);
    let stationNames: string[] = [DEFAULT_STATION_NAME];
    if (location !== null) {
      const nearbyStationNames = await fetchNearbyStationNames(location.latitude, location.longitude);
      if (nearbyStationNames.length > 0) {
        stationNames = nearbyStationNames.slice(0, MAX_STATIONS_TO_TRY);
      }
    }

    // 2단계: 가까운 측정소부터 차례로 조회해서, 값이 있는 첫 측정소를 쓴다
    // (측정소가 점검 중이면 농도가 '-'로 온다)
    for (const stationName of stationNames) {
      const measurement = await fetchLatestMeasurement(stationName);
      if (measurement === null) {
        continue; // 측정 기록이 없으면 다음 측정소
      }

      // 미세먼지, 초미세먼지 각각 정리
      const pm10 = buildMeasurement(measurement.pm10Value, measurement.pm10Grade1h, measurement.pm10Grade, PM10_GRADE_LIMITS);
      const pm25 = buildMeasurement(measurement.pm25Value, measurement.pm25Grade1h, measurement.pm25Grade, PM25_GRADE_LIMITS);

      // 둘 다 값이 없으면 점검 중으로 보고 다음 측정소
      if (pm10.value === null && pm25.value === null) {
        continue;
      }

      // 둘 중 더 나쁜 등급 (옷차림 마스크 안내용)
      const worstGradeCode = pickWorseGradeCode(pm10.gradeCode, pm25.gradeCode);
      let worstGrade = UNKNOWN_GRADE_LABEL;
      if (worstGradeCode !== null) {
        worstGrade = GRADE_LABELS[worstGradeCode];
      }

      // 측정 시각 (없으면 빈 문자열)
      let dataTime = '';
      if (measurement.dataTime) {
        dataTime = measurement.dataTime;
      }

      const dust: Dust = {
        stationName: stationName,
        dataTime: dataTime,
        pm10: pm10,
        pm25: pm25,
        worstGradeCode: worstGradeCode,
        worstGrade: worstGrade,
      };

      // 측정값은 1시간마다 바뀌므로 10분 동안은 CDN(Vercel)이 캐시해도 된다 → API 호출 횟수 절약
      res.set('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=600');
      res.json(dust);
      return;
    }

    // 후보 측정소가 모두 점검 중
    res.status(502).json({ error: '근처 측정소가 모두 점검 중이에요' });
  } catch (error) {
    if (isTimeoutError(error)) {
      res.status(504).json({ error: '에어코리아 응답이 늦어요. 잠시 후 다시 시도해 주세요' });
      return;
    }
    // 네트워크 오류, 인증 오류 등
    let message = '미세먼지 정보를 가져오지 못했습니다';
    let status = 500;
    if (error instanceof Error && error.message.startsWith('에어코리아')) {
      message = error.message; // 위에서 만든 에어코리아 오류 메시지는 그대로 전달
      status = 502;
    }
    if (axios.isAxiosError(error) && error.response) {
      status = error.response.status; // 403(활용신청 안 됨) 등
    }
    res.status(status).json({ error: message });
  }
});

export default router;
