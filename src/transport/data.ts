import type {
  AirExtras,
  Badge,
  BusExtras,
  ColumnDef,
  RailExtras,
  SeatFacing,
  SeatSide,
  TransportConfigDef,
  TransportLayout,
  TransportSeatInfo,
  TransportSpecial,
  TransportWindow,
  VehicleMode,
  WindowRelation,
} from './types';

const COL_2X2: ColumnDef[] = [
  { key: 'A', kind: 'window', block: 'left' },
  { key: 'B', kind: 'aisle', block: 'left' },
  { key: 'C', kind: 'aisle', block: 'right' },
  { key: 'D', kind: 'window', block: 'right' },
];

// 1+2 first class: A is the single window seat on the left, B/C share the right pair (B inner, C window)
const COL_1X2: ColumnDef[] = [
  { key: 'A', kind: 'single', block: 'left' },
  { key: 'B', kind: 'aisle', block: 'right' },
  { key: 'C', kind: 'window', block: 'right' },
];

const COL_3X3: ColumnDef[] = [
  { key: 'A', kind: 'window', block: 'left' },
  { key: 'B', kind: 'middle', block: 'left' },
  { key: 'C', kind: 'aisle', block: 'left' },
  { key: 'D', kind: 'aisle', block: 'right' },
  { key: 'E', kind: 'middle', block: 'right' },
  { key: 'F', kind: 'window', block: 'right' },
];

// Wide-body 3-3-3 (A B C | D E F | G H J)
const COL_3X3X3: ColumnDef[] = [
  { key: 'A', kind: 'window', block: 'left' },
  { key: 'B', kind: 'middle', block: 'left' },
  { key: 'C', kind: 'aisle', block: 'left' },
  { key: 'D', kind: 'aisle', block: 'center' },
  { key: 'E', kind: 'middle', block: 'center' },
  { key: 'F', kind: 'aisle', block: 'center' },
  { key: 'G', kind: 'aisle', block: 'right' },
  { key: 'H', kind: 'middle', block: 'right' },
  { key: 'J', kind: 'window', block: 'right' },
];

// Bus 2+2 (KOBUS numbering: left window -> left aisle | right aisle -> right window)
const COL_BUS_2X2: ColumnDef[] = [
  { key: 'W1', kind: 'window', block: 'left' },
  { key: 'A1', kind: 'aisle', block: 'left' },
  { key: 'A2', kind: 'aisle', block: 'right' },
  { key: 'W2', kind: 'window', block: 'right' },
];

// Bus 2+1: driver-side pair (window + aisle) and door-side single seat (1인석)
const COL_BUS_2X1: ColumnDef[] = [
  { key: 'W1', kind: 'window', block: 'left' },
  { key: 'A1', kind: 'aisle', block: 'left' },
  { key: 'S1', kind: 'single', block: 'right' },
];

const AIR_WINDOW_NARROW = { pitchM: 0.53, widthM: 0.25, yBottom: 0.98, yTop: 1.36, doorClearanceM: 0.55 };
const AIR_WINDOW_WIDE = { pitchM: 0.53, widthM: 0.27, yBottom: 1.0, yTop: 1.42, doorClearanceM: 0.6 };

interface RailSeed {
  id: string;
  name: string;
  shortName: string;
  classLabel: string;
  vehicle: string;
  configNote: string;
  pitchMm: number;
  widthMm: number;
  aisleWidthMm: number;
  reclineDeg: number;
  reclineLabel: string;
  columns: ColumnDef[];
  rows: number;
  lengthM: number;
  interiorWidthM: number;
  interiorHeightM: number;
  rail: RailExtras;
  features: string[];
  notes: string[];
  sourceNote: string;
}

const RAIL_CONFS: RailSeed[] = [
  {
    id: 'ktx1-general',
    name: 'KTX-1 일반실',
    shortName: 'KTX-1 일반',
    classLabel: '일반실',
    vehicle: 'KTX-1 (KTX) · 일반실 1호차 56석',
    configNote:
      '1호차 56석(하행 기준 순방향 32석 · 역방향 24석). 2~4호차는 특실, 5호차는 특실 개조 일반실(전 좌석 순방향 · 피치 960mm). 상행 열차에서는 순·역방향이 반대로 표시됩니다.',
    pitchMm: 930,
    widthMm: 455,
    aisleWidthMm: 470,
    reclineDeg: 22,
    reclineLabel: '일반실 최대 약 22°',
    columns: COL_2X2,
    rows: 14,
    lengthM: 18.7,
    interiorWidthM: 2904,
    interiorHeightM: 2150,
    rail: {
      facingPattern: 'ktx1-mixed',
      pillarRows: [1, 3, 5, 10, 12, 14],
      tableBayRows: [
        [4, 5],
        [6, 7],
        [8, 9],
      ],
      wallOutletRows: [1, 3, 5, 10, 12, 14],
      outletMode: 'wall-rows',
      outletNote: '창문 사이 벽면 콘센트 1구 + USB 2구 (1·3·5·10·12·14열, 창가석 바로 옆)',
      sideDoorRows: [1, 14],
      carLabel: 'KTX-1 1호차',
    },
    features: [
      '2+2 배열 · 피치 930mm · 좌석 폭 455mm',
      '4인 동반석 테이블 3개소 (4·6·8열이 역방향)',
      '창문 기둥 열: 1·3·5·10·12·14열 (해당 열 창가석은 벽면)',
      '콘센트·USB: 1·3·5·10·12·14열 벽면',
    ],
    notes: [
      'KTX-1은 TGV 기술이전 차량으로 일반실 좌석 절반이 고정식 역방향입니다.',
      '5호차(일반실)는 전 좌석 순방향·피치 960mm·1A 단독석이라 일반실 중 가장 넓습니다.',
    ],
    sourceNote:
      '코레일 공식 좌석배치도(1호차 56석 · 순방향 32/역방향 24)와 공개 제원 기사(피치 930mm · 폭 450~455mm · 콘센트 1·3·5·10·12·14열)를 종합한 대표 모델입니다.',
  },
  {
    id: 'ktx1-first',
    name: 'KTX-1 특실',
    shortName: 'KTX-1 특실',
    classLabel: '특실',
    vehicle: 'KTX-1 (KTX) · 특실 (2~4호차, 25~35석)',
    configNote:
      '2~4호차 특실. 1+2 배열(A석 1인석 · B/C 2인석) · 전 좌석 순방향 · 피치 1120mm · 좌석 폭 490mm. 대표 10열 30석 모델입니다.',
    pitchMm: 1120,
    widthMm: 490,
    aisleWidthMm: 495,
    reclineDeg: 27,
    reclineLabel: '최대 약 27°',
    columns: COL_1X2,
    rows: 10,
    lengthM: 18.7,
    interiorWidthM: 2904,
    interiorHeightM: 2150,
    rail: {
      facingPattern: 'forward',
      pillarRows: [],
      tableBayRows: [],
      wallOutletRows: [2, 4, 6, 8, 10],
      outletMode: 'wall-rows',
      outletNote: 'KTX-1 특실은 짝수 열(2·4·6·8·10열) 벽면에 공용 콘센트가 있습니다',
      sideDoorRows: [1, 10],
      carLabel: 'KTX-1 특실',
    },
    features: [
      '1+2 배열 · A석은 옆자리 없는 1인석(창측)',
      '피치 1120mm · 좌석 폭 490mm · 전 좌석 순방향(회전식)',
      '무료 생수·간식(차내 서비스)',
    ],
    notes: [
      'A석이 1인석(창측), C석이 2인석 쪽 창측, B석이 2인석 쪽 내측입니다.',
      '일부 편성은 1+1 배열 구간이 있습니다.',
    ],
    sourceNote:
      '코레일 공식 좌석배치도(2~4호차 25~35석, 1+2 배열, A=1인석)와 공개 제원(피치 1120mm · 폭 490mm)을 종합한 대표 모델입니다.',
  },
  {
    id: 'sancheon-general',
    name: 'KTX-산천 일반실',
    shortName: 'KTX-산천 일반',
    classLabel: '일반실',
    vehicle: 'KTX-산천 · 일반실 (A타입 45~60석)',
    configNote:
      'KTX-산천 A타입 일반실 대표 14열 56석. 전 좌석 순방향(회전식) · 피치 980mm · 좌석 폭 450mm. 창문 기둥 열은 3·6·9·12열입니다.',
    pitchMm: 980,
    widthMm: 450,
    aisleWidthMm: 480,
    reclineDeg: 26,
    reclineLabel: '최대 약 26°',
    columns: COL_2X2,
    rows: 14,
    lengthM: 22.0,
    interiorWidthM: 2904,
    interiorHeightM: 2150,
    rail: {
      facingPattern: 'forward',
      pillarRows: [3, 6, 9, 12],
      tableBayRows: [],
      wallOutletRows: [],
      outletMode: 'all-seats',
      outletNote: '전 좌석 앞좌석 하단 중앙에 콘센트 1구 + USB 2구 (A타입)',
      sideDoorRows: [1, 14],
      carLabel: 'KTX-산천 객차',
    },
    features: [
      '2+2 배열 · 피치 980mm · 좌석 폭 450mm',
      '전 좌석 순방향 회전식 · 역방향 없음',
      '전 좌석 콘센트 + USB 2구 (앞좌석 하단)',
      '창문 기둥 열: 3·6·9·12열 (A·D 창가석)',
    ],
    notes: [
      'KTX-산천 A타입은 1호차 45석 · 특실 30석(3호차) 구성이며, B타입(원강)은 피치 960mm· 좌석별 콘센트가 추가됩니다.',
      '옛 SRT 차량과 같은 차체 설계입니다.',
    ],
    sourceNote:
      '코레일 공식 좌석배치도(A타입 호차별 좌석 수)와 공개 제원(피치 980mm/960mm · 폭 450mm · 창문 기둥 3·6·9·12열)을 종합한 대표 모델입니다.',
  },
  {
    id: 'sancheon-first',
    name: 'KTX-산천 특실',
    shortName: 'KTX-산천 특실',
    classLabel: '특실',
    vehicle: 'KTX-산천 · 특실 (3호차, A타입 30석 / B타입 33석)',
    configNote:
      '3호차 특실. 1+2 배열 · 전 좌석 순방향 · 피치 1120mm · 좌석 폭 490mm. B타입 기준 대표 11열 33석 모델입니다.',
    pitchMm: 1120,
    widthMm: 490,
    aisleWidthMm: 495,
    reclineDeg: 27,
    reclineLabel: '최대 약 27°',
    columns: COL_1X2,
    rows: 11,
    lengthM: 22.0,
    interiorWidthM: 2904,
    interiorHeightM: 2150,
    rail: {
      facingPattern: 'forward',
      pillarRows: [],
      tableBayRows: [],
      wallOutletRows: [],
      outletMode: 'all-seats',
      outletNote: '전 좌석 콘센트 1구 (좌석별)',
      sideDoorRows: [1, 11],
      carLabel: 'KTX-산천 특실',
    },
    features: [
      '1+2 배열 · A석 1인석(창측) · C석 창측',
      '피치 1120mm · 좌석 폭 490mm · 전 좌석 순방향',
      '전 좌석 개별 콘센트 · 무료 생수·간식',
    ],
    notes: [
      '출입문 바로 앞 C석 일부(2호차 9C · 3호차 12C · 4호차 11C)는 1인석으로 배치됩니다.',
      'A타입(30석)과 B타입(33석)이 있으며 좌석별 콘센트 위치가 다릅니다.',
    ],
    sourceNote:
      '코레일 공식 좌석배치도(3호차 특실 30~33석 · 1+2 배열 · A=1인석)와 공개 제원(피치 1120mm · 폭 490mm)을 종합한 대표 모델입니다.',
  },
  {
    id: 'srt-general',
    name: 'SRT 일반실',
    shortName: 'SRT 일반',
    classLabel: '일반실',
    vehicle: 'SRT · 일반실 (8량 편성, 960mm · 깊은 리클라이닝)',
    configNote:
      'SRT 일반실 대표 14열 56석. 전 좌석 순방향 · 피치 960mm · 좌석 폭 450mm · 전 좌석 콘센트. 창문 기둥 열은 3·6·9·12열입니다. 2026년 9월 KTX 통합 이후 기존 SRT 차량은 KTX-산천으로 표기됩니다.',
    pitchMm: 960,
    widthMm: 450,
    aisleWidthMm: 480,
    reclineDeg: 28,
    reclineLabel: '최대 약 28° (깊은 리클라이닝)',
    columns: COL_2X2,
    rows: 14,
    lengthM: 22.0,
    interiorWidthM: 2904,
    interiorHeightM: 2150,
    rail: {
      facingPattern: 'forward',
      pillarRows: [3, 6, 9, 12],
      tableBayRows: [],
      wallOutletRows: [],
      outletMode: 'all-seats',
      outletNote: '전 좌석 콘센트 (좌석별)',
      sideDoorRows: [1, 14],
      carLabel: 'SRT 객차',
    },
    features: [
      '2+2 배열 · 피치 960mm · 좌석 폭 450mm',
      '전 좌석 순방향 · 전 좌석 콘센트',
      '창문 기둥 열: 3·6·9·12열 (A·D 창가석)',
      '6호차는 12열 구성으로 피치가 더 넓고, 8호차는 15열로 좁습니다',
    ],
    notes: ['SRT 좌석은 등받이만 젖혀지는 구조로 KTX와 리클라이닝 체감이 다릅니다.'],
    sourceNote:
      'SR 공식 편성(8량 · 특실 3호차)과 공개 제원(일반실 피치 960mm · 폭 450mm · 전 좌석 콘센트 · 창문 기둥 3·6·9·12열)을 종합한 대표 모델입니다.',
  },
  {
    id: 'srt-first',
    name: 'SRT 특실',
    shortName: 'SRT 특실',
    classLabel: '특실',
    vehicle: 'SRT · 특실 (3호차 30석)',
    configNote:
      '3호차 특실 30석. 1+2 배열 · 전 좌석 순방향 · 피치 1060mm · 좌석 폭 500mm · 전 좌석 콘센트.',
    pitchMm: 1060,
    widthMm: 500,
    aisleWidthMm: 495,
    reclineDeg: 26,
    reclineLabel: '최대 약 26°',
    columns: COL_1X2,
    rows: 10,
    lengthM: 22.0,
    interiorWidthM: 2904,
    interiorHeightM: 2150,
    rail: {
      facingPattern: 'forward',
      pillarRows: [],
      tableBayRows: [],
      wallOutletRows: [],
      outletMode: 'all-seats',
      outletNote: '전 좌석 콘센트 (좌석별)',
      sideDoorRows: [1, 10],
      carLabel: 'SRT 특실',
    },
    features: [
      '1+2 배열 · A석 1인석(창측) · C석 창측',
      '피치 1060mm · 좌석 폭 500mm · 전 좌석 순방향',
      '전 좌석 콘센트 · 무료 간식',
    ],
    notes: ['KTX-산천 특실(피치 1120mm)보다 60mm 짧은 1060mm입니다.'],
    sourceNote:
      'SR 공식 편성(특실 3호차 30석)과 공개 제원(피치 1060mm · 폭 500mm)을 종합한 대표 모델입니다.',
  },
];

interface BusSeed {
  id: string;
  name: string;
  shortName: string;
  classLabel: string;
  vehicle: string;
  configNote: string;
  pitchMm: number;
  widthMm: number;
  aisleWidthMm: number;
  reclineDeg: number;
  reclineLabel: string;
  columns: ColumnDef[];
  rows: number;
  lengthM: number;
  interiorWidthM: number;
  interiorHeightM: number;
  bus: BusExtras;
  features: string[];
  notes: string[];
  sourceNote: string;
}

const BUS_CONFS: BusSeed[] = [
  {
    id: 'bus-standard',
    name: '일반 고속버스 45석',
    shortName: '일반 45석',
    classLabel: '일반(고속)',
    vehicle: '대형 고속버스 · 일반(고속) 2+2 45석',
    configNote:
      '2+2 배열 45석(10열 × 4석 + 맨 뒷줄 5석). 운전석 왼쪽 앞 · 출입문 오른쪽 앞. 좌석 번호는 코버스 기준(1~4번이 1열, 운전석 쪽 창가 1·5·9…, 출입구 쪽 창가 4·8·12…).',
    pitchMm: 730,
    widthMm: 440,
    aisleWidthMm: 420,
    reclineDeg: 12,
    reclineLabel: '최대 약 12°',
    columns: COL_BUS_2X2,
    rows: 11,
    lengthM: 12.0,
    interiorWidthM: 2350,
    interiorHeightM: 1850,
    bus: {
      busStyle: 'standard',
      wheelRows: [8, 9],
      lastRowMode: 'five',
      hasTv: true,
      hasCurtain: false,
      hasMonitor: false,
      hasPartition: false,
    },
    features: [
      '2+2 · 45석 (맨 뒷줄 5석 41~45번)',
      '피치 약 730mm · 좌석 폭 약 440mm',
      '앞쪽 천장 TV · 출입문 오른쪽 앞 · 화장실 없음',
    ],
    notes: ['맨 뒷줄 43번은 통로 자리까지 채워진 가운데 좌석입니다.'],
    sourceNote: '코버스(KOBUS) 좌석 배치·번호 체계와 국내 고속버스 일반 등급 공개 사양(피치 700~750mm · 폭 420~450mm)을 종합한 대표 모델입니다.',
  },
  {
    id: 'bus-deluxe',
    name: '우등 고속버스 28석',
    shortName: '우등 28석',
    classLabel: '우등',
    vehicle: '대형 고속버스 · 우등 2+1 28석',
    configNote:
      '2+1 배열 28석(8열 × 3석 + 맨 뒷줄 4석). 운전석 쪽 2인석(1·2번) · 출입구 쪽 1인석(3·6·9…24번). 맨 뒷줄은 25~28번이며 27번이 가운데 자리입니다.',
    pitchMm: 900,
    widthMm: 520,
    aisleWidthMm: 400,
    reclineDeg: 40,
    reclineLabel: '최대 약 139° (등받이 기준)',
    columns: COL_BUS_2X1,
    rows: 9,
    lengthM: 12.0,
    interiorWidthM: 2350,
    interiorHeightM: 1850,
    bus: {
      busStyle: 'deluxe',
      wheelRows: [7, 8],
      lastRowMode: 'four',
      hasTv: true,
      hasCurtain: false,
      hasMonitor: false,
      hasPartition: false,
    },
    features: [
      '2+1 · 28석 (1인석 3·6·9…24번 · 맨 뒷줄 25~28번)',
      '피치 약 900mm · 좌석 폭 약 520mm · 리클라이닝 최대 139°',
      '발받침 · 좌석별 USB(차량별 상이)',
    ],
    notes: [
      '출입구 쪽 3의 배수 번호가 혼자 앉는 1인석입니다.',
      '운송사·차량 연식에 따라 피치(850~1,100mm)와 편의시설 차이가 있습니다.',
    ],
    sourceNote: '코버스(KOBUS) 우등 28석 번호 체계와 공개 사양 범위(피치 850~1,100mm · 폭 500~550mm · 리클라이닝 약 139°)를 종합한 대표 모델입니다.',
  },
  {
    id: 'bus-premium',
    name: '프리미엄 고속버스 21석',
    shortName: '프리미엄 21석',
    classLabel: '프리미엄',
    vehicle: '대형 고속버스 · 프리미엄 2+1 21석',
    configNote:
      '2+1 배열 21석(7열 × 3석). 1인석은 3·6·9·12·15·18·21번. 좌석별 독립 쉘·커튼·개별 모니터(AVOD)·테이블·독서등·USB/C타입, 최대 160~165° 리클라이닝.',
    pitchMm: 1320,
    widthMm: 620,
    aisleWidthMm: 400,
    reclineDeg: 55,
    reclineLabel: '최대 약 160~165° (거의 평탄)',
    columns: COL_BUS_2X1,
    rows: 7,
    lengthM: 12.0,
    interiorWidthM: 2350,
    interiorHeightM: 1850,
    bus: {
      busStyle: 'premium',
      wheelRows: [6],
      lastRowMode: 'normal',
      hasTv: false,
      hasCurtain: true,
      hasMonitor: true,
      hasPartition: true,
    },
    features: [
      '2+1 · 21석 (1인석 3·6·9·12·15·18·21번)',
      '피치 약 1320mm · 좌석 폭 약 620mm · 리클라이닝 최대 160~165°',
      '좌석별 독립 쉘·커튼 · 개별 모니터 · 테이블 · USB/C타입 · 독서등',
    ],
    notes: [
      '프리미엄은 법령상 「시외고급고속버스」(승차정원 22인승 이하)입니다.',
      '차량·운송사에 따라 피치(1,300~1,400mm)와 모니터·커튼 사양이 조금씩 다릅니다.',
    ],
    sourceNote: '코버스(KOBUS) 프리미엄 21석 번호 체계와 공개 사양 범위(피치 1,300~1,400mm · 폭 600~630mm · 리클라이닝 160~165°)를 종합한 대표 모델입니다.',
  },
];

interface AirSeed {
  id: string;
  name: string;
  shortName: string;
  classLabel: string;
  vehicle: string;
  configNote: string;
  pitchMm: number;
  widthMm: number;
  aisleWidthMm: number;
  reclineDeg: number;
  reclineLabel: string;
  columns: ColumnDef[];
  rows: number;
  rowStartNumber: number;
  lengthM: number;
  interiorWidthM: number;
  interiorHeightM: number;
  air: AirExtras;
  features: string[];
  notes: string[];
  sourceNote: string;
}

const AIR_CONFS: AirSeed[] = [
  {
    id: 'b737-800',
    name: 'B737-800 (협동체)',
    shortName: 'B737-800',
    classLabel: '이코노미',
    vehicle: '보잉 737-800 · 3-3 이코노미 (대표 31열 186석)',
    configNote:
      '협동체 3-3 배열 대표 31열 186석. 피치 약 30 in(760mm) · 좌석 폭 약 17 in(430mm). 오버윙 비상구 12~13열, 날개 구간 9~22열, 엔진 8~12열. 저비용항공사 계열 배열을 대표값으로 사용했습니다.',
    pitchMm: 760,
    widthMm: 430,
    aisleWidthMm: 480,
    reclineDeg: 13,
    reclineLabel: '약 3 in (7.6 cm)',
    columns: COL_3X3,
    rows: 31,
    rowStartNumber: 1,
    lengthM: 27.0,
    interiorWidthM: 3540,
    interiorHeightM: 2200,
    air: {
      narrowBody: true,
      exitRows: [12, 13],
      doorRows: [1, 31],
      wingRows: [9, 22],
      engineRows: [8, 12],
      lavAftCount: 2,
      lavFrontCount: 1,
      galleyFront: true,
      windowSpec: AIR_WINDOW_NARROW,
    },
    features: [
      '3-3 · 186석 · 피치 약 760mm(30 in) · 폭 약 430mm(17 in)',
      '오버윙 비상구 12~13열 (레그룸 +20cm)',
      '날개 9~22열 · 엔진 8~12열 · 앞 갤리/화장실 · 뒤 화장실 2곳',
    ],
    notes: [
      '항공사별 좌석 배열이 크게 다릅니다(예: 138석 2-2 비즈니스 + 3-3 이코노미, 피치 29~33 in).',
      '비상구 열·화장실·갤리 위치는 항공사 도면에 따라 달라질 수 있습니다.',
    ],
    sourceNote: '보잉 737-800 공개 제원(객실 폭 3.54m · 창문 간격 약 0.53m)과 항공사 좌석 배치표의 대표 이코노미 제원(피치 29~31 in · 폭 17 in · 오버윙 비상구)을 종합한 대표 모델입니다.',
  },
  {
    id: 'a321neo',
    name: 'A321neo (협동체)',
    shortName: 'A321neo',
    classLabel: '이코노미',
    vehicle: '에어버스 A321neo · 3-3 이코노미 (대표 32열 192석)',
    configNote:
      '협동체 3-3 배열 대표 32열 192석. Airspace 객실(폭 3.70m) · 피치 약 31 in(790mm) · 좌석 폭 약 18 in(460mm). 오버윙 비상구 15~16열, 날개 11~24열, 엔진 10~14열.',
    pitchMm: 790,
    widthMm: 460,
    aisleWidthMm: 500,
    reclineDeg: 13,
    reclineLabel: '약 3 in (7.6 cm)',
    columns: COL_3X3,
    rows: 32,
    rowStartNumber: 1,
    lengthM: 28.0,
    interiorWidthM: 3700,
    interiorHeightM: 2250,
    air: {
      narrowBody: true,
      exitRows: [15, 16],
      doorRows: [1, 32],
      wingRows: [11, 24],
      engineRows: [10, 14],
      lavAftCount: 2,
      lavFrontCount: 1,
      galleyFront: true,
      windowSpec: AIR_WINDOW_NARROW,
    },
    features: [
      '3-3 · 192석 · 피치 약 790mm(31 in) · 폭 약 460mm(18 in)',
      '오버윙 비상구 15~16열 (레그룸 +20cm)',
      '날개 11~24열 · 엔진 10~14열 · 앞 갤리/화장실 · 뒤 화장실 2곳',
    ],
    notes: [
      '항공사별 좌석 수 165~236석, 피치 28~34 in로 차이가 큽니다.',
      '오버윙 비상구 창문은 일반 창보다 작고 위치가 낮은 기종이 있습니다.',
    ],
    sourceNote: '에어버스 A321neo 공개 제원(Airspace 객실 폭 3.70m · 창문 간격 약 0.53m)과 항공사 좌석 배치표(피치 30~31 in · 폭 17.5~18 in · 오버윙 비상구)를 종합한 대표 모델입니다.',
  },
  {
    id: 'b777-300er',
    name: 'B777-300ER (광동체)',
    shortName: 'B777-300ER',
    classLabel: '이코노미',
    vehicle: '보잉 777-300ER · 3-3-3 이코노미 (21~48열 252석)',
    configNote:
      '광동체 3-3-3 배열 이코노미 21~48열 252석. 피치 약 33 in(840mm) · 좌석 폭 약 18 in(460mm). 오버윙 비상구 37~38열, 날개 26~44열, 엔진 27~32열. 앞 갤리·뒤 화장실 4곳.',
    pitchMm: 840,
    widthMm: 460,
    aisleWidthMm: 520,
    reclineDeg: 14,
    reclineLabel: '약 3~4 in (9 cm)',
    columns: COL_3X3X3,
    rows: 28,
    rowStartNumber: 21,
    lengthM: 37.0,
    interiorWidthM: 5870,
    interiorHeightM: 2300,
    air: {
      narrowBody: false,
      exitRows: [37, 38],
      doorRows: [21, 37, 38, 48],
      wingRows: [26, 44],
      engineRows: [27, 32],
      lavAftCount: 4,
      lavFrontCount: 0,
      galleyFront: true,
      windowSpec: AIR_WINDOW_WIDE,
    },
    features: [
      '3-3-3 · 252석(21~48열) · 피치 약 840mm(33 in) · 폭 약 460mm(18 in)',
      '오버윙 비상구 37~38열 (레그룸 +20cm)',
      '날개 26~44열 · 엔진 27~32열 · 앞 갤리 · 뒤 화장실 4곳',
      '통로 2개(A-C / D-F / G-J)',
    ],
    notes: [
      '항공사·좌석 등급별로 3-4-3(10열)이나 3-3-3(9열) 등 배열이 다릅니다.',
      '이코노미 구간(21열~)만 모델링하며 앞쪽 비즈니스·퍼스트 구간은 생략했습니다.',
    ],
    sourceNote: '보잉 777-300ER 공개 제원(객실 폭 5.87m · 창문 간격 약 0.53m)과 항공사 좌석 배치표(이코노미 3-3-3 · 피치 33 in · 폭 18 in · 오버윙 비상구)를 종합한 대표 모델입니다.',
  },
  {
    id: 'a350-900',
    name: 'A350-900 (광동체)',
    shortName: 'A350-900',
    classLabel: '이코노미',
    vehicle: '에어버스 A350-900 · 3-3-3 이코노미 (11~40열 270석)',
    configNote:
      '광동체 3-3-3 배열 이코노미 11~40열 270석. 피치 약 33 in(840mm) · 좌석 폭 약 18 in(460mm). 오버윙 비상구 27~28열, 날개 18~32열, 엔진 17~22열. 앞 갤리·뒤 화장실 4곳.',
    pitchMm: 840,
    widthMm: 460,
    aisleWidthMm: 500,
    reclineDeg: 14,
    reclineLabel: '약 3~4 in (9 cm)',
    columns: COL_3X3X3,
    rows: 30,
    rowStartNumber: 11,
    lengthM: 39.0,
    interiorWidthM: 5610,
    interiorHeightM: 2300,
    air: {
      narrowBody: false,
      exitRows: [27, 28],
      doorRows: [11, 27, 28, 40],
      wingRows: [18, 32],
      engineRows: [17, 22],
      lavAftCount: 4,
      lavFrontCount: 0,
      galleyFront: true,
      windowSpec: AIR_WINDOW_WIDE,
    },
    features: [
      '3-3-3 · 270석(11~40열) · 피치 약 840mm(33 in) · 폭 약 460mm(18 in)',
      '오버윙 비상구 27~28열 (레그룸 +20cm)',
      '날개 18~32열 · 엔진 17~22열 · 앞 갤리 · 뒤 화장실 4곳',
      '통로 2개(A-C / D-F / G-J)',
    ],
    notes: [
      '항공사별 좌석 수·피치(31~34 in)와 비상구 위치가 다릅니다.',
      '이코노미 구간(11열~)만 모델링하며 앞쪽 비즈니스 구간은 생략했습니다.',
    ],
    sourceNote: '에어버스 A350-900 공개 제원(객실 폭 5.61m · 창문 간격 약 0.53m)과 항공사 좌석 배치표(이코노미 3-3-3 · 피치 31~33 in · 폭 18 in)를 종합한 대표 모델입니다.',
  },
];

function railConfig(seed: RailSeed): TransportConfigDef {
  return {
    ...seed,
    mode: 'rail',
    operator: '한국철도공사 · SR (고속철도)',
    rowStartNumber: 1,
    floorAboveGroundM: 1.15,
    wallGapM: 0.2,
    frontOffsetM: 1.05,
    rearOffsetM: 0.6,
    dataBasis: '공개 제원·좌석배치도 기반 대표 모델',
  };
}

function busConfig(seed: BusSeed): TransportConfigDef {
  return {
    ...seed,
    mode: 'bus',
    operator: '고속버스 (KOBUS 예매 기준)',
    rowStartNumber: 1,
    floorAboveGroundM: 1.05,
    wallGapM: 0.12,
    frontOffsetM: seed.bus.busStyle === 'premium' ? 1.35 : 1.2,
    rearOffsetM: 0.55,
    dataBasis: '공개 제원·예매 좌석배치 기반 대표 모델',
  };
}

function airConfig(seed: AirSeed): TransportConfigDef {
  return {
    ...seed,
    mode: 'air',
    operator: '항공사별 운항 사양 상이',
    floorAboveGroundM: 2.6,
    wallGapM: 0.1,
    frontOffsetM: 0.55,
    rearOffsetM: 0.75,
    dataBasis: '기종 공개 제원 기반 대표 모델',
  };
}

export const TRANSPORT_CONFIGS: TransportConfigDef[] = [
  ...RAIL_CONFS.map(railConfig),
  ...BUS_CONFS.map(busConfig),
  ...AIR_CONFS.map(airConfig),
];

export const DEFAULT_TRANSPORT_CONFIG: Record<VehicleMode, string> = {
  rail: 'ktx1-general',
  bus: 'bus-deluxe',
  air: 'b737-800',
};

const configById = new Map<string, TransportConfigDef>(
  TRANSPORT_CONFIGS.map((c) => [c.id, c]),
);

export function getTransportConfig(id: string | null | undefined): TransportConfigDef | null {
  if (!id) return null;
  return configById.get(id) ?? null;
}

export function getTransportConfigsForMode(mode: VehicleMode): TransportConfigDef[] {
  return TRANSPORT_CONFIGS.filter((c) => c.mode === mode);
}

// ---------------------------------------------------------------------------
// Layout generation (pure data → seat list, window list, specials)
// ---------------------------------------------------------------------------

interface SeatRowGeometry {
  rowNumber: number;
  z: number;
  pitchMm: number;
  exitRow: boolean;
}

function blockOrder(cols: ColumnDef[]): ColumnDef[][] {
  const order: Array<'left' | 'center' | 'right'> = ['left', 'center', 'right'];
  return order
    .map((b) => cols.filter((c) => c.block === b))
    .filter((arr) => arr.length > 0);
}

function computeColumnXs(
  config: TransportConfigDef,
  columns: ColumnDef[],
): { xs: number[]; aisleCenters: number[] } {
  const w = config.widthMm / 1000;
  const aisle = config.aisleWidthMm / 1000;
  const blocks = blockOrder(columns);
  const seatTotal = columns.length * w;
  const aisleTotal = Math.max(0, blocks.length - 1) * aisle;
  const innerHalf = config.interiorWidthM / 2000 - 0.045;
  const wallGap = Math.max(0.02, (innerHalf * 2 - seatTotal - aisleTotal) / 2);

  let cursor = -innerHalf + wallGap;
  const xs: number[] = [];
  const aisleCenters: number[] = [];
  blocks.forEach((block, bi) => {
    for (let i = 0; i < block.length; i++) {
      xs.push(cursor + w / 2);
      cursor += w;
    }
    if (bi < blocks.length - 1) {
      aisleCenters.push(cursor + aisle / 2);
      cursor += aisle;
    }
  });
  return { xs, aisleCenters };
}

function pushWindowsInSpan(
  out: TransportWindow[],
  fromZ: number,
  toZ: number,
  maxWindowWidth: number,
): void {
  const span = toZ - fromZ;
  if (span < 0.55) return;
  const n = Math.max(1, Math.round(span / maxWindowWidth));
  const mullion = n > 1 ? 0.07 : 0;
  const gapTotal = (n - 1) * mullion;
  // If the span cannot fit the mullions, fall back to a single window
  const width = span - gapTotal;
  if (width < 0.4) {
    out.push({ z: (fromZ + toZ) / 2, width: Math.max(0.4, span), kind: 'window' });
    return;
  }
  const winW = width / n;
  let cursor = fromZ;
  for (let i = 0; i < n; i++) {
    out.push({ z: cursor + winW / 2, width: winW, kind: 'window' });
    cursor += winW + mullion;
  }
}

function generateRailWindows(
  config: TransportConfigDef,
  rows: SeatRowGeometry[],
  zFront: number,
  zRear: number,
): TransportWindow[] {
  const out: TransportWindow[] = [];
  const rail = config.rail!;
  const pitch = config.pitchMm / 1000;

  if (rail.pillarRows.length > 0) {
    const pillarHalf = 0.21;
    const pillarZs = rail.pillarRows
      .map((r) => rows.find((x) => x.rowNumber === r)?.z)
      .filter((z): z is number => z !== undefined)
      .sort((a, b) => a - b);

    // Opening before the first pillar (only when the first pillar is far enough from the front wall)
    const first = pillarZs[0];
    if (first !== undefined) {
      pushWindowsInSpan(out, zFront + 0.4, first - pillarHalf, 1.6);
    }
    for (let i = 0; i < pillarZs.length - 1; i++) {
      pushWindowsInSpan(out, pillarZs[i] + pillarHalf, pillarZs[i + 1] - pillarHalf, 1.6);
    }
    const last = pillarZs[pillarZs.length - 1];
    if (last !== undefined) {
      pushWindowsInSpan(out, last + pillarHalf, zRear - 0.4, 1.6);
    }
    return out;
  }

  // No verified pillar list: one window per two rows, split at the halfway pillar
  let i = 0;
  while (i < rows.length) {
    const r1 = rows[i];
    const r2 = rows[i + 1];
    if (r2) {
      const width = Math.min(1.72, Math.max(1.0, pitch * 2 - 0.36));
      out.push({ z: (r1.z + r2.z) / 2, width, kind: 'window' });
      i += 2;
    } else {
      const width = Math.min(1.25, Math.max(0.7, pitch - 0.16));
      out.push({ z: r1.z, width, kind: 'window' });
      i += 1;
    }
  }
  return out;
}

function generateBusWindows(
  config: TransportConfigDef,
  rows: SeatRowGeometry[],
  zFront: number,
): TransportWindow[] {
  const out: TransportWindow[] = [];
  const premium = config.bus?.busStyle === 'premium';
  const period = premium ? 2.0 : 1.85;
  const width = premium ? 1.72 : 1.55;
  const lastZ = rows[rows.length - 1]?.z ?? zFront + 4;
  let z = zFront + 1.05 + width / 2;
  while (z - width / 2 < lastZ + 0.7) {
    out.push({ z, width, kind: 'window' });
    z += period;
  }
  return out;
}

function generateAirWindows(
  config: TransportConfigDef,
  rows: SeatRowGeometry[],
  zFront: number,
): TransportWindow[] {
  const out: TransportWindow[] = [];
  const air = config.air!;
  const spec = air.windowSpec;
  const rowZ = (n: number): number => rows.find((r) => r.rowNumber === n)?.z ?? zFront;
  const exitZs = air.exitRows.map(rowZ);
  const doorZs = air.doorRows.map(rowZ);
  const firstZ = rows[0].z - 0.34;
  const lastZ = rows[rows.length - 1].z + 0.62;

  for (let z = firstZ; z <= lastZ; z += spec.pitchM) {
    const nearDoor = doorZs.some((dz) => Math.abs(z - dz) <= spec.doorClearanceM);
    const nearExit = exitZs.some((ez) => Math.abs(z - ez) <= 0.46);
    if (nearExit) {
      // Overwing exit hatch: a smaller opening replaces windows around the exit row
      const isHatch = exitZs.some((ez) => Math.abs(z - ez) <= 0.27);
      if (isHatch) out.push({ z, width: 0.19, kind: 'exit-hatch' });
      continue;
    }
    if (nearDoor) continue;
    out.push({ z, width: spec.widthM, kind: 'window' });
  }
  return out;
}

function classifyRailWindow(
  seatZ: number,
  rowNumber: number,
  windows: TransportWindow[],
  pillarRows: number[],
): { rel: WindowRelation; label: string; note: string } {
  if (pillarRows.includes(rowNumber)) {
    return {
      rel: 'none',
      label: '창문 기둥(벽면)',
      note: '공개 자료 기준 창문 기둥에 걸리는 열입니다. 창밖 풍경 대신 벽면이 보입니다.',
    };
  }
  let bestEdge = Infinity;
  let inside = false;
  for (const w of windows) {
    const half = w.width / 2;
    if (Math.abs(seatZ - w.z) <= half + 0.03) {
      inside = true;
      break;
    }
    const edge = Math.abs(seatZ - w.z) - half;
    if (edge < bestEdge) bestEdge = edge;
  }
  if (inside) {
    return { rel: 'window', label: '창문 정면', note: '창문이 좌석 옆에 바로 있습니다.' };
  }
  if (bestEdge <= 0.18) {
    return { rel: 'partial', label: '창문 가장자리', note: '창문 가장자리에 걸쳐 창밖 시야가 일부 제한됩니다.' };
  }
  return { rel: 'none', label: '벽면', note: '이 열은 창문이 없습니다.' };
}

function classifyBusWindow(
  seatZ: number,
  windows: TransportWindow[],
): { rel: WindowRelation; label: string; note: string } {
  let bestEdge = Infinity;
  for (const w of windows) {
    const half = w.width / 2;
    if (Math.abs(seatZ - w.z) <= half + 0.03) {
      return { rel: 'window', label: '대형 창문 정면', note: '버스 대형 창문이 좌석 옆에 바로 있습니다.' };
    }
    const edge = Math.abs(seatZ - w.z) - half;
    if (edge < bestEdge) bestEdge = edge;
  }
  if (bestEdge <= 0.18) {
    return { rel: 'partial', label: '창문 기둥 경계', note: '창문과 창문 사이 기둥에 걸쳐 창밖 시야가 일부 가려집니다.' };
  }
  return {
    rel: 'none',
    label: '창문 기둥(벽면)',
    note: '창가 좌석이지만 창문 사이 기둥·벽면에 걸립니다.',
  };
}

function classifyAirWindow(
  seatZ: number,
  rowNumber: number,
  windows: TransportWindow[],
  air: AirExtras,
): { rel: WindowRelation; label: string; note: string } {
  if (air.exitRows.includes(rowNumber)) {
    return {
      rel: 'partial',
      label: '오버윙 비상구 해치',
      note: '비상구 해치 창은 일반 창문보다 작고 위치가 다릅니다. 비상구 열이라 앞 공간은 넓습니다.',
    };
  }
  let nearest: TransportWindow | null = null;
  let bestD = Infinity;
  for (const w of windows) {
    if (w.kind !== 'window') continue;
    const d = Math.abs(seatZ - w.z);
    if (d < bestD) {
      bestD = d;
      nearest = w;
    }
  }
  if (!nearest) {
    return { rel: 'none', label: '창문 없음 (벽면)', note: '이 구간에는 창문이 없습니다.' };
  }
  const diff = seatZ - nearest.z;
  const cm = Math.round(Math.abs(diff) * 100);
  const dir = diff > 0 ? '앞쪽' : '뒤쪽';
  if (bestD <= 0.17) {
    return { rel: 'window', label: '창문 정면', note: '창문이 좌석 바로 옆에 정렬되어 있습니다.' };
  }
  if (bestD <= 0.33) {
    return {
      rel: 'window',
      label: '창문 (약간 어긋남)',
      note: `창문 중심이 좌석보다 ${cm}cm ${dir}으로 치우쳐 있습니다.`,
    };
  }
  if (bestD <= 0.52) {
    return {
      rel: 'partial',
      label: '창문 가장자리',
      note: `창문이 좌석보다 ${cm}cm ${dir}에 있어 몸을 기울여야 창밖이 보입니다.`,
    };
  }
  return {
    rel: 'none',
    label: '창문 없음 (벽면)',
    note: '출입문·구조물 구간이라 이 창가석 앞에는 창문이 없습니다.',
  };
}

function buildSeatRowGeometry(config: TransportConfigDef): {
  rows: SeatRowGeometry[];
  zFront: number;
  zRear: number;
  lengthM: number;
} {
  const pitch = config.pitchMm / 1000;
  const exitExtra = 0.2;
  const isAir = config.mode === 'air';
  const exitSet = new Set(isAir ? config.air!.exitRows : []);

  // Relative layout first (row 1 at 0), then center it.
  const rows: SeatRowGeometry[] = [];
  let z = 0;
  for (let i = 0; i < config.rows; i++) {
    const rowNumber = config.rowStartNumber + i;
    const exitRow = exitSet.has(rowNumber);
    const rowPitch = pitch + (exitRow && i > 0 ? exitExtra : 0);
    if (i > 0) z += rowPitch;
    rows.push({
      rowNumber,
      z,
      pitchMm: Math.round(rowPitch * 1000),
      exitRow,
    });
  }
  const lastRow = rows[rows.length - 1];
  const front = config.frontOffsetM;
  const needed = front + lastRow.z + config.rearOffsetM;
  const lengthM = Math.max(config.lengthM, needed);
  const zFrontFinal = -lengthM / 2;
  const row1Z = zFrontFinal + front + (lengthM - needed) / 2;
  for (const r of rows) r.z += row1Z;
  return {
    rows,
    zFront: zFrontFinal,
    zRear: zFrontFinal + lengthM,
    lengthM,
  };
}

function makeBadge(label: string, tone: Badge['tone']): Badge {
  return { label, tone };
}

function sideLabelOf(kind: SeatSide, singleSeat: boolean): string {
  if (singleSeat) return '1인 독립석(창가)';
  if (kind === 'window') return '창가석';
  if (kind === 'aisle') return '통로석';
  return '가운데석';
}

function generateLayout(config: TransportConfigDef): TransportLayout {
  const { rows, zFront, zRear, lengthM } = buildSeatRowGeometry(config);
  const seatW = config.widthMm / 1000;
  const halfW = config.interiorWidthM / 2000;

  // Windows (side walls share the same window positions)
  let windows: TransportWindow[];
  if (config.mode === 'rail') {
    windows = generateRailWindows(config, rows, zFront, zRear);
  } else if (config.mode === 'bus') {
    windows = generateBusWindows(config, rows, zFront);
  } else {
    windows = generateAirWindows(config, rows, zFront);
  }

  // Column x positions for normal rows
  const normalColumns = config.columns;
  const { xs, aisleCenters } = computeColumnXs(config, normalColumns);
  const mainAisleCenter = aisleCenters[0] ?? 0;

  const seats: TransportSeatInfo[] = [];
  const seatByCode = new Map<string, TransportSeatInfo>();
  const specials: TransportSpecial[] = [];

  const rowByNumber = new Map<number, SeatRowGeometry>();
  for (const r of rows) rowByNumber.set(r.rowNumber, r);

  const lastRowNumber = rows[rows.length - 1].rowNumber;
  const firstRowNumber = rows[0].rowNumber;

  // ---- Facing rules (rail only) ----
  const ktx1BackwardRows = new Set<number>([4, 6, 8, 12, 13, 14]);

  // ---- Bus seat numbering helpers ----
  const bus = config.bus;
  const isBus = config.mode === 'bus';
  let busSeatCounter = 0;

  const addSeat = (
    rowNumber: number,
    col: ColumnDef,
    x: number,
    z: number,
    code: string,
    override?: {
      side?: SeatSide;
      singleSeat?: boolean;
    },
  ): void => {
    const rowGeom = rowByNumber.get(rowNumber)!;
    const kind: SeatSide = override?.side ?? col.kind;
    const singleSeat = override?.singleSeat ?? kind === 'single';
    const windowSided = kind === 'window' || singleSeat;
    let facing: SeatFacing = -1;
    if (config.mode === 'rail' && config.rail?.facingPattern === 'ktx1-mixed') {
      facing = ktx1BackwardRows.has(rowNumber) ? 1 : -1;
    }
    const directionLabel: '순방향' | '역방향' = facing === -1 ? '순방향' : '역방향';

    const pitchMm = rowGeom.pitchMm;

    // Window relation
    let windowRel: WindowRelation = 'not-applicable';
    let windowLabel = '—';
    let windowNote = '';
    if (windowSided) {
      if (config.mode === 'rail') {
        const c = classifyRailWindow(z, rowNumber, windows, config.rail?.pillarRows ?? []);
        windowRel = c.rel;
        windowLabel = c.label;
        windowNote = c.note;
      } else if (config.mode === 'bus') {
        const c = classifyBusWindow(z, windows);
        windowRel = c.rel;
        windowLabel = c.label;
        windowNote = c.note;
      } else {
        const c = classifyAirWindow(z, rowNumber, windows, config.air!);
        windowRel = c.rel;
        windowLabel = c.label;
        windowNote = c.note;
      }
    } else {
      windowLabel = kind === 'middle' ? '가운데석' : '통로석';
      windowNote = kind === 'middle' ? '창가·통로 모두 아님' : '창가 아님 (통로 쪽)';
    }

    // Outlet
    let outlet = false;
    let outletNote = '';
    if (config.mode === 'rail') {
      const rail = config.rail!;
      if (rail.outletMode === 'all-seats') {
        outlet = true;
        outletNote = rail.outletNote;
      } else if (rail.outletMode === 'wall-rows') {
        outlet = rail.wallOutletRows.includes(rowNumber);
        outletNote = outlet
          ? rail.outletNote
          : `${rail.wallOutletRows.join('·')}열 벽면 콘센트 (이 열은 별도 콘센트 없음)`;
      }
    } else if (config.mode === 'bus') {
      if (bus?.busStyle === 'premium') {
        outlet = true;
        outletNote = '좌석별 USB·C타입 충전 (일부 220V)';
      } else if (bus?.busStyle === 'deluxe') {
        outlet = true;
        outletNote = '좌석별 USB 충전 단자 (차량·운송사별 상이)';
      } else {
        outlet = false;
        outletNote = '차량·노선별 상이 (일부 차량 USB 있음)';
      }
    } else {
      outlet = false;
      outletNote = '항공사·기종 연식별 상이 (AC/USB)';
    }

    // Table
    let tableNote = '';
    if (config.mode === 'rail') {
      const bay = config.rail?.tableBayRows.find(
        ([a, b]) => a === rowNumber || b === rowNumber,
      );
      if (bay) {
        tableNote = `${bay[0]}·${bay[1]}열 4인 동반석 테이블 (마주보기)`;
      } else {
        tableNote = '앞좌석 접이식 테이블';
      }
    } else if (config.mode === 'bus') {
      if (bus?.busStyle === 'premium') {
        tableNote = '개인 테이블 · 독서등';
      } else {
        tableNote = bus?.busStyle === 'deluxe' ? '등받이 접이식 테이블(차량별)' : '등받이 접이식 테이블(일부)';
      }
    } else {
      const isFirst = rowNumber === firstRowNumber;
      tableNote = isFirst ? '벽면 접이식 트레이 테이블(벌크헤드)' : '앞좌석 접이식 트레이 테이블';
    }

    // Exit row / wing / bulkhead / rear
    const exitRow = config.mode === 'air' && rowGeom.exitRow;
    let exitNote = '';
    if (exitRow) {
      exitNote = '오버윙 비상구 열 — 앞 공간 여유(피치 +20cm), 창가석은 비상구 해치·날개 바로 아래';
    }

    let overWing = false;
    let wingNote = '';
    if (config.mode === 'air') {
      const air = config.air!;
      const [w0, w1] = air.wingRows;
      const [e0, e1] = air.engineRows;
      const inWing = rowNumber >= w0 && rowNumber <= w1;
      const inEngine = rowNumber >= e0 && rowNumber <= e1;
      overWing = inWing;
      if (inWing) {
        if (inEngine) {
          wingNote = windowSided
            ? '날개·엔진 바로 위 — 창밖 하단 시야 대부분이 날개와 엔진에 가립니다'
            : '날개·엔진 구간 (엔진 소음 구역)';
        } else {
          wingNote = windowSided
            ? '날개 위 — 날개 표면·플랩이 하단 시야를 가립니다'
            : '날개 위 구간 (창가석 하단 시야 가림)';
        }
      } else if (rowNumber < w0) {
        const d = w0 - rowNumber;
        if (d <= 2) {
          wingNote = windowSided
            ? '날개 앞쪽 — 뒤아래로 날개 앞전·엔진이 보입니다'
            : '날개 앞쪽 구간';
        } else {
          wingNote = windowSided ? '날개 없음 — 하늘·지평선·지상 시야 열림' : '날개 앞쪽 구간';
        }
      } else {
        const d = rowNumber - w1;
        if (d <= 2) {
          wingNote = windowSided
            ? '날개 뒤쪽 — 뒤쪽으로 날개 뒷전이 보입니다'
            : '날개 뒤쪽 구간';
        } else {
          wingNote = windowSided ? '날개 없음 — 하늘·지평선·지상 시야 열림' : '날개 뒤쪽 구간';
        }
      }
    }

    const bulkhead = config.mode === 'air' && rowNumber === firstRowNumber;
    const bulkheadNote = bulkhead
      ? '벌크헤드(앞벽) 첫 열 — 앞좌석 없음, 트레이 테이블은 벽면·팔걸이, 발 공간은 벽까지'
      : '';

    const rearRow = rowNumber === lastRowNumber;
    let rearNote = '';
    if (rearRow) {
      if (config.mode === 'bus') {
        rearNote = '맨 뒷열 — 등받이 벽에 밀착해 리클라이닝이 제한되고 발 공간이 좁습니다(차종별 차이)';
      } else if (config.mode === 'rail') {
        rearNote = '후미 열 — 뒤쪽 벽·출입문 인접';
      } else {
        rearNote = '후미 열 — 뒤쪽 화장실·갤리 인접';
      }
    }

    // Noise
    let noiseLabel = '객실 중앙';
    if (config.mode === 'air') {
      const air = config.air!;
      const [e0, e1] = air.engineRows;
      if (rowNumber >= e0 && rowNumber <= e1) {
        noiseLabel = '엔진 소음 구역 (엔진 인접)';
      } else if (rowNumber >= lastRowNumber - 1) {
        noiseLabel = '후미 — 갤리·화장실 인접';
      } else if (rowNumber <= firstRowNumber) {
        noiseLabel = '앞벽·갤리 인접';
      } else {
        noiseLabel = '일반 구역';
      }
    } else if (config.mode === 'bus') {
      if (rowNumber <= rows[0].rowNumber + 1) {
        noiseLabel = '운전석·전면부 (엔진 소음 상대적)';
      } else if (rowNumber >= lastRowNumber - 1) {
        noiseLabel = '후부 — 리어 엔진룸 인접';
      } else {
        noiseLabel = '객실 중앙';
      }
    } else if (rowNumber === firstRowNumber || rowNumber === lastRowNumber) {
      noiseLabel = '출입문·객차 연결부 인접 (소음 상대적 높음)';
    } else {
      noiseLabel = '객실 중앙 — 비교적 정숙';
    }

    // Near lavatory / galley (aircraft)
    let nearLavatory = false;
    let nearGalley = false;
    if (config.mode === 'air') {
      const air = config.air!;
      if (air.lavAftCount > 0 && rowNumber >= lastRowNumber - 1) nearLavatory = true;
      if (air.lavFrontCount > 0 && rowNumber <= firstRowNumber + 1) nearLavatory = true;
      if (air.galleyFront && rowNumber === firstRowNumber) nearGalley = true;
    }

    // Badges
    const badges: Badge[] = [];
    if (config.mode === 'rail') {
      badges.push(
        facing === -1
          ? makeBadge('순방향', 'good')
          : makeBadge('역방향', 'warn'),
      );
    }
    if (singleSeat) badges.push(makeBadge('1인 독립석', 'good'));
    if (windowSided) {
      if (windowRel === 'window') badges.push(makeBadge(windowLabel, 'good'));
      else if (windowRel === 'partial') badges.push(makeBadge(windowLabel, 'warn'));
      else if (windowRel === 'none') badges.push(makeBadge(windowLabel, 'warn'));
    }
    if (config.mode === 'rail' && config.rail?.tableBayRows.some(([a, b]) => a === rowNumber || b === rowNumber)) {
      badges.push(makeBadge('4인 테이블', 'neutral'));
    }
    if (exitRow) badges.push(makeBadge('비상구 열', 'good'));
    if (overWing && windowSided) badges.push(makeBadge('날개 구간', 'warn'));
    if (outlet) badges.push(makeBadge('콘센트·USB', 'good'));
    if (bulkhead) badges.push(makeBadge('벌크헤드', 'neutral'));
    if (rearRow && config.mode === 'bus') badges.push(makeBadge('맨 뒷열', 'warn'));
    if (config.mode === 'bus' && bus?.wheelRows.includes(rowNumber) && windowSided) {
      badges.push(makeBadge('휠하우스 인접', 'warn'));
    }
    if (config.mode === 'bus' && bus?.busStyle === 'premium') {
      badges.push(makeBadge('커튼·개인 모니터', 'good'));
    }
    if (nearLavatory) badges.push(makeBadge('화장실 인접', 'warn'));
    if (nearGalley) badges.push(makeBadge('갤리 인접', 'warn'));

    // Bus wheelhouse note
    let wheelNote = '';
    if (config.mode === 'bus' && bus?.wheelRows.includes(rowNumber) && windowSided) {
      wheelNote = '뒤바퀴 휠하우스 위 — 좌석 트레이가 올라가 있고 발 공간이 좁습니다';
    }

    const notesParts = [sideLabelOf(kind, singleSeat)];
    if (config.mode === 'rail') notesParts.push(directionLabel);
    if (windowSided) notesParts.push(windowLabel);
    else notesParts.push(windowLabel);
    if (outlet) notesParts.push('콘센트');
    const summary = notesParts.join(' · ');

    const seat: TransportSeatInfo = {
      id: `${config.id}-${code}`,
      code,
      row: rowNumber,
      colKey: col.key,
      x,
      y: 0,
      z,
      facing,
      directionLabel,
      side: kind,
      sideLabel: sideLabelOf(kind, singleSeat),
      pitchMm,
      widthMm: config.widthMm,
      seatClass: config.classLabel,
      windowRel,
      windowLabel,
      windowNote: wheelNote ? `${windowNote} ${wheelNote}`.trim() : windowNote,
      outlet,
      outletNote,
      tableNote,
      exitRow,
      exitNote,
      overWing,
      wingNote,
      bulkhead,
      bulkheadNote,
      rearRow,
      rearNote,
      noiseLabel,
      nearLavatory,
      nearGalley,
      singleSeat,
      windowSided,
      badges,
      summary,
    };
    seats.push(seat);
    seatByCode.set(code, seat);
  };

  // ---- Seat generation per mode ----
  if (isBus) {
    const lastMode = bus?.lastRowMode ?? 'normal';
    for (let ri = 0; ri < rows.length; ri++) {
      const rowGeom = rows[ri];
      const isLast = ri === rows.length - 1;
      if (!isLast || lastMode === 'normal') {
        for (let ci = 0; ci < normalColumns.length; ci++) {
          busSeatCounter += 1;
          addSeat(rowGeom.rowNumber, normalColumns[ci], xs[ci], rowGeom.z, String(busSeatCounter));
        }
      } else if (lastMode === 'five') {
        // 2+2 last row: left window, left aisle, center, right aisle, right window
        const layout: Array<{ x: number; kind: SeatSide }> = [
          { x: xs[0], kind: 'window' },
          { x: xs[1], kind: 'aisle' },
          { x: mainAisleCenter, kind: 'middle' },
          { x: xs[2], kind: 'aisle' },
          { x: xs[3], kind: 'window' },
        ];
        for (const item of layout) {
          busSeatCounter += 1;
          addSeat(
            rowGeom.rowNumber,
            { key: 'LR', kind: item.kind, block: 'center' },
            item.x,
            rowGeom.z,
            String(busSeatCounter),
            { side: item.kind === 'middle' ? 'middle' : item.kind },
          );
        }
      } else {
        // 'four' (deluxe 28석): left window, left aisle, center, right single
        const layout: Array<{ x: number; kind: SeatSide; single?: boolean }> = [
          { x: xs[0], kind: 'window' },
          { x: xs[1], kind: 'aisle' },
          { x: mainAisleCenter, kind: 'middle' },
          { x: xs[2], kind: 'single', single: true },
        ];
        for (const item of layout) {
          busSeatCounter += 1;
          addSeat(
            rowGeom.rowNumber,
            { key: 'LR', kind: item.kind, block: 'center' },
            item.x,
            rowGeom.z,
            String(busSeatCounter),
            {
              side: item.kind === 'middle' ? 'middle' : item.kind,
              singleSeat: item.single ?? false,
            },
          );
        }
      }
    }
  } else {
    for (const rowGeom of rows) {
      for (let ci = 0; ci < normalColumns.length; ci++) {
        const col = normalColumns[ci];
        const code = `${rowGeom.rowNumber}${col.key}`;
        addSeat(rowGeom.rowNumber, col, xs[ci], rowGeom.z, code);
      }
    }
  }

  // ---- Specials for the 3D builder ----
  const rowZ = (n: number): number => rowByNumber.get(n)?.z ?? 0;

  if (config.mode === 'rail') {
    const rail = config.rail!;
    for (const r of rail.tableBayRows) {
      const za = rowZ(r[0]);
      const zb = rowZ(r[1]);
      specials.push({
        kind: 'table',
        label: `${r[0]}·${r[1]}열 동반석 테이블`,
        side: 'center',
        x: 0,
        y: 0.74,
        z: (za + zb) / 2,
        w: seatW * 2,
        h: 0.05,
        d: 0.45,
      });
    }
    for (const r of rail.sideDoorRows) {
      const z = rowZ(r) + (r === firstRowNumber ? -0.52 : 0.52);
      specials.push({
        kind: 'door',
        label: `${r}열 승강문`,
        side: 'left',
        x: -halfW,
        y: 1.02,
        z,
        w: 0.06,
        h: 1.95,
        d: 0.95,
      });
      specials.push({
        kind: 'door',
        label: `${r}열 승강문`,
        side: 'right',
        x: halfW,
        y: 1.02,
        z,
        w: 0.06,
        h: 1.95,
        d: 0.95,
      });
    }
    specials.push({
      kind: 'bulkhead',
      label: '앞쪽 객차 연결문',
      side: 'center',
      x: 0,
      y: 1.05,
      z: zFront + 0.02,
      w: 1.0,
      h: 2.05,
      d: 0.05,
    });
    specials.push({
      kind: 'bulkhead',
      label: '뒤쪽 객차 연결문',
      side: 'center',
      x: 0,
      y: 1.05,
      z: zRear - 0.02,
      w: 1.0,
      h: 2.05,
      d: 0.05,
    });
  } else if (config.mode === 'bus') {
    specials.push({
      kind: 'driver',
      label: '운전석',
      side: 'left',
      x: -halfW + 0.75,
      y: 0.55,
      z: zFront + 0.72,
      w: 0.62,
      h: 1.1,
      d: 0.62,
    });
    specials.push({
      kind: 'door',
      label: '출입문',
      side: 'right',
      x: halfW,
      y: 1.0,
      z: zFront + 0.78,
      w: 0.06,
      h: 1.9,
      d: 0.92,
    });
    if (bus?.hasTv) {
      specials.push({
        kind: 'tv',
        label: '천장 TV',
        side: 'center',
        x: 0.25,
        y: 1.68,
        z: zFront + 1.25,
        w: 0.75,
        h: 0.42,
        d: 0.06,
      });
    }
    for (const r of bus?.wheelRows ?? []) {
      specials.push({
        kind: 'wheelhouse',
        label: `${r}열 휠하우스`,
        side: 'left',
        x: -halfW + 0.34,
        y: 0.26,
        z: rowZ(r),
        w: 0.58,
        h: 0.5,
        d: 1.0,
      });
      specials.push({
        kind: 'wheelhouse',
        label: `${r}열 휠하우스`,
        side: 'right',
        x: halfW - 0.34,
        y: 0.26,
        z: rowZ(r),
        w: 0.58,
        h: 0.5,
        d: 1.0,
      });
    }
  } else {
    // Aircraft specials
    const air = config.air!;
    const width = config.interiorWidthM / 1000;
    const cabinHeight = config.interiorHeightM / 1000;
    // Front bulkhead with lavatory / galley
    specials.push({
      kind: 'bulkhead',
      label: '앞쪽 벌크헤드',
      side: 'center',
      x: 0,
      y: cabinHeight / 2,
      z: zFront,
      w: width,
      h: cabinHeight,
      d: 0.06,
    });
    if (air.galleyFront) {
      specials.push({
        kind: 'galley',
        label: '앞쪽 갤리',
        side: 'left',
        x: -width / 4,
        y: 1.0,
        z: zFront - 0.55,
        w: width / 2 - 0.15,
        h: 1.9,
        d: 0.85,
      });
    }
    for (let i = 0; i < air.lavFrontCount; i++) {
      specials.push({
        kind: 'lavatory',
        label: '앞쪽 화장실',
        side: 'right',
        x: width / 4,
        y: 1.0,
        z: zFront - 0.55,
        w: width / 2 - 0.15,
        h: 1.9,
        d: 0.85,
      });
    }
    for (let i = 0; i < air.lavAftCount; i++) {
      const cols = air.lavAftCount >= 4 ? 4 : 2;
      const idx = i % cols;
      const x = -width / 2 + (width / cols) * (idx + 0.5);
      specials.push({
        kind: 'lavatory',
        label: '뒤쪽 화장실',
        side: x < 0 ? 'left' : 'right',
        x,
        y: 1.0,
        z: zRear + 0.5,
        w: width / cols - 0.12,
        h: 1.9,
        d: 0.85,
      });
    }
    specials.push({
      kind: 'galley',
      label: '뒤쪽 갤리',
      side: 'center',
      x: 0,
      y: 1.0,
      z: zRear + 0.5,
      w: width - 0.4,
      h: 1.9,
      d: 0.85,
    });
    for (const r of air.doorRows) {
      const isExit = air.exitRows.includes(r);
      const z = rowZ(r);
      for (const side of [-1, 1] as const) {
        if (isExit) {
          specials.push({
            kind: 'exit',
            label: `${r}열 오버윙 비상구`,
            side: side < 0 ? 'left' : 'right',
            x: side * halfW,
            y: 1.16,
            z,
            w: 0.06,
            h: 0.62,
            d: 0.56,
          });
        } else {
          specials.push({
            kind: 'door',
            label: `${r}열 도어`,
            side: side < 0 ? 'left' : 'right',
            x: side * halfW,
            y: 1.12,
            z,
            w: 0.06,
            h: 1.86,
            d: 0.9,
          });
        }
      }
    }
  }

  return {
    config,
    seats,
    seatByCode,
    windowsLeft: windows.map((w) => ({ ...w })),
    windowsRight: windows.map((w) => ({ ...w })),
    specials,
    zFront,
    zRear,
    lengthM,
    halfWidthM: halfW,
    heightM: config.interiorHeightM / 1000,
    floorAboveGroundM: config.floorAboveGroundM,
    bounds: {
      minX: -halfW,
      maxX: halfW,
      minZ: zFront,
      maxZ: zRear,
    },
  };
}

const layoutCache = new Map<string, TransportLayout>();

export function getTransportLayout(configId: string): TransportLayout | null {
  const config = getTransportConfig(configId);
  if (!config) return null;
  let layout = layoutCache.get(config.id);
  if (!layout) {
    layout = generateLayout(config);
    layoutCache.set(config.id, layout);
  }
  return layout;
}
