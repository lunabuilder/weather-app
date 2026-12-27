import express from 'express';
import type { Request, Response } from 'express';
import axios from 'axios';
import { httpClient, isTimeoutError } from '../utils/httpClient.js';
import {
  getUltraShortNowcastBaseDateTime,
  getVillageForecastBaseDateTime,
  getDayStartForecastBaseDateTime,
  getTodayKstDate,
  getCurrentKstMonth,
} from '../utils/kmaTime.js';
import type { KmaBaseDateTime } from '../utils/kmaTime.js';
import { convertLatLonToGrid } from '../utils/kmaGrid.js';
import { calculateFeelsLike } from '../utils/feelsLike.js';
import type { KmaGrid } from '../utils/kmaGrid.js';
import type { CurrentWeather, DailyForecast, Forecast, HourlyForecast } from '../types/weather.js';

const router = express.Router();

// 기상청 API 허브 - 단기예보 조회서비스(2.0) 인증키
const SERVICE_KEY = process.env.WEATHER_HUB_SERVICE_KEY;
const BASE_URL = 'https://apihub.kma.go.kr/api/typ02/openApi/VilageFcstInfoService_2.0';

// 위치가 안 들어왔을 때 쓰는 기본 격자좌표 (서울 종로)
const DEFAULT_GRID: KmaGrid = { nx: 60, ny: 127 };

// 강수형태(PTY) 코드 → 한글 설명 (초단기실황 기준)
const PRECIPITATION_TYPE_LABELS: Record<number, string> = {
  0: '없음',
  1: '비',
  2: '비/눈',
  3: '눈',
  5: '빗방울',
  6: '빗방울눈날림',
  7: '눈날림',
};

// 하늘상태(SKY) 코드 → 한글 설명 (단기예보)
const SKY_LABELS: Record<number, string> = {
  1: '맑음',
  3: '구름많음',
  4: '흐림',
};

// 단기예보의 강수형태(PTY) 코드 → 한글 설명 (초단기실황과 코드가 조금 다르다: 4 = 소나기)
const FORECAST_PRECIPITATION_TYPE_LABELS: Record<number, string> = {
  0: '없음',
  1: '비',
  2: '비/눈',
  3: '눈',
  4: '소나기',
};

// 하루를 밀리초로
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// ─────────────────────────────────────────────
// 기상청 원본 응답 타입 (기상청이 보내주는 모양 그대로)
// ─────────────────────────────────────────────

// 초단기실황 item 하나 (예: { category: 'T1H', obsrValue: '12.3' })
interface KmaNowcastItem {
  category: string;
  obsrValue: string;
}

// 단기예보 item 하나 (예: { fcstDate: '20261121', fcstTime: '1800', category: 'TMP', fcstValue: '3' })
interface KmaForecastItem {
  category: string;
  fcstDate: string;
  fcstTime: string;
  fcstValue: string;
}

// 기상청 공통 응답 껍데기. <TItem>에 item 종류가 들어간다
interface KmaResponse<TItem> {
  response?: {
    header?: { resultCode: string; resultMsg: string };
    body?: { items?: { item?: TItem[] } };
  };
}

// 단기예보를 "시각별"로 묶은 것: 날짜/시각 + 카테고리별 값 (TMP, SKY, PTY, POP, ...)
interface RawForecastAtTime {
  date: string;
  time: string;
  [category: string]: string; // 카테고리 이름은 기상청이 정하므로 열어 둔다
}

// 쿼리 파라미터 모양 (?lat=..&lon=..)
interface LocationQuery {
  lat?: string;
  lon?: string;
}

// ─────────────────────────────────────────────
// 공용 함수
// ─────────────────────────────────────────────

// 쿼리의 lat, lon으로 격자좌표를 정한다. 없거나 잘못된 값이면 기본값 사용
function resolveGrid(query: LocationQuery): KmaGrid {
  // 둘 중 하나라도 없으면 기본 좌표
  if (query.lat === undefined || query.lon === undefined) {
    return DEFAULT_GRID;
  }

  // 문자열로 들어온 위경도를 숫자로 바꾼다
  const latitude = Number(query.lat);
  const longitude = Number(query.lon);

  // 둘 다 정상적인 숫자일 때만 변환한다
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    return convertLatLonToGrid(latitude, longitude);
  }

  return DEFAULT_GRID;
}

// 기상청 응답에서 header를 확인하고 item 배열을 꺼낸다. 실패면 에러 메시지를 돌려준다.
// 반환 타입이 "성공이면 items, 실패면 errorMessage" 둘 중 하나라는 걸 타입으로 표현한다
function extractItems<TItem>(responseData: KmaResponse<TItem>): { items: TItem[] } | { errorMessage: string } {
  const header = responseData.response?.header;

  // 공공 API는 HTTP 200이어도 실패일 수 있다 → resultCode가 '00'이어야 정상
  if (!header || header.resultCode !== '00') {
    let message = '기상청 응답 형식이 올바르지 않습니다';
    if (header) {
      message = header.resultMsg;
    }
    return { errorMessage: `기상청 API 오류: ${message}` };
  }

  // 정상인데 item이 비어 있는 경우도 대비
  const items = responseData.response?.body?.items?.item;
  if (!items) {
    return { errorMessage: '기상청 API 오류: 데이터가 비어 있습니다' };
  }

  return { items: items };
}

// axios 에러에서 상태코드와 메시지를 꺼내 응답한다 (네트워크 오류 등)
function sendRequestError(res: Response, error: unknown, fallbackMessage: string): void {
  if (isTimeoutError(error)) {
    res.status(504).json({ error: '기상청 응답이 늦어요. 잠시 후 다시 시도해 주세요' });
    return;
  }

  let status = 500;
  let message = fallbackMessage;

  if (axios.isAxiosError(error)) {
    if (error.response) {
      status = error.response.status;
    }
    // 기상청 API허브는 인증 문제 등을 { result: { message } } 형태로 알려준다
    const hubMessage = (error.response?.data as { result?: { message?: string } } | undefined)?.result?.message;
    if (hubMessage) {
      message = hubMessage;
    }
  }

  res.status(status).json({ error: message });
}

// ─────────────────────────────────────────────
// 초단기실황 (현재 날씨)
// 사용 예: GET /api/weather-kma/current?lat=37.585&lon=126.982
// ─────────────────────────────────────────────

// 초단기실황 item 배열을 { 카테고리: 값 } 객체로 바꾼다
// 예: [{ category: 'T1H', obsrValue: '12.3' }, ...] → { T1H: '12.3', ... }
function convertItemsToMap(items: KmaNowcastItem[]): Record<string, string> {
  const valuesByCategory: Record<string, string> = {};
  for (const item of items) {
    valuesByCategory[item.category] = item.obsrValue;
  }
  return valuesByCategory;
}

router.get('/current', async (req: Request<object, unknown, unknown, LocationQuery>, res: Response) => {
  try {
    // 위치 → 격자좌표
    const { nx, ny } = resolveGrid(req.query);

    // 지금 시각 기준으로 조회 가능한 가장 최근 발표 시각
    const { baseDate, baseTime } = getUltraShortNowcastBaseDateTime();

    // 기상청 API 호출
    const response = await httpClient.get<KmaResponse<KmaNowcastItem>>(`${BASE_URL}/getUltraSrtNcst`, {
      params: {
        authKey: SERVICE_KEY,
        pageNo: 1,
        numOfRows: 1000,
        dataType: 'JSON',
        base_date: baseDate,
        base_time: baseTime,
        nx: nx,
        ny: ny,
      },
    });

    // 응답 확인
    const extracted = extractItems(response.data);
    if ('errorMessage' in extracted) {
      res.status(502).json({ error: extracted.errorMessage });
      return;
    }
    const values = convertItemsToMap(extracted.items);

    // 강수형태 코드 (숫자)
    const precipitationTypeCode = Number(values.PTY);

    const temperature = Number(values.T1H);
    const humidity = Number(values.REH);
    const windSpeed = Number(values.WSD);

    // 화면에 필요한 값만 정리해서 보낸다
    const currentWeather: CurrentWeather = {
      baseDate: baseDate,
      baseTime: baseTime,
      nx: nx,
      ny: ny,
      temperature: temperature, // 기온 (℃)
      humidity: humidity, // 습도 (%)
      windSpeed: windSpeed, // 풍속 (m/s)
      feelsLikeTemperature: calculateFeelsLike(temperature, humidity, windSpeed, getCurrentKstMonth()), // 체감온도 (℃)
      rainfall1h: Number(values.RN1), // 1시간 강수량 (mm)
      precipitationTypeCode: precipitationTypeCode, // 강수형태 코드
      precipitationType: PRECIPITATION_TYPE_LABELS[precipitationTypeCode] || '알 수 없음', // 강수형태 설명
    };
    // 초단기실황은 1시간마다 바뀌므로 5분 동안은 CDN(Vercel)이 캐시해도 된다 → API 호출 횟수 절약
    res.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=300');
    res.json(currentWeather);
  } catch (error) {
    sendRequestError(res, error, 'Failed to fetch weather data');
  }
});

// ─────────────────────────────────────────────
// 단기예보 (오늘/내일/모레 요약 + 앞으로 24시간)
// 사용 예: GET /api/weather-kma/forecast?lat=37.585&lon=126.982
// ─────────────────────────────────────────────

// 단기예보 item 배열을 "시각별" 묶음으로 바꾼다
// 예: [{fcstDate:'20261121', fcstTime:'1800', category:'TMP', fcstValue:'3'}, ...]
//   → { '202611211800': { date:'20261121', time:'1800', TMP:'3', SKY:'1', ... } }
function groupForecastByDateTime(items: KmaForecastItem[]): Record<string, RawForecastAtTime> {
  const forecastsByDateTime: Record<string, RawForecastAtTime> = {};
  for (const item of items) {
    const key = `${item.fcstDate}${item.fcstTime}`;
    if (!forecastsByDateTime[key]) {
      forecastsByDateTime[key] = { date: item.fcstDate, time: item.fcstTime };
    }
    forecastsByDateTime[key][item.category] = item.fcstValue;
  }
  return forecastsByDateTime;
}

// 시각별 묶음 하나를 화면용 모양으로 바꾼다
function toHourlyForecast(rawForecast: RawForecastAtTime): HourlyForecast {
  const skyCode = Number(rawForecast.SKY);
  const precipitationTypeCode = Number(rawForecast.PTY);
  return {
    date: rawForecast.date, // 'YYYYMMDD'
    time: rawForecast.time, // 'HHMM'
    temperature: Number(rawForecast.TMP), // 기온 (℃)
    skyCode: skyCode, // 하늘상태 코드
    sky: SKY_LABELS[skyCode] || '알 수 없음', // 하늘상태 설명
    precipitationTypeCode: precipitationTypeCode, // 강수형태 코드
    precipitationType: FORECAST_PRECIPITATION_TYPE_LABELS[precipitationTypeCode] || '알 수 없음', // 강수형태 설명
    precipitationProbability: Number(rawForecast.POP), // 강수확률 (%)
    humidity: Number(rawForecast.REH), // 습도 (%)
    windSpeed: Number(rawForecast.WSD), // 풍속 (m/s)
  };
}

// 공식 최저/최고기온 (없으면 null)
interface OfficialMinMax {
  min: number | null;
  max: number | null;
}

// 시각별 예보 묶음에서 특정 날짜의 공식 최저/최고기온(TMN/TMX)을 찾는다
function findOfficialMinMax(rawForecasts: RawForecastAtTime[], date: string): OfficialMinMax {
  const result: OfficialMinMax = { min: null, max: null };
  for (const rawForecast of rawForecasts) {
    if (rawForecast.date !== date) {
      continue;
    }
    if (rawForecast.TMN !== undefined) {
      result.min = Number(rawForecast.TMN);
    }
    if (rawForecast.TMX !== undefined) {
      result.max = Number(rawForecast.TMX);
    }
  }
  return result;
}

// 하루치 시각별 예보로 그날 요약(최저/최고기온, 최대 강수확률, 대표 날씨)을 만든다
// dayStartMinMax: 그날 첫 발표에서 가져온 공식 최저/최고 (오늘 저녁처럼 최신 발표에 빠졌을 때 사용)
function summarizeDay(
  date: string,
  dayLabel: DailyForecast['dayLabel'],
  rawForecastsOfDay: RawForecastAtTime[],
  dayStartMinMax: OfficialMinMax | null = null,
): DailyForecast {
  // 공식 최저/최고기온(TMN/TMX): 최신 발표 → 그날 첫 발표 순서로 찾는다
  const latestMinMax = findOfficialMinMax(rawForecastsOfDay, date);
  const officialMin = latestMinMax.min ?? dayStartMinMax?.min ?? null;
  const officialMax = latestMinMax.max ?? dayStartMinMax?.max ?? null;

  // 시각별 기온 목록 (TMP가 있는 시각만)
  const hourlyTemperatures = rawForecastsOfDay
    .filter((rawForecast) => rawForecast.TMP !== undefined)
    .map((rawForecast) => Number(rawForecast.TMP));

  // 그날 첫 발표까지 못 가져왔을 때만 남은 시각별 기온으로 대신한다
  let minTemperature = officialMin;
  let maxTemperature = officialMax;
  if (minTemperature === null) {
    minTemperature = Math.min(...hourlyTemperatures);
  }
  if (maxTemperature === null) {
    maxTemperature = Math.max(...hourlyTemperatures);
  }

  // 그날 가장 높은 강수확률
  let maxPrecipitationProbability = 0;
  for (const rawForecast of rawForecastsOfDay) {
    const probability = Number(rawForecast.POP);
    if (probability > maxPrecipitationProbability) {
      maxPrecipitationProbability = probability;
    }
  }

  // 대표 날씨: 낮 12시 예보를 우선, 없으면 그날 첫 예보 (오늘 오후에 조회하면 12시가 이미 지났을 수 있음)
  let representative = rawForecastsOfDay.find((rawForecast) => rawForecast.time === '1200' && rawForecast.SKY !== undefined);
  if (!representative) {
    representative = rawForecastsOfDay.find((rawForecast) => rawForecast.SKY !== undefined);
  }
  // 호출하는 쪽에서 기온(TMP)이 있는 날만 넘기므로 사실상 항상 있지만, 타입상 없을 수도 있어 첫 번째로 대체
  if (!representative) {
    representative = rawForecastsOfDay[0];
  }
  const representativeHourly = toHourlyForecast(representative);

  return {
    date: date,
    dayLabel: dayLabel,
    minTemperature: minTemperature,
    maxTemperature: maxTemperature,
    maxPrecipitationProbability: maxPrecipitationProbability,
    skyCode: representativeHourly.skyCode,
    sky: representativeHourly.sky,
    precipitationTypeCode: representativeHourly.precipitationTypeCode,
    precipitationType: representativeHourly.precipitationType,
  };
}

// 단기예보 한 발표를 받아 시각 순서대로 정렬한 묶음으로 돌려준다. 실패면 errorMessage
async function fetchVillageForecast(
  base: KmaBaseDateTime,
  grid: KmaGrid,
): Promise<{ rawForecasts: RawForecastAtTime[] } | { errorMessage: string }> {
  // 한 번 발표에 수백~천여 개 항목이 와서 넉넉하게 요청
  const response = await httpClient.get<KmaResponse<KmaForecastItem>>(`${BASE_URL}/getVilageFcst`, {
    params: {
      authKey: SERVICE_KEY,
      pageNo: 1,
      numOfRows: 2000,
      dataType: 'JSON',
      base_date: base.baseDate,
      base_time: base.baseTime,
      nx: grid.nx,
      ny: grid.ny,
    },
  });

  const extracted = extractItems(response.data);
  if ('errorMessage' in extracted) {
    return extracted;
  }

  const forecastsByDateTime = groupForecastByDateTime(extracted.items);
  const sortedKeys = Object.keys(forecastsByDateTime).sort();
  return { rawForecasts: sortedKeys.map((key) => forecastsByDateTime[key]) };
}

// 오늘 첫 발표(02시)를 따로 받아야 하는지. 최신 발표가 02시·05시(또는 02:10 전의 전날 23시)면 TMN/TMX가 이미 있다
function needsDayStartForecast(latest: KmaBaseDateTime, dayStart: KmaBaseDateTime, today: string): boolean {
  if (latest.baseDate === dayStart.baseDate && latest.baseTime === dayStart.baseTime) {
    return false;
  }
  if (latest.baseDate === today && latest.baseTime === '0500') {
    return false;
  }
  return true;
}

router.get('/forecast', async (req: Request<object, unknown, unknown, LocationQuery>, res: Response) => {
  try {
    // 위치 → 격자좌표
    const { nx, ny } = resolveGrid(req.query);

    // 지금 시각 기준으로 조회 가능한 가장 최근 발표 시각
    const now = new Date();
    const latestBase = getVillageForecastBaseDateTime(now);
    const { baseDate, baseTime } = latestBase;

    // 오늘 최저/최고가 담긴 그날 첫 발표 (필요할 때만, 최신 발표와 동시에 요청)
    const today = getTodayKstDate(now);
    const dayStartBase = getDayStartForecastBaseDateTime(now);
    const dayStartRequest = needsDayStartForecast(latestBase, dayStartBase, today)
      ? fetchVillageForecast(dayStartBase, { nx, ny }).catch(() => null) // 실패해도 전체 응답은 살린다
      : Promise.resolve(null);

    const [latestResult, dayStartResult] = await Promise.all([fetchVillageForecast(latestBase, { nx, ny }), dayStartRequest]);
    if ('errorMessage' in latestResult) {
      res.status(502).json({ error: latestResult.errorMessage });
      return;
    }
    const sortedRawForecasts = latestResult.rawForecasts;

    let todayDayStartMinMax: OfficialMinMax | null = null;
    if (dayStartResult && 'rawForecasts' in dayStartResult) {
      todayDayStartMinMax = findOfficialMinMax(dayStartResult.rawForecasts, today);
    }

    // 오늘, 내일, 모레 날짜 (한국 시간 기준)
    const targetDays: { date: string; dayLabel: DailyForecast['dayLabel'] }[] = [
      { date: today, dayLabel: '오늘' },
      { date: getTodayKstDate(new Date(now.getTime() + ONE_DAY_MS)), dayLabel: '내일' },
      { date: getTodayKstDate(new Date(now.getTime() + 2 * ONE_DAY_MS)), dayLabel: '모레' },
    ];

    // 날짜별 요약
    const daily: DailyForecast[] = [];
    for (const targetDay of targetDays) {
      // 그 날짜의 시각별 예보 중 기온(TMP)이 있는 것만
      const rawForecastsOfDay = sortedRawForecasts.filter(
        (rawForecast) => rawForecast.date === targetDay.date && rawForecast.TMP !== undefined,
      );
      if (rawForecastsOfDay.length === 0) {
        continue; // 그 날짜 예보가 없으면 건너뛴다
      }
      // TMN/TMX는 기온(TMP)과 같은 시각 묶음에 들어 있으므로 위 필터로 빠지지 않는다
      const dayStartMinMax = targetDay.date === today ? todayDayStartMinMax : null;
      daily.push(summarizeDay(targetDay.date, targetDay.dayLabel, rawForecastsOfDay, dayStartMinMax));
    }

    // 앞으로 24시간 시각별 예보 (기온이 있는 시각만)
    const hourly = sortedRawForecasts
      .filter((rawForecast) => rawForecast.TMP !== undefined)
      .slice(0, 24)
      .map(toHourlyForecast);

    const forecast: Forecast = {
      baseDate: baseDate,
      baseTime: baseTime,
      nx: nx,
      ny: ny,
      daily: daily,
      hourly: hourly,
    };
    // 단기예보는 3시간마다 발표되므로 10분 캐시
    res.set('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=600');
    res.json(forecast);
  } catch (error) {
    sendRequestError(res, error, 'Failed to fetch forecast data');
  }
});

export default router;
