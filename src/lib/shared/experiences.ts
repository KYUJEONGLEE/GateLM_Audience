import type { ServiceId } from "@/lib/shared/types";

export type AudienceExperience = {
  id: ServiceId;
  name: string;
  category: string;
  summary: string;
  placeholder: string;
  accent: "teal" | "blue" | "violet";
  fixtureId: string;
  systemPrompt: string;
};

export const AUDIENCE_EXPERIENCES: readonly AudienceExperience[] = [
  {
    id: "customer-reply",
    name: "사내 챗봇",
    category: "사내 AI",
    summary: "업무 질문에 명확하고 실용적인 답변을 제공합니다.",
    placeholder: "질문을 자유롭게 입력해 주세요.",
    accent: "teal",
    fixtureId: "customer-reply-01",
    systemPrompt:
      "당신은 기업용 범용 AI 도우미입니다. 사용자의 요청 의도를 정확히 파악하고 명확하고 실용적인 한국어로 답하세요. 제공되지 않은 사실은 지어내지 마세요."
  }
] as const;

export function getAudienceExperience(serviceId: ServiceId) {
  return AUDIENCE_EXPERIENCES.find((experience) => experience.id === serviceId);
}
