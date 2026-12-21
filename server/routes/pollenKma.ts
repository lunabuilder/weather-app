import express from 'express';
import type { Request, Response } from 'express';
import axios from 'axios';
import { httpClient, isTimeoutError } from '../utils/httpClient.js';
import { parseLatLon } from '../utils/location.js';
import type { LocationQuery } from '../utils/location.js';
import { findPollenArea } from '../utils/pollenArea.js';
import { getHealthIndexAnnouncement, getCurrentKstMonth } from '../utils/kmaTime.js';
import type { Pollen, PollenRisk } from '../types/weather.js';

const router = express.Router();

// 공공데이터포털(data.go.kr) 인증키 (에어코리아와 같은 키)
// "기상청_보건기상지수 조회서비스(3.0)"를 활용신청해야 한다
const SERVICE_KEY = process.env.DATA_GO_KR_SERVICE_KEY;
const BASE_URL = 'https://apis.data.go.kr/1360000/HealthWthrIdxServiceV3';

// 꽃가루 종류별 설정: API 이름, 화면 이름, 데이터가 나오는 달
interface PollenTypeConfig {
  pollenType: PollenRisk['pollenType'];
  label: string;
  operation: string; // API 오퍼레이션 이름
  seasonMonths: number[]; // 제공되는 달
}

const POLLEN_TYPES: PollenTypeConfig[] = [
  { pollenType: 'oak', label: '참나무', operation: 'getOakPollenRiskIdxV3', seasonMonths: [4, 5, 6] },
  { pollenType: 'pine', label: '소나무', operation: 'getPinePollenRiskIdxV3', seasonMonths: [4, 5, 6] },
  { pollenType: 'weeds', label: '잡초류', operation: 'getWeedsPollenRiskIdxV3', seasonMonths: [8, 9, 10] },
];

// 비시즌 안내 문구
const OFF_SEASON_MESSAGE = '지금은 꽃가루 시즌이 아니에요 (나무 4~6월, 잡초 8~10월)';

// 시즌인데 아직 발표된 값이 없을 때 안내 문구
const NOT_ANNOUNCED_MESSAGE = '아직 발표된 꽃가루 정보가 없어요';

// 위험 코드 → 설명
const RISK_LABELS: Record<number, string> = {
  0: '낮음',
  1: '보통',
  2: '높음',
  3: '매우높음',
};

// 기상청 "데이터 없음" 결과 코드 (비시즌이거나 해당 지역 값이 없을 때)
const NO_DATA_RESULT_CODE = '03';

// ─────────────────────────────────────────────
// 기상청 원본 응답 타입
// ─────────────────────────────────────────────

// 꽃가루 지수 item 하나 (값은 문자열 '0'~'3', 발표 시각에 따라 today가 빈 값일 수 있음)
interface KmaPollenItem {
  areaNo: string;
  date: string; // 발표 시각 'YYYYMMDDHH'
  today?: string; // 오늘 위험도
  tomorrow?: string; // 내일 위험도
}

// 기상청 공통 응답 껍데기 (단기예보와 같은 모양: body.items.item)
interface KmaResponse<TItem> {
  response?: {
    header?: { resultCode: string; resultMsg: string };
    body?: { items?: { item?: TItem[] } };
  };
}

// 종류 하나를 조회한 결과: 값, 데이터 없음, 오류 셋 중 하나
type PollenFetchResult =
  | { kind: 'value'; riskCode: number; dayLabel: '오늘' | '내일' }
  | { kind: 'noData' }
  | { kind: 'error'; message: string };

// ─────────────────────────────────────────────
// 공용 함수
// ─────────────────────────────────────────────

// '2' 같은 문자열을 0~3 위험 코드로. 빈 값이나 범위 밖이면 null
function parseRiskCode(rawValue: string | undefined): number | null {
  if (rawValue === undefined || rawValue.trim() === '') {
    return null;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 3) {
    return null;
  }
  return parsed;
}

// 꽃가루 종류 하나를 조회한다. 지역코드 후보를 차례로 시도한다
async function fetchPollenRisk(
  config: PollenTypeConfig,
  areaNos: string[],
  announcementTime: string,
  dayLabel: '오늘' | '내일',
): Promise<PollenFetchResult> {
  for (const areaNo of areaNos) {
    // 기상청 호출
    const response = await httpClient.get<KmaResponse<KmaPollenItem>>(`${BASE_URL}/${config.operation}`, {
      params: {
        serviceKey: SERVICE_KEY,
        pageNo: 1,
        numOfRows: 10,
        dataType: 'JSON',
        areaNo: areaNo,
        time: announcementTime,
      },
    });

    // 응답 확인
    const header = response.data.response?.header;
    if (!header) {
      return { kind: 'error', message: '기상청 응답 형식이 올바르지 않습니다' };
    }
    // 데이터 없음 → 다음 지역코드 후보로
    if (header.resultCode === NO_DATA_RESULT_CODE) {
      continue;
    }
    // 그 밖의 실패
    if (header.resultCode !== '00') {
      return { kind: 'error', message: `기상청 API 오류: ${header.resultMsg}` };
    }

    // 정상: 첫 번째 item
    const items = response.data.response?.body?.items?.item;
    if (!items || items.length === 0) {
      continue;
    }
    const item = items[0];

    // 정해진 날짜(오늘 또는 내일)의 값을 꺼낸다
    // 종류마다 다른 날짜 값이 섞이지 않도록, 날짜는 호출하는 쪽에서 한 번에 정해서 넘긴다
    let rawRisk = item.today;
    if (dayLabel === '내일') {
      rawRisk = item.tomorrow;
    }
    const riskCode = parseRiskCode(rawRisk);
    if (riskCode !== null) {
      return { kind: 'value', riskCode: riskCode, dayLabel: dayLabel };
    }
  }

  // 모든 지역코드에서 값이 없었다
  return { kind: 'noData' };
}

// ─────────────────────────────────────────────
// 꽃가루 위험지수
// 사용 예: GET /api/pollen-kma?lat=37.585&lon=126.982
// ─────────────────────────────────────────────

router.get('/', async (req: Request<object, unknown, unknown, LocationQuery>, res: Response) => {
  try {
    // 위치 → 시·도
    const location = parseLatLon(req.query);
    let area = findPollenArea(null, null);
    if (location !== null) {
      area = findPollenArea(location.latitude, location.longitude);
    }

    // 이번 달에 데이터가 나오는 꽃가루 종류만 고른다
    const currentMonth = getCurrentKstMonth();
    const inSeasonTypes = POLLEN_TYPES.filter((config) => config.seasonMonths.includes(currentMonth));

    // 시즌이 아니면 API를 부르지 않고 바로 응답 (호출 횟수 절약, 키가 없어도 동작)
    if (inSeasonTypes.length === 0) {
      const offSeason: Pollen = {
        inSeason: false,
        areaName: area.areaName,
        dayLabel: null,
        risks: [],
        maxRiskCode: null,
        message: OFF_SEASON_MESSAGE,
      };
      res.set('Cache-Control', 'public, s-maxage=3600');
      res.json(offSeason);
      return;
    }

    // 시즌인데 키가 없으면 안내
    if (!SERVICE_KEY) {
      res.status(500).json({ error: '서버에 DATA_GO_KR_SERVICE_KEY가 설정되지 않았습니다' });
      return;
    }

    // 가장 최근 발표 시각
    const announcement = getHealthIndexAnnouncement();

    // 어느 날짜 값을 보여줄지: 06시 발표는 오늘, 18시 발표는 내일 (저녁에는 내일 외출 준비가 더 궁금하므로)
    let targetDayLabel: '오늘' | '내일' = '오늘';
    if (announcement.hour === 18) {
      targetDayLabel = '내일';
    }

    // 종류별로 동시에 조회 (서로 기다릴 필요가 없으므로 병렬)
    const results = await Promise.all(
      inSeasonTypes.map((config) => fetchPollenRisk(config, area.areaNos, announcement.time, targetDayLabel)),
    );

    // 결과 정리
    const risks: PollenRisk[] = [];
    let dayLabel: Pollen['dayLabel'] = null;
    let firstErrorMessage: string | null = null;
    for (let index = 0; index < results.length; index = index + 1) {
      const result = results[index];
      const config = inSeasonTypes[index];
      if (result.kind === 'value') {
        risks.push({
          pollenType: config.pollenType,
          label: config.label,
          riskCode: result.riskCode,
          risk: RISK_LABELS[result.riskCode],
        });
        dayLabel = result.dayLabel;
      }
      if (result.kind === 'error' && firstErrorMessage === null) {
        firstErrorMessage = result.message;
      }
    }

    // 하나도 못 받았고 오류가 있었다면 오류로 응답
    if (risks.length === 0 && firstErrorMessage !== null) {
      res.status(502).json({ error: firstErrorMessage });
      return;
    }

    // 가장 높은 위험 코드
    let maxRiskCode: number | null = null;
    for (const risk of risks) {
      if (maxRiskCode === null || risk.riskCode > maxRiskCode) {
        maxRiskCode = risk.riskCode;
      }
    }

    // 값이 하나도 없으면 안내 문구
    let message: string | null = null;
    if (risks.length === 0) {
      message = NOT_ANNOUNCED_MESSAGE;
    }

    const pollen: Pollen = {
      inSeason: true,
      areaName: area.areaName,
      dayLabel: dayLabel,
      risks: risks,
      maxRiskCode: maxRiskCode,
      message: message,
    };
    // 하루 2번 발표라 30분 캐시해도 충분
    res.set('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=1800');
    res.json(pollen);
  } catch (error) {
    if (isTimeoutError(error)) {
      res.status(504).json({ error: '기상청 응답이 늦어요. 잠시 후 다시 시도해 주세요' });
      return;
    }
    // 네트워크 오류, 활용신청 안 됨(403) 등
    let status = 500;
    if (axios.isAxiosError(error) && error.response) {
      status = error.response.status;
    }
    res.status(status).json({ error: '꽃가루 정보를 가져오지 못했습니다' });
  }
});

export default router;
