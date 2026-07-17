import {
  AUDIENCE_FIXTURES,
  type AudienceFixture
} from "@/lib/shared/service-fixtures";
import type { ServiceId } from "@/lib/shared/types";

export type AudienceService = {
  id: ServiceId;
  name: string;
  category: string;
  summary: string;
  actionLabel: string;
  fixtures: readonly AudienceFixture[];
};

export const AUDIENCE_SERVICES: readonly AudienceService[] = [
  {
    id: "customer-reply",
    name: "고객 문의 답변",
    category: "고객지원 AI",
    summary: "배송, 계정, 구독 등 고객 문의에 확인된 사실로 답변합니다.",
    actionLabel: "답변 생성하기",
    fixtures: AUDIENCE_FIXTURES["customer-reply"]
  },
  {
    id: "meeting-summary",
    name: "차트 분석",
    category: "데이터 분석 AI",
    summary: "최근 6개월 신규 고객 유입의 흐름과 주요 변화를 해석합니다.",
    actionLabel: "유입 추세 분석하기",
    fixtures: AUDIENCE_FIXTURES["meeting-summary"]
  },
  {
    id: "email-translation",
    name: "일정 공유",
    category: "프로젝트 커뮤니케이션 AI",
    summary: "프로젝트 진행 상태를 고객사 공유용 일정 안내로 작성합니다.",
    actionLabel: "일정 안내 작성하기",
    fixtures: AUDIENCE_FIXTURES["email-translation"]
  },
  {
    id: "daily-fortune",
    name: "오늘의 운세",
    category: "라이프 AI",
    summary: "준비된 프로필에 맞춰 가볍게 즐기는 오늘의 운세를 전합니다.",
    actionLabel: "오늘 운세 보기",
    fixtures: AUDIENCE_FIXTURES["daily-fortune"]
  },
  {
    id: "recipe-recommender",
    name: "냉장고 레시피",
    category: "추천 AI",
    summary: "보유 재료와 조리 조건에 맞는 한 끼 메뉴를 추천합니다.",
    actionLabel: "레시피 추천받기",
    fixtures: AUDIENCE_FIXTURES["recipe-recommender"]
  },
  {
    id: "smart-completion",
    name: "스마트 자동완성",
    category: "생성 AI",
    summary: "문맥과 말투를 유지해 메시지나 문장의 다음 내용을 완성합니다.",
    actionLabel: "이어서 작성하기",
    fixtures: AUDIENCE_FIXTURES["smart-completion"]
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
