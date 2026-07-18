export function formatAudienceEmployeeId(sequence: number) {
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new Error("Audience employee sequence must be a positive integer.");
  }
  return `사원${String(sequence).padStart(2, "0")}`;
}
