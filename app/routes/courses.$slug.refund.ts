import { data, redirect } from "react-router";
import { z } from "zod";
import { eq } from "drizzle-orm";
import type { Route } from "./+types/courses.$slug.refund";
import { getCurrentUserId } from "~/lib/session";
import { db } from "~/db";
import { courses, refunds, users, RefundStatus } from "~/db/schema";
import { parseFormData, parseParams } from "~/lib/validation";
import { buildRefundRequestedEmail, sendEmail } from "~/lib/refunds";
import { getPurchaseRefundEligibility } from "~/lib/refunds.server";

const refundParamsSchema = z.object({
  slug: z.string().min(1),
});

const refundRequestSchema = z.object({
  refundReason: z
    .string()
    .trim()
    .min(10, "Tell us a little more about why you want a refund.")
    .max(1000, "Please keep your reason under 1000 characters."),
});

function getCourseBySlug(slug: string) {
  return db.select().from(courses).where(eq(courses.slug, slug)).get();
}

export async function action({ params, request }: Route.ActionArgs) {
  const currentUserId = await getCurrentUserId(request);

  if (!currentUserId) {
    throw data("You must be logged in to request a refund.", { status: 401 });
  }

  const { slug } = parseParams(params, refundParamsSchema);
  const course = getCourseBySlug(slug);

  if (!course) {
    throw data("Course not found", { status: 404 });
  }

  const student = db
    .select()
    .from(users)
    .where(eq(users.id, currentUserId))
    .get();

  if (!student) {
    throw data("User not found", { status: 404 });
  }

  const purchaseEligibility = getPurchaseRefundEligibility(
    currentUserId,
    course.id
  );

  if (!purchaseEligibility) {
    throw data("You have not bought this course.", { status: 403 });
  }

  const { purchase, refundAmount, eligibility } = purchaseEligibility;

  if (!eligibility.eligible) {
    throw data(eligibility.message, {
      status: eligibility.reason === "already-requested" ? 409 : 403,
    });
  }

  const formData = await request.formData();
  const parsed = parseFormData(formData, refundRequestSchema);

  if (!parsed.success) {
    return data({ errors: parsed.errors }, { status: 400 });
  }

  db.insert(refunds)
    .values({
      purchaseId: purchase.id,
      status: RefundStatus.Requested,
      refundReason: parsed.data.refundReason,
    })
    .run();

  sendEmail(
    buildRefundRequestedEmail({
      student: { name: student.name, email: student.email },
      courseTitle: course.title,
      refundAmount,
    })
  );

  return redirect("/settings");
}
