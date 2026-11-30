import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "~/db";
import {
  coupons,
  lessonProgress,
  lessons,
  LessonProgressStatus,
  modules,
  purchases,
  refunds,
  videoWatchEvents,
} from "~/db/schema";
import { checkRefundEligibility, type RefundEligibility } from "~/lib/refunds";

function getLatestPurchase(studentId: number, courseId: number) {
  return db
    .select()
    .from(purchases)
    .where(
      and(eq(purchases.userId, studentId), eq(purchases.courseId, courseId))
    )
    .orderBy(sql`${purchases.createdAt} desc`)
    .get();
}

function getLessonIdsForCourse(courseId: number): number[] {
  return db
    .select({ id: lessons.id })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .where(eq(modules.courseId, courseId))
    .all()
    .map((row) => row.id);
}

function getCompletedLessonCount(studentId: number, lessonIds: number[]) {
  if (lessonIds.length === 0) return 0;

  const result = db
    .select({ count: sql<number>`count(*)` })
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, studentId),
        eq(lessonProgress.status, LessonProgressStatus.Completed),
        inArray(lessonProgress.lessonId, lessonIds)
      )
    )
    .get();

  return result?.count ?? 0;
}

function getSecondsWatched(studentId: number, lessonIds: number[]) {
  if (lessonIds.length === 0) return 0;

  const furthestPerLesson = db
    .select({
      furthest: sql<number>`max(${videoWatchEvents.positionSeconds})`,
    })
    .from(videoWatchEvents)
    .where(
      and(
        eq(videoWatchEvents.userId, studentId),
        inArray(videoWatchEvents.lessonId, lessonIds)
      )
    )
    .groupBy(videoWatchEvents.lessonId)
    .all();

  return furthestPerLesson.reduce((total, row) => total + row.furthest, 0);
}

function isClaimedTeamSeat(purchaseId: number) {
  const claimedSeat = db
    .select({ id: coupons.id })
    .from(coupons)
    .where(
      and(eq(coupons.purchaseId, purchaseId), isNotNull(coupons.redeemedAt))
    )
    .get();

  return Boolean(claimedSeat);
}

function hasRefundRequest(purchaseId: number) {
  const existing = db
    .select({ id: refunds.id })
    .from(refunds)
    .where(eq(refunds.purchaseId, purchaseId))
    .get();

  return Boolean(existing);
}

export type PurchaseRefundEligibility = {
  purchase: typeof purchases.$inferSelect;
  /** Always the Amount Paid — never the course's current price. */
  refundAmount: number;
  eligibility: RefundEligibility;
};

/**
 * The student's latest purchase of a course, with its Refund Eligibility.
 * Returns null when they have not bought the course.
 */
export function getPurchaseRefundEligibility(
  studentId: number,
  courseId: number,
  today: Date = new Date()
): PurchaseRefundEligibility | null {
  const purchase = getLatestPurchase(studentId, courseId);
  if (!purchase) return null;

  const lessonIds = getLessonIdsForCourse(courseId);

  const eligibility = checkRefundEligibility({
    purchasedAt: new Date(purchase.createdAt),
    today,
    secondsWatched: getSecondsWatched(studentId, lessonIds),
    completedLessonCount: getCompletedLessonCount(studentId, lessonIds),
    totalLessonCount: lessonIds.length,
    isClaimedTeamSeat: isClaimedTeamSeat(purchase.id),
    hasRefundRequest: hasRefundRequest(purchase.id),
  });

  return { purchase, refundAmount: purchase.amountPaid, eligibility };
}
