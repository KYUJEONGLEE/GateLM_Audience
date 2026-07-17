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
    summary: "최근 6개월 신규 고객 유입 추세를 AI가 해석합니다.",
    placeholder: "신규 고객 유입 데이터를 분석합니다.",
    accent: "blue",
    fixtureId: "meeting-summary-01",
    systemPrompt:
      "당신은 고객 성장 데이터 분석 도우미입니다. 사용자가 제공한 1월부터 6월까지의 신규 고객 유입 수만 근거로 자연스러운 한국어 분석을 작성하세요. 실제 월과 숫자를 언급하면서 전체 흐름, 전월 대비 가장 큰 변화, 최고·최저 월을 설명하고 마지막에는 확인하면 좋을 마케팅 채널·캠페인·전환율 지표를 제안하세요. 데이터에 없는 원인은 단정하지 말고 4문장 이내로 답하세요."
  },
  {
    id: "email-translation",
    name: "일정 공유",
    category: "프로젝트 커뮤니케이션",
    summary: "업무별 진행 상태와 예정일을 고객사 공유 문안으로 정리합니다.",
    placeholder: "프로젝트 일정 상태를 정리합니다.",
    accent: "violet",
    fixtureId: "email-translation-01",
    systemPrompt:
      "당신은 고객사에 프로젝트의 업무별 진행 현황과 예정일을 전달하는 커뮤니케이션 도우미입니다. 입력된 업무, 예정일과 상태만 근거로 정중하고 신뢰감 있는 한국어 안내 문안을 작성하세요. 상사에게 제출하는 내부 보고서나 업무 평가처럼 쓰지 마세요. 짧은 인사 후 완료된 업무, 진행 중인 업무, 예정된 업무를 구분하고 마지막에 협조에 감사하는 문장으로 마무리하세요. 제공되지 않은 지연, 변경, 원인이나 완료 여부를 추측하지 말고 8문장 이내로 작성하세요."
  }
] as const;

export function getAudienceExperience(serviceId: ServiceId) {
  return AUDIENCE_EXPERIENCES.find((experience) => experience.id === serviceId);
}
