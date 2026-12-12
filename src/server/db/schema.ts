import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/*
 * Data model. Columns ending in `_enc` hold AES-256-GCM ciphertext
 * (see src/server/security/crypto.ts); everything a person writes or the
 * mentor says lives only in those columns. Deleting a user cascades to all of
 * their rows, which is how "delete everything" is implemented.
 */

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const roleEnum = pgEnum("role", ["user", "reviewer", "admin"]);
export const conversationStatusEnum = pgEnum("conversation_status", ["open", "closed"]);
export const messageKindEnum = pgEnum("message_kind", ["user", "assistant", "tool_results", "notice"]);
export const reminderKindEnum = pgEnum("reminder_kind", ["commitment", "evening_review", "weekly_review", "saying"]);
export const reviewKindEnum = pgEnum("review_kind", ["evening", "weekly"]);
export const sayingStatusEnum = pgEnum("saying_status", ["draft", "approved", "retired"]);
export const reportReasonEnum = pgEnum("report_reason", ["wrong_quote", "religious_error", "harmful", "tone", "other"]);
export const reportStatusEnum = pgEnum("report_status", ["open", "reviewed", "dismissed"]);
export const languageEnum = pgEnum("language", ["ar", "en"]);
export const registerEnum = pgEnum("register", ["msa", "egyptian", "en"]);
export const spiritualPrefEnum = pgEnum("spiritual_pref", ["none", "light", "full"]);
export const sessionKindEnum = pgEnum("session_kind", ["intro", "regular", "weekly_review"]);
/** proposed: the mentor suggested it and the mentee has not answered; active: confirmed; declined: turned down. */
export const proposalStateEnum = pgEnum("proposal_state", ["proposed", "active", "declined"]);
export const reminderChannelEnum = pgEnum("reminder_channel", ["push", "email"]);
export const qualityFlagKindEnum = pgEnum("quality_flag_kind", [
  "multi_question",
  "unverified_quote",
  "impersonation",
  "safety_hit",
  "library_verbatim",
]);

export type Consents = {
  /** Version of the onboarding disclosures the person accepted. */
  disclosureVersion: string;
  ageConfirmed: boolean;
  residesInEgypt: boolean;
  /** Opt-in: a reviewer may read anonymised samples of conversations. */
  reviewSampleOptIn: boolean;
  /** Conversations are kept for the life of the account (the person can delete any of them, or everything). */
  historyConsent?: boolean;
  acceptedAt: string;
};

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    nickname: text("nickname"),
    role: roleEnum("role").notNull().default("user"),
    timezone: text("timezone").notNull().default("Africa/Cairo"),
    /** 0 = Sunday … 6 = Saturday; null until chosen. */
    weeklyReviewDay: smallint("weekly_review_day"),
    /** Language the mentor answers in, register in Arabic, and how much of the spiritual dimension to bring in (null = ask). */
    language: languageEnum("language").notNull().default("ar"),
    register: registerEnum("register").notNull().default("msa"),
    spiritualPref: spiritualPrefEnum("spiritual_pref"),
    /** Agenda for the weekly review the mentor scheduled, encrypted. */
    reviewAgendaEnc: text("review_agenda_enc"),
    consents: jsonb("consents").$type<Consents>(),
    onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
    createdAt: createdAt(),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email)],
);

export const loginTokens = pgTable(
  "login_tokens",
  {
    id: id(),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("login_tokens_hash_idx").on(t.tokenHash), index("login_tokens_email_idx").on(t.email)],
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    /** sha256 of the cookie value; the raw token is never stored. */
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("auth_sessions_user_idx").on(t.userId)],
);

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: conversationStatusEnum("status").notNull().default("open"),
    kind: sessionKindEnum("kind").notNull().default("regular"),
    /** MENTOR prompt version the session ran on, for traceability. */
    promptVersion: text("prompt_version"),
    /** Language in effect for the session; a change mid-session is announced to the mentor. */
    language: languageEnum("language").notNull().default("ar"),
    phase: text("phase"),
    objectiveEnc: text("objective_enc"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /** Held while a reply is being generated, so two tabs cannot interleave turns. */
    turnLockUntil: timestamp("turn_lock_until", { withTimezone: true }),
  },
  (t) => [index("conversations_user_idx").on(t.userId, t.updatedAt)],
);

/**
 * One row per Messages API message, in order. `api_enc` is the exact content
 * replayed to the model (thinking and tool blocks included, unchanged);
 * `view_enc` is what the person sees. Notices are shown but never replayed.
 */
export const messages = pgTable(
  "messages",
  {
    id: id(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    kind: messageKindEnum("kind").notNull(),
    apiEnc: text("api_enc"),
    viewEnc: text("view_enc"),
    model: text("model"),
    usage: jsonb("usage").$type<{ input: number; output: number; cacheRead: number; cacheWrite: number }>(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("messages_conversation_seq_idx").on(t.conversationId, t.seq)],
);

export const sessionCards = pgTable(
  "session_cards",
  {
    id: id(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cardEnc: text("card_enc").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("session_cards_conversation_idx").on(t.conversationId), index("session_cards_user_idx").on(t.userId)],
);

export const commitments = pgTable(
  "commitments",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cardId: uuid("card_id").references(() => sessionCards.id, { onDelete: "set null" }),
    conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
    textEnc: text("text_enc").notNull(),
    dueText: text("due_text"),
    state: proposalStateEnum("state").notNull().default("active"),
    /** When the mentee's confirm/decline was passed back to the mentor. */
    decisionReportedAt: timestamp("decision_reported_at", { withTimezone: true }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("commitments_user_idx").on(t.userId)],
);

export const reminders = pgTable(
  "reminders",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    commitmentId: uuid("commitment_id").references(() => commitments.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
    /** Reminders proposed together (e.g. three times a day) share a group id and are confirmed together. */
    groupId: uuid("group_id"),
    kind: reminderKindEnum("kind").notNull(),
    channel: reminderChannelEnum("channel").notNull().default("push"),
    state: proposalStateEnum("state").notNull().default("active"),
    decisionReportedAt: timestamp("decision_reported_at", { withTimezone: true }),
    labelEnc: text("label_enc").notNull(),
    /** Local wall-clock time "HH:MM" in `timezone`. */
    timeOfDay: text("time_of_day").notNull(),
    /** 0 = Sunday … 6 = Saturday. */
    daysOfWeek: smallint("days_of_week").array().notNull(),
    timezone: text("timezone").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull(),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("reminders_due_idx").on(t.enabled, t.nextRunAt), index("reminders_user_idx").on(t.userId)],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    failureCount: integer("failure_count").notNull().default(0),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("push_subscriptions_endpoint_idx").on(t.endpoint), index("push_subscriptions_user_idx").on(t.userId)],
);

export const reviews = pgTable(
  "reviews",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: reviewKindEnum("kind").notNull(),
    /** The person's local date the review belongs to. */
    localDate: date("local_date").notNull(),
    answersEnc: text("answers_enc").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("reviews_user_kind_date_idx").on(t.userId, t.kind, t.localDate)],
);

/** Practices to add week by week (gradual growth), proposed by the mentor. */
export const practiceBacklog = pgTable(
  "practice_backlog",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
    textEnc: text("text_enc").notNull(),
    position: integer("position").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("practice_backlog_user_idx").on(t.userId, t.position)],
);

/**
 * Automatic quality signals on mentor turns (more than one question,
 * a quote not in the verified list, speaking as Dr. Hassan, a safety hit).
 * `detail` never holds the mentee's words.
 */
export const qualityFlags = pgTable(
  "quality_flags",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
    kind: qualityFlagKindEnum("kind").notNull(),
    detail: text("detail"),
    promptVersion: text("prompt_version"),
    createdAt: createdAt(),
  },
  (t) => [index("quality_flags_created_idx").on(t.createdAt), index("quality_flags_kind_idx").on(t.kind)],
);

/** Sayings are public content: only `approved` rows ever reach the mentor or the app. */
export const sayings = pgTable(
  "sayings",
  {
    id: id(),
    text: text("text").notNull(),
    sourceBook: text("source_book").notNull(),
    sourceDetail: text("source_detail"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    status: sayingStatusEnum("status").notNull().default("draft"),
    approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    /** The library passage a reviewer proposed this saying from, if any. */
    passageId: uuid("passage_id").references(() => libraryPassages.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("sayings_status_idx").on(t.status)],
);

/*
 * The library: OCR text of Dr. Hassan's books, split by chapter and page.
 * Server-only. It reaches the model as a few retrieved passages per turn and
 * reviewers in the console; never a student's screen, export or API response.
 * Excluded material (alternative medicine, energy healing) is never imported.
 */
export const libraryBooks = pgTable("library_books", {
  slug: text("slug").primaryKey(),
  title: text("title").notNull(),
  pdfSha256: text("pdf_sha256").notNull(),
  pages: integer("pages").notNull(),
  /** printed page = PDF page + offset, when the import could detect it. */
  pageOffset: integer("page_offset"),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
});

export const libraryPassages = pgTable(
  "library_passages",
  {
    id: id(),
    bookSlug: text("book_slug")
      .notNull()
      .references(() => libraryBooks.slug, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    chapter: text("chapter"),
    pdfPage: integer("pdf_page").notNull(),
    printedPage: integer("printed_page"),
    text: text("text").notNull(),
    /** Normalised tokens (see src/server/content/arabic.ts) for full-text search. */
    searchText: text("search_text").notNull(),
    ocrConfidence: smallint("ocr_confidence"),
    retrievals: integer("retrievals").notNull().default(0),
  },
  (t) => [
    uniqueIndex("library_passages_book_seq_idx").on(t.bookSlug, t.seq),
    index("library_passages_search_idx").using("gin", sql`to_tsvector('simple', ${t.searchText})`),
  ],
);

export const reports = pgTable(
  "reports",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
    reason: reportReasonEnum("reason").notNull(),
    /** The reported answer and the person's note, encrypted with the report id as associated data. */
    excerptEnc: text("excerpt_enc").notNull(),
    noteEnc: text("note_enc"),
    status: reportStatusEnum("status").notNull().default("open"),
    reviewerId: uuid("reviewer_id").references(() => users.id, { onDelete: "set null" }),
    reviewerNote: text("reviewer_note"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("reports_status_idx").on(t.status, t.createdAt)],
);

/** Per-user daily usage, for the fair-use cap and cost monitoring. Holds counts only. */
export const usageDaily = pgTable(
  "usage_daily",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    messages: integer("messages").notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** Fixed-window counters for abuse limits (sign-in emails per address and per IP). */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

/** Reviewer and admin actions. Holds ids and action names, never content. */
export const auditLog = pgTable("audit_log", {
  id: id(),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetId: text("target_id"),
  createdAt: createdAt(),
});

export type User = typeof users.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;
export type Saying = typeof sayings.$inferSelect;
export type QualityFlag = typeof qualityFlags.$inferSelect;
export type LibraryPassage = typeof libraryPassages.$inferSelect;
