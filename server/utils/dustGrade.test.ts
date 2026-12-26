import { describe, it, expect } from 'vitest';
import {
  PM10_GRADE_LIMITS,
  PM25_GRADE_LIMITS,
  buildMeasurement,
  calculateGradeCode,
  parseNumberOrNull,
  pickWorseGradeCode,
} from './dustGrade.js';

describe('초미세먼지(PM2.5) 등급 경계: 15 / 25 / 50', () => {
  it.each([
    [0, 1],
    [15, 1],
    [16, 2],
    [25, 2],
    [26, 3],
    [50, 3],
    [51, 4],
  ])('%i㎍/㎥ → %i등급', (value, expected) => {
    expect(calculateGradeCode(value, PM25_GRADE_LIMITS)).toBe(expected);
  });
});

describe('미세먼지(PM10) 등급 경계: 30 / 50 / 100 (PM2.5의 2배)', () => {
  it.each([
    [30, 1],
    [31, 2],
    [50, 2],
    [51, 3],
    [100, 3],
    [101, 4],
  ])('%i㎍/㎥ → %i등급', (value, expected) => {
    expect(calculateGradeCode(value, PM10_GRADE_LIMITS)).toBe(expected);
  });
});

describe('에어코리아 원본 값 읽기', () => {
  it.each([
    ['35', 35],
    [' 12 ', 12],
    ['-', null], // 점검 중
    ['', null],
    [null, null],
    ['abc', null],
  ])('%j → %j', (raw, expected) => {
    expect(parseNumberOrNull(raw)).toBe(expected);
  });
});

describe('측정값 하나 만들기', () => {
  it('값이 있으면 WHO 기준 등급과 설명', () => {
    expect(buildMeasurement('17', PM25_GRADE_LIMITS)).toEqual({ value: 17, gradeCode: 2, grade: '보통' });
  });

  it('점검 중이면 등급도 모름', () => {
    expect(buildMeasurement('-', PM25_GRADE_LIMITS)).toEqual({ value: null, gradeCode: null, grade: '정보 없음' });
  });
});

describe('두 등급 중 나쁜 쪽', () => {
  it('더 큰 숫자가 더 나쁨', () => {
    expect(pickWorseGradeCode(1, 3)).toBe(3);
  });

  it('한쪽만 있으면 그쪽', () => {
    expect(pickWorseGradeCode(null, 2)).toBe(2);
    expect(pickWorseGradeCode(4, null)).toBe(4);
  });

  it('둘 다 없으면 null', () => {
    expect(pickWorseGradeCode(null, null)).toBeNull();
  });
});
