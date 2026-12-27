"use client";

import { useEffect } from "react";
import { watchSalaryLinks } from "@/lib/followed-link";

/** Stands outside the sign-in, so that the key of a salary link leaves the address before anyone signs in. */
export function SalaryLinkWatcher() {
  useEffect(() => watchSalaryLinks(), []);
  return null;
}
