# 새 공연장 추가 가이드 (SEATVIEW 3D)

SEATVIEW 3D는 **고정 건축·좌석 레이어(`venues/*.json`)**와 **공연별 가변 무대/스탠딩 레이어(`concerts/*.json`)**가 완전히 분리되어 있으며, Vite `import.meta.glob` 자동 탐색 구조로 동작합니다.

## 방법 1: 앱 내 UI에서 즉시 추가 (코드 수정 없음)
1. 상단 바의 **`+ 공연장 추가`** 버튼을 클릭합니다.
2. **템플릿 생성 탭**에서 공연장 이름, ID, 유형(`아레나` / `대극장`), 플로어 치수(m), 층별 단차·열 간격·난간·오버행·구역 수를 입력하거나 프리셋 템플릿(소형 라이브홀 / 중형 아레나 / 대극장)을 불러옵니다.
3. **`3D에 즉시 등록`**을 누르면 `localStorage`에 저장되어 새로고침 후에도 유지되며, 바로 3D 시야·스탠딩·PNG 매퍼를 사용할 수 있습니다.
4. **`JSON 내보내기`**로 `<id>.json` 파일을 저장해 Git 저장소에 커밋할 수 있습니다.

## 방법 2: 저장소에 JSON 파일 추가로 영구 등록 (자동 탐색)
1. `src/data/venues/<venue-id>.json` 파일을 생성합니다.
   - 파일 상단에 `"$schema": "../venue.schema.json"`을 추가하면 VS Code에서 자동완성과 스키마 검사가 동작합니다.
2. **TypeScript 코드를 수정할 필요가 없습니다.** `src/data/registry.ts`가 `src/data/venues/*.json`을 자동으로 로드하고 `venueValidator.ts`로 검증합니다.
3. 전용 공연 무대 배치를 추가하려면 `src/data/concerts/<venue-id>-default.json`을 생성합니다.
   - 전용 콘서트 JSON이 없어도 `createDefaultConcertForVenue()`가 플로어 치수에 맞춰 기본 무대·돌출·스탠딩 구역을 자동 생성합니다.
4. 추가한 공연장의 실제 예매처 배치도 PNG가 있다면 앱 상단 **`배치도 PNG 매퍼`**에서 오버레이 정합 → 무대/스탠딩 폴리곤 추출 → `JSON 내보내기`로 `src/data/concerts/`에 바로 저장할 수 있습니다.
