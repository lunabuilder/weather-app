import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { httpClient } from '../utils/httpClient.js';
import type { Forecast } from '../types/weather.js';

// 성공이면 예보, 실패면 error
type ForecastResponse = Partial<Forecast> & { error?: string };

// ─────────────────────────────────────────────
// /api/weather-kma/forecast 회귀 테스트
// 기상청을 실제로 부르지 않고, 발표 시각(base_time)에 맞는 가짜 응답을 돌려준다
// ─────────────────────────────────────────────

const TODAY = '20261219';

// 가짜 기상청 하루: 06시 최저 -5°C(TMN), 15시 최고 1°C(TMX), 저녁은 -2~-3°C
function temperatureAt(hour: number): number {
  if (hour === 6) return -5;
  if (hour === 15) return 1;
  if (hour >= 20) return -3;
  if (hour >= 18) return -2;
  return -3;
}

// 기상청 단기예보는 발표 시각 이후 시간만 담는다 → 저녁 발표에는 오늘 TMN/TMX가 없다
function buildForecastItems(baseTime: string) {
  const firstHour = Number(baseTime.slice(0, 2)) + 1;
  const items: { category: string; fcstDate: string; fcstTime: string; fcstValue: string }[] = [];
  for (let hour = firstHour; hour <= 23; hour++) {
    const fcstTime = `${String(hour).padStart(2, '0')}00`;
    const add = (category: string, value: number | string) =>
      items.push({ category, fcstDate: TODAY, fcstTime, fcstValue: String(value) });
    add('TMP', temperatureAt(hour));
    add('SKY', 4);
    add('PTY', 0);
    add('POP', 30);
    add('REH', 40);
    add('WSD', 2);
    if (hour === 6) add('TMN', '-5.0');
    if (hour === 15) add('TMX', '1.0');
  }
  return { response: { header: { resultCode: '00', resultMsg: 'NORMAL_SERVICE' }, body: { items: { item: items } } } };
}

let server: Server;
let baseUrl: string;
let requestedBaseTimes: string[];
let failingBaseTimes: Set<string>; // 연결 자체가 실패하는 발표
let errorBaseTimes: Set<string> = new Set(); // 기상청이 에러 코드로 응답하는 발표

beforeAll(async () => {
  // 라우트가 import될 때 키를 읽으므로 import 전에 넣는다
  process.env.WEATHER_HUB_SERVICE_KEY = 'test-key';
  const { default: app } = await import('../app.js');
  server = app.listen(0);
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  errorBaseTimes = new Set();
});

// 지금을 한국 시각 dateTime으로 고정하고, 가짜 기상청을 연결한 뒤 /forecast를 부른다
async function requestForecastAt(kstDateTime: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${kstDateTime}+09:00`));

  requestedBaseTimes = [];
  vi.spyOn(httpClient, 'get').mockImplementation(async (_url, config) => {
    const params = config?.params as { base_date: string; base_time: string };
    const key = `${params.base_date} ${params.base_time}`;
    requestedBaseTimes.push(key);
    if (failingBaseTimes.has(key)) {
      throw new Error('기상청 연결 실패 (테스트)');
    }
    if (errorBaseTimes.has(key)) {
      // 공공 API는 HTTP 200이어도 resultCode로 실패를 알린다
      return { data: { response: { header: { resultCode: '03', resultMsg: 'NO_DATA' } } } };
    }
    return { data: buildForecastItems(params.base_time) };
  });

  const response = await fetch(`${baseUrl}/api/weather-kma/forecast?lat=37.585&lon=126.982`);
  return { status: response.status, body: (await response.json()) as ForecastResponse };
}

describe('오늘 최저/최고기온 (저녁에 틀리게 나오던 버그)', () => {
  it('18:05에는 17시 발표와 오늘 02시 발표를 같이 받아 공식 최저/최고(-5/1)를 쓴다', async () => {
    failingBaseTimes = new Set();
    const { status, body } = await requestForecastAt('2026-12-19T18:05:00');

    expect(status).toBe(200);
    expect(requestedBaseTimes.sort()).toEqual(['20261219 0200', '20261219 1700']);
    const today = body.daily?.find((day) => day.dayLabel === '오늘');
    expect(today?.minTemperature).toBe(-5);
    expect(today?.maxTemperature).toBe(1);
  });

  it('02시 발표 요청이 실패해도 에러 없이, 남은 시간 기온(-3/-2)으로 대신한다', async () => {
    failingBaseTimes = new Set(['20261219 0200']);
    const { status, body } = await requestForecastAt('2026-12-19T18:05:00');

    expect(status).toBe(200);
    const today = body.daily?.find((day) => day.dayLabel === '오늘');
    expect(today?.minTemperature).toBe(-3);
    expect(today?.maxTemperature).toBe(-2);
  });

  it('최신 발표를 기상청이 에러 코드로 주면 502와 기상청 메시지', async () => {
    failingBaseTimes = new Set();
    errorBaseTimes = new Set(['20261219 1700']);
    const { status, body } = await requestForecastAt('2026-12-19T18:05:00');

    expect(status).toBe(502);
    expect(body.error).toBe('기상청 API 오류: NO_DATA');
  });

  it('최신 발표 연결 자체가 실패하면 500 (서버는 죽지 않는다)', async () => {
    failingBaseTimes = new Set(['20261219 1700']);
    const { status, body } = await requestForecastAt('2026-12-19T18:05:00');

    expect(status).toBe(500);
    expect(typeof body.error).toBe('string');
  });
});

describe('추가 요청이 필요 없는 시간대', () => {
  it('00:30에는 전날 23시 발표 하나만 (그 발표에 오늘 최저/최고가 있다)', async () => {
    failingBaseTimes = new Set();
    await requestForecastAt('2026-12-19T00:30:00');
    expect(requestedBaseTimes).toEqual(['20261218 2300']);
  });

  it('05:30에는 오늘 05시 발표 하나만', async () => {
    failingBaseTimes = new Set();
    await requestForecastAt('2026-12-19T05:30:00');
    expect(requestedBaseTimes).toEqual(['20261219 0500']);
  });

  it('23:30에는 오늘 23시 발표에 더해 02시 발표도 받는다', async () => {
    failingBaseTimes = new Set();
    await requestForecastAt('2026-12-19T23:30:00');
    expect(requestedBaseTimes.sort()).toEqual(['20261219 0200', '20261219 2300']);
  });
});
