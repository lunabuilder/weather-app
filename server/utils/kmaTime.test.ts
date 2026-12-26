import { describe, it, expect } from 'vitest';
import {
  getUltraShortNowcastBaseDateTime,
  getVillageForecastBaseDateTime,
  getDayStartForecastBaseDateTime,
  getTodayKstDate,
  getHealthIndexAnnouncement,
} from './kmaTime.js';

// 한국 시각으로 Date 만들기 (서버가 어느 시간대에서 돌든 같은 결과)
const kst = (dateTime: string) => new Date(`${dateTime}+09:00`);

describe('초단기실황 발표 시각 (매시 40분부터 그 시각 자료)', () => {
  it('14:39면 아직 13시 자료', () => {
    expect(getUltraShortNowcastBaseDateTime(kst('2026-12-19T14:39:00'))).toEqual({ baseDate: '20261219', baseTime: '1300' });
  });

  it('14:40이면 14시 자료', () => {
    expect(getUltraShortNowcastBaseDateTime(kst('2026-12-19T14:40:00'))).toEqual({ baseDate: '20261219', baseTime: '1400' });
  });

  it('자정 직후(00:10)에는 전날 23시 자료', () => {
    expect(getUltraShortNowcastBaseDateTime(kst('2026-12-20T00:10:00'))).toEqual({ baseDate: '20261219', baseTime: '2300' });
  });

  it('새해 첫날 00:10에는 전년도 12월 31일 23시 자료', () => {
    expect(getUltraShortNowcastBaseDateTime(kst('2027-01-01T00:10:00'))).toEqual({ baseDate: '20261231', baseTime: '2300' });
  });
});

describe('단기예보 발표 시각 (02·05·08·11·14·17·20·23시, 발표 10분 뒤부터)', () => {
  it('17:09면 아직 14시 발표', () => {
    expect(getVillageForecastBaseDateTime(kst('2026-12-19T17:09:00'))).toEqual({ baseDate: '20261219', baseTime: '1400' });
  });

  it('17:10이면 17시 발표', () => {
    expect(getVillageForecastBaseDateTime(kst('2026-12-19T17:10:00'))).toEqual({ baseDate: '20261219', baseTime: '1700' });
  });

  it('02:09면 오늘 발표가 아직 없어서 전날 23시 발표', () => {
    expect(getVillageForecastBaseDateTime(kst('2026-12-20T02:09:00'))).toEqual({ baseDate: '20261219', baseTime: '2300' });
  });

  it('23:30이면 오늘 23시 발표', () => {
    expect(getVillageForecastBaseDateTime(kst('2026-12-19T23:30:00'))).toEqual({ baseDate: '20261219', baseTime: '2300' });
  });
});

describe('오늘 최저/최고가 담긴 그날 첫 발표', () => {
  it('02:10 이후면 언제든 오늘 02시 발표 (저녁에도)', () => {
    expect(getDayStartForecastBaseDateTime(kst('2026-12-19T18:05:00'))).toEqual({ baseDate: '20261219', baseTime: '0200' });
  });

  it('02:09면 전날 23시 발표', () => {
    expect(getDayStartForecastBaseDateTime(kst('2026-12-20T02:09:00'))).toEqual({ baseDate: '20261219', baseTime: '2300' });
  });

  it('02:10이면 오늘 02시 발표', () => {
    expect(getDayStartForecastBaseDateTime(kst('2026-12-20T02:10:00'))).toEqual({ baseDate: '20261220', baseTime: '0200' });
  });
});

describe('오늘 한국 날짜', () => {
  it('UTC로는 전날이어도 한국 날짜를 돌려준다 (KST 00:30 = UTC 전날 15:30)', () => {
    expect(getTodayKstDate(new Date('2026-12-19T15:30:00Z'))).toBe('20261220');
  });
});

describe('꽃가루(보건기상지수) 발표 (06·18시, 30분 뒤부터)', () => {
  it('06:29면 전날 18시 발표', () => {
    expect(getHealthIndexAnnouncement(kst('2026-04-20T06:29:00'))).toEqual({ time: '2026041918', hour: 18 });
  });

  it('06:30이면 오늘 06시 발표', () => {
    expect(getHealthIndexAnnouncement(kst('2026-04-20T06:30:00'))).toEqual({ time: '2026042006', hour: 6 });
  });

  it('18:30이면 오늘 18시 발표', () => {
    expect(getHealthIndexAnnouncement(kst('2026-04-20T18:30:00'))).toEqual({ time: '2026042018', hour: 18 });
  });
});
