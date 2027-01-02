import { z } from "zod";
export const topics = [
  "General Enquiry",
  "Product Enquiry",
  "Partnership Enquiry",
  "Support Enquiry",
] as const;
const short = z
  .string()
  .trim()
  .min(2, "Enter at least two characters.")
  .max(100, "Use up to 100 characters.")
  .transform((v) => v.replace(/\s+/g, " "));
const count = z
  .string()
  .trim()
  .regex(/^[1-9]\d{0,6}$/, "Enter a whole number from 1 to 9,999,999.");
const common = {
  name: short,
  email: z.string().trim().max(254).email("Enter a valid email address."),
  phone: z
    .string()
    .trim()
    .max(22)
    .transform((v) => v.replace(/[ -]/g, ""))
    .pipe(
      z
        .string()
        .regex(
          /^(?:\+?91|0)?[6-9]\d{9}$/,
          "Enter a valid Indian mobile number.",
        ),
    )
    .transform((v) => "+91" + v.slice(-10)),
  city: short,
  website: z.string().max(0).optional(),
};
export const schemas = {
  contact: z.strictObject({
    ...common,
    topic: z.enum(topics, { error: "Select an enquiry type." }),
    message: z.string().trim().min(1, "Enter your message.").max(2000),
  }),
  "request-demo": z.strictObject({
    ...common,
    business: short,
    properties: count,
    beds: count,
    requirements: z.string().trim().max(2000).optional(),
  }),
};
export type Kind = keyof typeof schemas;
export type Submission = z.output<(typeof schemas)[Kind]>;
export type Result = { ok: true } | { ok: false; message: string };
export const unavailable =
  "This form is temporarily unavailable. Your request was not sent. Please try again later.";
