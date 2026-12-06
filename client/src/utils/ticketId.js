/**
 * Deterministic, human-readable Assessment Ticket ID generator & matcher.
 * Produces a stable MZ-TKT-XXXXXXXX code from any sessionId / attemptId / submissionId
 * so every past and newly submitted assessment can be uniquely searched and referenced.
 */
export function getAssessmentTicketId(rawId) {
  const str = String(rawId || "").trim();
  if (!str) return "";
  if (/^MZ-TKT-[A-Z0-9]{6,}$/i.test(str)) {
    return str.toUpperCase();
  }
  const clean = str.replace(/^attempt_/, "");
  let hash = 0x811c9dc5;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
  return `MZ-TKT-${hex}`;
}

export function extractSessionIdFromReport(item) {
  if (!item) return "";
  if (item.sessionId) return String(item.sessionId);
  if (item.attemptId) return String(item.attemptId);
  if (item.reportUrl) {
    return String(item.reportUrl).replace(/^.*\/assessment-report\//, "").split("?")[0];
  }
  return String(item.id || item._id || "");
}

export function getItemTicketId(item) {
  if (!item) return "";
  if (item.ticketId && /^MZ-TKT-/i.test(item.ticketId)) return item.ticketId.toUpperCase();
  return getAssessmentTicketId(extractSessionIdFromReport(item));
}
