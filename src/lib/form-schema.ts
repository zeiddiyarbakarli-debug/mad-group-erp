import { z } from "zod";

// Validation messages are translation keys; forms translate them when shown.
const blankToNull = (value: unknown) =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "") ||
  value === "_none"
    ? null
    : value;
const toNumber = (value: unknown) =>
  typeof value === "string" && value.trim() !== "" ? Number(value) : value;
const blankToNullNumber = (value: unknown) => {
  const clean = blankToNull(value);
  return clean === null ? null : Number(clean);
};

export const req = (max = 200) =>
  z.string("vRequired").trim().min(1, "vRequired").max(max, "vTooLong");
export const optText = (max = 1000) =>
  z.preprocess(blankToNull, z.string().trim().max(max, "vTooLong").nullable());
export const intNum = z.preprocess(toNumber, z.number("vNumber").int("vNumber"));
export const posNum = z.preprocess(toNumber, z.number("vNumber").positive("vPositive"));
export const optNum = z.preprocess(
  blankToNullNumber,
  z.number("vNumber").min(0, "vNumber").nullable(),
);
export const optPosNum = z.preprocess(
  blankToNullNumber,
  z.number("vNumber").positive("vPositive").nullable(),
);
export const reqDate = z.string("vRequired").regex(/^\d{4}-\d{2}-\d{2}$/, "vDate");
export const optDate = z.preprocess(
  blankToNull,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "vDate")
    .nullable(),
);
export const reqId = z.string("vRequired").uuid("vRequired");
export const optId = z.preprocess(blankToNull, z.string().uuid("vRequired").nullable());
export const oneOf = <T extends string>(values: readonly [T, ...T[]]) =>
  z.enum(values, "vRequired");
