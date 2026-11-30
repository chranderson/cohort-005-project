import { formatPrice } from "~/lib/utils";

// ─── Refund Eligibility ───
// The single definition of the rules for a Refund Request. The course page
// uses it to decide whether to offer "Request a refund", and the refund action
// uses it to decide whether to accept one — so the two cannot drift apart.
// See GLOSSARY.md for the terms.

export const REFUND_WINDOW_DAYS = 14;
export const REFUND_WATCH_LIMIT_SECONDS = 2 * 60 * 60;
export const REFUND_COMPLETION_LIMIT = 0.5;

export type RefundEligibilityFacts = {
  purchasedAt: Date;
  today: Date;
  secondsWatched: number;
  completedLessonCount: number;
  totalLessonCount: number;
  isClaimedTeamSeat: boolean;
  hasRefundRequest: boolean;
};

export type IneligibleReason =
  | "already-requested"
  | "claimed-team-seat"
  | "outside-refund-window"
  | "watched-too-much"
  | "completed-too-much";

export type RefundEligibility =
  | { eligible: true; lastDayInWindow: string }
  | { eligible: false; reason: IneligibleReason; message: string };

const INELIGIBLE_MESSAGES: Record<IneligibleReason, string> = {
  "already-requested":
    "You have already made a Refund Request for this purchase.",
  "claimed-team-seat": "A claimed team seat can't be refunded.",
  "outside-refund-window": `The ${REFUND_WINDOW_DAYS}-day Refund Window has closed.`,
  "watched-too-much":
    "You've watched too much of this course to request a refund.",
  "completed-too-much":
    "You've completed too much of this course to request a refund.",
};

function ineligible(reason: IneligibleReason): RefundEligibility {
  return { eligible: false, reason, message: INELIGIBLE_MESSAGES[reason] };
}

// The Refund Window is counted in whole calendar days, not hours — someone who
// buys at 23:00 still gets the whole of their fourteenth day.
export function calendarDay(when: Date): string {
  const year = when.getFullYear();
  const month = String(when.getMonth() + 1).padStart(2, "0");
  const day = String(when.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function lastDayOfRefundWindow(purchasedAt: Date): string {
  const deadline = new Date(purchasedAt);
  deadline.setDate(deadline.getDate() + REFUND_WINDOW_DAYS);
  return calendarDay(deadline);
}

export function checkRefundEligibility(
  facts: RefundEligibilityFacts
): RefundEligibility {
  // One Refund Request per purchase, whatever its outcome.
  if (facts.hasRefundRequest) return ineligible("already-requested");

  // A claimed seat from a team licence belongs to the team.
  if (facts.isClaimedTeamSeat) return ineligible("claimed-team-seat");

  const today = calendarDay(facts.today);
  const lastDayInWindow = lastDayOfRefundWindow(facts.purchasedAt);
  if (today < calendarDay(facts.purchasedAt) || today > lastDayInWindow) {
    return ineligible("outside-refund-window");
  }

  if (facts.secondsWatched >= REFUND_WATCH_LIMIT_SECONDS) {
    return ineligible("watched-too-much");
  }

  if (
    facts.totalLessonCount > 0 &&
    facts.completedLessonCount / facts.totalLessonCount >=
      REFUND_COMPLETION_LIMIT
  ) {
    return ineligible("completed-too-much");
  }

  return { eligible: true, lastDayInWindow };
}

// ─── Emails ───
// One email per Refund Request state. There is no mail transport wired up
// yet, so built messages go to the server log via sendEmail.

export type Email = { to: string; subject: string; body: string };

type EmailStudent = { name: string; email: string };

function signOff(lines: string[]): string {
  return [...lines, "", "— The Cadence team"].join("\n");
}

export function buildRefundRequestedEmail(input: {
  student: EmailStudent;
  courseTitle: string;
  refundAmount: number;
}): Email {
  return {
    to: input.student.email,
    subject: `Refund Request received — ${input.courseTitle}`,
    body: signOff([
      `Hi ${input.student.name},`,
      "",
      `We have your Refund Request for "${input.courseTitle}".`,
      `If it is approved, your Refund will be ${formatPrice(input.refundAmount)}, the amount you paid.`,
      "",
      "A member of our team reviews every Refund Request by hand. You do not need to do anything else — we will email you with the decision.",
    ]),
  };
}

export function buildRefundApprovedEmail(input: {
  student: EmailStudent;
  courseTitle: string;
  refundAmount: number;
}): Email {
  return {
    to: input.student.email,
    subject: `Refund Request approved — ${input.courseTitle}`,
    body: signOff([
      `Hi ${input.student.name},`,
      "",
      `Your Refund Request for "${input.courseTitle}" has been approved.`,
      `We are sending ${formatPrice(input.refundAmount)} back to the card you paid with. Your bank may take a few days to show it.`,
      "",
      "Your access to the course has ended.",
    ]),
  };
}

export function buildRefundDeclinedEmail(input: {
  student: EmailStudent;
  courseTitle: string;
  declineReason: string;
}): Email {
  return {
    to: input.student.email,
    subject: `Refund Request declined — ${input.courseTitle}`,
    body: signOff([
      `Hi ${input.student.name},`,
      "",
      `Your Refund Request for "${input.courseTitle}" has been declined, so no money will be sent.`,
      "",
      "The reason we gave:",
      input.declineReason,
      "",
      "You still have full access to the course. If you disagree with this decision, reply to this email and our support team will take a look.",
    ]),
  };
}

export function sendEmail(email: Email) {
  console.log(`[email] to=${email.to} subject=${email.subject}\n${email.body}`);
}
