import { describe, it, expect } from 'vitest';
import { buildRegionLabel } from './regionLabel.js';

const region = (province: string, district: string, town: string) => ({
  region_type: 'H' as const,
  region_1depth_name: province,
  region_2depth_name: district,
  region_3depth_name: town,
});

describe('동네 이름 표시', () => {
  it('특별시·광역시는 짧은 시·도 이름 + 동', () => {
    expect(buildRegionLabel(region('서울특별시', '종로구', '삼청동'))).toBe('서울 삼청동');
    expect(buildRegionLabel(region('부산광역시', '해운대구', '우1동'))).toBe('부산 우1동');
  });

  it('구가 없는 세종은 시 이름 + 동', () => {
    expect(buildRegionLabel(region('세종특별자치시', '', '한솔동'))).toBe('세종 한솔동');
  });

  it('도는 시·군 이름 + 동 (구가 있는 시도 시 이름만)', () => {
    expect(buildRegionLabel(region('경기도', '수원시 영통구', '영통1동'))).toBe('수원 영통1동');
    expect(buildRegionLabel(region('경기도', '양평군', '양평읍'))).toBe('양평 양평읍');
  });

  it('새 이름의 특별자치도도 짧게', () => {
    expect(buildRegionLabel(region('제주특별자치도', '제주시', '이도1동'))).toBe('제주 이도1동');
  });

  it('동 이름이 없으면 큰 지역 이름만', () => {
    expect(buildRegionLabel(region('서울특별시', '종로구', ''))).toBe('서울');
  });
});
