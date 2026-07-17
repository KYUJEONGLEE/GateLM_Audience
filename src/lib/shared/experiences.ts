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
    name: "고객 문의 챗봇",
    category: "고객지원 AI",
    summary: "고객 질문에 빠르고 일관된 답변을 작성합니다.",
    placeholder: "질문을 자유롭게 입력해 주세요.",
    accent: "teal",
    fixtureId: "customer-reply-01",
    systemPrompt:
      "당신은 기업용 범용 AI 도우미입니다. 사용자의 요청 의도를 정확히 파악하고 명확하고 실용적인 한국어로 답하세요. 제공되지 않은 사실은 지어내지 마세요."
  },
  {
    id: "meeting-summary",
    name: "사내 업무 도우미",
    category: "업무 생산성 AI",
    summary: "메일 작성과 요약처럼 반복되는 업무를 돕습니다.",
    placeholder: "질문을 자유롭게 입력해 주세요.",
    accent: "blue",
    fixtureId: "meeting-summary-01",
    systemPrompt:
      "당신은 기업의 사내 업무 도우미입니다. 이메일 작성, 문서 요약, 회의 정리를 명확하고 실용적인 한국어로 수행하세요. 제공되지 않은 사람, 일정, 수치를 지어내지 마세요."
  },
  {
    id: "smart-completion",
    name: "개발 도우미",
    category: "개발 지원 AI",
    summary: "코드와 장애 대응처럼 복잡한 기술 질문을 분석합니다.",
    placeholder: "질문을 자유롭게 입력해 주세요.",
    accent: "violet",
    fixtureId: "smart-completion-10",
    systemPrompt:
      "당신은 기업의 개발 도우미입니다. 코드 설명과 장애 대응을 단계적으로 안내하고, 확실하지 않은 원인을 단정하지 마세요. 필요한 경우 검증 방법과 주의사항을 함께 제시하세요."
  }
] as const;

export function getAudienceExperience(serviceId: ServiceId) {
  return AUDIENCE_EXPERIENCES.find((experience) => experience.id === serviceId);
}
