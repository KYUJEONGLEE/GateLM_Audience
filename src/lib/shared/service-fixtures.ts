import type { ServiceId } from "@/lib/shared/types";
import { CONSUMER_AUDIENCE_FIXTURES } from "@/lib/shared/consumer-service-fixtures";
import {
  defineFixtures,
  type AudienceFixture
} from "@/lib/shared/fixture-builder";

export type { AudienceFixture } from "@/lib/shared/fixture-builder";

export const AUDIENCE_FIXTURES = {
  "customer-reply": defineFixtures([
    {
      id: "customer-reply-01",
      workId: "CUSTOMER_REPLY_001",
      requestLabel: "문의 티켓 CS-1042",
      requestText:
        "고객 문의: 주문한 무선 키보드가 출고 예정일보다 하루 늦어졌습니다.\n확인된 정보: 오늘 오후 출고 완료, 내일 도착 예정, 배송 조회는 주문 내역에서 가능.\n요청: 사과와 현재 상태, 확인 방법을 포함한 답변을 작성해 주세요.",
      promptBody:
        "다음 고객 문의에 대한 한국어 답변을 작성하세요. 고객은 무선 키보드가 출고 예정일보다 하루 늦어져 상태를 문의했습니다. 확인된 사실은 오늘 오후 출고가 완료되었고 내일 도착 예정이며 주문 내역에서 배송 조회가 가능하다는 것입니다. 사과, 현재 상태, 확인 방법을 포함해 정중한 3문장으로 작성하고 확인되지 않은 보상은 약속하지 마세요.",
      fixtureResponse:
        "출고 지연으로 불편을 드려 죄송합니다. 주문하신 무선 키보드는 오늘 오후 출고되었으며 내일 도착할 예정입니다. 자세한 배송 현황은 주문 내역의 배송 조회에서 확인하실 수 있습니다."
    },
    {
      id: "customer-reply-02",
      workId: "CUSTOMER_REPLY_002",
      requestLabel: "문의 티켓 CS-1187",
      requestText:
        "고객 문의: 블랙 색상을 주문했는데 화이트 색상 제품을 받았습니다.\n확인된 정보: 교환 접수 완료, 회수 기사 방문은 목요일, 올바른 상품은 회수 확인 후 출고.\n요청: 교환 절차를 단계별로 안내해 주세요.",
      promptBody:
        "다음 오배송 문의에 대한 한국어 고객 답변을 작성하세요. 고객은 블랙 색상을 주문했으나 화이트 색상을 받았습니다. 교환 접수는 완료되었고 회수 기사가 목요일 방문하며 올바른 상품은 회수 확인 후 출고됩니다. 사과와 세 단계의 교환 절차를 포함하되 고객 과실을 암시하지 말고 4문장 이내로 작성하세요.",
      fixtureResponse:
        "잘못된 상품이 배송되어 불편을 드린 점 사과드립니다. 교환 접수는 완료되었으며 목요일에 회수 기사가 방문할 예정입니다. 상품 회수가 확인되는 대로 주문하신 블랙 색상 제품을 출고하겠습니다. 방문 전 상품과 구성품을 포장해 준비해 주세요."
    },
    {
      id: "customer-reply-03",
      workId: "CUSTOMER_REPLY_003",
      requestLabel: "문의 티켓 CS-1215",
      requestText:
        "고객 문의: 택배 상자가 젖어 있고 제품 모서리가 파손되었습니다.\n확인된 정보: 사진 2장 접수 완료, 무상 재배송 승인, 파손품 별도 반송 불필요.\n요청: 확인 결과와 재배송 일정을 안내해 주세요.",
      promptBody:
        "파손 배송 문의에 대한 한국어 고객 답변을 작성하세요. 택배 상자가 젖어 제품 모서리가 파손되었고 고객이 사진 2장을 제출했습니다. 무상 재배송이 승인되었으며 새 상품은 다음 영업일에 출고되고 파손품은 반송하지 않아도 됩니다. 사과, 확인 결과, 다음 조치를 명확히 구분해 3문장으로 작성하세요.",
      fixtureResponse:
        "배송 중 상품이 파손되어 불편을 드린 점 진심으로 사과드립니다. 보내주신 사진을 확인해 무상 재배송을 승인했으며 새 상품은 다음 영업일에 출고됩니다. 파손된 상품은 별도로 반송하지 않으셔도 됩니다."
    },
    {
      id: "customer-reply-04",
      workId: "CUSTOMER_REPLY_004",
      requestLabel: "문의 티켓 CS-1268",
      requestText:
        "고객 문의: 조립 책상 구성품 중 나사 세트 B가 빠져 있습니다.\n확인된 정보: 누락 확인 완료, 부품만 오늘 우편 발송, 예상 도착 2~3영업일.\n요청: 추가 비용 없이 부품이 발송된다는 답변을 작성해 주세요.",
      promptBody:
        "구성품 누락 문의에 대한 한국어 고객 답변을 작성하세요. 조립 책상의 나사 세트 B 누락이 확인되었고 해당 부품은 추가 비용 없이 오늘 우편 발송되며 2~3영업일 내 도착 예정입니다. 사과, 발송 품목, 예상 기간을 포함한 친절한 3문장으로 작성하세요.",
      fixtureResponse:
        "구성품 누락으로 조립에 불편을 드려 죄송합니다. 확인된 나사 세트 B는 추가 비용 없이 오늘 우편으로 발송했습니다. 배송 상황에 따라 2~3영업일 내 받아보실 수 있습니다."
    },
    {
      id: "customer-reply-05",
      workId: "CUSTOMER_REPLY_005",
      requestLabel: "문의 티켓 CS-1310",
      requestText:
        "고객 문의: 비밀번호 재설정 메일이 오지 않아 계정에 로그인할 수 없습니다.\n확인된 정보: 계정 잠금 없음, 메일 발송 정상, 스팸함 확인 후 10분 뒤 재시도 가능.\n요청: 안전한 확인 순서를 안내해 주세요.",
      promptBody:
        "로그인 지원 문의에 대한 한국어 고객 답변을 작성하세요. 계정 잠금은 없고 비밀번호 재설정 메일 발송 시스템은 정상입니다. 스팸함과 입력한 이메일 주소를 확인한 뒤 10분 후 재요청하도록 안내하고, 비밀번호나 인증 코드를 회신으로 보내지 말라는 보안 주의를 포함하세요. 간결한 번호 목록 3개로 작성하세요.",
      fixtureResponse:
        "1. 입력한 이메일 주소가 가입 주소와 같은지 확인한 뒤 스팸함과 프로모션함을 확인해 주세요. 2. 메일이 없다면 10분 후 비밀번호 재설정을 다시 요청해 주세요. 3. 보안을 위해 비밀번호나 인증 코드는 고객지원 답변으로 보내지 마세요."
    },
    {
      id: "customer-reply-06",
      workId: "CUSTOMER_REPLY_006",
      requestLabel: "문의 티켓 CS-1364",
      requestText:
        "고객 문의: 지난달 결제 건의 세금계산서를 발급받고 싶습니다.\n확인된 정보: 사업자 정보 확인 완료, 전자 발급 예정일은 이번 주 금요일, 등록 이메일로 발송.\n요청: 발급 일정과 수신 위치를 알려 주세요.",
      promptBody:
        "세금계산서 발급 문의에 대한 한국어 답변을 작성하세요. 사업자 정보 확인은 완료되었고 지난달 결제 건의 전자 세금계산서는 이번 주 금요일 발급되어 등록된 회계 담당 이메일로 전송될 예정입니다. 발급 일정과 수신 위치, 금요일 이후 미수신 시 문의 방법을 3문장으로 안내하세요.",
      fixtureResponse:
        "사업자 정보 확인이 완료되어 지난달 결제 건의 전자 세금계산서를 이번 주 금요일에 발급할 예정입니다. 발급본은 등록된 회계 담당 이메일로 전송됩니다. 금요일 이후에도 확인되지 않으면 결제 번호와 함께 고객지원으로 문의해 주세요."
    },
    {
      id: "customer-reply-07",
      workId: "CUSTOMER_REPLY_007",
      requestLabel: "문의 티켓 CS-1403",
      requestText:
        "고객 문의: 다음 결제일부터 월간 구독을 해지하고 싶습니다.\n확인된 정보: 해지 예약 완료, 현재 이용 기간은 8월 31일까지, 추가 결제 없음.\n요청: 이용 종료일과 과금 여부를 명확히 안내해 주세요.",
      promptBody:
        "구독 해지 문의에 대한 한국어 고객 답변을 작성하세요. 해지 예약은 완료되었고 현재 구독 혜택은 8월 31일까지 유지되며 이후 추가 결제는 발생하지 않습니다. 완료 상태, 이용 가능 종료일, 추가 과금 여부를 오해 없이 3문장으로 작성하고 즉시 이용이 중단된다는 표현은 사용하지 마세요.",
      fixtureResponse:
        "요청하신 월간 구독 해지 예약이 완료되었습니다. 현재 구독 혜택은 8월 31일까지 계속 이용하실 수 있습니다. 9월부터는 구독이 갱신되지 않으며 추가 결제도 발생하지 않습니다."
    },
    {
      id: "customer-reply-08",
      workId: "CUSTOMER_REPLY_008",
      requestLabel: "문의 티켓 CS-1459",
      requestText:
        "고객 문의: 품절된 노트북 거치대가 언제 다시 입고되는지 궁금합니다.\n확인된 정보: 9월 둘째 주 입고 예정, 정확한 날짜 미확정, 재입고 알림 신청 가능.\n요청: 확정되지 않은 날짜를 약속하지 않고 안내해 주세요.",
      promptBody:
        "재입고 문의에 대한 한국어 고객 답변을 작성하세요. 노트북 거치대는 9월 둘째 주 입고 예정이지만 정확한 날짜는 아직 확정되지 않았고 상품 페이지에서 재입고 알림을 신청할 수 있습니다. 예정과 확정을 구분하고 알림 신청 방법을 포함해 3문장으로 작성하세요.",
      fixtureResponse:
        "문의하신 노트북 거치대는 현재 9월 둘째 주 재입고를 예상하고 있으나 정확한 입고일은 아직 확정되지 않았습니다. 상품 페이지에서 재입고 알림을 신청하시면 판매가 재개될 때 안내를 받으실 수 있습니다. 일정이 확정되는 대로 상품 페이지에도 반영하겠습니다."
    },
    {
      id: "customer-reply-09",
      workId: "CUSTOMER_REPLY_009",
      requestLabel: "문의 티켓 CS-1512",
      requestText:
        "고객 문의: 주문 후 이사해서 배송지를 변경하고 싶습니다.\n확인된 정보: 아직 출고 전, 변경 접수 가능, 새 주소는 계정의 주문 문의 화면에서 입력해야 함.\n요청: 개인정보를 답변으로 보내지 않도록 안내해 주세요.",
      promptBody:
        "배송지 변경 문의에 대한 한국어 고객 답변을 작성하세요. 주문은 아직 출고 전이라 주소 변경이 가능하고 고객은 계정의 주문 문의 화면에서 새 배송지를 입력해야 합니다. 답변이나 공개 문의에 주소를 남기지 말라는 개인정보 보호 안내와 변경 완료 전까지 출고가 보류된다는 사실을 포함해 3문장으로 작성하세요.",
      fixtureResponse:
        "주문 상품은 아직 출고 전이어서 배송지 변경이 가능합니다. 개인정보 보호를 위해 답변에 주소를 남기지 마시고, 계정의 주문 문의 화면에서 새 배송지를 입력해 주세요. 변경이 완료될 때까지 해당 주문의 출고는 보류됩니다."
    },
    {
      id: "customer-reply-10",
      workId: "CUSTOMER_REPLY_010",
      requestLabel: "문의 티켓 CS-1576",
      requestText:
        "고객 문의: 신규 가입 10% 쿠폰을 적용했는데 결제 금액에 반영되지 않았습니다.\n확인된 정보: 쿠폰 적용 대상 상품, 주문은 결제 전, 장바구니에서 쿠폰을 다시 선택하면 적용 가능.\n요청: 취소를 유도하지 말고 적용 절차를 안내해 주세요.",
      promptBody:
        "쿠폰 적용 문의에 대한 한국어 고객 답변을 작성하세요. 해당 상품은 신규 가입 10% 쿠폰 적용 대상이고 주문은 아직 결제 전입니다. 장바구니의 쿠폰 선택 영역에서 쿠폰을 다시 선택한 후 할인 금액을 확인하고 결제를 진행하도록 단계별로 안내하세요. 주문 취소나 추가 보상은 언급하지 말고 3문장으로 작성하세요.",
      fixtureResponse:
        "해당 상품은 신규 가입 10% 쿠폰 적용 대상입니다. 장바구니의 쿠폰 선택 영역에서 신규 가입 쿠폰을 다시 선택한 뒤 결제 예정 금액에 할인이 반영되었는지 확인해 주세요. 할인 금액이 표시된 것을 확인한 후 결제를 진행하시면 됩니다."
    }
  ]),
  "meeting-summary": defineFixtures([
    {
      id: "meeting-summary-01",
      workId: "MEETING_SUMMARY_001",
      requestLabel: "신규 입사자 온보딩 회의",
      requestText:
        "회의 메모: 개발 환경 안내서는 플랫폼팀이 수요일까지 수정. 계정 발급 체크리스트는 피플팀이 목요일 검토. 최종 문서는 금요일 전사 위키에 배포.\n요청: 결정사항, 담당자, 기한으로 정리해 주세요.",
      promptBody:
        "다음 회의 메모를 결정사항 중심으로 요약하세요. 개발 환경 안내서는 플랫폼팀이 수요일까지 수정하고, 계정 발급 체크리스트는 피플팀이 목요일까지 검토하며, 최종 온보딩 문서는 금요일 전사 위키에 배포합니다. '결정사항 | 담당 | 기한' 형식의 한국어 표 3행으로 작성하고 메모에 없는 내용을 추가하지 마세요.",
      fixtureResponse:
        "| 결정사항 | 담당 | 기한 |\n|---|---|---|\n| 개발 환경 안내서 수정 | 플랫폼팀 | 수요일 |\n| 계정 발급 체크리스트 검토 | 피플팀 | 목요일 |\n| 최종 온보딩 문서 전사 위키 배포 | 운영 담당 | 금요일 |"
    },
    {
      id: "meeting-summary-02",
      workId: "MEETING_SUMMARY_002",
      requestLabel: "모바일 앱 출시 점검",
      requestText:
        "회의 메모: 결제 오류 수정본은 오늘 QA 전달. 앱스토어 설명 문구는 마케팅팀이 내일 확정. 출시일은 18일 유지하되 치명적 오류 발견 시 재논의.\n요청: 결정과 출시 조건을 분리해 주세요.",
      promptBody:
        "모바일 앱 출시 점검 회의를 한국어로 요약하세요. 결제 오류 수정본은 오늘 QA에 전달하고 앱스토어 설명 문구는 마케팅팀이 내일까지 확정합니다. 출시일은 18일로 유지하지만 치명적 오류가 발견되면 다시 논의합니다. '확정된 결정'과 '출시 보류 조건' 두 섹션으로 나누고 담당자와 기한을 포함해 작성하세요.",
      fixtureResponse:
        "확정된 결정\n- 개발팀은 결제 오류 수정본을 오늘 QA에 전달합니다.\n- 마케팅팀은 앱스토어 설명 문구를 내일까지 확정합니다.\n- 출시일은 18일로 유지합니다.\n\n출시 보류 조건\n- QA에서 치명적 오류가 발견되면 출시 일정을 다시 논의합니다."
    },
    {
      id: "meeting-summary-03",
      workId: "MEETING_SUMMARY_003",
      requestLabel: "보안 접근권한 검토",
      requestText:
        "회의 메모: 퇴사자 계정 3건 즉시 비활성화. 관리자 권한은 팀장 승인제로 전환. 분기별 권한 검토는 보안팀이 매 분기 첫째 주 시행.\n요청: 조치 항목과 운영 정책으로 요약해 주세요.",
      promptBody:
        "접근권한 검토 회의 메모를 요약하세요. 퇴사자 계정 3건은 즉시 비활성화하고 관리자 권한 부여는 팀장 승인제로 전환하며, 보안팀은 매 분기 첫째 주 권한 검토를 시행합니다. 즉시 조치와 반복 운영 정책을 구분한 한국어 불릿으로 작성하고 우선순위를 표시하세요.",
      fixtureResponse:
        "즉시 조치\n- [긴급] 퇴사자 계정 3건을 즉시 비활성화합니다.\n- [높음] 관리자 권한 부여 절차를 팀장 승인제로 전환합니다.\n\n반복 운영 정책\n- 보안팀이 매 분기 첫째 주 전체 접근권한을 검토합니다."
    },
    {
      id: "meeting-summary-04",
      workId: "MEETING_SUMMARY_004",
      requestLabel: "클라우드 비용 최적화 회의",
      requestText:
        "회의 메모: 미사용 개발 인스턴스 12대 금요일 종료. 로그 보관 기간은 90일에서 30일로 조정 검토. 예약 인스턴스 구매안은 재무팀이 다음 회의에 비용 비교 제출.\n요청: 확정과 검토 중 항목을 구분해 주세요.",
      promptBody:
        "클라우드 비용 최적화 회의를 요약하세요. 미사용 개발 인스턴스 12대는 금요일 종료가 확정되었습니다. 로그 보관 기간을 90일에서 30일로 줄이는 안은 검토 중이며, 재무팀은 다음 회의에 예약 인스턴스 비용 비교를 제출합니다. 확정, 검토 중, 후속 과제의 세 섹션으로 한국어 요약을 작성하세요.",
      fixtureResponse:
        "확정\n- 미사용 개발 인스턴스 12대를 금요일에 종료합니다.\n\n검토 중\n- 로그 보관 기간을 90일에서 30일로 조정하는 방안을 검토합니다.\n\n후속 과제\n- 재무팀이 다음 회의에 예약 인스턴스 구매 비용 비교안을 제출합니다."
    },
    {
      id: "meeting-summary-05",
      workId: "MEETING_SUMMARY_005",
      requestLabel: "고객지원 적체 해소 회의",
      requestText:
        "회의 메모: 미처리 티켓 240건. 긴급 티켓은 오늘 전담 2명이 처리. 일반 티켓은 이번 주 하루 50건 목표. 반복 문의 5종은 금요일 FAQ로 게시.\n요청: 수치와 담당 업무가 드러나게 정리해 주세요.",
      promptBody:
        "고객지원 적체 해소 회의를 운영 요약으로 작성하세요. 현재 미처리 티켓은 240건이며 긴급 티켓은 오늘 전담 인력 2명이 처리합니다. 일반 티켓은 이번 주 하루 50건 처리가 목표이고 반복 문의 5종은 금요일 FAQ로 게시합니다. 현황, 오늘 조치, 주간 목표의 세 항목으로 수치를 보존해 요약하세요.",
      fixtureResponse:
        "- 현황: 미처리 고객지원 티켓은 총 240건입니다.\n- 오늘 조치: 전담 인력 2명이 긴급 티켓을 우선 처리합니다.\n- 주간 목표: 일반 티켓을 하루 50건씩 처리하고 반복 문의 5종을 금요일까지 FAQ로 게시합니다."
    },
    {
      id: "meeting-summary-06",
      workId: "MEETING_SUMMARY_006",
      requestLabel: "가을 캠페인 기획 회의",
      requestText:
        "회의 메모: 캠페인 대상은 휴면 90일 이상 고객. 메시지 초안은 콘텐츠팀이 12일까지 작성. 법무 검토는 14일, 발송은 16일 오전. 할인율은 아직 미정.\n요청: 일정과 미결정을 구분해 주세요.",
      promptBody:
        "가을 캠페인 기획 회의를 요약하세요. 대상은 90일 이상 휴면 고객이고 콘텐츠팀이 12일까지 메시지 초안을 작성하며 14일 법무 검토 후 16일 오전 발송합니다. 할인율은 아직 결정되지 않았습니다. 일정은 날짜순 체크리스트로, 미결정 사항은 별도 한 줄로 작성하세요.",
      fixtureResponse:
        "일정\n- [ ] 12일: 콘텐츠팀이 90일 이상 휴면 고객 대상 메시지 초안을 작성합니다.\n- [ ] 14일: 법무팀이 메시지를 검토합니다.\n- [ ] 16일 오전: 검토 완료된 캠페인 메시지를 발송합니다.\n\n미결정 사항: 캠페인 할인율은 추가 논의가 필요합니다."
    },
    {
      id: "meeting-summary-07",
      workId: "MEETING_SUMMARY_007",
      requestLabel: "협력사 솔루션 평가 회의",
      requestText:
        "회의 메모: A사는 기능 점수 86점, B사는 82점. 보안 검토는 두 회사 모두 통과. 비용 조건은 B사가 유리. 다음 주 월요일까지 기술팀이 통합 난이도 비교.\n요청: 사실과 후속 판단 기준을 요약해 주세요.",
      promptBody:
        "협력사 솔루션 평가 회의를 편향 없이 요약하세요. 기능 평가는 A사 86점, B사 82점이며 두 회사 모두 보안 검토를 통과했습니다. 비용 조건은 B사가 유리하고 기술팀이 다음 주 월요일까지 통합 난이도를 비교합니다. 현재 비교 결과와 최종 결정 전 확인 사항을 분리해 작성하고 임의로 업체를 선정하지 마세요.",
      fixtureResponse:
        "현재 비교 결과\n- 기능 점수는 A사 86점, B사 82점입니다.\n- 두 회사 모두 보안 검토를 통과했습니다.\n- 비용 조건은 B사가 상대적으로 유리합니다.\n\n최종 결정 전 확인 사항\n- 기술팀이 다음 주 월요일까지 양사의 통합 난이도를 비교한 후 최종 판단합니다."
    },
    {
      id: "meeting-summary-08",
      workId: "MEETING_SUMMARY_008",
      requestLabel: "3분기 목표 조정 회의",
      requestText:
        "회의 메모: 신규 계약 목표 40건 유지. 체험 전환율 목표는 18%에서 20%로 상향. 고객 이탈률 목표는 3% 이하. 영업 대시보드는 매주 월요일 갱신.\n요청: KPI 이름, 기존값, 목표값을 명확히 정리해 주세요.",
      promptBody:
        "3분기 목표 조정 회의를 KPI 중심으로 요약하세요. 신규 계약 목표는 40건으로 유지하고 체험 전환율 목표는 18%에서 20%로 상향하며 고객 이탈률 목표는 3% 이하입니다. 영업 대시보드는 매주 월요일 갱신합니다. KPI, 변경 내용, 운영 주기의 형식으로 수치를 정확히 보존해 작성하세요.",
      fixtureResponse:
        "- 신규 계약: 목표 40건을 유지합니다.\n- 체험 전환율: 기존 18%에서 목표 20%로 상향합니다.\n- 고객 이탈률: 3% 이하를 목표로 관리합니다.\n- 운영 주기: 영업 대시보드를 매주 월요일 갱신합니다."
    },
    {
      id: "meeting-summary-09",
      workId: "MEETING_SUMMARY_009",
      requestLabel: "결제 장애 회고 회의",
      requestText:
        "회의 메모: 장애 원인은 외부 결제사 타임아웃. 14분간 결제 실패 38건. 재시도 로직은 개발팀이 수요일 배포. 알림 임계치는 운영팀이 오늘 조정. 고객 재결제 안내는 CS팀 담당.\n요청: 영향, 원인, 재발 방지로 요약해 주세요.",
      promptBody:
        "결제 장애 회고 메모를 한국어로 요약하세요. 외부 결제사 타임아웃으로 14분 동안 결제 38건이 실패했습니다. 개발팀은 수요일 재시도 로직을 배포하고 운영팀은 오늘 알림 임계치를 조정하며 CS팀은 영향 고객에게 재결제 방법을 안내합니다. 영향, 확인된 원인, 재발 방지 조치 순으로 작성하고 추정 원인은 추가하지 마세요.",
      fixtureResponse:
        "영향\n- 14분 동안 결제 38건이 실패했습니다.\n\n확인된 원인\n- 외부 결제사의 응답 타임아웃이 장애 원인으로 확인되었습니다.\n\n재발 방지 조치\n- 운영팀은 오늘 알림 임계치를 조정하고, 개발팀은 수요일 재시도 로직을 배포합니다. CS팀은 영향 고객에게 재결제 방법을 안내합니다."
    },
    {
      id: "meeting-summary-10",
      workId: "MEETING_SUMMARY_010",
      requestLabel: "고객 데이터 이전 회의",
      requestText:
        "회의 메모: 1차 이전 대상 5만 건. 금요일 밤 11시 시작, 예상 2시간. 이전 중 관리자 화면만 읽기 전용. 검증 샘플 500건은 데이터팀 담당. 실패율 0.5% 초과 시 롤백.\n요청: 실행 계획과 중단 기준을 정리해 주세요.",
      promptBody:
        "고객 데이터 이전 회의를 실행 계획으로 요약하세요. 1차 대상은 5만 건이고 금요일 밤 11시에 시작해 약 2시간이 예상됩니다. 이전 중 관리자 화면만 읽기 전용이며 데이터팀이 샘플 500건을 검증합니다. 실패율이 0.5%를 초과하면 롤백합니다. 사전 조건, 실행, 검증, 중단 기준의 네 단계로 수치를 보존해 작성하세요.",
      fixtureResponse:
        "1. 사전 조건: 금요일 밤 11시부터 관리자 화면을 읽기 전용으로 전환합니다.\n2. 실행: 고객 데이터 5만 건의 1차 이전을 시작하며 예상 소요 시간은 2시간입니다.\n3. 검증: 데이터팀이 이전 결과 중 500건을 표본 검증합니다.\n4. 중단 기준: 실패율이 0.5%를 초과하면 이전을 중단하고 롤백합니다."
    }
  ]),
  "email-translation": defineFixtures([
    {
      id: "email-translation-01",
      workId: "EMAIL_TRANSLATION_001",
      requestLabel: "파트너 미팅 일정 조율",
      requestText:
        "번역할 원문: 안녕하세요. 공동 마케팅 계획을 논의하기 위해 다음 주 화요일 오전 10시에 30분 미팅이 가능하신지 확인 부탁드립니다. 어려우시면 같은 날 오후 2시도 가능합니다.\n요청: 정중한 비즈니스 영어 이메일로 번역해 주세요.",
      promptBody:
        "다음 한국어 메일을 자연스럽고 정중한 비즈니스 영어로 번역하세요. 제목과 본문을 포함하고 시간은 현지 시간 기준임을 명시하세요. 원문: '안녕하세요. 공동 마케팅 계획을 논의하기 위해 다음 주 화요일 오전 10시에 30분 미팅이 가능하신지 확인 부탁드립니다. 어려우시면 같은 날 오후 2시도 가능합니다. 회신 부탁드립니다.' 날짜, 오전 10시, 오후 2시, 30분을 바꾸지 말고 번역문만 출력하세요.",
      fixtureResponse:
        "Subject: Meeting to Discuss Our Joint Marketing Plan\n\nHello,\n\nCould you please confirm whether you are available for a 30-minute meeting next Tuesday at 10:00 AM local time to discuss our joint marketing plan? If that time is not convenient, we are also available at 2:00 PM on the same day.\n\nI look forward to your reply."
    },
    {
      id: "email-translation-02",
      workId: "EMAIL_TRANSLATION_002",
      requestLabel: "제안서 제출 기한 연장 요청",
      requestText:
        "번역할 원문: 내부 검토에 예상보다 시간이 필요해 제안서 제출일을 6월 12일에서 6월 14일로 이틀 연장할 수 있는지 문의드립니다. 일정에 영향을 드려 죄송합니다.\n요청: 책임을 회피하지 않는 정중한 영어 이메일로 번역해 주세요.",
      promptBody:
        "다음 한국어 메일을 책임감 있고 정중한 비즈니스 영어로 번역하세요. 제목과 본문을 포함하세요. 원문: '내부 검토에 예상보다 시간이 더 필요하여 제안서 제출일을 6월 12일에서 6월 14일로 이틀 연장할 수 있는지 문의드립니다. 귀사의 검토 일정에 영향을 드려 죄송합니다. 가능 여부를 알려주시면 감사하겠습니다.' 두 날짜와 이틀이라는 기간을 정확히 보존하고 번역문만 출력하세요.",
      fixtureResponse:
        "Subject: Request for a Two-Day Proposal Deadline Extension\n\nHello,\n\nOur internal review is taking longer than expected, so we would like to ask whether the proposal deadline could be extended by two days, from June 12 to June 14. We apologize for any impact this may have on your review schedule. Please let us know whether this adjustment would be possible."
    },
    {
      id: "email-translation-03",
      workId: "EMAIL_TRANSLATION_003",
      requestLabel: "견적서 수신 확인",
      requestText:
        "번역할 원문: 보내주신 연간 라이선스 견적서를 잘 받았습니다. 사용자 150명 기준 가격과 기술지원 범위를 금요일까지 검토한 뒤 답변드리겠습니다.\n요청: 간결한 영어 회신 메일로 번역해 주세요.",
      promptBody:
        "다음 한국어 회신을 간결한 비즈니스 영어 이메일로 번역하세요. 원문: '보내주신 연간 라이선스 견적서를 잘 받았습니다. 사용자 150명 기준 가격과 기술지원 범위를 금요일까지 내부 검토한 뒤 답변드리겠습니다. 상세 자료를 보내주셔서 감사합니다.' 사용자 수 150명과 금요일 기한을 정확히 보존하고 제목과 본문만 출력하세요.",
      fixtureResponse:
        "Subject: Confirmation of Quotation Receipt\n\nHello,\n\nWe have received your quotation for the annual license. We will review the pricing for 150 users and the scope of technical support internally and respond by Friday. Thank you for providing the detailed information."
    },
    {
      id: "email-translation-04",
      workId: "EMAIL_TRANSLATION_004",
      requestLabel: "제품 샘플 수령 확인",
      requestText:
        "번역할 원문: 오늘 제품 샘플 3개를 이상 없이 받았습니다. 품질 검토 결과는 7월 8일까지 공유드리겠습니다. 빠른 발송에 감사드립니다.\n요청: 자연스러운 영어 이메일로 번역해 주세요.",
      promptBody:
        "다음 한국어 메일을 자연스러운 비즈니스 영어로 번역하세요. 원문: '오늘 제품 샘플 3개를 모두 이상 없이 받았습니다. 내부 품질 검토를 진행한 뒤 결과를 7월 8일까지 공유드리겠습니다. 빠르게 발송해 주셔서 감사합니다.' 샘플 수량 3개와 7월 8일을 정확히 보존하고 제목과 본문만 출력하세요.",
      fixtureResponse:
        "Subject: Confirmation of Sample Delivery\n\nHello,\n\nWe received all three product samples today in good condition. We will complete our internal quality review and share the results by July 8. Thank you for arranging the prompt shipment."
    },
    {
      id: "email-translation-05",
      workId: "EMAIL_TRANSLATION_005",
      requestLabel: "계약서 조항 수정 요청",
      requestText:
        "번역할 원문: 계약서 제8조의 자동 갱신 통지 기간을 30일에서 60일로 변경할 수 있는지 검토 부탁드립니다. 다른 조항에는 의견이 없습니다.\n요청: 협상적이지만 부드러운 영어로 번역해 주세요.",
      promptBody:
        "다음 한국어 메일을 협조적이고 부드러운 비즈니스 영어로 번역하세요. 원문: '계약서 검토를 완료했습니다. 제8조의 자동 갱신 통지 기간을 30일에서 60일로 변경할 수 있는지 검토 부탁드립니다. 그 외 조항에는 별도 의견이 없습니다. 검토 결과를 알려주시면 감사하겠습니다.' 제8조와 30일, 60일을 정확히 보존하고 제목과 본문만 출력하세요.",
      fixtureResponse:
        "Subject: Request to Review the Renewal Notice Period\n\nHello,\n\nWe have completed our review of the agreement. Could you please consider revising the automatic renewal notice period in Article 8 from 30 days to 60 days? We have no additional comments on the other provisions and would appreciate your feedback on this request."
    },
    {
      id: "email-translation-06",
      workId: "EMAIL_TRANSLATION_006",
      requestLabel: "출시 일정 최종 확인",
      requestText:
        "번역할 원문: 양사 공동 기능의 출시일을 9월 3일로 최종 확인하고자 합니다. 배포는 한국 시간 오후 3시에 시작하며 변경 사항이 있으면 8월 30일까지 알려주세요.\n요청: 일정 확인용 영어 이메일로 번역해 주세요.",
      promptBody:
        "다음 한국어 메일을 명확한 비즈니스 영어로 번역하세요. 원문: '양사 공동 기능의 출시일을 9월 3일로 최종 확인하고자 합니다. 배포는 한국 시간 오후 3시에 시작할 예정입니다. 일정 변경이 필요한 경우 8월 30일까지 알려주시기 바랍니다.' 9월 3일, 오후 3시 KST, 8월 30일을 정확히 보존하고 제목과 본문만 출력하세요.",
      fixtureResponse:
        "Subject: Final Confirmation of the Joint Feature Launch\n\nHello,\n\nWe would like to confirm September 3 as the final launch date for our joint feature. Deployment is scheduled to begin at 3:00 PM KST. If any schedule change is required, please let us know by August 30."
    },
    {
      id: "email-translation-07",
      workId: "EMAIL_TRANSLATION_007",
      requestLabel: "청구서 금액 정정 요청",
      requestText:
        "번역할 원문: 5월 청구서에 종료된 계정 2개의 사용료가 포함되어 있습니다. 총액을 4,800달러에서 4,600달러로 정정한 청구서를 요청드립니다.\n요청: 근거가 분명한 영어 이메일로 번역해 주세요.",
      promptBody:
        "다음 한국어 메일을 객관적이고 정중한 비즈니스 영어로 번역하세요. 원문: '5월 청구서를 확인한 결과, 이미 종료된 계정 2개의 사용료가 포함되어 있습니다. 해당 항목을 제외하여 총액을 미화 4,800달러에서 4,600달러로 정정한 청구서를 보내주시기 바랍니다. 확인이 필요한 자료가 있으면 알려주세요.' 계정 2개와 두 금액을 정확히 보존하고 제목과 본문만 출력하세요.",
      fixtureResponse:
        "Subject: Request for a Corrected May Invoice\n\nHello,\n\nOur review of the May invoice found charges for two accounts that had already been deactivated. Please remove those items and issue a corrected invoice reflecting a total of USD 4,600 instead of USD 4,800. Let us know if you need any supporting information."
    },
    {
      id: "email-translation-08",
      workId: "EMAIL_TRANSLATION_008",
      requestLabel: "온라인 세미나 초대",
      requestText:
        "번역할 원문: 10월 15일 오후 4시 한국 시간에 열리는 데이터 거버넌스 온라인 세미나에 초대드립니다. 참석 등록은 10월 10일까지입니다.\n요청: 파트너 초대용 영어 이메일로 번역해 주세요.",
      promptBody:
        "다음 한국어 초대 메일을 따뜻하지만 전문적인 비즈니스 영어로 번역하세요. 원문: '귀사를 10월 15일 오후 4시 한국 시간에 열리는 데이터 거버넌스 온라인 세미나에 초대드립니다. 주요 운영 사례와 도입 체크리스트를 공유할 예정입니다. 참석을 원하시면 10월 10일까지 등록해 주세요.' 두 날짜와 시간대를 정확히 보존하고 제목과 본문만 출력하세요.",
      fixtureResponse:
        "Subject: Invitation to Our Data Governance Webinar\n\nHello,\n\nWe would like to invite you to our Data Governance Webinar on October 15 at 4:00 PM KST. We will share key operational examples and an implementation checklist. If you would like to attend, please register by October 10."
    },
    {
      id: "email-translation-09",
      workId: "EMAIL_TRANSLATION_009",
      requestLabel: "회의 후속 자료 전달",
      requestText:
        "번역할 원문: 오늘 논의한 API 연동 구조도와 테스트 일정표를 첨부합니다. 기술 질문은 목요일까지 보내주시면 금요일 회의에서 답변드리겠습니다.\n요청: 후속 조치가 분명한 영어 이메일로 번역해 주세요.",
      promptBody:
        "다음 한국어 후속 메일을 명확한 비즈니스 영어로 번역하세요. 원문: '오늘 회의에서 논의한 API 연동 구조도와 테스트 일정표를 첨부합니다. 검토 중 기술 질문이 있으면 목요일까지 보내주세요. 취합한 질문은 금요일 후속 회의에서 답변드리겠습니다.' 첨부 자료 두 종류와 목요일, 금요일 일정을 보존하고 제목과 본문만 출력하세요.",
      fixtureResponse:
        "Subject: API Integration Materials and Next Steps\n\nHello,\n\nAttached are the API integration architecture diagram and test schedule discussed in today's meeting. Please send us any technical questions by Thursday. We will address the collected questions during our follow-up meeting on Friday."
    },
    {
      id: "email-translation-10",
      workId: "EMAIL_TRANSLATION_010",
      requestLabel: "배송 지연 사전 안내",
      requestText:
        "번역할 원문: 항공 운송 일정 변경으로 200개 물량의 도착이 11월 6일에서 11월 8일로 늦어질 예정입니다. 새 일정표는 내일 공유하겠습니다.\n요청: 사과와 후속 조치를 포함한 영어 이메일로 번역해 주세요.",
      promptBody:
        "다음 한국어 안내 메일을 책임감 있는 비즈니스 영어로 번역하세요. 원문: '항공 운송 일정 변경으로 주문하신 200개 물량의 도착 예정일이 11월 6일에서 11월 8일로 늦어질 예정입니다. 일정 변경으로 불편을 드려 죄송합니다. 갱신된 운송 일정표는 내일 공유드리겠습니다.' 수량 200개와 두 날짜, 내일 공유 약속을 정확히 보존하고 제목과 본문만 출력하세요.",
      fixtureResponse:
        "Subject: Update on the Delivery Schedule\n\nHello,\n\nDue to a change in the air freight schedule, the expected arrival date for your order of 200 units will be delayed from November 6 to November 8. We apologize for the inconvenience caused by this change. We will share the updated shipping schedule tomorrow."
    }
  ]),
  ...CONSUMER_AUDIENCE_FIXTURES
} satisfies Record<ServiceId, readonly AudienceFixture[]>;
