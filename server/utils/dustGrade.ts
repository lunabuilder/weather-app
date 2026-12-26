// 미세먼지 등급 계산 (에어코리아 라우트에서 분리: 순수 함수라 테스트하기 쉽게)
import type { DustMeasurement } from '../types/weather.js';

// 등급 코드 → 설명
export const GRADE_LABELS: Record<number, string> = {
  1: '좋음',
  2: '보통',
  3: '나쁨',
  4: '매우나쁨',
};

// 등급을 모를 때 보여줄 문구
export const UNKNOWN_GRADE_LABEL = '정보 없음';

// 농도로 등급을 계산하는 기준 (WHO 2021 대기질 가이드라인 24시간 기준 참고, 단위 ㎍/㎥)
// 좋음 = 권고기준(AQG) 이하, 보통 = 4단계 중간목표(IT4) 이하, 나쁨 = 2단계 중간목표(IT2) 이하
// PM10은 WHO 중간목표처럼 PM2.5의 2배로 맞춘다 (좋음만 WHO 45 대신 30)
// [이 값 이하이면 그 등급]
export const PM10_GRADE_LIMITS = [30, 50, 100]; // 좋음 ~30, 보통 ~50, 나쁨 ~100, 그 위는 매우나쁨
export const PM25_GRADE_LIMITS = [15, 25, 50]; // 좋음 ~15, 보통 ~25, 나쁨 ~50, 그 위는 매우나쁨

// '35', '-', '', null 같은 값을 숫자 또는 null로 바꾼다
export function parseNumberOrNull(rawValue: string | null): number | null {
  // 값이 없으면 null
  if (rawValue === null || rawValue === undefined) {
    return null;
  }
  // 점검 중 표시('-')나 빈 문자열이면 null
  const trimmed = rawValue.trim();
  if (trimmed === '' || trimmed === '-') {
    return null;
  }
  // 숫자로 바꿨는데 숫자가 아니면 null
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

// 농도와 등급 기준표로 등급 코드를 계산한다
export function calculateGradeCode(value: number, gradeLimits: number[]): number {
  // 기준표를 앞에서부터 보면서 처음으로 "이하"가 되는 칸의 등급
  for (let index = 0; index < gradeLimits.length; index = index + 1) {
    if (value <= gradeLimits[index]) {
      return index + 1; // 0번 칸 = 1등급(좋음)
    }
  }
  // 모든 기준보다 크면 매우나쁨
  return 4;
}

// 측정값 하나(PM10 또는 PM2.5)를 화면용 모양으로 만든다
// 등급은 에어코리아 등급(환경부 기준) 대신 WHO 권고를 참고한 기준표로 직접 계산한다
export function buildMeasurement(rawValue: string | null, gradeLimits: number[]): DustMeasurement {
  const value = parseNumberOrNull(rawValue);

  // 농도가 없으면 등급도 모른다
  let gradeCode: number | null = null;
  if (value !== null) {
    gradeCode = calculateGradeCode(value, gradeLimits);
  }

  // 등급 설명
  let grade = UNKNOWN_GRADE_LABEL;
  if (gradeCode !== null) {
    grade = GRADE_LABELS[gradeCode];
  }

  return { value: value, gradeCode: gradeCode, grade: grade };
}

// 두 등급 중 더 나쁜(숫자가 큰) 것. 한쪽만 있으면 그쪽
export function pickWorseGradeCode(firstGradeCode: number | null, secondGradeCode: number | null): number | null {
  if (firstGradeCode === null) {
    return secondGradeCode;
  }
  if (secondGradeCode === null) {
    return firstGradeCode;
  }
  return Math.max(firstGradeCode, secondGradeCode);
}
