// 기상청 초단기실황 조회에 필요한 base_date, base_time 계산
//
// 규칙:
// - 초단기실황은 매시 정각(00분) 기준으로 생성된다.
// - 생성 직후에는 아직 조회가 안 될 수 있어서, 매시 40분 이전이면 한 시간 전 정각을 사용한다.
//   (예: 14:25 → 13:00 자료, 14:45 → 14:00 자료)
// - 한 시간 전으로 돌아가다 자정을 넘으면 날짜도 전날로 바뀐다. (예: 00:20 → 전날 23:00)
// - 서버가 어느 시간대에서 돌든 항상 한국 시간(KST, UTC+9) 기준으로 계산한다.

// 이 분(minute) 전이면 한 시간 전 자료를 사용
const AVAILABLE_AFTER_MINUTE = 40;

// 한국 시간은 UTC보다 9시간 빠름 (밀리초 단위)
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// 한 시간 (밀리초 단위)
const ONE_HOUR_MS = 60 * 60 * 1000;

// 숫자를 두 자리 문자열로 만든다 (예: 7 → "07")
function padTwoDigits(number: number): string {
  return String(number).padStart(2, '0');
}

// 초단기실황용 기준 날짜/시각을 계산해서 { baseDate: 'YYYYMMDD', baseTime: 'HH00' } 형태로 돌려준다
// 기상청 기준 날짜/시각 (둘 다 문자열)
export interface KmaBaseDateTime {
  baseDate: string; // 'YYYYMMDD'
  baseTime: string; // 'HHMM'
}

export function getUltraShortNowcastBaseDateTime(now: Date = new Date()): KmaBaseDateTime {
  // 지금 시각에 9시간을 더해서, UTC 기준 getter로 읽으면 한국 시각이 나오도록 만든다
  let kstTime = new Date(now.getTime() + KST_OFFSET_MS);

  // 아직 이번 시각 자료가 준비되지 않았다면 한 시간 전으로 돌아간다
  // (Date가 날짜/월/연도 넘김을 알아서 처리해 준다)
  if (kstTime.getUTCMinutes() < AVAILABLE_AFTER_MINUTE) {
    kstTime = new Date(kstTime.getTime() - ONE_HOUR_MS);
  }

  // 연, 월, 일, 시를 꺼낸다 (월은 0부터 시작하므로 +1)
  const year = kstTime.getUTCFullYear();
  const month = padTwoDigits(kstTime.getUTCMonth() + 1);
  const day = padTwoDigits(kstTime.getUTCDate());
  const hour = padTwoDigits(kstTime.getUTCHours());

  // 기상청 형식으로 조립한다
  const baseDate = `${year}${month}${day}`;
  const baseTime = `${hour}00`;

  return { baseDate, baseTime };
}

// ─────────────────────────────────────────────
// 단기예보(3일 예보)용 기준 날짜/시각 계산
//
// 규칙:
// - 단기예보는 하루 8번만 발표된다: 02, 05, 08, 11, 14, 17, 20, 23시
// - 발표 후 약 10분 뒤부터 조회 가능하다. 그래서 "발표 시각 + 10분"이 지난 것 중 가장 최근 것을 쓴다.
//   (예: 14:05 → 11시 발표, 14:15 → 14시 발표)
// - 새벽 02:10 이전이면 오늘 발표가 아직 없으므로 전날 23시 발표를 쓴다.
// ─────────────────────────────────────────────

// 단기예보 발표 시각 목록 (시)
const VILLAGE_FORECAST_HOURS = [2, 5, 8, 11, 14, 17, 20, 23];

// 발표 후 이 분(minute)이 지나야 조회 가능
const VILLAGE_FORECAST_DELAY_MINUTES = 10;

// 한국 시각(UTC getter로 읽는 Date)에서 'YYYYMMDD' 문자열을 만든다
function formatKstDate(kstTime: Date): string {
  const year = kstTime.getUTCFullYear();
  const month = padTwoDigits(kstTime.getUTCMonth() + 1);
  const day = padTwoDigits(kstTime.getUTCDate());
  return `${year}${month}${day}`;
}

export function getVillageForecastBaseDateTime(now: Date = new Date()): KmaBaseDateTime {
  // 한국 시각으로 바꾼다
  const kstTime = new Date(now.getTime() + KST_OFFSET_MS);

  // 지금이 하루 중 몇 분째인지 계산 (예: 14:15 → 855분)
  const minutesOfDay = kstTime.getUTCHours() * 60 + kstTime.getUTCMinutes();

  // 조회 가능한 발표 시각 중 가장 늦은 것을 찾는다
  let selectedHour: number | null = null;
  for (const forecastHour of VILLAGE_FORECAST_HOURS) {
    const availableFromMinute = forecastHour * 60 + VILLAGE_FORECAST_DELAY_MINUTES;
    if (minutesOfDay >= availableFromMinute) {
      selectedHour = forecastHour;
    }
  }

  // 오늘 조회 가능한 발표가 하나도 없으면 (02:10 이전) 전날 23시 발표
  if (selectedHour === null) {
    const yesterday = new Date(kstTime.getTime() - 24 * ONE_HOUR_MS);
    return { baseDate: formatKstDate(yesterday), baseTime: '2300' };
  }

  return { baseDate: formatKstDate(kstTime), baseTime: `${padTwoDigits(selectedHour)}00` };
}

// 오늘 최저/최고기온(TMN/TMX)이 모두 들어 있는 그날 첫 단기예보 발표
// 02:10 이후면 오늘 02시 발표, 그 전이면 전날 23시 발표
export function getDayStartForecastBaseDateTime(now: Date = new Date()): KmaBaseDateTime {
  const kstTime = new Date(now.getTime() + KST_OFFSET_MS);
  const minutesOfDay = kstTime.getUTCHours() * 60 + kstTime.getUTCMinutes();

  if (minutesOfDay < 2 * 60 + VILLAGE_FORECAST_DELAY_MINUTES) {
    const yesterday = new Date(kstTime.getTime() - 24 * ONE_HOUR_MS);
    return { baseDate: formatKstDate(yesterday), baseTime: '2300' };
  }

  return { baseDate: formatKstDate(kstTime), baseTime: '0200' };
}

// 지금 한국 날짜를 'YYYYMMDD'로 돌려준다 (예보에서 "오늘"을 찾을 때 사용)
export function getTodayKstDate(now: Date = new Date()): string {
  return formatKstDate(new Date(now.getTime() + KST_OFFSET_MS));
}


// ─────────────────────────────────────────────
// 꽃가루 지수(보건기상지수)용 발표 시각 계산
//
// 규칙:
// - 하루 2번 발표된다: 06시, 18시
// - 발표 직후에는 아직 조회가 안 될 수 있어서 30분 여유를 둔다
//   (예: 06:20 → 전날 18시 발표, 07:00 → 오늘 06시 발표, 19:00 → 오늘 18시 발표)
// - API에는 'YYYYMMDDHH' 형식(10자리)으로 넣는다
// ─────────────────────────────────────────────

// 보건기상지수 발표 시각 목록 (시)
const HEALTH_INDEX_HOURS = [6, 18];

// 발표 후 이 분(minute)이 지나야 조회
const HEALTH_INDEX_DELAY_MINUTES = 30;

// 꽃가루 지수 발표 시각
export interface HealthIndexAnnouncement {
  time: string; // API에 넣을 값 'YYYYMMDDHH'
  hour: number; // 발표 시 (6 또는 18)
}

export function getHealthIndexAnnouncement(now: Date = new Date()): HealthIndexAnnouncement {
  // 한국 시각으로 바꾼다
  const kstTime = new Date(now.getTime() + KST_OFFSET_MS);

  // 지금이 하루 중 몇 분째인지
  const minutesOfDay = kstTime.getUTCHours() * 60 + kstTime.getUTCMinutes();

  // 조회 가능한 발표 시각 중 가장 늦은 것
  let selectedHour: number | null = null;
  for (const announcementHour of HEALTH_INDEX_HOURS) {
    const availableFromMinute = announcementHour * 60 + HEALTH_INDEX_DELAY_MINUTES;
    if (minutesOfDay >= availableFromMinute) {
      selectedHour = announcementHour;
    }
  }

  // 오늘 조회 가능한 발표가 없으면 (06:30 이전) 전날 18시 발표
  if (selectedHour === null) {
    const yesterday = new Date(kstTime.getTime() - 24 * ONE_HOUR_MS);
    return { time: `${formatKstDate(yesterday)}18`, hour: 18 };
  }

  return { time: `${formatKstDate(kstTime)}${padTwoDigits(selectedHour)}`, hour: selectedHour };
}

// 지금 한국 시각의 월(1~12)을 돌려준다 (꽃가루 시즌 판단용)
export function getCurrentKstMonth(now: Date = new Date()): number {
  const kstTime = new Date(now.getTime() + KST_OFFSET_MS);
  return kstTime.getUTCMonth() + 1;
}
