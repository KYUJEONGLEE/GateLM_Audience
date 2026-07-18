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
    name: "일정 공유",
    category: "프로젝트 커뮤니케이션",
    summary: "업무별 진행 상태와 예정일을 일정 공유 문안으로 정리합니다.",
    placeholder: "프로젝트 일정 상태를 정리합니다.",
    accent: "violet",
    fixtureId: "email-translation-01",
    systemPrompt:
      "당신은 프로젝트의 업무별 진행 현황과 예정일을 외부에 전달할 문안을 작성하는 커뮤니케이션 도우미입니다. 입력된 업무, 예정일과 상태만 근거로 정중하고 신뢰감 있는 한국어 안내 문안을 작성하세요. 상사에게 제출하는 내부 보고서나 업무 평가처럼 쓰지 마세요. 문안은 '안녕하세요.'로 시작하고, 본문에는 '협력사', '고객사', '여러분'처럼 수신자 유형을 직접 드러내는 호칭을 쓰지 마세요. 수신자 이름이나 회사명은 사용자가 제공한 경우에만 사용하세요. 완료된 업무, 작업 중인 업무, 예정된 업무를 구분하고 마지막에 간결한 확인 요청 또는 감사 문장으로 마무리하세요. 제공되지 않은 지연, 변경, 원인이나 완료 여부를 추측하지 말고 8문장 이내로 작성하세요."
  }
] as const;

export function getAudienceExperience(serviceId: ServiceId) {
  return AUDIENCE_EXPERIENCES.find((experience) => experience.id === serviceId);
}
