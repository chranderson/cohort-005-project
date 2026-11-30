import { describe, it, expect } from "vitest";
import {
  buildRefundApprovedEmail,
  buildRefundDeclinedEmail,
  buildRefundRequestedEmail,
  checkRefundEligibility,
  REFUND_WATCH_LIMIT_SECONDS,
  type RefundEligibilityFacts,
} from "./refunds";

const purchasedAt = new Date(2026, 10, 1, 23, 0); // 1 Nov 2026, 23:00 local

function facts(overrides: Partial<RefundEligibilityFacts> = {}) {
  return {
    purchasedAt,
    today: new Date(2026, 10, 5, 12, 0),
    secondsWatched: 0,
    completedLessonCount: 0,
    totalLessonCount: 10,
    isClaimedTeamSeat: false,
    hasRefundRequest: false,
    ...overrides,
  };
}

describe("checkRefundEligibility", () => {
  it("is eligible for a fresh purchase", () => {
    expect(checkRefundEligibility(facts())).toEqual({
      eligible: true,
      lastDayInWindow: "2026-11-15",
    });
  });

  it("counts the whole of the fourteenth day inside the Refund Window", () => {
    const result = checkRefundEligibility(
      facts({ today: new Date(2026, 10, 15, 23, 59) })
    );
    expect(result.eligible).toBe(true);
  });

  it("is ineligible the day after the Refund Window closes", () => {
    const result = checkRefundEligibility(
      facts({ today: new Date(2026, 10, 16, 0, 1) })
    );
    expect(result).toMatchObject({
      eligible: false,
      reason: "outside-refund-window",
    });
  });

  it("allows only one Refund Request per purchase, whatever its outcome", () => {
    expect(
      checkRefundEligibility(facts({ hasRefundRequest: true }))
    ).toMatchObject({ eligible: false, reason: "already-requested" });
  });

  it("is ineligible for a claimed team seat", () => {
    expect(
      checkRefundEligibility(facts({ isClaimedTeamSeat: true }))
    ).toMatchObject({ eligible: false, reason: "claimed-team-seat" });
  });

  it("is ineligible at two hours watched", () => {
    expect(
      checkRefundEligibility(
        facts({ secondsWatched: REFUND_WATCH_LIMIT_SECONDS })
      )
    ).toMatchObject({ eligible: false, reason: "watched-too-much" });
  });

  it("is ineligible at half the lessons completed", () => {
    expect(
      checkRefundEligibility(facts({ completedLessonCount: 5 }))
    ).toMatchObject({ eligible: false, reason: "completed-too-much" });
  });

  it("is eligible just under half the lessons completed", () => {
    expect(
      checkRefundEligibility(facts({ completedLessonCount: 4 })).eligible
    ).toBe(true);
  });

  it("ignores the completion rule for a course with no lessons", () => {
    expect(
      checkRefundEligibility(facts({ totalLessonCount: 0 })).eligible
    ).toBe(true);
  });
});

describe("refund emails", () => {
  const student = { name: "Liam", email: "liam@example.com" };

  it("confirms a Refund Request with the Refund Amount", () => {
    const email = buildRefundRequestedEmail({
      student,
      courseTitle: "Introduction to TypeScript",
      refundAmount: 4900,
    });
    expect(email.to).toBe("liam@example.com");
    expect(email.subject).toBe(
      "Refund Request received — Introduction to TypeScript"
    );
    expect(email.body).toContain("$49.00");
    expect(email.body).not.toMatch(/reversal|chargeback/i);
  });

  it("tells the student access has ended when Approved", () => {
    const email = buildRefundApprovedEmail({
      student,
      courseTitle: "Introduction to TypeScript",
      refundAmount: 4900,
    });
    expect(email.subject).toContain("approved");
    expect(email.body).toContain("$49.00");
    expect(email.body).toContain("access to the course has ended");
  });

  it("includes the Decline Reason when Declined", () => {
    const email = buildRefundDeclinedEmail({
      student,
      courseTitle: "Introduction to TypeScript",
      declineReason: "You completed the course before asking.",
    });
    expect(email.subject).toContain("declined");
    expect(email.body).toContain("You completed the course before asking.");
  });
});
