import { describe, it, expect } from 'vitest';
import { convertLatLonToGrid } from './kmaGrid.js';

describe('위경도 → 기상청 5km 격자', () => {
  it('서울 종로(광화문 부근)는 (60, 127)', () => {
    expect(convertLatLonToGrid(37.5729, 126.9794)).toEqual({ nx: 60, ny: 127 });
  });

  it('같은 격자 안의 가까운 지점은 같은 격자', () => {
    expect(convertLatLonToGrid(37.585, 126.982)).toEqual({ nx: 60, ny: 127 });
  });

  it('대전 시청 부근은 (67, 100)', () => {
    expect(convertLatLonToGrid(36.3504, 127.3845)).toEqual({ nx: 67, ny: 100 });
  });
});
