import "server-only";
import { NextResponse } from "next/server";
import { CodingRequestError } from "@/lib/coding/session-auth";

export const noStore = { headers: { "Cache-Control": "no-store" } };
export const badRequest = (error, status = 400) => NextResponse.json({ error }, { status, ...noStore });

/** Turns thrown errors into JSON, so the browser always gets a readable message. */
export async function handleAptitude(action, run) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof CodingRequestError) return badRequest(error.status === 401 ? "Sign in to save your aptitude progress." : error.message, error.status);
    if (error instanceof SyntaxError) return badRequest("The request was not valid JSON.");
    console.error(`[aptitude] ${action} failed`, { name: error instanceof Error ? error.name : "UnknownError", message: error instanceof Error ? error.message : "Unknown failure" });
    return badRequest(`Could not ${action}. Please retry.`, 503);
  }
}

export async function readBody(request) {
  const body = await request.json();
  return body && typeof body === "object" && !Array.isArray(body) ? body : {};
}

export const isUuid = (value) => typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export function sendResult(result) {
  if ("errorResponse" in result) return result.errorResponse;
  if ("error" in result && "status" in result) return badRequest(result.error, result.status);
  return NextResponse.json(result, noStore);
}
