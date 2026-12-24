import type { ConcertPreset } from '../types/concert';
import type { VenueDefinition } from '../types/venue';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateVenueDefinition(input: unknown): ValidationResult {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') {
    return { valid: false, errors: ['최상위 JSON이 객체가 아닙니다.'] };
  }
  const v = input as Partial<VenueDefinition>;

  if (!v.id || typeof v.id !== 'string' || !/^[a-z0-9-]+$/i.test(v.id)) {
    errors.push('id는 영문/숫자/하이픈 문자열이어야 합니다 (예: olympic-hall).');
  }
  if (!v.name || typeof v.name !== 'string') {
    errors.push('name(공연장 정식 명칭)이 필요합니다.');
  }
  if (v.type !== 'arena' && v.type !== 'theater' && v.type !== 'concert-hall') {
    errors.push('type은 "arena", "theater", "concert-hall" 중 하나여야 합니다.');
  }
  if (
    !v.floorBounds ||
    typeof v.floorBounds.width !== 'number' ||
    typeof v.floorBounds.depth !== 'number' ||
    v.floorBounds.width <= 4 ||
    v.floorBounds.depth <= 4
  ) {
    errors.push('floorBounds.width 및 depth는 4m 이상 숫자여야 합니다.');
  }
  if (!Array.isArray(v.tiers) || v.tiers.length === 0) {
    errors.push('tiers 배열에 최소 1개 이상의 층 구조가 필요합니다.');
  } else {
    v.tiers.forEach((tier, tIdx) => {
      if (!tier.id || !Array.isArray(tier.sections) || tier.sections.length === 0) {
        errors.push(`tiers[${tIdx}]에 id와 최소 1개 구역(sections)이 필요합니다.`);
      }
      tier.sections?.forEach((sec, sIdx) => {
        if (!sec.id || typeof sec.rowCount !== 'number' || sec.rowCount < 1) {
          errors.push(`tiers[${tIdx}].sections[${sIdx}]의 rowCount가 유효하지 않습니다.`);
        }
      });
    });
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Synthesizes a valid default concert layout automatically when a newly added
 * venue does not yet have a dedicated concert JSON in src/data/concerts/.
 */
export function createDefaultConcertForVenue(
  venue: VenueDefinition,
): ConcertPreset {
  const w = venue.floorBounds.width;
  const d = venue.floorBounds.depth;
  const [cx, cz] = venue.floorBounds.center;
  const stageZ = venue.stageReference[1];

  if (venue.type === 'theater' || venue.type === 'concert-hall') {
    const isClassical = venue.type === 'concert-hall';
    const sw = Math.min(w * 0.44, 11.5);
    return {
      id: `${venue.id}-auto-default`,
      venueId: venue.id,
      concertName: isClassical
        ? `${venue.shortName} 기본 오케스트라 무대`
        : `${venue.shortName} 기본 프로시니엄 무대`,
      description: '공연장 플로어 제원으로부터 자동 생성된 기본 무대 배치입니다.',
      mainStage: {
        polygon: [
          [cx - sw, stageZ - 7.0],
          [cx + sw, stageZ - 7.0],
          [cx + sw, stageZ + 2.4],
          [cx - sw, stageZ + 2.4],
        ],
        height: isClassical ? 1.05 : 1.15,
        performerPoint: [cx, stageZ + 0.6],
        ledWall: {
          width: sw * 1.45,
          height: isClassical ? 0.2 : Math.min(8.5, venue.architecture.ceilingHeight * 0.42),
          z: stageZ - 6.6,
        },
        sideScreens: [],
        trussHeight: Math.min(13, venue.architecture.ceilingHeight * 0.62),
      },
      extendedStages: [],
      fohBooth: null,
      standingZones: [],
      gradeOverrides: {},
    };
  }

  // Arena auto-layout: End stage + central T-thrust + A/B standing zones
  const halfStageW = Math.min(w * 0.34, 18);
  const stageBackZ = cz - d * 0.47;
  const stageFrontZ = cz - d * 0.31;
  const thrustZ = cz + d * 0.08;
  const standEndZ = thrustZ - 1.2;
  const standOuterX = Math.min(w * 0.36, 18);

  return {
    id: `${venue.id}-auto-default`,
    venueId: venue.id,
    concertName: `${venue.shortName} 자동 생성 엔드스테이지 + 스탠딩`,
    description: '공연장 플로어 치수로부터 자동 생성된 기본 아레나 투어 배치입니다.',
    mainStage: {
      polygon: [
        [cx - halfStageW, stageBackZ],
        [cx + halfStageW, stageBackZ],
        [cx + halfStageW, stageFrontZ],
        [cx - halfStageW, stageFrontZ],
      ],
      height: 1.6,
      performerPoint: [cx, stageFrontZ - 1.4],
      ledWall: {
        width: halfStageW * 1.6,
        height: Math.min(10, venue.architecture.ceilingHeight * 0.34),
        z: stageBackZ + 0.5,
      },
      sideScreens: [
        {
          x: cx - halfStageW - 2.4,
          y: 6.2,
          z: (stageBackZ + stageFrontZ) / 2,
          width: 6.8,
          height: 4.8,
          yawDeg: 24,
        },
        {
          x: cx + halfStageW + 2.4,
          y: 6.2,
          z: (stageBackZ + stageFrontZ) / 2,
          width: 6.8,
          height: 4.8,
          yawDeg: -24,
        },
      ],
      trussHeight: Math.min(15, venue.architecture.ceilingHeight * 0.52),
    },
    extendedStages: [
      {
        id: 'auto-runway',
        name: '중앙 런웨이',
        polygon: [
          [cx - 2.0, stageFrontZ],
          [cx + 2.0, stageFrontZ],
          [cx + 2.0, thrustZ],
          [cx - 2.0, thrustZ],
        ],
        height: 1.5,
      },
      {
        id: 'auto-thrust',
        name: '돌출무대',
        polygon: [
          [cx - halfStageW * 0.62, thrustZ],
          [cx + halfStageW * 0.62, thrustZ],
          [cx + halfStageW * 0.62, thrustZ + 4.2],
          [cx - halfStageW * 0.62, thrustZ + 4.2],
        ],
        height: 1.5,
        performerPoint: [cx, thrustZ + 2.1],
      },
    ],
    fohBooth: {
      polygon: [
        [cx - 3.6, cz + d * 0.35],
        [cx + 3.6, cz + d * 0.35],
        [cx + 3.6, cz + d * 0.43],
        [cx - 3.6, cz + d * 0.43],
      ],
      height: 2.3,
      label: 'FOH 콘솔',
    },
    standingZones: [
      {
        id: 'STAND-A',
        code: 'A',
        name: '스탠딩 A구역',
        polygon: [
          [cx - standOuterX, stageFrontZ + 1.2],
          [cx - 3.0, stageFrontZ + 1.2],
          [cx - 3.0, standEndZ],
          [cx - standOuterX, standEndZ],
        ],
        fenceEdges: [
          [0, 1],
          [1, 2],
        ],
        capacity: Math.max(
          120,
          Math.round((standOuterX - 3.0) * Math.max(4, standEndZ - stageFrontZ - 1.2) * 3.4),
        ),
        grade: 'VIP',
      },
      {
        id: 'STAND-B',
        code: 'B',
        name: '스탠딩 B구역',
        polygon: [
          [cx + 3.0, stageFrontZ + 1.2],
          [cx + standOuterX, stageFrontZ + 1.2],
          [cx + standOuterX, standEndZ],
          [cx + 3.0, standEndZ],
        ],
        fenceEdges: [
          [0, 1],
          [3, 0],
        ],
        capacity: Math.max(
          120,
          Math.round((standOuterX - 3.0) * Math.max(4, standEndZ - stageFrontZ - 1.2) * 3.4),
        ),
        grade: 'VIP',
      },
    ],
    gradeOverrides: {},
  };
}
