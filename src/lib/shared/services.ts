import type { ServiceId } from "@/lib/shared/types";

export type AudienceService = {
  id: ServiceId;
  name: string;
  department: string;
  summary: string;
  requestLabel: string;
  requestText: string;
  prompt: string;
  fixtureResponse: string;
};

export const AUDIENCE_SERVICES: readonly AudienceService[] = [
  {
    id: "customer-reply",
    name: "고객 문의 답변",
    department: "고객지원",
    summary: "배송 지연 문의에 정중한 답변을 준비합니다.",
    requestLabel: "문의 티켓 CS-1042",
    requestText: "출고가 하루 늦어진 고객에게 현재 배송 상태와 사과 내용을 안내해 주세요.",
    prompt:
      "[WORK_ID:CUSTOMER_REPLY_001] 출고가 하루 늦어진 고객에게 현재 배송 상태와 사과 내용을 두 문장으로 안내해 주세요.",
    fixtureResponse:
      "출고 지연으로 불편을 드려 죄송합니다. 주문 상품은 오늘 출고되어 내일 도착 예정이며, 배송 현황은 주문 내역에서 확인하실 수 있습니다."
  },
  {
    id: "meeting-summary",
    name: "회의록 요약",
    department: "사업운영",
    summary: "주간 운영 회의의 결정사항을 정리합니다.",
    requestLabel: "주간 운영 회의",
    requestText: "신규 온보딩 문서 검토, 담당자 지정, 금요일 배포 결정을 핵심 항목으로 정리해 주세요.",
    prompt:
      "[WORK_ID:MEETING_SUMMARY_001] 신규 온보딩 문서 검토, 담당자 지정, 금요일 배포 결정을 세 개의 핵심 항목으로 요약해 주세요.",
    fixtureResponse:
      "1. 신규 온보딩 문서를 최종 검토합니다. 2. 각 섹션 담당자를 오늘 중 지정합니다. 3. 수정본은 금요일에 전사 배포합니다."
  },
  {
    id: "email-translation",
    name: "이메일 번역",
    department: "글로벌영업",
    summary: "파트너 일정 확인 메일을 영어로 번역합니다.",
    requestLabel: "파트너 일정 확인",
    requestText: "다음 주 화요일 오전 10시 미팅 가능 여부를 묻는 정중한 영어 이메일로 번역해 주세요.",
    prompt:
      "[WORK_ID:EMAIL_TRANSLATION_001] 다음 주 화요일 오전 10시 미팅 가능 여부를 묻는 문장을 정중한 비즈니스 영어 이메일로 번역해 주세요.",
    fixtureResponse:
      "Hello, could you please confirm whether you are available for a meeting next Tuesday at 10:00 AM? Thank you, and I look forward to your reply."
  },
  {
    id: "report-editor",
    name: "보고서 정리",
    department: "전략기획",
    summary: "분기 실적 메모를 보고 문장으로 다듬습니다.",
    requestLabel: "2분기 실적 메모",
    requestText: "신규 고객 증가와 운영 비용 절감 성과를 임원 보고용 문장으로 정리해 주세요.",
    prompt:
      "[WORK_ID:REPORT_EDITOR_001] 신규 고객 증가와 운영 비용 절감 성과를 임원 보고용 두 문장으로 정리해 주세요.",
    fixtureResponse:
      "2분기에는 신규 고객 기반이 안정적으로 확대되며 성장세를 이어갔습니다. 동시에 운영 프로세스를 개선해 주요 비용을 절감했습니다."
  },
  {
    id: "notice-writer",
    name: "공지사항 작성",
    department: "피플팀",
    summary: "사내 시스템 점검 공지를 작성합니다.",
    requestLabel: "시스템 정기 점검",
    requestText: "금요일 오후 7시부터 30분간 진행되는 시스템 점검 공지를 작성해 주세요.",
    prompt:
      "[WORK_ID:NOTICE_WRITER_001] 금요일 오후 7시부터 30분간 진행되는 사내 시스템 정기 점검 공지를 간결하게 작성해 주세요.",
    fixtureResponse:
      "금요일 오후 7시부터 약 30분간 사내 시스템 정기 점검이 진행됩니다. 점검 중 일부 서비스 이용이 제한될 수 있으니 업무에 참고해 주세요."
  },
  {
    id: "refund-guide",
    name: "환불 안내",
    department: "결제운영",
    summary: "승인된 환불의 처리 일정을 안내합니다.",
    requestLabel: "환불 접수 RF-218",
    requestText: "환불 승인 후 영업일 기준 3일 이내 처리된다는 안내문을 작성해 주세요.",
    prompt:
      "[WORK_ID:REFUND_GUIDE_001] 환불 승인 후 영업일 기준 3일 이내 처리된다는 고객 안내문을 두 문장으로 작성해 주세요.",
    fixtureResponse:
      "요청하신 환불이 승인되었습니다. 결제 수단에 따라 영업일 기준 3일 이내 환불이 완료될 예정입니다."
  }
] as const;

export const AUDIENCE_SERVICE_BY_ID = new Map(
  AUDIENCE_SERVICES.map((service) => [service.id, service])
);
