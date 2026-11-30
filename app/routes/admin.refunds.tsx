import { useEffect, useState } from "react";
import { data, isRouteErrorResponse, Link, useFetcher } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { and, asc, eq } from "drizzle-orm";
import { AlertTriangle } from "lucide-react";
import type { Route } from "./+types/admin.refunds";
import { db } from "~/db";
import {
  courses,
  enrollments,
  purchases,
  refunds,
  RefundStatus,
  UserRole,
  users,
} from "~/db/schema";
import { getCurrentUserId } from "~/lib/session";
import { parseFormData } from "~/lib/validation";
import {
  buildRefundApprovedEmail,
  buildRefundDeclinedEmail,
  sendEmail,
} from "~/lib/refunds";
import { formatPrice } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";

// The Reviewer's page: Admins decide Refund Requests here. See GLOSSARY.md.

const reviewActionSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("approve"),
    refundRequestId: z.coerce.number().int(),
  }),
  z.object({
    intent: z.literal("decline"),
    refundRequestId: z.coerce.number().int(),
    declineReason: z
      .string()
      .trim()
      .min(10, "Tell the student why their Refund Request was declined.")
      .max(1000, "Please keep the Decline Reason under 1000 characters."),
  }),
]);

async function requireReviewer(request: Request) {
  const currentUserId = await getCurrentUserId(request);

  if (!currentUserId) {
    throw data("Select a user from the DevUI panel to review refunds.", {
      status: 401,
    });
  }

  const currentUser = db
    .select()
    .from(users)
    .where(eq(users.id, currentUserId))
    .get();

  if (!currentUser || currentUser.role !== UserRole.Admin) {
    throw data("Only admins can review Refund Requests.", { status: 403 });
  }

  return currentUser;
}

function getRequestedRefundRequests() {
  return db
    .select({
      id: refunds.id,
      refundReason: refunds.refundReason,
      requestedAt: refunds.requestedAt,
      refundAmount: purchases.amountPaid,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      studentName: users.name,
      studentEmail: users.email,
    })
    .from(refunds)
    .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .innerJoin(users, eq(purchases.userId, users.id))
    .where(eq(refunds.status, RefundStatus.Requested))
    .orderBy(asc(refunds.requestedAt))
    .all();
}

function getRequestedRefundRequest(refundRequestId: number) {
  return db
    .select({
      id: refunds.id,
      refundAmount: purchases.amountPaid,
      courseId: courses.id,
      courseTitle: courses.title,
      studentId: users.id,
      studentName: users.name,
      studentEmail: users.email,
    })
    .from(refunds)
    .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .innerJoin(users, eq(purchases.userId, users.id))
    .where(
      and(
        eq(refunds.id, refundRequestId),
        eq(refunds.status, RefundStatus.Requested)
      )
    )
    .get();
}

export function meta() {
  return [
    { title: "Refund Requests — Cadence" },
    { name: "description", content: "Decide students' Refund Requests" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireReviewer(request);
  return { refundRequests: getRequestedRefundRequests() };
}

export async function action({ request }: Route.ActionArgs) {
  const reviewer = await requireReviewer(request);

  const formData = await request.formData();
  const parsed = parseFormData(formData, reviewActionSchema);

  if (!parsed.success) {
    return data({ errors: parsed.errors }, { status: 400 });
  }

  const refundRequest = getRequestedRefundRequest(
    parsed.data.refundRequestId
  );

  if (!refundRequest) {
    throw data("That Refund Request has already been decided.", {
      status: 409,
    });
  }

  const resolvedAt = new Date().toISOString();
  const student = {
    name: refundRequest.studentName,
    email: refundRequest.studentEmail,
  };

  if (parsed.data.intent === "approve") {
    // Access to the course ends as soon as the Refund Request is Approved.
    db.transaction((tx) => {
      tx.update(refunds)
        .set({
          status: RefundStatus.Approved,
          amountRefunded: refundRequest.refundAmount,
          resolvedAt,
          resolvedByUserId: reviewer.id,
        })
        .where(eq(refunds.id, refundRequest.id))
        .run();

      tx.delete(enrollments)
        .where(
          and(
            eq(enrollments.userId, refundRequest.studentId),
            eq(enrollments.courseId, refundRequest.courseId)
          )
        )
        .run();
    });

    sendEmail(
      buildRefundApprovedEmail({
        student,
        courseTitle: refundRequest.courseTitle,
        refundAmount: refundRequest.refundAmount,
      })
    );

    return { success: true };
  }

  db.update(refunds)
    .set({
      status: RefundStatus.Declined,
      declineReason: parsed.data.declineReason,
      resolvedAt,
      resolvedByUserId: reviewer.id,
    })
    .where(eq(refunds.id, refundRequest.id))
    .run();

  sendEmail(
    buildRefundDeclinedEmail({
      student,
      courseTitle: refundRequest.courseTitle,
      declineReason: parsed.data.declineReason,
    })
  );

  return { success: true };
}

export default function AdminRefunds({ loaderData }: Route.ComponentProps) {
  const { refundRequests } = loaderData;

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">Refund Requests</h1>
        <p className="mt-1 text-muted-foreground">
          {refundRequests.length === 0
            ? "No Refund Requests are waiting for a decision."
            : `${refundRequests.length} waiting for a decision, oldest first.`}
        </p>
      </div>

      <div className="max-w-2xl space-y-4">
        {refundRequests.map((refundRequest) => (
          <RefundRequestCard key={refundRequest.id} {...refundRequest} />
        ))}
      </div>
    </div>
  );
}

function RefundRequestCard(props: {
  id: number;
  refundReason: string;
  requestedAt: string;
  refundAmount: number;
  courseTitle: string;
  courseSlug: string;
  studentName: string;
  studentEmail: string;
}) {
  const fetcher = useFetcher<{ errors?: Record<string, string> }>();
  const [isDeclining, setIsDeclining] = useState(false);
  const isSubmitting = fetcher.state !== "idle";

  useEffect(() => {
    const firstError = Object.values(fetcher.data?.errors ?? {})[0];
    if (fetcher.state === "idle" && firstError) {
      toast.error(firstError);
    }
  }, [fetcher.state, fetcher.data]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <Link
              to={`/courses/${props.courseSlug}`}
              className="font-medium hover:underline"
            >
              {props.courseTitle}
            </Link>
            <p className="text-sm text-muted-foreground">
              {props.studentName} · {props.studentEmail}
            </p>
          </div>
          <span className="shrink-0 text-sm font-medium">
            {formatPrice(props.refundAmount)}
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Requested {new Date(props.requestedAt).toLocaleDateString()}
        </p>
        <p className="text-sm">{props.refundReason}</p>

        {isDeclining ? (
          <fetcher.Form method="post" className="space-y-2">
            <input type="hidden" name="intent" value="decline" />
            <input type="hidden" name="refundRequestId" value={props.id} />
            <Textarea
              name="declineReason"
              rows={3}
              required
              placeholder="Decline Reason — the student will see this."
            />
            <div className="flex gap-2">
              <Button
                type="submit"
                size="sm"
                variant="destructive"
                disabled={isSubmitting}
              >
                Decline
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setIsDeclining(false)}
              >
                Back
              </Button>
            </div>
          </fetcher.Form>
        ) : (
          <div className="flex gap-2">
            <fetcher.Form method="post">
              <input type="hidden" name="intent" value="approve" />
              <input type="hidden" name="refundRequestId" value={props.id} />
              <Button type="submit" size="sm" disabled={isSubmitting}>
                Approve
              </Button>
            </fetcher.Form>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsDeclining(true)}
            >
              Decline…
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Something went wrong";
  let message = "An unexpected error occurred.";

  if (isRouteErrorResponse(error)) {
    title = error.status === 403 ? "Admins only" : `Error ${error.status}`;
    message = typeof error.data === "string" ? error.data : error.statusText;
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="text-center">
        <AlertTriangle className="mx-auto mb-4 size-12 text-muted-foreground" />
        <h1 className="mb-2 text-2xl font-bold">{title}</h1>
        <p className="mb-6 text-muted-foreground">{message}</p>
        <Link to="/">
          <Button>Go Home</Button>
        </Link>
      </div>
    </div>
  );
}
