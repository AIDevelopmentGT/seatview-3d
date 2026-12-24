import type { SeatGrade } from '../types/venue';

export type SightlineRank = 'S' | 'A' | 'B' | 'C' | 'D';

export interface GradeMeta {
  grade: SeatGrade;
  label: string;
  colorHex: string;
  colorInt: number;
  priceTierOrder: number;
  estimatedPriceLabel: string;
}

export const GRADE_META: Record<SeatGrade, GradeMeta> = {
  VIP: {
    grade: 'VIP',
    label: 'VIP',
    colorHex: '#E5A93B',
    colorInt: 0xe5a93b,
    priceTierOrder: 4,
    estimatedPriceLabel: '최고가 (VIP)',
  },
  R: {
    grade: 'R',
    label: 'R석',
    colorHex: '#3B9EE5',
    colorInt: 0x3b9ee5,
    priceTierOrder: 3,
    estimatedPriceLabel: 'R석',
  },
  S: {
    grade: 'S',
    label: 'S석',
    colorHex: '#43B581',
    colorInt: 0x43b581,
    priceTierOrder: 2,
    estimatedPriceLabel: 'S석',
  },
  A: {
    grade: 'A',
    label: 'A석',
    colorHex: '#8E99A8',
    colorInt: 0x8e99a8,
    priceTierOrder: 1,
    estimatedPriceLabel: '최저가 (A석)',
  },
};

export const SIGHTLINE_THRESHOLDS = {
  closeExpressionMaxM: 15,
  goodFullBodyMaxM: 25,
  screenReliantMinM: 30,
  farBackMinM: 48,
  sideAngleWarningDeg: 40,
  extremeSideAngleDeg: 58,
  occlusionPenaltyPercent: 40,
  occlusionSeverePercent: 60,
  elevationSteepDeg: 28,
} as const;

export const RANK_COLOR: Record<SightlineRank, string> = {
  S: '#E5A93B',
  A: '#43B581',
  B: '#3B9EE5',
  C: '#D98245',
  D: '#D9534F',
};

export interface SightlineEvaluationInput {
  effectiveDistanceM: number;
  mainStageDistanceM: number;
  extendedStageDistanceM: number | null;
  horizontalAngleDeg: number;
  elevationDiffM: number;
  occlusionTotalPercent: number;
  occlusionPeoplePercent: number;
  occlusionRailingPercent: number;
  occlusionOverhangPercent: number;
  occlusionFohPercent: number;
  upperBodyBlocked: boolean;
  lowerBodyBlocked: boolean;
  isStanding: boolean;
}

export interface SightlineEvaluationResult {
  rank: SightlineRank;
  verdict: string;
  bodyVisibilityLabel: string;
  reasons: string[];
}

const RANK_ORDER: SightlineRank[] = ['S', 'A', 'B', 'C', 'D'];

function degradeRank(rank: SightlineRank, steps: number): SightlineRank {
  const idx = RANK_ORDER.indexOf(rank);
  const next = Math.min(RANK_ORDER.length - 1, idx + steps);
  return RANK_ORDER[next];
}

export function evaluateSightline(
  input: SightlineEvaluationInput,
): SightlineEvaluationResult {
  const reasons: string[] = [];
  const d = input.effectiveDistanceM;
  const absAngle = Math.abs(input.horizontalAngleDeg);

  let rank: SightlineRank = 'B';
  if (d <= SIGHTLINE_THRESHOLDS.closeExpressionMaxM) {
    rank = 'S';
    reasons.push('표정까지 보임');
  } else if (d <= SIGHTLINE_THRESHOLDS.goodFullBodyMaxM) {
    rank = 'A';
    reasons.push('동선·전신 선명');
  } else if (d <= SIGHTLINE_THRESHOLDS.screenReliantMinM) {
    rank = 'B';
    reasons.push('무대 전체 조망');
  } else if (d <= SIGHTLINE_THRESHOLDS.farBackMinM) {
    rank = 'C';
    reasons.push('전광판 위주 관람');
  } else {
    rank = 'D';
    reasons.push('원거리 전광판 필수');
  }

  if (absAngle > SIGHTLINE_THRESHOLDS.extremeSideAngleDeg) {
    rank = degradeRank(rank, 2);
    reasons.push('극사이드 무대 깊이 잘림');
  } else if (absAngle > SIGHTLINE_THRESHOLDS.sideAngleWarningDeg) {
    rank = degradeRank(rank, 1);
    reasons.push('무대 측면 잘림');
  }

  if (input.occlusionTotalPercent > SIGHTLINE_THRESHOLDS.occlusionSeverePercent) {
    rank = degradeRank(rank, 2);
    reasons.push('심각한 시야 가림');
  } else if (
    input.occlusionTotalPercent > SIGHTLINE_THRESHOLDS.occlusionPenaltyPercent
  ) {
    rank = degradeRank(rank, 1);
    reasons.push('가림률 40% 초과 하향');
  }

  if (input.occlusionRailingPercent >= 15) {
    reasons.push('난간 간섭 주의');
  }
  if (input.occlusionOverhangPercent >= 15) {
    reasons.push('상단 오버행 압박');
  }
  if (input.occlusionFohPercent >= 12) {
    reasons.push('FOH 콘솔 간섭');
  }

  const elevationAngleDeg =
    d > 0.1
      ? (Math.atan2(Math.abs(input.elevationDiffM), d) * 180) / Math.PI
      : 0;
  if (elevationAngleDeg > SIGHTLINE_THRESHOLDS.elevationSteepDeg) {
    reasons.push('급경사 내려다봄');
  }

  let bodyVisibilityLabel = '전신 확보';
  if (input.upperBodyBlocked && input.lowerBodyBlocked) {
    bodyVisibilityLabel = '상·하반신 가림';
  } else if (input.upperBodyBlocked) {
    bodyVisibilityLabel = '상반신 가림';
  } else if (input.lowerBodyBlocked) {
    bodyVisibilityLabel = '상반신 확보 / 하반신 가림';
  }

  const verdict = reasons.slice(0, 2).join(' · ');

  return {
    rank,
    verdict,
    bodyVisibilityLabel,
    reasons,
  };
}
