"use server";

import { headers } from "next/headers";
import { readStatus } from "@/shared/api/status";
import { localRequest } from "@/shared/api/validation";

export async function queryStatus() {
  if (!localRequest(await headers(), true)) return null;
  try {
    const { pending, mode, liveState, liveModel, liveIssue } = await readStatus();
    return { pending, mode, liveState, liveModel, liveIssue };
  } catch {
    return null;
  }
}
