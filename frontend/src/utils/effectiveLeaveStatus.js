export function getEffectiveLeaveStatus(leave) {
  const originalStatus = String(leave?.status || "pending")
    .trim()
    .toLowerCase();

  const revertStatus = String(leave?.revert_status || "none")
    .trim()
    .toLowerCase();

  // Only an approved reversal overrides the original status.
  // Pending or rejected reversals retain existing accounting.
  if (revertStatus === "approved") {
    return "reverted";
  }

  return originalStatus;
}
