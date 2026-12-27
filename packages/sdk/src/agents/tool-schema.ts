import { z } from "zod";

import { visibleText } from "../payroll/visible-text";

/** One thing an AI agent can do, as the MCP server lists it. */
export type AgentTool = {
  title: string;
  description: string;
  /** Whether it changes something, rather than only reading. */
  canChange: boolean;
  /** Whether it returns text that someone other than the user wrote. */
  readsOutsideText: boolean;
  input: z.ZodObject;
};

export const tool = <Input extends z.ZodObject, CanChange extends boolean>(
  canChange: CanChange,
  title: string,
  description: string,
  input: Input,
  readsOutsideText = false,
) => ({
  title,
  description,
  canChange,
  input,
  readsOutsideText,
});

/** A name or another short text that people read later, in an approval or on a page. */
export const label = (min: number, max: number) =>
  z
    .string()
    .overwrite((text) => visibleText(text))
    .min(min)
    .max(max);

export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");
export const amount = z
  .string()
  .max(40)
  .describe('Decimal amount such as "1500" or "1,500.25", without a currency sign');
export const limit = z
  .number()
  .int()
  .min(1)
  .max(500)
  .default(50)
  .describe("How many entries to return, newest first");
/** The days a list covers, for the tools that can be asked about a period. */
export const period = {
  from_date: day.optional().describe("First day to include, in the user's time zone"),
  to_date: day.optional().describe("Last day to include, in the user's time zone"),
};
export const noInput = z.object({});
