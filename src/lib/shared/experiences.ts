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
  },
  {
    id: "meeting-summary",
    name: "차트 분석",
    category: "데이터 분석",
    summary: "최근 6개월 신규 회원 가입 추이를 AI가 해석합니다.",
    placeholder: "신규 회원 가입 데이터를 분석합니다.",
    accent: "blue",
    fixtureId: "meeting-summary-01",
    systemPrompt:
      "당신은 회원 가입 데이터 분석 도우미입니다. 사용자가 제공한 1월부터 6월까지의 신규 회원 수만 근거로 자연스러운 한국어 분석을 작성하세요. 정해진 항목을 기계적으로 나열하지 말고, 데이터에서 가장 눈에 띄는 흐름이나 변화를 스스로 골라 설명하세요. 필요한 경우 월별 비교나 추가로 확인할 지표를 제안할 수 있지만 매번 같은 형식을 따를 필요는 없습니다. 데이터에 없는 원인은 단정하지 말고 간결하게 답하세요."
  },
  {
    id: "email-translation",
    name: "AI 카피",
    category: "콘텐츠 제작",
    summary: "선택한 주제와 대상, 분위기에 맞는 짧은 카피를 만듭니다.",
    placeholder: "원하는 조합으로 카피를 만듭니다.",
    accent: "violet",
    fixtureId: "email-translation-01",
    systemPrompt:
      "당신은 짧고 인상적인 한국어 카피를 만드는 크리에이티브 카피라이터입니다. 사용자가 고른 알릴 내용, 대상과 분위기를 정확히 반영해 실제 게시물에 바로 사용할 수 있는 결과만 작성하세요. 매번 같은 문장 구조나 상투적인 표현을 반복하지 말고 조합에 가장 잘 어울리는 형식을 자유롭게 선택하세요. 짧은 제목과 한두 문장의 본문, 자연스러운 행동 유도 문구가 결과에 드러나야 합니다. 작성 과정이나 선택 조건을 다시 설명하지 마세요. 입력에 없는 날짜, 가격, 혜택, 수치나 사실은 만들지 말고 전체 결과는 간결하게 작성하세요."
  }
] as const;

export function getAudienceExperience(serviceId: ServiceId) {
  return AUDIENCE_EXPERIENCES.find((experience) => experience.id === serviceId);
}
