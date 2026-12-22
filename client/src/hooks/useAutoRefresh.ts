import { useEffect, useState } from 'react';

// 마지막으로 불러온 뒤 이 시간이 지나면 오래된 데이터로 본다 (서버 캐시 10분과 맞춤)
export const STALE_AFTER_MS = 10 * 60 * 1000;
// 화면이 켜져 있는 동안 얼마나 자주 확인할지
const CHECK_INTERVAL_MS = 60 * 1000;

// 데이터가 오래됐는지
function isStale(lastUpdatedAt: number | null, now: number): boolean {
  return lastUpdatedAt === null || now - lastUpdatedAt >= STALE_AFTER_MS;
}

// 앱으로 돌아왔을 때, 그리고 켜 둔 채로 오래 지났을 때 자동으로 다시 불러온다
// 돌려주는 now는 1분마다 바뀌어서 "N분 전 업데이트" 문구를 갱신하는 데 쓴다
export function useAutoRefresh(refresh: () => void, lastUpdatedAt: number | null, loading: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // 화면이 보이고, 불러오는 중이 아니고, 데이터가 오래됐을 때만 다시 불러온다
    function refreshIfStale() {
      const current = Date.now();
      setNow(current);
      if (document.visibilityState === 'visible' && !loading && isStale(lastUpdatedAt, current)) {
        refresh();
      }
    }

    // 홈 화면 앱·다른 탭에서 돌아왔을 때
    document.addEventListener('visibilitychange', refreshIfStale);
    // iOS Safari가 페이지를 그대로 복원했을 때 (뒤로 가기 캐시). 처음 열릴 때는 useWeather가 이미 불러온다
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        refreshIfStale();
      }
    }
    window.addEventListener('pageshow', handlePageShow);
    // 켜 둔 채로 있을 때
    const timer = window.setInterval(refreshIfStale, CHECK_INTERVAL_MS);

    return () => {
      document.removeEventListener('visibilitychange', refreshIfStale);
      window.removeEventListener('pageshow', handlePageShow);
      window.clearInterval(timer);
    };
  }, [refresh, lastUpdatedAt, loading]);

  return now;
}

// "방금 업데이트", "5분 전 업데이트", "14:05 업데이트"
export function formatUpdatedAt(lastUpdatedAt: number, now: number): string {
  const minutes = Math.floor((now - lastUpdatedAt) / 60000);
  if (minutes < 1) {
    return '방금 업데이트';
  }
  if (minutes < 60) {
    return `${minutes}분 전 업데이트`;
  }
  const time = new Date(lastUpdatedAt);
  const hh = String(time.getHours()).padStart(2, '0');
  const mm = String(time.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} 업데이트`;
}
