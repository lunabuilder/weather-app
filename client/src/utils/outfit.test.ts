import { describe, it, expect } from 'vitest';
import { isSameClothes, recommendOutfit, recommendTomorrowOutfit, shouldShowTomorrowPreview } from './outfit';
import type { OutfitInput } from './outfit';

// 안내가 하나도 안 붙는 기본 입력 (맑음, 일교차 작음, 공기 좋음, 꽃가루 비시즌)
const base: OutfitInput = {
  currentTemperature: 20,
  feelsLikeTemperature: null,
  currentPrecipitationTypeCode: 0,
  minTemperature: 15,
  maxTemperature: 22,
  maxPrecipitationProbability: 0,
  dustGradeCode: 1,
  maxPollenRiskCode: null,
};
const tipsOf = (input: Partial<OutfitInput>) => recommendOutfit({ ...base, ...input }).tips;
const clothesOf = (currentTemperature: number) => recommendOutfit({ ...base, currentTemperature }).clothes;

describe('기온 구간별 옷 (경계값은 위쪽 구간)', () => {
  it.each([
    [28, '민소매'],
    [27.9, '반팔'],
    [23, '반팔'],
    [17, '얇은 가디건'],
    [12, '자켓'],
    [5, '코트'],
    [4.9, '패딩'],
    [-10, '패딩'],
  ])('%f°C → %s부터', (temperature, firstItem) => {
    expect(clothesOf(temperature)[0]).toBe(firstItem);
  });
});

describe('체감온도 기준 옷', () => {
  it('기온 6°C라도 바람 때문에 체감 3°C면 패딩', () => {
    expect(recommendOutfit({ ...base, currentTemperature: 6, feelsLikeTemperature: 3 }).clothes[0]).toBe('패딩');
  });

  it('체감온도가 없으면 현재 기온으로 (6°C → 코트)', () => {
    expect(recommendOutfit({ ...base, currentTemperature: 6, feelsLikeTemperature: null }).clothes[0]).toBe('코트');
  });
});

describe('우산 안내 (앞으로 12시간 강수확률 기준)', () => {
  it('지금 비가 오면 확률과 상관없이 우산', () => {
    expect(tipsOf({ currentPrecipitationTypeCode: 1, maxPrecipitationProbability: 20 })).toContain(
      '☔ 지금 비가 와요, 우산 챙기세요 (12시간 내 최대 20%)',
    );
  });

  it('지금 눈만 오면 눈 안내', () => {
    expect(tipsOf({ currentPrecipitationTypeCode: 3, maxPrecipitationProbability: 70 })).toContain('☃️ 지금 눈이 와요 (12시간 내 최대 70%)');
  });

  it('60% 이상이면 우산', () => {
    expect(tipsOf({ maxPrecipitationProbability: 60 })).toContain('☂️ 비 올 확률 60%, 우산 챙기세요');
  });

  it('30~59%면 작은 우산', () => {
    expect(tipsOf({ maxPrecipitationProbability: 30 })).toContain('🌂 비 올 확률 30%, 작은 우산 있으면 좋아요');
    expect(tipsOf({ maxPrecipitationProbability: 59 })).toContain('🌂 비 올 확률 59%, 작은 우산 있으면 좋아요');
  });

  it('30% 미만이거나 예보가 없으면 우산 안내 없음', () => {
    expect(tipsOf({ maxPrecipitationProbability: 29 })).toEqual([]);
    expect(tipsOf({ maxPrecipitationProbability: null })).toEqual([]);
  });
});

describe('일교차 안내 (10°C 이상)', () => {
  it('정확히 10°C면 안내', () => {
    expect(tipsOf({ minTemperature: -5, maxTemperature: 5 })).toContain('🧥 일교차 10°C, 겉옷 챙기세요');
  });

  it('10°C 미만이면 없음', () => {
    expect(tipsOf({ minTemperature: -5, maxTemperature: 4 })).toEqual([]);
  });

  it('최저/최고를 모르면 없음', () => {
    expect(tipsOf({ minTemperature: null })).toEqual([]);
  });
});

describe('미세먼지·꽃가루 안내', () => {
  it('미세먼지 나쁨(3) 이상이면 마스크', () => {
    expect(tipsOf({ dustGradeCode: 3 })).toContain('😷 미세먼지 나쁨, 마스크 챙기세요');
    expect(tipsOf({ dustGradeCode: 2 })).toEqual([]);
  });

  it('미세먼지를 못 받으면 안내 없음', () => {
    expect(tipsOf({ dustGradeCode: null })).toEqual([]);
  });

  it('꽃가루 높음(2) 이상이면 안경·마스크', () => {
    expect(tipsOf({ maxPollenRiskCode: 2 })).toContain('🌼 꽃가루 많음, 안경이나 마스크 챙기세요');
    expect(tipsOf({ maxPollenRiskCode: 1 })).toEqual([]);
  });
});

describe('안내 순서', () => {
  it('우산 → 일교차 → 미세먼지 → 꽃가루', () => {
    const tips = tipsOf({ maxPrecipitationProbability: 80, minTemperature: 0, maxTemperature: 12, dustGradeCode: 4, maxPollenRiskCode: 3 });
    expect(tips.map((tip) => tip.slice(0, 2))).toEqual(['☂️', '🧥', '😷', '🌼']);
  });
});

describe('내일 옷차림 미리보기', () => {
  it('저녁 6시부터 자정 전까지만 보여준다', () => {
    expect(shouldShowTomorrowPreview(new Date(2026, 11, 24, 17, 59))).toBe(false);
    expect(shouldShowTomorrowPreview(new Date(2026, 11, 24, 18, 0))).toBe(true);
    expect(shouldShowTomorrowPreview(new Date(2026, 11, 24, 23, 59))).toBe(true);
    expect(shouldShowTomorrowPreview(new Date(2026, 11, 25, 0, 0))).toBe(false);
  });

  it('아침 최저기온으로 옷을 고른다 (최고 12°C여도 최저 4°C면 패딩)', () => {
    const tomorrow = recommendTomorrowOutfit({ minTemperature: 4, maxTemperature: 12, maxPrecipitationProbability: 0 });
    expect(tomorrow?.clothes[0]).toBe('패딩');
  });

  it('최저기온이 없으면 최고기온으로', () => {
    const tomorrow = recommendTomorrowOutfit({ minTemperature: null, maxTemperature: 24, maxPrecipitationProbability: 0 });
    expect(tomorrow?.clothes[0]).toBe('반팔');
  });

  it('기온을 하나도 모르면 미리보기 없음', () => {
    expect(recommendTomorrowOutfit({ minTemperature: null, maxTemperature: null, maxPrecipitationProbability: 60 })).toBeNull();
  });

  it('내일 강수확률·일교차로 안내 (지금 비 안내는 없음)', () => {
    const tomorrow = recommendTomorrowOutfit({ minTemperature: -6, maxTemperature: 4, maxPrecipitationProbability: 60 });
    expect(tomorrow?.tips).toEqual(['☂️ 비 올 확률 60%, 우산 챙기세요', '🧥 일교차 10°C, 겉옷 챙기세요']);
  });

  it('옷 목록이 같은지 비교', () => {
    const cold = recommendOutfit({ ...base, currentTemperature: -2 });
    const coldTomorrow = recommendTomorrowOutfit({ minTemperature: -6, maxTemperature: 4, maxPrecipitationProbability: 0 });
    const warmTomorrow = recommendTomorrowOutfit({ minTemperature: 15, maxTemperature: 22, maxPrecipitationProbability: 0 });
    expect(coldTomorrow && isSameClothes(cold, coldTomorrow)).toBe(true);
    expect(warmTomorrow && isSameClothes(cold, warmTomorrow)).toBe(false);
  });
});
