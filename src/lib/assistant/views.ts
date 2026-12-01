import { z } from "zod";
import { calculatorProblem } from "./formula";

// What the assistant can draw under its reply: figure tiles, a table, or a small calculator the admin plays with.
// Claude fills them through the show_ tools; the widget draws them. They show data, they never change any.

const text = (max: number) => z.string().trim().min(1).max(max);
const maybe = (max: number) => z.string().trim().max(max).nullable().optional().transform((s) => s || null);
const key = z.string().regex(/^[a-z_][a-z0-9_]{0,30}$/, "keys are lowercase letters, digits and _");

export const statsView = z.object({
  title: maybe(80),
  items: z
    .array(z.object({ label: text(60), value: text(40), hint: maybe(80), tone: z.enum(["good", "bad", "neutral"]).nullable().optional().transform((t) => t ?? "neutral") }))
    .min(1)
    .max(8),
  note: maybe(300),
});

const cell = z.union([z.string().max(120), z.number()]).transform(String);

export const tableView = z
  .object({
    title: maybe(80),
    columns: z.array(text(40)).min(1).max(6),
    rows: z.array(z.array(cell)).min(1).max(30),
    total: z.array(cell).nullable().optional().transform((t) => t ?? null),
    note: maybe(300),
  })
  .refine((t) => t.rows.every((r) => r.length === t.columns.length) && (!t.total || t.total.length === t.columns.length), "every row needs one cell per column");

export const calculatorView = z
  .object({
    title: maybe(80),
    fields: z
      .array(
        z.object({
          key,
          label: text(80),
          type: z.enum(["number", "percent", "choice"]),
          value: z.number(),
          min: z.number().nullable().optional(),
          max: z.number().nullable().optional(),
          step: z.number().positive().nullable().optional(),
          options: z.array(z.object({ label: text(60), value: z.number() })).max(4).nullable().optional(),
        }),
      )
      .min(1)
      .max(10),
    results: z.array(z.object({ key, label: text(60), formula: text(500), format: z.enum(["mad", "number", "percent"]), highlight: z.boolean().optional().default(false) })).min(1).max(8),
    note: maybe(300),
  })
  .superRefine((c, ctx) => {
    const problem = calculatorProblem(c);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

export type AssistantView =
  | ({ kind: "stats" } & z.output<typeof statsView>)
  | ({ kind: "table" } & z.output<typeof tableView>)
  | ({ kind: "calculator" } & z.output<typeof calculatorView>);

export const MAX_VIEWS = 4;
