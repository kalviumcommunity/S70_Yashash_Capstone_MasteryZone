function getAssessmentTicketId(rawId) {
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

module.exports = { getAssessmentTicketId };
