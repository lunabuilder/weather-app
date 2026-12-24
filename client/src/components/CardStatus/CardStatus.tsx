import './CardStatus.css';

interface CardErrorProps {
  message: string;
  onRetry: () => void;
  retrying: boolean; // 다시 불러오는 중이면 버튼을 잠근다
}

// 데이터를 한 번도 못 받았을 때: 카드 자리에 에러 문구 + 다시 시도
export function CardError({ message, onRetry, retrying }: CardErrorProps) {
  return (
    <div className="card-error">
      <p className="card-error-message">⚠️ {message}</p>
      <button type="button" className="card-retry-button" onClick={onRetry} disabled={retrying}>
        {retrying ? '불러오는 중...' : '다시 시도'}
      </button>
    </div>
  );
}

interface StaleNoticeProps {
  light?: boolean; // 진한 배경(현재 날씨 카드) 위에 쓸 때
}

// 예전 데이터는 있는데 이번 새로고침만 실패했을 때: 데이터 아래 작은 안내
export function StaleNotice({ light = false }: StaleNoticeProps) {
  return <p className={`stale-notice${light ? ' light' : ''}`}>최신 정보를 못 가져와서 이전 정보를 보여드려요</p>;
}
