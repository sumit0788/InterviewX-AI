export async function readPracticeApiResponse(response) {
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
      ? payload.error
      : `Coding Practice request failed (${response.status}).`;
    throw new Error(message);
  }
  if (payload === null || typeof payload !== "object") throw new Error("Coding Practice returned an invalid response. Retry the request.");
  return payload;
}

export function isJudge0ExecutionResponse(value) {
  if (!value || typeof value !== "object") return false;
  const response = value;
  const status = response.status;
  return Boolean(status && typeof status === "object" && Number.isInteger(status.id) && typeof status.description === "string");
}
