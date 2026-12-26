import { describe, it, expect } from 'vitest';
import { formatUpdatedAt } from './useAutoRefresh';

const updatedAt = new Date(2026, 11, 23, 14, 5).getTime(); // 로컬 시각 14:05
const after = (minutes: number) => updatedAt + minutes * 60 * 1000;

describe('"N분 전 업데이트" 문구', () => {
  it('1분 전까지는 방금', () => {
    expect(formatUpdatedAt(updatedAt, after(0))).toBe('방금 업데이트');
    expect(formatUpdatedAt(updatedAt, after(0.9))).toBe('방금 업데이트');
  });

  it('1~59분은 N분 전', () => {
    expect(formatUpdatedAt(updatedAt, after(1))).toBe('1분 전 업데이트');
    expect(formatUpdatedAt(updatedAt, after(59))).toBe('59분 전 업데이트');
  });

  it('1시간이 넘으면 시각', () => {
    expect(formatUpdatedAt(updatedAt, after(60))).toBe('14:05 업데이트');
  });
});
