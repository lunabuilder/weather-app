import { describe, it, expect } from 'vitest';
import { calculateFeelsLike, calculateSummerFeelsLike, calculateWindChill } from './feelsLike.js';

// 안내 자료의 정수 값과 0.5°C 안으로 같은지
const expectAbout = (value: number, expected: number) => expect(Math.abs(value - expected)).toBeLessThanOrEqual(0.5);

describe('겨울철 체감온도 (기온 + 바람)', () => {
  // 기상청 설명 예시: 영하 10℃에서 5km/h면 영하 13℃, 30km/h면 영하 20℃
  it('-10°C, 5km/h → 약 -13°C', () => {
    expectAbout(calculateWindChill(-10, 5 / 3.6), -13);
  });

  it('-10°C, 30km/h → 약 -20°C', () => {
    expectAbout(calculateWindChill(-10, 30 / 3.6), -20);
  });

  // 네이버(기상청) 화면 값: 0.0°C, 북동풍 2.3m/s, 체감 -2.8°C
  it('0°C, 2.3m/s → -2.8°C', () => {
    expect(calculateWindChill(0, 2.3)).toBe(-2.8);
  });

  it('바람이 셀수록 더 춥다', () => {
    expect(calculateWindChill(0, 8)).toBeLessThan(calculateWindChill(0, 3));
  });

  it('10°C보다 따뜻하면 기온 그대로', () => {
    expect(calculateWindChill(10.1, 5)).toBe(10.1);
  });

  it('바람이 1.3m/s 미만이면 기온 그대로', () => {
    expect(calculateWindChill(-3, 1.2)).toBe(-3);
  });
});

describe('여름철 체감온도 (기온 + 습도)', () => {
  it('습도가 높을수록 더 덥다', () => {
    expect(calculateSummerFeelsLike(33, 80)).toBeGreaterThan(calculateSummerFeelsLike(33, 40));
  });

  it('기온이 높을수록 더 덥다', () => {
    expect(calculateSummerFeelsLike(35, 60)).toBeGreaterThan(calculateSummerFeelsLike(30, 60));
  });

  it('소수 첫째 자리까지', () => {
    const value = calculateSummerFeelsLike(31.4, 67);
    expect(Math.round(value * 10) / 10).toBe(value);
  });
});

describe('계절 고르기 (5~9월 여름 공식, 나머지 겨울 공식)', () => {
  it('12월은 바람으로 계산', () => {
    expect(calculateFeelsLike(0, 90, 2.3, 12)).toBe(-2.8);
  });

  it('4월도 겨울 공식 (따뜻하면 기온 그대로)', () => {
    expect(calculateFeelsLike(15, 90, 5, 4)).toBe(15);
  });

  it('5월부터 여름 공식', () => {
    expect(calculateFeelsLike(30, 70, 5, 5)).toBe(calculateSummerFeelsLike(30, 70));
    expect(calculateFeelsLike(30, 70, 5, 9)).toBe(calculateSummerFeelsLike(30, 70));
  });
});
