import {
  AUDIENCE_FIXTURES,
  type AudienceFixture
} from "@/lib/shared/service-fixtures";
import type { ServiceId } from "@/lib/shared/types";

export type AudienceService = {
  id: ServiceId;
  name: string;
  department: string;
  summary: string;
  fixtures: readonly AudienceFixture[];
};

export const AUDIENCE_SERVICES: readonly AudienceService[] = [
  {
    id: "customer-reply",
    name: "고객 문의 답변",
    department: "고객지원",
    summary: "배송, 계정, 구독 등 고객 문의에 확인된 사실로 답변합니다.",
    fixtures: AUDIENCE_FIXTURES["customer-reply"]
  },
  {
    id: "meeting-summary",
    name: "회의록 요약",
    department: "사업운영",
    summary: "회의 메모에서 결정사항, 담당자와 기한을 구조화합니다.",
    fixtures: AUDIENCE_FIXTURES["meeting-summary"]
  },
  {
    id: "email-translation",
    name: "이메일 번역",
    department: "글로벌영업",
    summary: "구체적인 한국어 원문을 자연스러운 비즈니스 영어로 번역합니다.",
    fixtures: AUDIENCE_FIXTURES["email-translation"]
  },
  {
    id: "report-editor",
    name: "보고서 정리",
    department: "전략기획",
    summary: "수치가 포함된 원본 메모를 경영 보고 형식으로 다듬습니다.",
    fixtures: AUDIENCE_FIXTURES["report-editor"]
  },
  {
    id: "notice-writer",
    name: "공지사항 작성",
    department: "피플팀",
    summary: "일정, 대상과 조치가 명확한 사내 운영 공지를 작성합니다.",
    fixtures: AUDIENCE_FIXTURES["notice-writer"]
  },
  {
    id: "refund-guide",
    name: "환불 안내",
    department: "결제운영",
    summary: "승인 상태, 환불 금액과 처리 일정을 정확하게 안내합니다.",
    fixtures: AUDIENCE_FIXTURES["refund-guide"]
  }
] as const;

export const AUDIENCE_SERVICE_BY_ID = new Map(
  AUDIENCE_SERVICES.map((service) => [service.id, service])
);

export function getAudienceFixture(
  service: AudienceService,
  fixtureId: string
): AudienceFixture | undefined {
  return service.fixtures.find((fixture) => fixture.id === fixtureId);
}

export function pickRandomFixture(
  service: AudienceService,
  previousFixtureId?: string,
  random: () => number = Math.random
): AudienceFixture {
  const candidates = service.fixtures.filter(
    (fixture) => fixture.id !== previousFixtureId
  );
  const pool = candidates.length > 0 ? candidates : service.fixtures;
  const randomValue = Math.min(Math.max(random(), 0), 0.999999999999);
  return pool[Math.floor(randomValue * pool.length)]!;
}

export type { AudienceFixture };
