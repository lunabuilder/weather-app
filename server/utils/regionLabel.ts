// 카카오 행정구역 → 화면용 동네 이름 (카카오 라우트에서 분리: 순수 함수라 테스트하기 쉽게)

// 카카오 응답의 지역 하나. region_type: 'H' 행정동, 'B' 법정동
export interface KakaoRegionDocument {
  region_type: 'H' | 'B';
  region_1depth_name: string; // 시·도 (예: '서울특별시')
  region_2depth_name: string; // 시·군·구 (예: '종로구')
  region_3depth_name: string; // 읍·면·동 (예: '삼청동')
}

// 시·도 정식 이름 → 짧은 이름 (예: '서울특별시' → '서울', '충청북도' → '충북')
const SHORT_PROVINCE_NAMES: Record<string, string> = {
  서울특별시: '서울',
  부산광역시: '부산',
  대구광역시: '대구',
  인천광역시: '인천',
  광주광역시: '광주',
  대전광역시: '대전',
  울산광역시: '울산',
  세종특별자치시: '세종',
  경기도: '경기',
  강원특별자치도: '강원',
  강원도: '강원',
  충청북도: '충북',
  충청남도: '충남',
  전북특별자치도: '전북',
  전라북도: '전북',
  전라남도: '전남',
  경상북도: '경북',
  경상남도: '경남',
  제주특별자치도: '제주',
};

// 화면에 쓸 이름: 큰 지역 + 동
// - 특별시·광역시·세종: 시·도 짧은 이름 (예: '서울 삼청동')
// - 도: 시·군 이름 (예: '수원 영통1동', '양평 양평읍')
export function buildRegionLabel(document: KakaoRegionDocument): string {
  const province = document.region_1depth_name;
  const town = document.region_3depth_name;

  let area = SHORT_PROVINCE_NAMES[province] ?? province;
  if (province.endsWith('도') && document.region_2depth_name !== '') {
    // '수원시 영통구' → '수원시' → '수원'
    const city = document.region_2depth_name.split(' ')[0];
    area = city.length > 2 ? city.replace(/[시군]$/, '') : city;
  }

  return town === '' ? area : `${area} ${town}`;
}
