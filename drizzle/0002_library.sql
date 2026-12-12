ALTER TYPE "public"."quality_flag_kind" ADD VALUE 'library_verbatim';--> statement-breakpoint
CREATE TABLE "library_books" (
	"slug" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"pdf_sha256" text NOT NULL,
	"pages" integer NOT NULL,
	"page_offset" integer,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "library_passages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_slug" text NOT NULL,
	"seq" integer NOT NULL,
	"chapter" text,
	"pdf_page" integer NOT NULL,
	"printed_page" integer,
	"text" text NOT NULL,
	"search_text" text NOT NULL,
	"ocr_confidence" smallint,
	"retrievals" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sayings" ADD COLUMN "passage_id" uuid;--> statement-breakpoint
ALTER TABLE "library_passages" ADD CONSTRAINT "library_passages_book_slug_library_books_slug_fk" FOREIGN KEY ("book_slug") REFERENCES "public"."library_books"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "library_passages_book_seq_idx" ON "library_passages" USING btree ("book_slug","seq");--> statement-breakpoint
CREATE INDEX "library_passages_search_idx" ON "library_passages" USING gin (to_tsvector('simple', "search_text"));--> statement-breakpoint
ALTER TABLE "sayings" ADD CONSTRAINT "sayings_passage_id_library_passages_id_fk" FOREIGN KEY ("passage_id") REFERENCES "public"."library_passages"("id") ON DELETE set null ON UPDATE no action;