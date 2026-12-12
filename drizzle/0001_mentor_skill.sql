CREATE TYPE "public"."language" AS ENUM('ar', 'en');--> statement-breakpoint
CREATE TYPE "public"."proposal_state" AS ENUM('proposed', 'active', 'declined');--> statement-breakpoint
CREATE TYPE "public"."quality_flag_kind" AS ENUM('multi_question', 'unverified_quote', 'impersonation', 'safety_hit');--> statement-breakpoint
CREATE TYPE "public"."register" AS ENUM('msa', 'egyptian', 'en');--> statement-breakpoint
CREATE TYPE "public"."reminder_channel" AS ENUM('push', 'email');--> statement-breakpoint
CREATE TYPE "public"."session_kind" AS ENUM('intro', 'regular', 'weekly_review');--> statement-breakpoint
CREATE TYPE "public"."spiritual_pref" AS ENUM('none', 'light', 'full');--> statement-breakpoint
CREATE TABLE "practice_backlog" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"conversation_id" uuid,
	"text_enc" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quality_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"message_id" uuid,
	"kind" "quality_flag_kind" NOT NULL,
	"detail" text,
	"prompt_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commitments" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "commitments" ADD COLUMN "due_text" text;--> statement-breakpoint
ALTER TABLE "commitments" ADD COLUMN "state" "proposal_state" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "commitments" ADD COLUMN "decision_reported_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "kind" "session_kind" DEFAULT 'regular' NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "prompt_version" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "language" "language" DEFAULT 'ar' NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "phase" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "objective_enc" text;--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "channel" "reminder_channel" DEFAULT 'push' NOT NULL;--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "state" "proposal_state" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "decision_reported_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "language" "language" DEFAULT 'ar' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "register" "register" DEFAULT 'msa' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "spiritual_pref" "spiritual_pref";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "review_agenda_enc" text;--> statement-breakpoint
ALTER TABLE "practice_backlog" ADD CONSTRAINT "practice_backlog_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_backlog" ADD CONSTRAINT "practice_backlog_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_flags" ADD CONSTRAINT "quality_flags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_flags" ADD CONSTRAINT "quality_flags_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_flags" ADD CONSTRAINT "quality_flags_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "practice_backlog_user_idx" ON "practice_backlog" USING btree ("user_id","position");--> statement-breakpoint
CREATE INDEX "quality_flags_created_idx" ON "quality_flags" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "quality_flags_kind_idx" ON "quality_flags" USING btree ("kind");--> statement-breakpoint
ALTER TABLE "commitments" ADD CONSTRAINT "commitments_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;