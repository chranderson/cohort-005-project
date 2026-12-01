import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import {
  isBookmarked,
  listBookmarks,
  toggleBookmark,
} from "./bookmarks.server";
import { getNote, listNotes, saveNote } from "./notes.server";
import { MAX_NOTE_LENGTH } from "./notes";
import { enrollStudent, isEnrolled } from "./enrollments.server";
import { approveRefundRequest, raiseRefundRequest } from "./refunds.server";
import { fakeNotifications } from "./notifications.fake.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 10, 1, 12, 0, 0);
const LATER = new Date(2026, 10, 2, 12, 0, 0);
const LATEST = new Date(2026, 10, 3, 12, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let lessonA: typeof schema.lessons.$inferSelect;
let lessonB: typeof schema.lessons.$inferSelect;
let otherStudent: typeof schema.users.$inferSelect;

function addLesson(title: string, moduleId: number, position: number) {
  return db
    .insert(schema.lessons)
    .values({ moduleId, title, position })
    .returning()
    .get();
}

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  const mod = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();
  lessonA = addLesson("Lesson A", mod.id, 1);
  lessonB = addLesson("Lesson B", mod.id, 2);
  otherStudent = db
    .insert(schema.users)
    .values({
      name: "Other Student",
      email: "other@example.com",
      role: schema.UserRole.Student,
    })
    .returning()
    .get();
});

describe("bookmarking a Lesson", () => {
  it("bookmarks a Lesson with no Bookmark", () => {
    expect(toggleBookmark(db, base.user.id, lessonA.id, NOW)).toBe(true);
    expect(isBookmarked(db, base.user.id, lessonA.id)).toBe(true);
  });

  it("removes the Bookmark when toggled again", () => {
    toggleBookmark(db, base.user.id, lessonA.id, NOW);

    expect(toggleBookmark(db, base.user.id, lessonA.id, LATER)).toBe(false);
    expect(isBookmarked(db, base.user.id, lessonA.id)).toBe(false);
  });

  it("never leaves a Student with two Bookmarks on one Lesson", () => {
    toggleBookmark(db, base.user.id, lessonA.id, NOW);
    toggleBookmark(db, base.user.id, lessonA.id, LATER);
    toggleBookmark(db, base.user.id, lessonA.id, LATEST);

    expect(listBookmarks(db, base.user.id)).toHaveLength(1);
  });

  it("refuses a second Bookmark row at the database", () => {
    toggleBookmark(db, base.user.id, lessonA.id, NOW);

    expect(() =>
      db
        .insert(schema.bookmarks)
        .values({ userId: base.user.id, lessonId: lessonA.id })
        .run()
    ).toThrow();
  });
});

describe("the Saved list of Bookmarks", () => {
  it("lists only the Student's own Bookmarks, newest first, with Lesson and Course", () => {
    toggleBookmark(db, base.user.id, lessonA.id, NOW);
    toggleBookmark(db, base.user.id, lessonB.id, LATER);
    toggleBookmark(db, otherStudent.id, lessonA.id, LATEST);

    expect(listBookmarks(db, base.user.id)).toEqual([
      expect.objectContaining({
        lessonId: lessonB.id,
        lessonTitle: "Lesson B",
        courseTitle: "Test Course",
        courseSlug: "test-course",
      }),
      expect.objectContaining({
        lessonId: lessonA.id,
        lessonTitle: "Lesson A",
      }),
    ]);
  });
});

describe("saving a Note", () => {
  it("creates a Note on a Lesson with none, trimmed", () => {
    expect(
      saveNote(db, base.user.id, lessonA.id, "  first thoughts  ", NOW)
    ).toMatchObject({ ok: true, note: { body: "first thoughts" } });
    expect(getNote(db, base.user.id, lessonA.id)).toMatchObject({
      body: "first thoughts",
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
  });

  it("replaces the body and moves the last-edited time on when saved again", () => {
    saveNote(db, base.user.id, lessonA.id, "first", NOW);
    saveNote(db, base.user.id, lessonA.id, "second", LATER);

    expect(getNote(db, base.user.id, lessonA.id)).toMatchObject({
      body: "second",
      createdAt: NOW.toISOString(),
      updatedAt: LATER.toISOString(),
    });
    expect(listNotes(db, base.user.id)).toHaveLength(1);
  });

  it("keeps Markdown characters exactly as typed", () => {
    saveNote(db, base.user.id, lessonA.id, "# not a heading\n*not bold*", NOW);

    expect(getNote(db, base.user.id, lessonA.id)?.body).toBe(
      "# not a heading\n*not bold*"
    );
  });

  it(`accepts a Note of exactly ${MAX_NOTE_LENGTH} characters`, () => {
    const body = "a".repeat(MAX_NOTE_LENGTH);

    expect(saveNote(db, base.user.id, lessonA.id, body, NOW)).toMatchObject({
      ok: true,
    });
    expect(getNote(db, base.user.id, lessonA.id)?.body).toBe(body);
  });

  it(`refuses a Note over ${MAX_NOTE_LENGTH} characters and keeps the old one`, () => {
    saveNote(db, base.user.id, lessonA.id, "kept", NOW);

    expect(
      saveNote(
        db,
        base.user.id,
        lessonA.id,
        "a".repeat(MAX_NOTE_LENGTH + 1),
        LATER
      )
    ).toEqual({ ok: false, error: "A note can be at most 2,000 characters." });
    expect(getNote(db, base.user.id, lessonA.id)?.body).toBe("kept");
  });

  it("removes the Note when saved empty", () => {
    saveNote(db, base.user.id, lessonA.id, "gone soon", NOW);

    expect(saveNote(db, base.user.id, lessonA.id, "   ", LATER)).toEqual({
      ok: true,
      note: null,
    });
    expect(getNote(db, base.user.id, lessonA.id)).toBeUndefined();
  });
});

describe("the Saved list of Notes", () => {
  it("lists only the Student's own Notes, last edited first, with Lesson and Course", () => {
    saveNote(db, base.user.id, lessonA.id, "on A", NOW);
    saveNote(db, base.user.id, lessonB.id, "on B", LATER);
    saveNote(db, otherStudent.id, lessonA.id, "someone else's", LATEST);
    saveNote(db, base.user.id, lessonA.id, "on A, edited", LATEST);

    expect(listNotes(db, base.user.id)).toEqual([
      expect.objectContaining({
        body: "on A, edited",
        lessonId: lessonA.id,
        lessonTitle: "Lesson A",
        courseTitle: "Test Course",
        courseSlug: "test-course",
      }),
      expect.objectContaining({ body: "on B", lessonId: lessonB.id }),
    ]);
  });
});

describe("approving a Refund", () => {
  it("keeps the Student's Bookmarks and Notes", async () => {
    const purchase = db
      .insert(schema.purchases)
      .values({
        userId: base.user.id,
        courseId: base.course.id,
        amountPaid: 7900,
        createdAt: NOW.toISOString(),
      })
      .returning()
      .get();
    await enrollStudent(
      db,
      base.user.id,
      base.course.id,
      NOW,
      fakeNotifications()
    );
    toggleBookmark(db, base.user.id, lessonA.id, NOW);
    saveNote(db, base.user.id, lessonA.id, "worth keeping", NOW);

    const raised = await raiseRefundRequest(
      db,
      purchase.id,
      base.user.id,
      "Not for me.",
      NOW,
      fakeNotifications()
    );
    if (!raised.ok) throw new Error(raised.error);
    const platformAdmin = db
      .insert(schema.users)
      .values({
        name: "Pat Admin",
        email: "pat@example.com",
        role: schema.UserRole.Admin,
      })
      .returning()
      .get();
    await approveRefundRequest(
      db,
      raised.refundRequestId,
      platformAdmin.id,
      null,
      NOW,
      fakeNotifications()
    );

    expect(isEnrolled(db, base.user.id, base.course.id)).toBe(false);
    expect(isBookmarked(db, base.user.id, lessonA.id)).toBe(true);
    expect(getNote(db, base.user.id, lessonA.id)?.body).toBe("worth keeping");
  });
});
