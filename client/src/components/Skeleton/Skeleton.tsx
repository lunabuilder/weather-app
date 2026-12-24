import './Skeleton.css';

// 회색 막대 하나 (width: '60%' 같은 값)
function Bar({ width, height = 14 }: { width: string; height?: number }) {
  return <span className="skeleton-bar" style={{ width, height }} />;
}

// 처음 불러오는 동안 카드 자리에 보여줄 회색 틀
export function SkeletonCards() {
  return (
    <div aria-busy="true" aria-label="날씨 정보를 불러오는 중">
      {/* 현재 날씨 카드 자리 */}
      <div className="skeleton-card skeleton-weather">
        <Bar width="56px" height={56} />
        <Bar width="40%" height={44} />
        <Bar width="30%" />
        <Bar width="70%" />
      </div>

      {/* 옷차림 · 예보 · 미세먼지 카드 자리 */}
      {['45%', '35%', '40%'].map((titleWidth) => (
        <div key={titleWidth} className="skeleton-card">
          <Bar width={titleWidth} height={16} />
          <Bar width="100%" />
          <Bar width="80%" />
        </div>
      ))}
    </div>
  );
}
