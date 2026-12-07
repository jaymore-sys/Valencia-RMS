// Display only: never changes report approval or attendance records.
const norm = v => String(v ?? '').trim().toLowerCase();
const day = v => String(v ?? '').slice(0,10);
const valid = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
export function coveredVisits(rows, employeeId, hr = false) {
  const person = row => Number(hr ? row.employee_id : employeeId);
  const owner = row => Number(hr ? row.participant_ids?.[0] : row.employee_id);
  const ownApproved = rows.filter(row => person(row) > 0 && owner(row) === person(row) && norm(row.status) === 'approved');
  return rows.map(row => {
    const id = person(row), start = day(row.visit_date), end = day(row.end_date || row.visit_date);
    if (!id || !owner(row) || owner(row) === id || norm(row.status) !== 'pending' || !valid(start) || !valid(end) || end < start) return row;
    // A full-day approval covering the entire interval is sufficient for date coverage, not report approval.
    const approval = ownApproved.find(a => person(a) === id && Number(a.visit_id) !== Number(row.visit_id) && norm(a.duration_type) === 'full_day' && valid(day(a.visit_date)) && valid(day(a.end_date || a.visit_date)) && day(a.visit_date) <= start && day(a.end_date || a.visit_date) >= end);
    return approval ? {...row, coverage_visit_id: approval.visit_id, coverage_reviewer: approval.reviewed_by_name || null, coverage_review_remark: approval.review_remark || null} : row;
  });
}
export const coverageStatus = row => row.coverage_visit_id ? 'approved' : norm(row.status);
export const coverageLabel = row => row.coverage_visit_id ? 'Approved' : null;
