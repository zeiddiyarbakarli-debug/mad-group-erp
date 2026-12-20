import type { AppRole } from "@/lib/auth";

export const homeFor = (role: AppRole | null | undefined): string => {
  switch (role) {
    case "client":
      return "/portal";
    case "contractor":
    case "craftsman":
      return "/field";
    case "site_engineer":
      return "/finishing";
    case null:
    case undefined:
      return "/dashboard";
    default:
      return "/dashboard";
  }
};
