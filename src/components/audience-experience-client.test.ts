import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  ChatMarkdown,
  formatModel,
  formatResponseTime,
  getAudienceSafetyPresentation,
  readAudienceEventStream,
  shouldShowResponseModel
} from "@/components/audience-experience-client";
import type { AudienceRequestResult } from "@/lib/shared/types";

describe("chat markdown", () => {
  it("renders common GFM elements and keeps raw HTML inert", () => {
    const html = renderToStaticMarkup(
      createElement(ChatMarkdown, {
        content:
          "## Summary\n\n- **Done**\n- ~~Removed~~\n\n| Item | Value |\n| --- | --- |\n| Model | `gpt-5` |\n\n[GateLM](https://example.com)\n\n<script>alert(1)</script>"
      })
    );

    expect(html).toContain("<h2>Summary</h2>");
    expect(html).toContain("<ul>");
    expect(html).toContain("<strong>Done</strong>");
    expect(html).toContain("<del>Removed</del>");
    expect(html).toContain("<table>");
    expect(html).toContain("<code>gpt-5</code>");
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer noopener"');
    expect(html).not.toContain("<script>");
  });
});

describe("audience model label", () => {
  it("removes only the GateLM UUID prefix", () => {
    expect(
      formatModel("a5e3cd54-bc8b-4f60-9464-738f80b17da3:gpt-5")
    ).toBe("gpt-5");
  });

  it("preserves model references without a UUID prefix", () => {
    expect(formatModel("openai:gpt-5")).toBe("openai:gpt-5");
    expect(formatModel("low-cost")).toBe("비용 최적화 모델");
    expect(formatModel(null)).toBe("자동 선택 모델");
  });

  it("hides the model label when GateLM returns a cached response", () => {
    expect(shouldShowResponseModel("hit")).toBe(false);
    expect(shouldShowResponseModel("miss")).toBe(true);
    expect(shouldShowResponseModel("bypass")).toBe(true);
  });
});

describe("audience response timing", () => {
  it("labels measured TTFT instead of total request duration", () => {
    expect(formatResponseTime(84, 350)).toBe("첫 응답까지 84ms");
    expect(formatResponseTime(1_250, 3_000)).toBe("첫 응답까지 1.3초");
  });

  it("keeps the total-duration fallback when TTFT is unavailable", () => {
    expect(formatResponseTime(null, 350)).toBe("350ms 소요");
    expect(formatResponseTime(undefined, 350)).toBe("350ms 소요");
  });
});

describe("audience response stream", () => {
  it("appends deltas and returns the final GateLM result", async () => {
    const result: AudienceRequestResult = {
      source: "gateway",
      clientRequestId: "35b1ef79-2d57-491a-aa93-f8d706a0319e",
      serviceId: "customer-reply",
      fixtureId: "customer-reply-01",
      status: 200,
      outcome: "success",
      content: "안녕하세요",
      gatewayRequestId: "request-stream-1",
      latencyMs: 120,
      ttftMs: 84,
      trace: {
        cacheStatus: "miss",
        maskingAction: "none",
        category: "general",
        difficulty: "simple",
        modelRef: "gpt-5",
        routingReason: "category_difficulty_matrix",
        providerCalled: true,
        estimatedCostUsd: "0.0001"
      }
    };
    const response = new Response(
      [
        'event: delta\ndata: {"content":"안녕"}\n\n',
        'event: delta\ndata: {"content":"하세요"}\n\n',
        `event: complete\ndata: ${JSON.stringify({ result, replayed: false })}\n\n`
      ].join(""),
      { headers: { "Content-Type": "text/event-stream" } }
    );
    let streamed = "";

    const payload = await readAudienceEventStream(response, (delta) => {
      streamed += delta;
    });

    expect(streamed).toBe("안녕하세요");
    expect(payload.result).toEqual(result);
  });
});

describe("audience safety presentation", () => {
  it("describes a redacted request before showing the AI response", () => {
    expect(
      getAudienceSafetyPresentation(resultWithSafety("redacted"))
    ).toEqual({
      kind: "redacted",
      message:
        "개인정보 보호를 위해 일부 정보를 마스킹한 뒤 AI 모델에 전달했습니다."
    });
  });

  it("replaces a blocked response with the safety policy notice", () => {
    expect(
      getAudienceSafetyPresentation(resultWithSafety("blocked", "blocked"))
    ).toEqual({
      kind: "blocked",
      title: "요청을 처리할 수 없습니다.",
      message: "안전 정책에 따라 이 요청은 차단되었습니다."
    });
  });

  it("does not add a safety notice to a normal or limited response", () => {
    expect(getAudienceSafetyPresentation(resultWithSafety("none"))).toBeNull();
    expect(
      getAudienceSafetyPresentation(resultWithSafety("none", "limited"))
    ).toBeNull();
  });
});

function resultWithSafety(
  maskingAction: AudienceRequestResult["trace"]["maskingAction"],
  outcome: AudienceRequestResult["outcome"] = "success"
): Pick<AudienceRequestResult, "outcome" | "trace"> {
  return {
    outcome,
    trace: {
      cacheStatus: "bypass",
      maskingAction,
      category: "general",
      difficulty: "simple",
      modelRef: null,
      routingReason: null,
      providerCalled: false,
      estimatedCostUsd: "0"
    }
  };
}
