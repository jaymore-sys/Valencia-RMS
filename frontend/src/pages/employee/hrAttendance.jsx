import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Upload,
  UsersRound,
  X,
} from "lucide-react";

import api from "../../api/axios";
import { coveredVisits, coverageStatus, coverageLabel } from "./fieldVisitCoverage.mjs";
import PhoneSelect from "../../components/PhoneSelect";
import HrRulesPanel from "./HrRulesPanel";
import "../../layouts/hrAttendance.css";

/* =========================================================
   HELPERS
========================================================= */

const toDateInput = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const todayString = () => toDateInput(new Date());

const addDays = (value, amount) => {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + amount);
  return toDateInput(date);
};

const monthStart = (value) => {
  const date = new Date(`${value}T00:00:00`);
  return toDateInput(new Date(date.getFullYear(), date.getMonth(), 1));
};

const monthEnd = (value) => {
  const date = new Date(`${value}T00:00:00`);
  return toDateInput(new Date(date.getFullYear(), date.getMonth() + 1, 0));
};

const weekStart = (value) => {
  const date = new Date(`${value}T00:00:00`);
  const day = date.getDay();
  date.setDate(date.getDate() + (day === 0 ? -6 : 1 - day));
  return toDateInput(date);
};

const weekEnd = (value) => addDays(weekStart(value), 6);

const displayDate = (value) => {
  if (!value) return "-";

  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const displayDateTime = (value) => {
  if (!value) return "-";

  const date = new Date(String(value).replace(" ", "T"));

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const displayTime = (value) => {
  if (!value || value === "-") return "-";

  const [hour, minute] = String(value).slice(0, 8).split(":").map(Number);

  if (Number.isNaN(hour) || Number.isNaN(minute)) return value;

  const displayHour = hour % 12 || 12;
  const period = hour >= 12 ? "PM" : "AM";

  return `${String(displayHour).padStart(2, "0")}:${String(minute).padStart(
    2,
    "0"
  )} ${period}`;
};

const dayName = (value) =>
  new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "short",
  });

const normalize = (value) => String(value || "").trim().toLowerCase();

const titleCase = (value) =>
  String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const HR_DEPARTMENTS = [
  "Administration",
  "ADV",
  "Cans",
  "Consumer Goods",
  "Corporate Office",
  "Creatives",
  "Crunzzo",
  "Engineering",
  "Finance",
  "Formulation Team",
  "General",
  "IT",
  "Nutracare",
  "POS",
  "Sales",
  "Valencia Engineers Group",
];

const createManagedLeaveForm = (today) => ({
  leave_type: "sick",
  adjustment_days: "1",
  duration_type: "full_day",
  half_day_session: "first_half",
  start_date: today,
  end_date: today,
  subject: "",
  unpaid_for: "sick",
  reason: "",
});

/* =========================================================
   STATUS
========================================================= */

const StatusBadge = ({ value }) => {
  const status = normalize(value);

  let type = "neutral";

  if (["present", "approved"].includes(status)) type = "success";
  else if (["rejected", "absent"].includes(status)) type = "danger";
  else if (["pending", "pending approval"].includes(status)) type = "warning";
  else if (status === "field visit") type = "purple";
  else if (status.includes("leave")) type = "blue";
  else if (
    ["late", "half day", "needs review", "no punch", "escalated"].includes(
      status
    )
  ) {
    type = "orange";
  }

  return (
    <span className={`hr-status hr-status-${type}`}>
      {value || "-"}
    </span>
  );
};

/* =========================================================
   COMPONENT
========================================================= */

// summaryOnly: read-only "Employee Summary" view embedded in the superadmin Attendance page.
export default function HrAttendance({ summaryOnly = false }) {
  const today = todayString();
  const fileInputRef = useRef(null);
  const dashboardUserId = useRef(summaryOnly ? new URLSearchParams(window.location.search).get("userId") : null);

  const [activeTab, setActiveTab] = useState(
    summaryOnly ? "employee-summary" : "attendance"
  );

  const [reportRevision, setReportRevision] = useState(0);

  const [selectedDate, setSelectedDate] = useState(today);
  const [rangeMode, setRangeMode] = useState("day");
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);

  const [records, setRecords] = useState([]);
  const [users, setUsers] = useState([]);
  const [summary, setSummary] = useState({});

  const [employeeSummaries, setEmployeeSummaries] =
  useState([]);

const [
  employeeSummaryLoading,
  setEmployeeSummaryLoading,
] = useState(false);

const [
  selectedEmployeeSummary,
  setSelectedEmployeeSummary,
] = useState(null);

  const [leaveApplications, setLeaveApplications] = useState([]);
  const [leaveSummary, setLeaveSummary] = useState({
    total: 0,
    pending: 0,
    escalated: 0,
    approved: 0,
    rejected: 0,
  });

  const [fieldVisits, setFieldVisits] = useState([]);
  const [visitDocuments, setVisitDocuments] = useState(null);
  const [visitDocumentsLoading, setVisitDocumentsLoading] = useState(false);
  const openVisitDocuments = async (visit) => {
    setVisitDocuments({visit,documents:[],error:null});
    setVisitDocumentsLoading(true);
    try {
      const result=await api.get(`/hr-attendance/field-visits/${visit.visit_id}/documents`);
      setVisitDocuments({visit,documents:result.data?.documents||[],error:null});
    } catch(e) {
      setVisitDocuments({visit,documents:[],error:e.response?.data?.message||'Unable to load documents.'});
    } finally {setVisitDocumentsLoading(false);}
  };
  const downloadVisitDocument = async (doc) => {
    try {
      const r=await api.get(`/field-visit-locations/documents/${doc.document_id}/download`,{responseType:'blob'});
      const url=URL.createObjectURL(new Blob([r.data]));
      const link=document.createElement('a');link.href=url;link.download=doc.original_name;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1200);
    } catch(e){ notify(e.response?.data?.message||'Download failed','error'); }
  };
  const [fieldSummary, setFieldSummary] = useState({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    employees: 0,
    locations: 0,
  });

  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("all");
  const [status, setStatus] = useState("all");

  const [leaveStatus, setLeaveStatus] = useState("all");
  const [leaveType, setLeaveType] = useState("all");

  const [fieldStatus, setFieldStatus] = useState("all");

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    page_size: 100,
    total_records: 0,
    total_pages: 1,
  });

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [showExport, setShowExport] = useState(false);
  const [showAddAttendance, setShowAddAttendance] = useState(false);
  const [attendanceMode, setAttendanceMode] = useState("individual");
  const [showLeaveManagement, setShowLeaveManagement] = useState(false);
  const [leaveManagementEmployeeId, setLeaveManagementEmployeeId] =
    useState("");
  const [leaveManagementData, setLeaveManagementData] = useState(null);
  const [leaveManagementLoading, setLeaveManagementLoading] = useState(false);
  const [leaveManagementSaving, setLeaveManagementSaving] = useState(false);
  const [leaveManagementAction, setLeaveManagementAction] = useState("apply");

  // HR reverts a pending / approved leave from the Manage Leave dialog
  const [revertTarget, setRevertTarget] = useState(null);
  const [revertReason, setRevertReason] = useState("");
  const [reverting, setReverting] = useState(false);
  const [managedLeaveForm, setManagedLeaveForm] = useState(() =>
    createManagedLeaveForm(today)
  );

  const [selectedLeave, setSelectedLeave] = useState(null);
  const [reviewRemark, setReviewRemark] = useState("");
  const [reviewingLeaveId, setReviewingLeaveId] = useState(null);

  const [toast, setToast] = useState(null);
  const [error, setError] = useState("");

  const [attendanceForm, setAttendanceForm] = useState({
    employee_id: "",
    attendance_date: today,
    check_in_time: "",
    check_out_time: "",
    status: "present",
    custom_status: "",
    remarks: "",
  });

  /* =========================================================
     TOAST
  ========================================================= */

  const notify = (message, type = "success") => {
    setToast({ message, type });

    window.setTimeout(() => {
      setToast(null);
    }, 3200);
  };

  /* =========================================================
     FETCH
  ========================================================= */

  const fetchAttendance = async ({
    nextPage = 1,
    startDate = fromDate,
    endDate = toDate,
    searchValue = search,
    departmentValue = department,
    statusValue = status,
  } = {}) => {
    try {
      setLoading(true);
      setError("");

      const response = await api.get("/hr-attendance", {
        params: {
          from_date: startDate,
          to_date: endDate,
          page: nextPage,
          page_size: 100,
          search: searchValue.trim(),
          department: departmentValue === "all" ? "" : departmentValue,
          status: statusValue === "all" ? "" : statusValue,
        },
      });

      const data = response.data || {};
      const attendanceRows = Array.isArray(data.records) ? data.records : [];

      setRecords(attendanceRows);
      setUsers(Array.isArray(data.users) ? data.users : []);
      setSummary(data.summary || {});

      setLeaveApplications(
        Array.isArray(data.leave_applications) ? data.leave_applications : []
      );

      setLeaveSummary(
        data.leave_application_summary || {
          total: 0,
          pending: 0,
          escalated: 0,
          approved: 0,
          rejected: 0,
        }
      );

      /*
        Backend will later return all field_visits.
        Until then approved attendance-linked visits still display.
      */
      const fallbackVisits = attendanceRows
        .filter((row) => row.field_visit_id)
        .map((row) => ({
          visit_id: row.field_visit_id,
          employee_id: row.user_id,
          employee_name: row.full_name,
          employee_code: row.employee_code,
          department_name: row.department_name,
          role_name: row.role_name || "Employee",
          visit_type: row.field_visit_type,
          visit_date: row.attendance_date,
          duration_type: row.field_visit_duration,
          half_day_session: row.field_visit_half_day_session,
          start_time: row.field_visit_start_time,
          end_time: row.field_visit_end_time,
          location: row.field_visit_location,
          status: "approved",
          reviewed_by_name: row.approved_by_name,
          comment: row.field_visit_reason,
          review_remark: row.field_visit_review_remark,
        }));

      const visits = Array.isArray(data.field_visits)
        ? data.field_visits
        : fallbackVisits;

      setFieldVisits(visits);

      if (data.field_visit_summary) {
        setFieldSummary(data.field_visit_summary);
      } else {
        const statuses = visits.map((item) => normalize(item.status));

        setFieldSummary({
          total: visits.length,
          pending: statuses.filter((item) => item === "pending").length,
          approved: statuses.filter((item) => item === "approved").length,
          rejected: statuses.filter((item) => item === "rejected").length,
          employees: new Set(
            visits.map((item) => item.employee_id).filter(Boolean)
          ).size,
          locations: new Set(
            visits.map((item) => item.location).filter(Boolean)
          ).size,
        });
      }

      const nextPagination = data.pagination || {
        page: nextPage,
        page_size: 100,
        total_records: 0,
        total_pages: 1,
      };

      setPagination(nextPagination);
      setPage(nextPagination.page || nextPage);
    } catch (err) {
      console.error("HR Attendance:", err);

      setError(
        err?.response?.data?.message || "Failed to load HR attendance."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (summaryOnly) {
      if (dashboardUserId.current) {
        const start = addDays(today, -30);
        setRangeMode("custom");
        setFromDate(start);
        setToDate(today);
        fetchEmployeeSummary({
          startDate: start,
          endDate: today,
          searchValue: "",
          departmentValue: "all",
        });
      } else {
        loadMonth(today);
      }
      return;
    }

    fetchAttendance({
      nextPage: 1,
      startDate: today,
      endDate: today,
      searchValue: "",
      departmentValue: "all",
      statusValue: "all",
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const fetchEmployeeSummary = async ({
  startDate = fromDate,
  endDate = toDate,
  searchValue = search,
  departmentValue = department,
} = {}) => {
  try {
    setEmployeeSummaryLoading(true);

    const response = await api.get(
      "/hr-attendance/employee-summary",
      {
        params: {
          from_date: startDate,
          to_date: endDate,

          search:
            searchValue.trim(),

          department:
            departmentValue === "all"
              ? ""
              : departmentValue,
        },
      }
    );

    const rows = Array.isArray(response.data?.employees) ? response.data.employees : [];
    setEmployeeSummaries(rows);
    if (dashboardUserId.current) {
      const target = rows.find(item => String(item.user_id ?? item.employee_id) === dashboardUserId.current);
      if (target) {
        setSelectedEmployeeSummary(target);
        dashboardUserId.current = null;
      }
    }
  } catch (err) {
    console.error(
      "Employee attendance summary:",
      err
    );

    notify(
      err?.response?.data?.message ||
        "Failed to load employee attendance summary.",
      "error"
    );
  } finally {
    setEmployeeSummaryLoading(false);
  }
};
  /* =========================================================
     EMAIL DEEP LINK
  ========================================================= */

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get("view") === "leave") {
      setActiveTab("leave");
    }
  }, []);

  useEffect(() => {
    if (!leaveApplications.length) return;

    const params = new URLSearchParams(window.location.search);
    const leaveId = Number(params.get("openLeave") || 0);

    if (!leaveId) return;

    const leave = leaveApplications.find(
      (item) => Number(item.leave_id) === leaveId
    );

    if (!leave) return;

    setActiveTab("leave");
    setSelectedLeave(leave);
    setReviewRemark(leave.review_remark || "");
  }, [leaveApplications]);

  /* =========================================================
     DATE
  ========================================================= */
const loadAttendanceRange = ({
  startDate,
  endDate,
}) => {
  if (activeTab === "employee-summary") {
    fetchEmployeeSummary({
      startDate,
      endDate,
      searchValue: search,
      departmentValue: department,
    });

    return;
  }

  fetchAttendance({
    nextPage: 1,
    startDate,
    endDate,
  });
};
const loadDay = (date) => {
  setSelectedDate(date);
  setRangeMode("day");
  setFromDate(date);
  setToDate(date);
  setPage(1);

  loadAttendanceRange({
    startDate: date,
    endDate: date,
  });
};
  const loadToday = () => loadDay(today);

const loadWeek = (anchor = selectedDate) => {
  const start = weekStart(anchor);
  let end = weekEnd(anchor);

  if (end > today) end = today;

  setSelectedDate(anchor);
  setRangeMode("week");
  setFromDate(start);
  setToDate(end);
  setPage(1);

  loadAttendanceRange({
    startDate: start,
    endDate: end,
  });
};

const loadMonth = (anchor = selectedDate) => {
  const start = monthStart(anchor);
  let end = monthEnd(anchor);

  if (start <= today && end > today) {
    end = today;
  }

  setSelectedDate(anchor);
  setRangeMode("month");
  setFromDate(start);
  setToDate(end);
  setPage(1);

  loadAttendanceRange({
    startDate: start,
    endDate: end,
  });
};

  const loadSelectedMonth = (monthValue) => {
    if (!monthValue) return;
    loadMonth(`${monthValue}-01`);
  };

  const navigatePeriod = (direction) => {
    if (rangeMode === "month") {
      const date = new Date(`${selectedDate}T00:00:00`);
      date.setMonth(date.getMonth() + direction);

      loadMonth(toDateInput(date));
      return;
    }

    if (rangeMode === "week") {
      loadWeek(addDays(selectedDate, direction * 7));
      return;
    }

    loadDay(addDays(selectedDate, direction * 7));
  };

  const dateStrip = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) =>
        addDays(selectedDate, index - 3)
      ),
    [selectedDate]
  );

  /* =========================================================
     OPTIONS / FILTERS
  ========================================================= */

  const departments = useMemo(() => {
    const fromUsers = users.map((user) => user.department_name).filter(Boolean);

    return [...new Set([...HR_DEPARTMENTS, ...fromUsers])].sort();
  }, [users]);

const filteredLeaves = useMemo(() => {
  const term =
    search.trim().toLowerCase();

  return leaveApplications.filter(
    (leave) => {
      /* =========================================
         DATE RANGE

         Show leave when any part of the leave
         overlaps the currently selected range.

         Example:
         Leave: 02 Oct - 05 Oct
         Selected: 03 Oct
         -> SHOW
      ========================================= */

      const leaveStart = String(
        leave.start_date || ""
      ).slice(0, 10);

      const leaveEnd = String(
        leave.end_date ||
        leave.start_date ||
        ""
      ).slice(0, 10);

      if (
        !leaveStart ||
        !leaveEnd
      ) {
        return false;
      }

      const overlapsSelectedRange =
        leaveStart <= toDate &&
        leaveEnd >= fromDate;

      if (!overlapsSelectedRange) {
        return false;
      }

      /* =========================================
         SEARCH
      ========================================= */

      const searchable = [
        leave.employee_name,
        leave.employee_code,
        leave.employee_email,
        leave.department_name,
        leave.designation,
        leave.leave_type,
        leave.display_status,
        leave.reason,
        leave.reviewed_by_name,
        leave.review_remark,
        leave.revert_status,
        leave.revert_reason,
        leave.revert_reviewed_by_name,
        leave.revert_review_remark,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      if (
        term &&
        !searchable.includes(term)
      ) {
        return false;
      }

      /* =========================================
         DEPARTMENT
      ========================================= */

      if (
        department !== "all" &&
        leave.department_name !== department
      ) {
        return false;
      }

      /* =========================================
         STATUS
      ========================================= */

      if (
        leaveStatus !== "all" &&
        leave.display_status !== leaveStatus
      ) {
        return false;
      }

      /* =========================================
         LEAVE TYPE
      ========================================= */

      if (
        leaveType !== "all" &&
        leave.leave_code !== leaveType
      ) {
        return false;
      }

      return true;
    }
  );
}, [
  leaveApplications,
  search,
  department,
  leaveStatus,
  leaveType,
  fromDate,
  toDate,
]);

const filteredLeaveSummary =
  useMemo(() => {
    const result = {
      total: filteredLeaves.length,
      pending: 0,
      escalated: 0,
      approved: 0,
      rejected: 0,
    };

    filteredLeaves.forEach((leave) => {
      const currentStatus =
        String(
          leave.display_status || ""
        )
          .trim()
          .toLowerCase();

      if (currentStatus === "pending") {
        result.pending += 1;
      }

      if (currentStatus === "escalated") {
        result.escalated += 1;
      }

      if (currentStatus === "approved") {
        result.approved += 1;
      }

      if (currentStatus === "rejected") {
        result.rejected += 1;
      }
    });

    return result;
  }, [filteredLeaves]);

  const displayFieldVisits = useMemo(() => coveredVisits(fieldVisits, null, true), [fieldVisits]);
  const coveredCount = displayFieldVisits.filter(v => v.coverage_visit_id).length;
  const filteredFieldVisits = useMemo(() => {
    const term = search.trim().toLowerCase();

    return displayFieldVisits.filter((visit) => {
      const searchable = [
        visit.employee_name,
        visit.employee_code,
        visit.employee_email,
        visit.department_name,
        visit.role_name,
        visit.visit_type,
        visit.location,
        visit.status,
        visit.reviewed_by_name,
        visit.comment,
        visit.review_remark,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      if (term && !searchable.includes(term)) return false;

      if (
        department !== "all" &&
        visit.department_name !== department
      ) {
        return false;
      }

      if (
        fieldStatus !== "all" &&
        coverageStatus(visit) !== fieldStatus
      ) {
        return false;
      }

      return true;
    });
  }, [displayFieldVisits, search, department, fieldStatus]);

 const applyFilters = () => {
  setPage(1);

  if (
    activeTab ===
    "employee-summary"
  ) {
    fetchEmployeeSummary({
      startDate: fromDate,
      endDate: toDate,
      searchValue: search,
      departmentValue: department,
    });

    return;
  }

  fetchAttendance({
    nextPage: 1,
  });
};

const clearFilters = () => {
  setSearch("");
  setDepartment("all");
  setStatus("all");
  setLeaveStatus("all");
  setLeaveType("all");
  setFieldStatus("all");
  setPage(1);

  if (
    activeTab ===
    "employee-summary"
  ) {
    fetchEmployeeSummary({
      startDate: fromDate,
      endDate: toDate,
      searchValue: "",
      departmentValue: "all",
    });

    return;
  }

  fetchAttendance({
    nextPage: 1,
    searchValue: "",
    departmentValue: "all",
    statusValue: "all",
  });
};

  /* =========================================================
     DISPLAY
  ========================================================= */

 const attendanceTime = (record) => {
  if (record.final_status === "Field Visit") {
    const start = displayTime(record.field_visit_start_time);
    const end = displayTime(record.field_visit_end_time);

    if (start !== "-" || end !== "-") {
      return `${start} – ${end}`;
    }

    if (record.field_visit_duration) {
      const duration = titleCase(
        record.field_visit_duration
      );

      return record.field_visit_half_day_session
        ? `${duration} · ${titleCase(
            record.field_visit_half_day_session
          )}`
        : duration;
    }

    return "-";
  }

  if (record.leave_id) {
    if (record.leave_duration === "Half Day") {
      return record.leave_session
        ? `Half Day · ${titleCase(record.leave_session)}`
        : "Half Day";
    }

    return "Full Day";
  }

  const start = displayTime(record.check_in_time);
  const end = displayTime(record.check_out_time);

  if (start === "-" && end === "-") return "-";

  return `${start} – ${end}`;
};

const leaveVisit = (record) =>
  record.leave_type ||
  record.field_visit_type ||
  record.pending_request_type ||
  (record.field_visit_id ? "Field Visit" : "-");

const isHrAttendanceCorrection = (record) => {
  const remark = String(record.attendance_remarks || record.detail || "");
  return /^\s*(?:Bulk Present:|\[HR FULL DAY OVERRIDE\])/i.test(remark);
};

const recordRemark = (record) => {
  const original = record.leave_reason || record.field_visit_reason ||
    record.attendance_remarks || record.detail || "-";
  if (!isHrAttendanceCorrection(record)) return original;
  return String(original)
    .replace(/^\s*\[HR FULL DAY OVERRIDE\]\s*/i, "")
    .replace(/^\s*Bulk Present:\s*/i, "")
    .split(/\s*\|\s*/)[0].trim() || "-";
};

const employeeSummaryStatus = (record) => {
  if (
    record.final_status === "Field Visit" &&
    record.field_visit_attendance_status
  ) {
    return `Field Visit · ${record.field_visit_attendance_status}`;
  }

  return record.custom_status || record.final_status || "-";
};

  const visitDuration = (visit) => {
    if (visit.duration_type) {
      const value = titleCase(visit.duration_type);

      return visit.half_day_session
        ? `${value} · ${titleCase(visit.half_day_session)}`
        : value;
    }

    const start = displayTime(visit.start_time);
    const end = displayTime(visit.end_time);

    if (start !== "-" || end !== "-") return `${start} – ${end}`;

    return "-";
  };

  /* =========================================================
     LEAVE REVIEW
  ========================================================= */

  const reviewLeave = async (leave, nextStatus) => {
    if (leave.display_status !== "Pending") return;

    if (nextStatus === "rejected" && !reviewRemark.trim()) {
      notify(
        "Please enter an approval/rejection remark before rejecting.",
        "error"
      );
      return;
    }

    try {
      setReviewingLeaveId(leave.leave_id);

      const response = await api.patch(
        `/admin-leaves/${leave.leave_id}/status`,
        {
          status: nextStatus,
          review_remark: reviewRemark.trim(),
        }
      );

      notify(
        response.data?.message ||
        (nextStatus === "approved"
          ? "Leave approved successfully."
          : "Leave rejected successfully.")
      );

      setSelectedLeave(null);
      setReviewRemark("");

      await fetchAttendance({ nextPage: page });
    } catch (err) {
      notify(
        err?.response?.data?.message || "Failed to review leave.",
        "error"
      );
    } finally {
      setReviewingLeaveId(null);
    }
  };

  const reviewLeaveRevert = async (
    leave,
    nextStatus
  ) => {
    if (
      String(
        leave.revert_status || ""
      ).toLowerCase() !== "pending"
    ) {
      return;
    }

    if (
      nextStatus === "rejected" &&
      !reviewRemark.trim()
    ) {
      notify(
        "Please enter a remark before rejecting the revert request.",
        "error"
      );

      return;
    }

    try {
      setReviewingLeaveId(
        leave.leave_id
      );

      const response =
        await api.patch(
          `/admin-leaves/${leave.leave_id}/revert`,
          {
            status: nextStatus,

            review_remark:
              reviewRemark.trim(),
          }
        );

      notify(
        response.data?.message ||
        "Revert request updated successfully."
      );

      setSelectedLeave(null);
      setReviewRemark("");

      await fetchAttendance({
        nextPage: page,
      });
    } catch (err) {
      notify(
        err?.response?.data?.message ||
        "Failed to review revert request.",
        "error"
      );
    } finally {
      setReviewingLeaveId(null);
    }
  };

  /* =========================================================
     HR LEAVE MANAGEMENT
  ========================================================= */

  const resetManagedLeaveForm = () => {
    setManagedLeaveForm(createManagedLeaveForm(today));
  };

  const openLeaveManagement = () => {
    setShowLeaveManagement(true);
    setLeaveManagementEmployeeId("");
    setLeaveManagementData(null);
    setLeaveManagementAction("apply");
    resetManagedLeaveForm();
  };

  const closeLeaveManagement = () => {
    setShowLeaveManagement(false);
    setLeaveManagementEmployeeId("");
    setLeaveManagementData(null);
    setLeaveManagementAction("apply");
    resetManagedLeaveForm();
  };

  const loadLeaveManagement = async (employeeId) => {
    if (!employeeId) {
      setLeaveManagementEmployeeId("");
      setLeaveManagementData(null);
      return;
    }

    try {
      setLeaveManagementEmployeeId(String(employeeId));
      setLeaveManagementLoading(true);

      const response = await api.get(
        `/hr-attendance/leave-management/${employeeId}`,
        {
          params: {
            year: Number(today.slice(0, 4)),
          },
        }
      );

      setLeaveManagementData(response.data || null);
    } catch (err) {
      setLeaveManagementData(null);
      notify(
        err?.response?.data?.message ||
          "Failed to load employee leave information.",
        "error"
      );
    } finally {
      setLeaveManagementLoading(false);
    }
  };

  const closeRevertDialog = () => {
    setRevertTarget(null);
    setRevertReason("");
  };

  const revertLeave = async () => {
    if (!revertTarget) return;

    if (!revertReason.trim()) {
      notify("Please enter a reason for reverting this leave.", "error");
      return;
    }

    try {
      setReverting(true);

      const response = await api.post(
        `/hr-attendance/leave-management/${leaveManagementEmployeeId}/revert/${revertTarget.leave_id}`,
        { reason: revertReason.trim() }
      );

      notify(response.data?.message || "Leave reverted.", "success");
      closeRevertDialog();

      // refresh the dialog (balances + history) and the Leave tab behind it
      await loadLeaveManagement(leaveManagementEmployeeId);
      fetchAttendance({ nextPage: page });
    } catch (err) {
      notify(
        err?.response?.data?.message || "Failed to revert leave.",
        "error"
      );
    } finally {
      setReverting(false);
    }
  };

  const selectLeaveManagementAction = (action) => {
    setLeaveManagementAction(action);
    resetManagedLeaveForm();
  };

  const updateManagedLeaveForm = (name, value) => {
    setManagedLeaveForm((current) => ({
      ...current,
      [name]: value,
      ...(name === "start_date" && current.duration_type === "half_day"
        ? { end_date: value }
        : {}),
      ...(name === "duration_type" && value === "half_day"
        ? { end_date: current.start_date }
        : {}),
      ...(name === "leave_type" && value === "festival"
        ? { duration_type: "full_day" }
        : {}),
      ...(name === "leave_type" && value === "unpaid"
        ? { subject: "Unpaid Sick Leave", unpaid_for: "sick" }
        : {}),
    }));
  };

  const saveManagedLeave = async () => {
    if (!leaveManagementEmployeeId) {
      notify("Please select an employee.", "error");
      return;
    }

    let endpoint = "apply";
    let payload;

    if (leaveManagementAction === "extra") {
      endpoint = "extra";
      payload = {
        leave_type: managedLeaveForm.leave_type,
        adjustment_days: Number(managedLeaveForm.adjustment_days),
        reason: managedLeaveForm.reason.trim(),
      };
    } else if (leaveManagementAction === "reduce") {
      endpoint = "reduce";
      payload = {
        leave_type: managedLeaveForm.leave_type,
        duration_type: managedLeaveForm.duration_type,
        half_day_session:
          managedLeaveForm.duration_type === "half_day"
            ? managedLeaveForm.half_day_session
            : null,
        start_date: managedLeaveForm.start_date,
        end_date:
          managedLeaveForm.duration_type === "half_day"
            ? managedLeaveForm.start_date
            : managedLeaveForm.end_date,
        reason: managedLeaveForm.reason.trim(),
      };
    } else {
      payload = {
        leave_type: managedLeaveForm.leave_type,
        unpaid_for:
          managedLeaveForm.leave_type === "unpaid" ? "sick" : undefined,
        subject:
          managedLeaveForm.leave_type === "unpaid"
            ? managedLeaveForm.subject || "Unpaid Sick Leave"
            : undefined,
        duration_type:
          managedLeaveForm.leave_type === "festival"
            ? "full_day"
            : managedLeaveForm.duration_type,
        half_day_session:
          managedLeaveForm.duration_type === "half_day"
            ? managedLeaveForm.half_day_session
            : null,
        start_date: managedLeaveForm.start_date,
        end_date:
          managedLeaveForm.leave_type === "festival" ||
          managedLeaveForm.duration_type === "half_day"
            ? managedLeaveForm.start_date
            : managedLeaveForm.end_date,
        reason: managedLeaveForm.reason.trim(),
      };
    }

    try {
      setLeaveManagementSaving(true);

      const response = await api.post(
        `/hr-attendance/leave-management/${leaveManagementEmployeeId}/${endpoint}`,
        payload
      );

      notify(
        response.data?.message || "Employee leave updated successfully."
      );

      resetManagedLeaveForm();
      await loadLeaveManagement(leaveManagementEmployeeId);
      await fetchAttendance({ nextPage: page });

      if (activeTab === "employee-summary") {
        await fetchEmployeeSummary();
      }
    } catch (err) {
      notify(
        err?.response?.data?.message || "Failed to update employee leave.",
        "error"
      );
    } finally {
      setLeaveManagementSaving(false);
    }
  };

  /* =========================================================
     ADD ATTENDANCE
  ========================================================= */

  const openAddAttendance = () => {
    setAttendanceMode("individual");
    setAttendanceForm({
      employee_id: "",
      attendance_date: selectedDate,
      check_in_time: "",
      check_out_time: "",
      status: "present",
      custom_status: "",
      remarks: "",
    });

    setShowAddAttendance(true);
  };

  const openAddAttendanceForEmployee = (employee) => {
  setAttendanceMode("individual");
  setAttendanceForm({
    employee_id: String(employee?.user_id || ""),
    attendance_date: selectedDate,
    check_in_time: "",
    check_out_time: "",
    status: "present",
    custom_status: "",
    remarks: "",
  });

  setSelectedEmployeeSummary(null);
  setShowAddAttendance(true);
};

  const saveAttendance = async () => {
    if (!attendanceForm.employee_id) {
      notify("Please select an employee.", "error");
      return;
    }

    if (!attendanceForm.attendance_date) {
      notify("Please select a date.", "error");
      return;
    }

    if (
      attendanceForm.status === "custom" &&
      !attendanceForm.custom_status.trim()
    ) {
      notify("Please enter the custom attendance status.", "error");
      return;
    }

    try {
      setSaving(true);

      /*
        Existing status enum stays safe.
        Backend will store custom_status separately.
      */
      const payload = {
        ...attendanceForm,
        status:
          attendanceForm.status === "custom"
            ? "present"
            : attendanceForm.status,
        custom_status:
          attendanceForm.status === "custom"
            ? attendanceForm.custom_status.trim()
            : "",
      };

      const response = await api.post("/hr-attendance", payload);

      notify(response.data?.message || "Attendance saved successfully.");

     setShowAddAttendance(false);

/*
  Refresh Attendance data
*/


const savedDate =
  attendanceForm.attendance_date;

/*
  If the saved attendance date is already
  inside the currently selected range,
  keep the current day/week/month view.

  Otherwise move the screen to the date
  that HR just added.
*/
const savedDateInsideCurrentRange =
  savedDate >= fromDate &&
  savedDate <= toDate;

const refreshFrom =
  savedDateInsideCurrentRange
    ? fromDate
    : savedDate;

const refreshTo =
  savedDateInsideCurrentRange
    ? toDate
    : savedDate;

if (!savedDateInsideCurrentRange) {
  setSelectedDate(savedDate);
  setRangeMode("day");
  setFromDate(savedDate);
  setToDate(savedDate);
}

setPage(1);

/*
  Refresh Attendance
*/
await fetchAttendance({
  nextPage: 1,
  startDate: refreshFrom,
  endDate: refreshTo,
  searchValue: search,
  departmentValue: department,
  statusValue: status,
});

/*
  Refresh Employee Summary
*/
await fetchEmployeeSummary({
  startDate: refreshFrom,
  endDate: refreshTo,
  searchValue: search,
  departmentValue: department,
});
    } catch (err) {
      notify(
        err?.response?.data?.message || "Failed to save attendance.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  /* =========================================================
     IMPORT / EXPORT
  ========================================================= */

  const handleImport = () => {
    if (importing) return;

    fileInputRef.current.value = "";
    fileInputRef.current.click();
  };

 const importAttendance = async (event) => {
  const file = event.target.files?.[0];

  if (!file) return;

  const extension = String(file.name || "").toLowerCase();

  if (
    !extension.endsWith(".xlsx") &&
    !extension.endsWith(".xls") &&
    !extension.endsWith(".csv")
  ) {
    notify("Please select an Excel or CSV file.", "error");

    event.target.value = "";
    return;
  }

  try {
    setImporting(true);

    const formData = new FormData();

    formData.append("file", file, file.name);

    const response = await api.post(
      "/hr-attendance/import",
      formData,
      {
        timeout: 120000,
      }
    );

    const result = response.data || {};

    notify(
      `Import complete — Inserted: ${
        result.inserted_rows || 0
      }, Updated: ${
        result.updated_rows || 0
      }, Duplicates: ${
        result.duplicate_rows || 0
      }, Unmatched: ${
        result.unmatched_rows || 0
      }, Skipped: ${
        result.skipped_rows || 0
      }`
    );

    await fetchAttendance({
      nextPage: 1,
    });
  } catch (err) {
    console.error(
      "Attendance import error:",
      err?.response?.data || err
    );

    notify(
      err?.response?.data?.message ||
        "Attendance import failed.",
      "error"
    );
  } finally {
    setImporting(false);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }
};

  const exportAttendance = async (format) => {
  try {
    setExporting(true);
    setShowExport(false);

    const isEmployeeSummary =
      activeTab === "employee-summary";

    const response = await api.get(
      "/hr-attendance/export",
      {
        params: {
          from_date: fromDate,
          to_date: toDate,
          format,

          view: isEmployeeSummary
            ? "employee-summary"
            : "attendance",
        },

        responseType: "blob",
      }
    );

    const blob = new Blob(
      [response.data],
      {
        type:
          response.headers["content-type"],
      }
    );

    const url =
      window.URL.createObjectURL(blob);

    const link =
      document.createElement("a");

    link.href = url;

    link.download = `${
      isEmployeeSummary
        ? "hr-employee-summary"
        : "hr-attendance"
    }-${fromDate}-to-${toDate}.${format}`;

    document.body.appendChild(link);

    link.click();

    link.remove();

    window.URL.revokeObjectURL(url);
  } catch {
    notify(
      "Failed to export attendance.",
      "error"
    );
  } finally {
    setExporting(false);
  }
};

  /* =========================================================
     PAGINATION
  ========================================================= */

  const changePage = (nextPage) => {
    if (
      nextPage < 1 ||
      nextPage > pagination.total_pages ||
      nextPage === page
    ) {
      return;
    }

    fetchAttendance({ nextPage });
  };

  /* =========================================================
     RENDER
  ========================================================= */

  return (
    <div className={`hr-page${summaryOnly ? " hr-summary-only" : ""}`}>
      {toast && (
        <div className={`hr-toast hr-toast-${toast.type}`}>
          {toast.message}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        hidden
        onChange={importAttendance}
      />

      <header className="hr-header">
        <div>
          <h1>{summaryOnly ? "Employee Summary" : "HR Attendance"}</h1>
          <p>
            {summaryOnly
              ? "Attendance, late marks, leave and field visits for every employee"
              : "Attendance, leave and field visit management"}
          </p>
        </div>

        <div className="hr-header-actions">
          <button
  className="hr-button secondary"
  onClick={() => {
    if (activeTab === "report") {
      setReportRevision((revision) => revision + 1);
      return;
    }

    if (activeTab === "employee-summary") {
      fetchEmployeeSummary({
        startDate: fromDate,
        endDate: toDate,
        searchValue: search,
        departmentValue: department,
      });

      return;
    }

    fetchAttendance({
      nextPage: page,
    });
  }}
>
            <RefreshCw size={16} />
            Refresh
          </button>

          {!summaryOnly && (<>
          <button
            className="hr-button secondary"
            onClick={handleImport}
            disabled={importing}
          >
            <Upload size={16} />
            {importing ? "Importing..." : "Import"}
          </button>

          {activeTab !== "report" && <div className="hr-export">
            <button
              className="hr-button secondary"
              onClick={() => setShowExport((current) => !current)}
              disabled={exporting}
            >
              <Download size={16} />
              Export
            </button>

            {showExport && (
              <div className="hr-export-menu">
                <button onClick={() => exportAttendance("xlsx")}>
                  <FileSpreadsheet size={15} />
                  Excel
                </button>

                <button onClick={() => exportAttendance("csv")}>
                  <Download size={15} />
                  CSV
                </button>
              </div>
            )}
          </div>}

          <button
            className="hr-button secondary"
            onClick={() => setActiveTab("activity")}
          >
            <History size={16} />
            Activity Log
          </button>

          <button
            className="hr-button leave-management"
            onClick={openLeaveManagement}
          >
            <CalendarDays size={16} />
            Manage Leave
          </button>

          <button className="hr-button primary" onClick={openAddAttendance}>
            <Plus size={16} />
            Add Attendance
          </button>
          </>)}
        </div>
      </header>

      {error && activeTab !== "report" && <div className="hr-error">{error}</div>}

    {/* TABS */}

{!summaryOnly && activeTab !== "activity" && (<div className="hr-tabs">
  <Tab
    active={activeTab === "attendance"}
    icon={<CheckCircle2 size={16} />}
    label="Attendance"
    onClick={() => setActiveTab("attendance")}
  />

  <Tab
    active={activeTab === "employee-summary"}
    icon={<UsersRound size={16} />}
    label="Employee Summary"
    onClick={() => {
      setActiveTab("employee-summary");

      fetchEmployeeSummary({
        startDate: fromDate,
        endDate: toDate,
        searchValue: search,
        departmentValue: department,
      });
    }}
  />

  <Tab
    active={activeTab === "leave"}
    icon={<CalendarDays size={16} />}
    label="Leave"
    onClick={() => setActiveTab("leave")}
  />

  <Tab
    active={activeTab === "field"}
    icon={<MapPin size={16} />}
    label="Field Visits"
    onClick={() => setActiveTab("field")}
  />
  <Tab active={activeTab === "rules"} icon={<UsersRound size={16} />} label="HR Rules" onClick={() => setActiveTab("rules")} />
  <Tab active={activeTab === "report"} icon={<FileSpreadsheet size={16} />} label="Report" onClick={() => setActiveTab("report")} />
</div>)}

      {activeTab === "rules" && !summaryOnly && <HrRulesPanel users={users}/>}
      {activeTab === "report" && !summaryOnly && (
        <HrLeaveReport revision={reportRevision} paused={showLeaveManagement} />
      )}
      {!["activity", "rules", "report"].includes(activeTab) && (<>
      {/* DATE CONTROLS */}

      <div className="hr-date-bar">
        <button className="hr-arrow" onClick={() => navigatePeriod(-1)}>
          <ChevronLeft size={17} />
        </button>

        <div className="hr-date-strip">
          {dateStrip.map((date) => (
            <button
              key={date}
              className={`hr-day ${rangeMode === "day" && selectedDate === date ? "active" : ""
                }`}
              onClick={() => loadDay(date)}
            >
              <strong>{date.slice(8, 10)}</strong>
              <span>{dayName(date)}</span>
            </button>
          ))}
        </div>

        <button className="hr-arrow" onClick={() => navigatePeriod(1)}>
          <ChevronRight size={17} />
        </button>

        <button
          className={`hr-range ${rangeMode === "day" && selectedDate === today ? "active" : ""
            }`}
          onClick={loadToday}
        >
          Today
        </button>

        <button
          className={`hr-range ${rangeMode === "week" ? "active" : ""}`}
          onClick={() => loadWeek()}
        >
          This Week
        </button>

        <button
          className={`hr-range ${rangeMode === "month" ? "active" : ""}`}
          onClick={() => loadMonth()}
        >
          This Month
        </button>

        <input
          className="hr-month-picker"
          type="month"
          value={selectedDate.slice(0, 7)}
          onChange={(event) => loadSelectedMonth(event.target.value)}
        />
      </div>

      {/* FILTERS */}

      <div className="hr-filters">
        <div className="hr-search">
          <Search size={17} />

          <input
            value={search}
            placeholder="Search employee..."
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") applyFilters();
            }}
          />
        </div>

        <PhoneSelect
          value={department}
          onChange={(event) => setDepartment(event.target.value)}
        >
          <option value="all">All Departments</option>

          {departments.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </PhoneSelect>

        {activeTab === "attendance" && (
          <PhoneSelect value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All Status</option>
            <option value="Present">Present</option>
            <option value="Late">Late</option>
            <option value="Half Day">Half Day</option>
            <option value="Absent">Absent</option>
            <option value="No Punch">No Punch</option>
            <option value="Needs Review">Needs Review</option>
            <option value="Field Visit">Field Visit</option>
            <option value="Sick Leave">Sick Leave</option>
            <option value="Casual Leave">Casual Leave</option>
            <option value="Privileged Leave">Privileged Leave</option>
            <option value="Festival Leave">Festival Leave</option>
            <option value="Unpaid Leave">Unpaid Leave</option>
            <option value="Weekly Off">Weekly Off</option>
            <option value="Holiday">Holiday</option>
          </PhoneSelect>
        )}

        {activeTab === "leave" && (
          <>
            <PhoneSelect
              value={leaveStatus}
              onChange={(e) => setLeaveStatus(e.target.value)}
            >
              <option value="all">All Leave Status</option>
              <option value="Pending">Pending</option>
              <option value="Escalated">Escalated</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>

              <option value="Revert Applied">
                Revert Applied
              </option>

              <option value="Reverted">
                Reverted
              </option>

              <option value="Revert Rejected">
                Revert Rejected
              </option>
            </PhoneSelect>

            <PhoneSelect
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
            >
              <option value="all">All Leave Types</option>
              <option value="sick">Sick Leave</option>
              <option value="casual">Casual Leave</option>
              <option value="mandatory">Privileged Leave</option>
              <option value="festival">Festival Leave</option>
              <option value="unpaid">Unpaid Leave</option>
            </PhoneSelect>
          </>
        )}

        {activeTab === "field" && (
          <PhoneSelect
            value={fieldStatus}
            onChange={(e) => setFieldStatus(e.target.value)}
          >
            <option value="all">All Visit Status</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </PhoneSelect>
        )}

        <button className="hr-filter-apply" onClick={applyFilters}>
          Apply
        </button>

        <button className="hr-filter-clear" onClick={clearFilters}>
          Clear
        </button>
      </div>

      </>)}

      {/* ATTENDANCE */}

      {activeTab === "attendance" && (
        <>
          <div className="hr-metrics seven">
            <Metric label="Employees" value={summary.employees || 0} />
            <Metric label="Present" value={summary.present || 0} />
            <Metric label="Field Visit" value={summary.field_visit || 0} />
            <Metric label="Leave" value={summary.leave || 0} />
            <Metric label="Absent" value={summary.absent || 0} />
            <Metric label="Late" value={summary.late || 0} />
            <Metric label="Needs Review" value={summary.needs_review || 0} />
          </div>

          <section className="hr-card">
            <CardHeader
              title="Attendance Register"
              subtitle={
                fromDate === toDate
                  ? displayDate(fromDate)
                  : `${displayDate(fromDate)} – ${displayDate(toDate)}`
              }
              right={`${pagination.total_records || 0} records`}
            />

            <div className="hr-attendance-grid hr-table-head">
              <span>Employee</span>
              <span>Department</span>
              <span>Status</span>
              <span>Time / Duration</span>
              <span>Leave / Visit</span>
              <span>Remark</span>
              <span>Reviewed By</span>
            </div>

            {loading ? (
              <Empty text="Loading attendance..." />
            ) : records.length === 0 ? (
              <Empty text="No attendance records found." />
            ) : (
              records.map((record, index) => (
                <div
                  className="hr-attendance-grid hr-table-row"
                  key={`${record.user_id}-${record.attendance_date}-${index}`}
                >
                  <Employee
                    name={record.full_name}
                    code={record.employee_code}
                  />

                  <span>{record.department_name || "-"}</span>

                  <div>
                    <StatusBadge
                      value={record.custom_status || record.hr_attendance_label || record.final_status}
                    />
                  </div>

                  <span>{attendanceTime(record)}</span>

                  <span>{leaveVisit(record)}</span>

                  <span className="ellipsis" title={recordRemark(record)}>
                    {recordRemark(record)}
                  </span>

                  <span>{record.approved_by_name || "-"}</span>
                </div>
              ))
            )}

            <Pagination
              page={page}
              totalPages={pagination.total_pages || 1}
              totalRecords={pagination.total_records || 0}
              onChange={changePage}
            />
          </section>
        </>
      )}

      {/* ACTIVITY LOG */}
      {activeTab === "activity" && (
        <AttendanceActivityLog onBack={() => { setActiveTab("attendance"); fetchAttendance({ nextPage: 1 }); }} />
      )}

      {/* EMPLOYEE SUMMARY */}

{activeTab === "employee-summary" && (
  <>
    <div className="hr-metrics five">
      <Metric
        label="Employees"
        value={employeeSummaries.length}
      />

      <Metric
        label="Present Days"
        value={employeeSummaries.reduce(
          (total, item) =>
            total +
            Number(item.attendance?.present || 0),
          0
        )}
      />

      <Metric
        label="Absent Days"
        value={employeeSummaries.reduce(
          (total, item) =>
            total +
            Number(item.attendance?.absent || 0),
          0
        )}
      />

      <Metric
        label="Leave Days"
        value={employeeSummaries.reduce(
          (total, item) =>
            total +
            Number(item.attendance?.leave || 0),
          0
        )}
      />

      <Metric
        label="Field Visit Days"
        value={employeeSummaries.reduce(
          (total, item) =>
            total +
            Number(item.attendance?.field_visit || 0),
          0
        )}
      />
    </div>

    <section className="hr-card">
      <CardHeader
        title="Employee Attendance Summary"
        subtitle={
          fromDate === toDate
            ? displayDate(fromDate)
            : `${displayDate(fromDate)} – ${displayDate(toDate)}`
        }
        right={`${employeeSummaries.length} employees`}
      />

      <div className="hr-horizontal-scroll">
        <div className="hr-summary-grid hr-table-head">
          <span>Employee</span>
          <span>Department</span>
          <span>Working Days</span>
          <span>Present</span>
          <span>Absent</span>
          <span>Late</span>
          <span>Half Day</span>
          <span>Field Visit</span>
          <span>Leave</span>
          <span>Needs Review</span>
          <span>Action</span>
        </div>

        {employeeSummaryLoading ? (
          <Empty text="Loading employee summary..." />
        ) : employeeSummaries.length === 0 ? (
          <Empty text="No employee attendance summary found." />
        ) : (
          employeeSummaries.map((item) => (
            <div
              className="hr-summary-grid hr-table-row"
              key={item.user_id}
            >
              <Employee
                name={item.full_name}
                code={item.employee_code}
              />

              <span>
                {item.department_name || "-"}
              </span>

              <strong>
                {item.attendance?.working_days || 0}
              </strong>

              <span>
                {item.attendance?.present || 0}
              </span>

              <span>
                {item.attendance?.absent || 0}
              </span>

              <span>
                {item.attendance?.late || 0}
              </span>

              <span>
                {item.attendance?.half_day || 0}
              </span>

              <span>
                {item.attendance?.field_visit || 0}
              </span>

              <span>
                {item.attendance?.leave || 0}
              </span>

              <span>
                {item.attendance?.needs_review || 0}
              </span>

              <button
                className="hr-view-button"
                onClick={() =>
                  setSelectedEmployeeSummary(item)
                }
              >
                <Eye size={14} />
                View
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  </>
)}

      {/* FIELD VISITS */}

      {activeTab === "field" && (
        <>
          <div className="hr-metrics six">
            <Metric label="Total Visits" value={fieldSummary.total || 0} />
            <Metric label="Pending" value={Math.max(0, (fieldSummary.pending || 0) - coveredCount)} />
            <Metric label="Approved / Covered" value={(fieldSummary.approved || 0) + coveredCount} />
            <Metric label="Rejected" value={fieldSummary.rejected || 0} />
            <Metric label="Employees" value={fieldSummary.employees || 0} />
            <Metric label="Locations" value={fieldSummary.locations || 0} />
          </div>

          <section className="hr-card">
            <CardHeader
              title="Field Visits"
              subtitle="Pending, approved and rejected field visits"
              right={`${filteredFieldVisits.length} visits`}
            />

            <div className="hr-horizontal-scroll">
              <div className="hr-field-grid hr-table-head">
                <span>Employee</span>
                <span>Department</span>
                <span>Role</span>
                <span>Visit Type</span>
                <span>Date</span>
                <span>Duration</span>
                <span>Location</span>
                <span>Status</span>
                <span>Reviewed By</span>
                <span>Description</span>
                <span>Approval/Rejection Remark</span>
              </div>

              {filteredFieldVisits.length === 0 ? (
                <Empty text="No field visits found." />
              ) : (
                filteredFieldVisits.map((visit, index) => (
                  <div
                    className="hr-field-grid hr-table-row"
                    key={`${visit.visit_id || index}-${visit.employee_id || index}`}
                  >
                    <Employee
                      name={visit.employee_name}
                      code={visit.employee_code}
                    />

                    <span>{visit.department_name || "-"}</span>
                    <span>{visit.role_name || "-"}</span>
                    <span>{visit.visit_type || "-"}</span>
                    <span>
  {displayDate(visit.visit_date)}
  {visit.end_date &&
    String(visit.end_date).slice(0, 10) !==
      String(visit.visit_date).slice(0, 10) &&
    ` – ${displayDate(visit.end_date)}`}
</span>
                    <span>{visitDuration(visit)}</span>

                    <span className="ellipsis" title={visit.location || "-"}>
                      {visit.location || "-"}
                    </span>

                    <div>
                      <StatusBadge value={titleCase(coverageStatus(visit))} />
                      {visit.coverage_visit_id && <small title="Individual attendance approved; team report approval remains pending." style={{display:"block"}}>Attendance covered</small>}
                    </div>

                    <span>{visit.coverage_visit_id ? (visit.coverage_reviewer || "-") : (visit.reviewed_by_name || "-")}</span>

                    <span className="ellipsis" title={visit.comment || "-"}>
                      {visit.comment || "-"}
                      <button type="button" className="hr-view-button" style={{marginLeft:8}} onClick={()=>openVisitDocuments(visit)}>
                        <Download size={14}/> Documents
                      </button>
                      {Array.isArray(visit.participant_ids) && visit.participant_ids.length > 1 &&
                        <small style={{display:'block'}}>Group visit · {visit.participant_ids.length} employees</small>}
                    </span>

                    <span style={{whiteSpace:"normal",overflowWrap:"anywhere"}}>
                      {visit.review_remark || (!visit.coverage_review_remark ? "-" : null)}
                      {visit.coverage_review_remark && (
                        <small style={{display:"block",color:"#64748b",lineHeight:1.5}}>
                          Attendance approval: {visit.coverage_review_remark}
                        </small>
                      )}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </>
      )}

      {/* LEAVE */}

{activeTab === "leave" && (
  <>
    <div className="hr-metrics five">
      <Metric
  label="All Leave"
  value={filteredLeaveSummary.total}
/>

<Metric
  label="Pending"
  value={filteredLeaveSummary.pending}
/>

<Metric
  label="Escalated"
  value={filteredLeaveSummary.escalated}
/>

<Metric
  label="Approved"
  value={filteredLeaveSummary.approved}
/>

<Metric
  label="Rejected"
  value={filteredLeaveSummary.rejected}
/>
    </div>

    <section className="hr-card">
      <CardHeader
        title="Leave Applications"
        subtitle="Pending, escalated, approved and rejected leave applications"
        right={`${filteredLeaves.length} applications`}
      />

      <div className="hr-leave-grid hr-table-head">
        <span>Employee</span>
        <span>Department</span>
        <span>Leave</span>
        <span>Dates</span>
        <span>Status</span>
        <span>Reviewed / Escalated By</span>
        <span>Action</span>
      </div>

      {filteredLeaves.length === 0 ? (
        <Empty text="No leave applications found." />
      ) : (
        filteredLeaves.map((leave) => (
          <div
            className="hr-leave-grid hr-table-row"
            key={leave.leave_id}
          >
            <Employee
              name={leave.employee_name}
              code={leave.employee_code}
            />

            <span>
              {leave.department_name || "-"}
            </span>

            <span>
              {leave.leave_type || "-"}
              {["full_day", "half_day"].includes(normalize(leave.duration_type)) && (
                <small style={{display:"block",marginTop:4,color:"#64748b",fontSize:12,fontWeight:400}}>
                  {titleCase(leave.duration_type)}
                </small>
              )}
            </span>

            <span>
              {displayDate(leave.start_date)}

              {leave.start_date !== leave.end_date &&
                ` – ${displayDate(leave.end_date)}`}
            </span>

            <div>
              <StatusBadge
                value={leave.display_status}
              />
            </div>

            <span>
              {leave.reviewed_by_name ||
                (leave.display_status === "Escalated"
                  ? "Final review pending"
                  : "-")}
            </span>

            <button
              className="hr-view-button"
              onClick={() => {
                setSelectedLeave(leave);
                setReviewRemark(
                  leave.review_remark || ""
                );
              }}
            >
              <Eye size={14} />
              View
            </button>
          </div>
        ))
      )}
    </section>
  </>
)}

      {visitDocuments && <Modal title="Field Visit Documents"
        subtitle={`${visitDocuments.visit.employee_name || 'Employee'} · ${displayDate(visitDocuments.visit.visit_date)}`}
        onClose={()=>setVisitDocuments(null)}>
        <div className="hr-doc-list" style={{padding:20}}>
          {visitDocumentsLoading ? <p>Loading documents...</p> : visitDocuments.error ?
           <p role="alert">{visitDocuments.error}</p> : visitDocuments.documents.length === 0 ?
           <p>No documents uploaded for this visit.</p> : visitDocuments.documents.map(d=><div key={d.document_id}
             style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:'12px 0',borderBottom:'1px solid #eee'}}>
             <div><strong>{d.original_name}</strong><small style={{display:'block',color:'#667085'}}>{d.location||'Field Visit'} · {Math.round(Number(d.file_size||0)/1024)} KB</small></div>
             <button type="button" className="hr-view-button" onClick={()=>downloadVisitDocument(d)}><Download size={14}/> Download</button>
           </div>)}
        </div>
        <div className="hr-modal-footer"><button className="hr-button secondary" onClick={()=>setVisitDocuments(null)}>Close</button></div>
      </Modal>}

      {/* MANAGE EMPLOYEE LEAVE */}

      {showLeaveManagement && (
        <Modal
          title="Manage Employee Leave"
          subtitle="Apply, credit or record leave for an employee"
          onClose={closeLeaveManagement}
        >
          <div className="hr-leave-manager">
            <div className="hr-form hr-leave-employee-picker">
              <label>Employee</label>

              <select
                value={leaveManagementEmployeeId}
                onChange={(event) => {
                  resetManagedLeaveForm();
                  setLeaveManagementAction("apply");
                  loadLeaveManagement(event.target.value);
                }}
              >
                <option value="">Select Employee</option>

                {users.map((user) => (
                  <option key={user.user_id} value={user.user_id}>
                    {user.full_name} — {user.employee_code || "No code"}
                    {user.department_name
                      ? ` — ${user.department_name}`
                      : ""}
                  </option>
                ))}
              </select>
            </div>

            {leaveManagementLoading ? (
              <Empty text="Loading employee leave information..." />
            ) : leaveManagementData ? (
              <>
                <div className="hr-leave-employee-bar">
                  <div>
                    <strong>{leaveManagementData.user?.full_name}</strong>
                    <span>
                      {leaveManagementData.user?.employee_code || "-"} ·{" "}
                      {leaveManagementData.user?.department_name || "-"}
                    </span>
                  </div>

                  <small>Balance year: {leaveManagementData.year}</small>
                </div>

                <div className="hr-summary-section hr-leave-balance-section">
                  <h4>Current Leave Balance</h4>

                  <div className="hr-summary-cards">
                    <LeaveBalance
                      label="Sick Leave"
                      balance={leaveManagementData.balances?.sick}
                    />
                    <LeaveBalance
                      label="Casual Leave"
                      balance={leaveManagementData.balances?.casual}
                    />
                    <LeaveBalance
                      label="Privileged Leave"
                      balance={leaveManagementData.balances?.mandatory}
                    />
                    <LeaveBalance
                      label="Festival Leave"
                      balance={leaveManagementData.balances?.festival}
                    />
                  </div>
                </div>

                <div className="hr-leave-action-tabs">
                  <button
                    className={leaveManagementAction === "apply" ? "active" : ""}
                    onClick={() => selectLeaveManagementAction("apply")}
                  >
                    Apply Leave
                  </button>
                  <button
                    className={leaveManagementAction === "extra" ? "active" : ""}
                    onClick={() => selectLeaveManagementAction("extra")}
                  >
                    Add Extra Leave
                  </button>
                  <button
                    className={leaveManagementAction === "reduce" ? "active" : ""}
                    onClick={() => selectLeaveManagementAction("reduce")}
                  >
                    Reduce Leave
                  </button>
                </div>

                <div className="hr-form hr-managed-leave-form">
                  {leaveManagementAction === "extra" ? (
                    <>
                      <div className="hr-form-two">
                        <div>
                          <label>Leave Type</label>
                          <select
                            value={managedLeaveForm.leave_type}
                            onChange={(event) =>
                              updateManagedLeaveForm(
                                "leave_type",
                                event.target.value
                              )
                            }
                          >
                            <option value="sick">Sick Leave</option>
                            <option value="casual">Casual Leave</option>
                            <option value="mandatory">Privileged Leave</option>
                            <option value="festival">Festival Leave</option>
                          </select>
                        </div>

                        <div>
                          <label>Extra Days</label>
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            value={managedLeaveForm.adjustment_days}
                            onChange={(event) =>
                              updateManagedLeaveForm(
                                "adjustment_days",
                                event.target.value
                              )
                            }
                          />
                        </div>
                      </div>

                      <label>Reason / Reference</label>
                      <textarea
                        rows={3}
                        placeholder="Example: OT compensation approved"
                        value={managedLeaveForm.reason}
                        onChange={(event) =>
                          updateManagedLeaveForm("reason", event.target.value)
                        }
                      />
                    </>
                  ) : (
                    <>
                      <div className="hr-form-two">
                        <div>
                          <label>Leave Type</label>
                          <select
                            value={managedLeaveForm.leave_type}
                            onChange={(event) =>
                              updateManagedLeaveForm(
                                "leave_type",
                                event.target.value
                              )
                            }
                          >
                            <option value="sick">Sick Leave</option>
                            <option value="casual">Casual Leave</option>
                            <option value="mandatory">Privileged Leave</option>
                            <option value="festival">Festival Leave</option>
                            {leaveManagementAction === "apply" && (
                              <option value="unpaid">Unpaid Sick Leave</option>
                            )}
                          </select>
                        </div>

                        <div>
                          <label>Duration</label>
                          <select
                            value={
                              managedLeaveForm.leave_type === "festival"
                                ? "full_day"
                                : managedLeaveForm.duration_type
                            }
                            disabled={managedLeaveForm.leave_type === "festival"}
                            onChange={(event) =>
                              updateManagedLeaveForm(
                                "duration_type",
                                event.target.value
                              )
                            }
                          >
                            <option value="full_day">Full Day</option>
                            <option value="half_day">Half Day</option>
                          </select>
                        </div>
                      </div>

                      {managedLeaveForm.duration_type === "half_day" &&
                        managedLeaveForm.leave_type !== "festival" && (
                          <>
                            <label>Half-Day Session</label>
                            <select
                              value={managedLeaveForm.half_day_session}
                              onChange={(event) =>
                                updateManagedLeaveForm(
                                  "half_day_session",
                                  event.target.value
                                )
                              }
                            >
                              <option value="first_half">First Half</option>
                              <option value="second_half">Second Half</option>
                            </select>
                          </>
                        )}

                      <div className="hr-form-two">
                        <div>
                          <label>
                            {managedLeaveForm.leave_type === "festival"
                              ? "Festival Date"
                              : "From Date"}
                          </label>
                          <input
                            type="date"
                            value={managedLeaveForm.start_date}
                            onChange={(event) =>
                              updateManagedLeaveForm(
                                "start_date",
                                event.target.value
                              )
                            }
                          />
                        </div>

                        {managedLeaveForm.leave_type !== "festival" &&
                          managedLeaveForm.duration_type !== "half_day" && (
                            <div>
                              <label>To Date</label>
                              <input
                                type="date"
                                value={managedLeaveForm.end_date}
                                onChange={(event) =>
                                  updateManagedLeaveForm(
                                    "end_date",
                                    event.target.value
                                  )
                                }
                              />
                            </div>
                          )}
                      </div>

                      {managedLeaveForm.leave_type === "unpaid" && (
                        <>
                          <label>Subject</label>
                          <input
                            type="text"
                            value={
                              managedLeaveForm.subject || "Unpaid Sick Leave"
                            }
                            onChange={(event) =>
                              updateManagedLeaveForm(
                                "subject",
                                event.target.value
                              )
                            }
                          />
                        </>
                      )}

                      <label>
                        {leaveManagementAction === "reduce"
                          ? "Historical Leave Remark"
                          : "Reason"}
                      </label>
                      <textarea
                        rows={3}
                        placeholder={
                          leaveManagementAction === "reduce"
                            ? "Optional note for the historical record"
                            : "Enter the employee's leave reason"
                        }
                        value={managedLeaveForm.reason}
                        onChange={(event) =>
                          updateManagedLeaveForm("reason", event.target.value)
                        }
                      />
                    </>
                  )}
                </div>

                <div className="hr-leave-history-section">
                  <h4>Recent Leave History</h4>

                  <div className="hr-leave-history-list">
                    {leaveManagementData.leave_history?.length ? (
                      leaveManagementData.leave_history.map((leave) => (
                        <div className="hr-leave-history-row" key={leave.leave_id}>
                          <div>
                            <strong>{titleCase(leave.leave_type)}</strong>
                            <small>
                              {displayDate(leave.start_date)}
                              {leave.end_date !== leave.start_date
                                ? ` – ${displayDate(leave.end_date)}`
                                : ""}
                            </small>
                          </div>
                          <span>{leave.total_days} day(s)</span>
                          <StatusBadge
                            value={
                              leave.revert_status === "approved"
                                ? "Reverted"
                                : leave.revert_status === "pending"
                                ? "Revert Requested"
                                : titleCase(leave.status)
                            }
                          />
                          <small>{leave.reason || "-"}</small>

                          <span className="hr-revert-slot">
                            {["pending", "approved"].includes(
                              String(leave.status || "").toLowerCase()
                            ) &&
                              leave.revert_status !== "approved" && (
                                <button
                                  type="button"
                                  className="hr-revert-button"
                                  onClick={() => {
                                    setRevertTarget(leave);
                                    setRevertReason("");
                                  }}
                                >
                                  Revert
                                </button>
                              )}
                          </span>
                        </div>
                      ))
                    ) : (
                      <Empty text="No leave history found for this year." />
                    )}
                  </div>
                </div>

                {leaveManagementData.adjustment_history?.length > 0 && (
                  <div className="hr-leave-history-section">
                    <h4>Extra Leave Credits</h4>

                    <div className="hr-leave-history-list">
                      {leaveManagementData.adjustment_history.map(
                        (adjustment) => (
                          <div
                            className="hr-leave-history-row adjustment"
                            key={adjustment.adjustment_id}
                          >
                            <div>
                              <strong>{titleCase(adjustment.leave_type)}</strong>
                              <small>
                                {adjustment.adjusted_at
                                  ? displayDateTime(adjustment.adjusted_at)
                                  : "Adjustment record"}
                              </small>
                            </div>
                            <span>+{adjustment.adjustment_days} day(s)</span>
                            <span>{adjustment.adjusted_by_name || "HR"}</span>
                            <small>{adjustment.reason || "-"}</small>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <Empty text="Select an employee to manage leave." />
            )}
          </div>

          <div className="hr-modal-footer">
            {leaveManagementData && (
              <button
                className="hr-button primary"
                onClick={saveManagedLeave}
                disabled={leaveManagementSaving}
              >
                {leaveManagementSaving
                  ? "Saving..."
                  : leaveManagementAction === "extra"
                  ? "Add Extra Leave"
                  : leaveManagementAction === "reduce"
                  ? "Record Leave"
                  : "Submit Leave Request"}
              </button>
            )}

            <button
              className="hr-button secondary"
              onClick={closeLeaveManagement}
            >
              Close
            </button>
          </div>
        </Modal>
      )}

      {revertTarget && (
        <Modal
          title="Revert Leave"
          subtitle={`${titleCase(revertTarget.leave_type)} · ${displayDate(
            revertTarget.start_date
          )}${
            revertTarget.end_date !== revertTarget.start_date
              ? ` – ${displayDate(revertTarget.end_date)}`
              : ""
          } · ${revertTarget.total_days} day(s)`}
          onClose={closeRevertDialog}
        >
          <div className="hr-revert-dialog">
            <p>
              This cancels the {String(revertTarget.status).toLowerCase()}{" "}
              leave and gives the leave days back to the employee's balance.
            </p>

            <label htmlFor="hr-revert-reason">Reason *</label>

            <textarea
              id="hr-revert-reason"
              rows={4}
              value={revertReason}
              placeholder="Why is this leave being reverted?"
              onChange={(event) => setRevertReason(event.target.value)}
            />
          </div>

          <div className="hr-modal-footer">
            <button
              className="hr-button danger"
              onClick={revertLeave}
              disabled={reverting}
            >
              {reverting ? "Reverting..." : "Revert Leave"}
            </button>

            <button
              className="hr-button secondary"
              onClick={closeRevertDialog}
              disabled={reverting}
            >
              Cancel
            </button>
          </div>
        </Modal>
      )}

      {/* ADD ATTENDANCE */}

      {showAddAttendance && (
        <Modal
          title="Add Attendance"
          subtitle="Add or correct an attendance record"
          onClose={() => setShowAddAttendance(false)}
        >
          <div className="hr-attendance-modes">
            <button className={attendanceMode === "individual" ? "active" : ""}
              onClick={() => setAttendanceMode("individual")}>Individual</button>
            <button className={attendanceMode === "bulk" ? "active" : ""}
              onClick={() => setAttendanceMode("bulk")}>Bulk Mark Present</button>
          </div>
          {attendanceMode === "individual" ? (<>
          <div className="hr-form">
            <label>Employee</label>

            <select
              value={attendanceForm.employee_id}
              onChange={(event) =>
                setAttendanceForm((current) => ({
                  ...current,
                  employee_id: event.target.value,
                }))
              }
            >
              <option value="">Select Employee</option>

              {users.map((user) => (
                <option key={user.user_id} value={user.user_id}>
                  {user.full_name} — {user.employee_code}
                </option>
              ))}
            </select>

            <label>Date</label>

            <input
              type="date"
              value={attendanceForm.attendance_date}
              onChange={(event) =>
                setAttendanceForm((current) => ({
                  ...current,
                  attendance_date: event.target.value,
                }))
              }
            />

            <div className="hr-form-two">
              <div>
                <label>First Punch</label>

                <input
                  type="time"
                  value={attendanceForm.check_in_time}
                  onChange={(event) =>
                    setAttendanceForm((current) => ({
                      ...current,
                      check_in_time: event.target.value,
                    }))
                  }
                />
              </div>

              <div>
                <label>Last Punch</label>

                <input
                  type="time"
                  value={attendanceForm.check_out_time}
                  onChange={(event) =>
                    setAttendanceForm((current) => ({
                      ...current,
                      check_out_time: event.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <label>Status</label>

            <select
              value={attendanceForm.status}
              onChange={(event) =>
                setAttendanceForm((current) => ({
                  ...current,
                  status: event.target.value,
                  custom_status:
                    event.target.value === "custom"
                      ? current.custom_status
                      : "",
                }))
              }
            >
              <option value="present">Present</option>
              <option value="late">Late</option>
              <option value="half_day">Half Day</option>
              <option value="absent">Absent</option>
              <option value="holiday">Holiday</option>
              <option value="custom">Other / Custom Status</option>
            </select>

            {attendanceForm.status === "custom" && (
              <>
                <label>Custom Status</label>

                <input
                  type="text"
                  maxLength={100}
                  placeholder="Example: Work From Home"
                  value={attendanceForm.custom_status}
                  onChange={(event) =>
                    setAttendanceForm((current) => ({
                      ...current,
                      custom_status: event.target.value,
                    }))
                  }
                />
              </>
            )}

            <label>Remark</label>

            <textarea
              rows={4}
              value={attendanceForm.remarks}
              onChange={(event) =>
                setAttendanceForm((current) => ({
                  ...current,
                  remarks: event.target.value,
                }))
              }
            />
          </div>

          <div className="hr-modal-footer">
            <button
              className="hr-button secondary"
              onClick={() => setShowAddAttendance(false)}
            >
              Cancel
            </button>

            <button
              className="hr-button primary"
              onClick={saveAttendance}
              disabled={saving}
            >
              {saving ? "Saving..." : "Save Attendance"}
            </button>
          </div>
          </>) : (
            <BulkMarkPresent
              users={users}
              initialDate={selectedDate}
              notify={notify}
              onSaved={async () => {
                setShowAddAttendance(false);
                await fetchAttendance({ nextPage: page });
                if (activeTab === "employee-summary") await fetchEmployeeSummary();
              }}
            />
          )}
        </Modal>
      )}

      {/* LEAVE DETAILS */}

      {selectedLeave && (
        <Modal
          title="Leave Details"
          subtitle="Leave application information"
          onClose={() => {
            setSelectedLeave(null);
            setReviewRemark("");
          }}
        >
          <div className="hr-details">
            <Detail label="Employee" value={selectedLeave.employee_name} />
            <Detail
              label="Employee Code"
              value={selectedLeave.employee_code}
            />
            <Detail
              label="Department"
              value={selectedLeave.department_name}
            />
            <Detail label="Role" value={selectedLeave.role_name} />
            <Detail label="Leave Type" value={selectedLeave.leave_type} />
            <Detail
              label="From"
              value={displayDate(selectedLeave.start_date)}
            />
            <Detail label="To" value={displayDate(selectedLeave.end_date)} />
            <Detail label="Days" value={selectedLeave.total_days} />
            <Detail label="Reason" value={selectedLeave.reason} />
            <Detail label="Status" value={selectedLeave.display_status} />
            <Detail
              label="Reviewed By"
              value={selectedLeave.reviewed_by_name}
            />
            <Detail
              label="Reviewed At"
              value={displayDateTime(selectedLeave.reviewed_at)}
            />
            <Detail
              label="Review Remark"
              value={selectedLeave.review_remark}
            />
            {selectedLeave.revert_status &&
              selectedLeave.revert_status !==
              "none" && (
                <>
                  <Detail
                    label="Revert Status"
                    value={
                      selectedLeave.display_status
                    }
                  />

                  <Detail
                    label="Revert Requested By"
                    value={
                      selectedLeave.employee_name
                    }
                  />

                  <Detail
                    label="Revert Requested On"
                    value={displayDateTime(
                      selectedLeave
                        .revert_requested_at
                    )}
                  />

                  <Detail
                    label="Revert Reason"
                    value={
                      selectedLeave.revert_reason
                    }
                  />

                  {selectedLeave.revert_status !==
                    "pending" && (
                      <>
                        <Detail
                          label="Revert Reviewed By"
                          value={
                            selectedLeave
                              .revert_reviewed_by_name
                          }
                        />

                        <Detail
                          label="Revert Reviewed On"
                          value={displayDateTime(
                            selectedLeave
                              .revert_reviewed_at
                          )}
                        />

                        <Detail
                          label="Revert Review Remark"
                          value={
                            selectedLeave
                              .revert_review_remark
                          }
                        />
                      </>
                    )}
                </>
              )}
          </div>

          {selectedLeave.revert_status ===
            "pending" && (
              <>
                <div className="hr-review-box">
                  <label>
                    Revert Approval / Rejection Remark
                  </label>

                  <textarea
                    rows={4}
                    placeholder="Required when rejecting. Optional when approving."
                    value={reviewRemark}
                    onChange={(event) =>
                      setReviewRemark(
                        event.target.value
                      )
                    }
                  />
                </div>

                <div className="hr-modal-footer">
                  <button
                    className="hr-button danger"
                    disabled={
                      reviewingLeaveId ===
                      selectedLeave.leave_id
                    }
                    onClick={() =>
                      reviewLeaveRevert(
                        selectedLeave,
                        "rejected"
                      )
                    }
                  >
                    Reject Revert
                  </button>

                  <button
                    className="hr-button approve"
                    disabled={
                      reviewingLeaveId ===
                      selectedLeave.leave_id
                    }
                    onClick={() =>
                      reviewLeaveRevert(
                        selectedLeave,
                        "approved"
                      )
                    }
                  >
                    <CheckCircle2 size={16} />

                    {reviewingLeaveId ===
                      selectedLeave.leave_id
                      ? "Saving..."
                      : "Approve Revert"}
                  </button>
                </div>
              </>
            )}

          {selectedLeave.display_status === "Pending" &&
            selectedLeave.revert_status !== "pending" && (
              <div className="hr-review-box">
                <label>Approval / Rejection Remark</label>

                <textarea
                  rows={4}
                  placeholder="Enter review remark"
                  value={reviewRemark}
                  onChange={(event) => setReviewRemark(event.target.value)}
                />
              </div>
            )}

          <div className="hr-modal-footer">
            {selectedLeave.display_status === "Pending" &&
              selectedLeave.revert_status !== "pending" && (
                <>
                  <button
                    className="hr-button danger"
                    disabled={reviewingLeaveId === selectedLeave.leave_id}
                    onClick={() => reviewLeave(selectedLeave, "rejected")}
                  >
                    Reject Leave
                  </button>

                  <button
                    className="hr-button approve"
                    disabled={reviewingLeaveId === selectedLeave.leave_id}
                    onClick={() => reviewLeave(selectedLeave, "approved")}
                  >
                    <CheckCircle2 size={16} />

                    {reviewingLeaveId === selectedLeave.leave_id
                      ? "Saving..."
                      : "Approve Leave"}
                  </button>
                </>
              )}

            <button
              className="hr-button secondary"
              onClick={() => {
                setSelectedLeave(null);
                setReviewRemark("");
              }}
            >
              Close
            </button>
          </div>
        </Modal>
      )}
      {/* EMPLOYEE SUMMARY DETAILS */}

{selectedEmployeeSummary && (
  <Modal
    title={
      selectedEmployeeSummary.full_name ||
      "Employee Attendance"
    }
    subtitle={
      fromDate === toDate
        ? displayDate(fromDate)
        : `${displayDate(fromDate)} – ${displayDate(toDate)}`
    }
    onClose={() =>
      setSelectedEmployeeSummary(null)
    }
  >
    <div className="hr-employee-summary-details">
      {/* ATTENDANCE SUMMARY */}

      <div className="hr-summary-section">
  <h4>Attendance Summary</h4>

  <div className="hr-summary-cards">
    <SummaryItem
      label="Working Days"
      value={
        selectedEmployeeSummary
          .attendance?.working_days
      }
    />

    <SummaryItem
      label="Extra Working Days"
      value={selectedEmployeeSummary.attendance?.extra_working_days || 0}
    />
    <SummaryItem
      label="Extra Working Hours"
      value={(() => {
        const minutes = Number(selectedEmployeeSummary.attendance?.extra_working_minutes || 0);
        return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
      })()}
    />

    <SummaryItem
      label="Present"
      value={
        selectedEmployeeSummary
          .attendance?.present
      }
    />

    <SummaryItem
      label="Absent"
      value={
        selectedEmployeeSummary
          .attendance?.absent
      }
    />

    <SummaryItem
      label="Late"
      value={
        selectedEmployeeSummary
          .attendance?.late
      }
    />

    <SummaryItem
      label="Half Day"
      value={
        selectedEmployeeSummary
          .attendance?.half_day
      }
    />

    <SummaryItem
      label="Field Visit"
      value={
        selectedEmployeeSummary
          .attendance?.field_visit
      }
    />

    <SummaryItem
      label="Leave"
      value={
        selectedEmployeeSummary
          .attendance?.leave
      }
    />

    <SummaryItem
      label="No Punch"
      value={
        selectedEmployeeSummary
          .attendance?.no_punch
      }
    />

    <SummaryItem
      label="Needs Review"
      value={
        selectedEmployeeSummary
          .attendance?.needs_review
      }
    />

    <SummaryItem
      label="Pending Approval"
      value={
        selectedEmployeeSummary
          .attendance?.pending_approval
      }
    />

    <SummaryItem
      label="Weekly Off"
      value={
        selectedEmployeeSummary
          .attendance?.weekly_off
      }
    />

    <SummaryItem
      label="Holiday"
      value={
        selectedEmployeeSummary
          .attendance?.holiday
      }
    />

    <SummaryItem
      label="Total Days"
      value={
        selectedEmployeeSummary
          .attendance?.total_days
      }
    />

    <SummaryItem
      label="LOP"
      value={
        selectedEmployeeSummary
          .attendance?.lop
      }
    />
  </div>
</div>

      {/* LEAVE TAKEN */}

      <div className="hr-summary-section">
        <h4>Leave Taken</h4>

        <div className="hr-summary-cards">
          <SummaryItem
            label="Sick Leave"
            value={
              selectedEmployeeSummary
                .attendance?.sick_leave
            }
          />

          <SummaryItem
            label="Casual Leave"
            value={
              selectedEmployeeSummary
                .attendance?.casual_leave
            }
          />

          <SummaryItem
            label="Privileged Leave"
            value={
              selectedEmployeeSummary
                .attendance?.privileged_leave
            }
          />

          <SummaryItem
            label="Festival Leave"
            value={
              selectedEmployeeSummary
                .attendance?.festival_leave
            }
          />

          <SummaryItem
            label="Unpaid Leave"
            value={
              selectedEmployeeSummary
                .attendance?.unpaid_leave
            }
          />
        </div>
      </div>

      {/* LEAVE BALANCE */}

      <div className="hr-summary-section">
        <h4>Current Leave Balance</h4>

        <div className="hr-summary-cards">
          <LeaveBalance
            label="Sick Leave"
            balance={
              selectedEmployeeSummary
                .leave_balance?.sick
            }
          />

          <LeaveBalance
            label="Casual Leave"
            balance={
              selectedEmployeeSummary
                .leave_balance?.casual
            }
          />

          <LeaveBalance
            label="Privileged Leave"
            balance={
              selectedEmployeeSummary
                .leave_balance?.mandatory
            }
          />

          <LeaveBalance
            label="Festival Leave"
            balance={
              selectedEmployeeSummary
                .leave_balance?.festival
            }
          />
        </div>
      </div>

      {/* DAY-WISE ATTENDANCE */}

<div className="hr-summary-section">
  <h4>Day-wise Attendance</h4>

  <div className="hr-summary-days">
    {Array.isArray(
      selectedEmployeeSummary.daily_records
    ) &&
    selectedEmployeeSummary.daily_records.length > 0 ? (
      selectedEmployeeSummary.daily_records.map(
        (record, index) => (
          <div
            className="hr-summary-day"
            key={`${record.attendance_date}-${index}`}
          >
            <div>
              <strong>
                {displayDate(
                  record.attendance_date
                )}
              </strong>

              <small>
                {record.day_name ||
                  dayName(
                    record.attendance_date
                  )}
              </small>
            </div>

            <div>
              <StatusBadge
                value={employeeSummaryStatus(
                  record
                )}
              />
            </div>

            <span>
              {attendanceTime(record)}
            </span>

            <span
              className="ellipsis"
              title={[
                recordRemark(record),

                record.pending_request_type,

                record.approved_by_name
                  ? `Approved by ${record.approved_by_name}`
                  : "",

                record.needs_attention
                  ? record.late_mark_reason ||
                    "Needs Attention"
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              {record.pending_request_type && (
                <small
                  style={{
                    display: "block",
                  }}
                >
                  {record.pending_request_type}
                </small>
              )}

              <span>
                {recordRemark(record)}
              </span>

              {isHrAttendanceCorrection(record) && (
                <small style={{ display: "block" }}>
                  Added by: HR
                </small>
              )}

              {record.approved_by_name && (
                <small
                  style={{
                    display: "block",
                  }}
                >
                  Approved by:{" "}
                  {record.approved_by_name}
                </small>
              )}

              {record.needs_attention && (
                <small
                  style={{
                    display: "block",
                  }}
                >
                  Needs Attention
                  {record.late_mark_reason
                    ? ` · ${record.late_mark_reason}`
                    : ""}
                </small>
              )}
            </span>
          </div>
        )
      )
    ) : (
      <Empty text="No day-wise attendance records found." />
    )}
  </div>
</div>
    </div>

    <div className="hr-modal-footer">
  {!summaryOnly && (
  <button
    className="hr-button primary"
    onClick={() =>
      openAddAttendanceForEmployee(
        selectedEmployeeSummary
      )
    }
  >
    <Plus size={16} />
    Add Attendance
  </button>
  )}

  <button
    className="hr-button secondary"
    onClick={() =>
      setSelectedEmployeeSummary(null)
    }
  >
    Close
  </button>
</div>
  </Modal>
)}
    </div>
  );
}

/* =========================================================
   SMALL COMPONENTS
========================================================= */

/* Frontend contract: POST /hr-attendance/bulk/preview returns
   {preview_id, eligible_count, skipped_count, scheduled_count, conflicts:[]};
   POST /hr-attendance/bulk requires that preview_id. The server must
   verify permission and date conflicts again before committing. */
function BulkMarkPresent({ users, initialDate, notify, onSaved }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState([]);
  const [everyoneMode, setEveryoneMode] = useState(false);
  const [start, setStart] = useState(initialDate);
  const [end, setEnd] = useState(initialDate);
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [allowNoPunch, setAllowNoPunch] = useState(false);
  const [preview, setPreview] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const matches = query.trim()
    ? users.filter((u) =>
        u.full_name?.toLowerCase().includes(query.trim().toLowerCase()) &&
        (everyoneMode || !selected.includes(String(u.user_id)))
      ).slice(0, 12)
    : [];
  const chosen = users.filter((u) => selected.includes(String(u.user_id)));
  const allSelected = users.length > 0 && chosen.length === users.length;
  const excluded = everyoneMode ? users.filter(u=>!selected.includes(String(u.user_id))) : [];
  const payload = {
    employee_ids: selected.map(Number),
    start_date: start,
    end_date: end,
    reason: reason.trim(),
    description: description.trim(),
    allow_no_punch: allowNoPunch,
  };

  const showBulkPreview = async () => {
    setShowPreview(true);
    setPreview(null);
    setError("");
    setBusy(true);
    try {
      const { data } = await api.post("/hr-attendance/bulk/preview", payload);
      setPreview(data);
    } catch (err) {
      setError(err?.response?.data?.message || "Preview validation is not available yet. No attendance has been changed.");
    } finally {
      setBusy(false);
    }
  };

  const confirmBulk = async () => {
    if (!preview?.preview_id || !preview?.eligible_count || busy) return;
    setBusy(true);
    try {
      const { data } = await api.post("/hr-attendance/bulk", {
        ...payload,
        preview_id: preview.preview_id,
      });
      notify(data?.message || "Attendance changes saved.");
      await onSaved();
    } catch (err) {
      setError(err?.response?.data?.message || "Unable to save bulk attendance.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hr-bulk">
      {!showPreview ? (<>
        <label>Search and select employees</label>
        <label className="hr-bulk-select-all">
          <input type="checkbox" checked={everyoneMode} disabled={!users.length}
            onChange={(e) => {
              setEveryoneMode(e.target.checked);
              setSelected(e.target.checked ? users.map((u) => String(u.user_id)) : []);
              setQuery("");
            }} />
          Select everyone
        </label>
        <div className="hr-bulk-search">
          <Search size={16} />
          <input value={query} placeholder={everyoneMode ? "Search someone to exclude/restore..." : "Search employee by name..."}
            onChange={(e) => setQuery(e.target.value)} />
        </div>
        {query.trim() && (
          <div className="hr-bulk-results">
            {matches.length ? matches.map((u) => (
              <button key={u.user_id} onClick={() => {
                const id=String(u.user_id);
                setSelected(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);
                if(!everyoneMode)setQuery("");
              }}>
                {u.full_name} <small>{u.employee_code || ""} · {selected.includes(String(u.user_id)) ? "Exclude" : "Select"}</small>
              </button>
            )) : <span>No matching employees</span>}
          </div>
        )}
        {everyoneMode && <div className="hr-bulk-excluded">
          <small>{excluded.length} excluded</small>
          {excluded.map(u=><button type="button" key={u.user_id} onClick={()=>setSelected(prev=>[...prev,String(u.user_id)])}>{u.full_name} · Restore</button>)}
        </div>}
        {!!chosen.length && !everyoneMode && !allSelected && (
          <div className="hr-bulk-chips">
            {chosen.map((u) => (
              <button key={u.user_id} onClick={() =>
                setSelected((prev) => prev.filter((id) => id !== String(u.user_id)))}>
                {u.full_name} <X size={13} />
              </button>
            ))}
          </div>
        )}
        <small>{selected.length} employee(s) selected</small>
        <div className="hr-form-two">
          <div><label>Start date</label><input type="date" value={start}
            onChange={(e) => {
              setStart(e.target.value);
              if (end < e.target.value) setEnd(e.target.value);
            }} /></div>
          <div><label>End date</label><input type="date" min={start}
            value={end} onChange={(e) => setEnd(e.target.value)} /></div>
        </div>
        <label>Reason *</label>
        <input value={reason} maxLength={200} placeholder="Enter reason"
          onChange={(e) => setReason(e.target.value)} />
        <label>Description (optional)</label>
        <textarea rows={3} value={description} maxLength={2000}
          placeholder="Additional details" onChange={(e) => setDescription(e.target.value)} />
        <label className="hr-bulk-select-all"><input type="checkbox" checked={allowNoPunch} onChange={e=>setAllowNoPunch(e.target.checked)} /> Allow Present without biometric punches (HR manual approval)</label>
        <p className="hr-bulk-note">Missing punch-out can be corrected to Full Day. With no punches, manual approval must be enabled. Sundays, holidays, leave and field visits stay protected; original biometric times stay unchanged.</p>
        <button className="hr-button primary hr-bulk-submit"
          disabled={!selected.length || !start || !end || end < start || !reason.trim() || busy}
          onClick={showBulkPreview}>Preview &amp; Mark Present</button>
      </>) : (<>
        <h4>Confirmation Preview</h4>
        <p><strong>{selected.length}</strong> employee(s) · {displayDate(start)} – {displayDate(end)}</p>
        {everyoneMode ? <p>{selected.length} of {users.length} employees selected · {excluded.length} excluded</p> : (
          <div className="hr-bulk-chips">{chosen.map((u) =>
            <span key={u.user_id}>{u.full_name}</span>)}</div>
        )}
        {everyoneMode && <div className="hr-preview-exclusions">
          <label>Exclude anyone before confirming</label>
          <input value={query} placeholder="Search employee to exclude or restore" onChange={e=>setQuery(e.target.value)}/>
          {query.trim() && <div className="hr-preview-exclusion-results">
            {users.filter(u=>u.full_name?.toLowerCase().includes(query.trim().toLowerCase())).slice(0,12).map(u=><label key={u.user_id}>
              <input type="checkbox" checked={selected.includes(String(u.user_id))} onChange={e=>{
                const id=String(u.user_id);
                setSelected(prev=>e.target.checked?[...new Set([...prev,id])]:prev.filter(x=>x!==id));
                setPreview(null);
              }}/>{u.full_name}</label>)}
          </div>}
          {!!excluded.length && <small>Excluded: {excluded.map(u=>u.full_name).join(', ')}</small>}
          {!preview && !busy && <button type="button" className="hr-button secondary" disabled={!selected.length} onClick={showBulkPreview}>Refresh Preview</button>}
        </div>}
        <p><strong>Reason:</strong> {reason}</p>
        {allowNoPunch && <p><strong>Manual HR approval:</strong> Include employees without biometric punches</p>}
        {description && <p><strong>Description:</strong> {description}</p>}
        {busy && <p>Checking eligible attendance records...</p>}
        {preview && (<>
          <p>Eligible: <strong>{preview.eligible_count ?? 0}</strong> ·
            Skipped: <strong>{preview.skipped_count ?? 0}</strong> ·
            Scheduled: <strong>{preview.scheduled_count ?? 0}</strong></p>
          {!!preview.conflicts?.length && (
            <div className="hr-bulk-conflicts">
              {preview.conflicts.map((c, i) =>
                <p key={i}>{c.employee_name} · {displayDate(c.date)} · {c.reason}</p>)}
            </div>
          )}
        </>)}
        {error && <p className="hr-bulk-error">{error}</p>}
        <div className="hr-bulk-actions">
          <button className="hr-button secondary" disabled={busy}
            onClick={() => { setShowPreview(false); setPreview(null); setError(""); }}>Back to Edit</button>
          <button className="hr-button primary" disabled={busy || !preview?.preview_id || !preview?.eligible_count}
            onClick={confirmBulk}>{busy ? "Processing..." : "Confirm & Mark Present"}</button>
        </div>
      </>)}
    </div>
  );
}

function AttendanceActivityLog({ onBack }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("all");
  const [expanded, setExpanded] = useState(null);
  const [detail, setDetail] = useState(null);
  const [offset, setOffset] = useState(0);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [pendingEntry, setPendingEntry] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    const { data } = await api.get("/hr-attendance/activity-log");
    setItems(Array.isArray(data?.activities) ? data.activities : []);
  };
  useEffect(() => {
    reload().catch(e => setError(e?.response?.data?.message || "Unable to load activity log"))
      .finally(() => setLoading(false));
  }, []);

  const openDetail = async (item, nextOffset = 0) => {
    setConfirmUndo(false);
    setPendingEntry(null);
    setError("");
    setExpanded(item.id);
    if (!nextOffset) setDetail(null);
    setBusy(true);
    try {
      const { data } = await api.get(`/hr-attendance/activity-log/${item.id}`, { params: { offset: nextOffset } });
      setDetail(old => nextOffset && old ? { ...data, items: [...old.items, ...data.items] } : data);
      setOffset(nextOffset);
    } catch (e) { setError(e?.response?.data?.message || "Unable to load activity details"); }
    finally { setBusy(false); }
  };
  const undo = async (item) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post(`/hr-attendance/activity-log/${item.id}/undo`);
      setMessage(data?.message || "Attendance change reversed.");
      setConfirmUndo(false);
      await reload();
      await openDetail(item);
    } catch (e) { setError(e?.response?.data?.message || "Undo could not be completed safely"); }
    finally { setBusy(false); }
  };
  const revertEntry=async(item,change)=>{
    if(!change.entry_id || busy)return;
    setBusy(true);setError('');
    try{
      const {data}=await api.post(`/hr-attendance/activity-log/${item.id}/undo-item`,{entry_id:change.entry_id});
      setMessage(data?.message||'Reverted');setPendingEntry(null);
      await reload();await openDetail(item);
    }catch(e){setError(e?.response?.data?.message||'Cannot safely revert this record');}
    finally{setBusy(false);}
  };
  const labels = {
    bulk_mark_present: "Bulk Mark Present", add_attendance: "Add Attendance",
    edit_attendance: "Edit Attendance", import: "Import", export: "Export",
    undo_bulk: "Undo Bulk Attendance", undo_attendance: "Undo Attendance",
  };
  const visible = filter === "all" ? items : items.filter(item => item.action === filter);
  return (
    <section className="hr-card hr-activity">
      <div className="hr-activity-heading">
        <div><h2>Attendance Activity Log</h2><p>Summary of attendance changes, imports and exports</p></div>
        <button className="hr-button secondary" onClick={onBack}>Back to Attendance</button>
      </div>
      <div className="hr-activity-filter">
        <select value={filter} onChange={e => { setFilter(e.target.value); setExpanded(null); setDetail(null); }}>
          <option value="all">All Activities</option>
          {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {message && <p className="hr-activity-message">{message}</p>}
      {error && <p className="hr-bulk-error">{error}</p>}
      {loading ? <p>Loading history...</p> : !visible.length ? <p className="hr-activity-empty">No activities found.</p> :
        visible.map(item => (
          <div className="hr-activity-item" key={item.id}>
            <div className="hr-activity-row">
              <strong>{labels[item.action] || item.action}</strong>
              <span className="hr-activity-summary">{item.summary}</span>
              <span>{displayDateTime(item.created_at)}</span>
              <button onClick={() => expanded === item.id ? (setExpanded(null),setDetail(null),setConfirmUndo(false)) : openDetail(item)}>
                {expanded === item.id ? "Hide" : "View"}
              </button>
            </div>
            {expanded === item.id && <div className="hr-activity-details">
              <p><strong>By:</strong> {item.actor_name || "-"} · <strong>Status:</strong> {item.status}</p>
              {(item.start_date || item.end_date) && <p><strong>Dates:</strong> {displayDate(item.start_date)} – {displayDate(item.end_date || item.start_date)}</p>}
              {item.reason && <p><strong>Reason:</strong> {item.reason}</p>}
              {item.description && <p><strong>Description:</strong> {item.description}</p>}
              {item.file_name && <p><strong>File:</strong> {item.file_name}</p>}
              {detail?.items?.length > 0 && <div className="hr-activity-changes">
                <div className="hr-activity-change hr-activity-change-head"><span>Employee</span><span>Date</span><span>Change</span><span>Result</span><span>Action</span></div>
                {detail.items.map((change, index) => <div className="hr-activity-change" key={`${change.employee_name}-${change.date}-${index}`}>
                  <span>{change.employee_name}</span><span>{displayDate(change.date)}</span>
                  <span>{change.before_status} → {change.after_status}</span><span>{change.outcome || change.status}</span>
                  <span className="hr-activity-item-action">
                    {item.action==='bulk_mark_present' && change.can_undo && (
                      pendingEntry===change.entry_id ? <span>
                        <button className="hr-button danger" disabled={busy} onClick={()=>revertEntry(item,change)}>Confirm</button>
                        <button className="hr-button secondary" disabled={busy} onClick={()=>setPendingEntry(null)}>Cancel</button>
                      </span> : <button className="hr-button secondary" disabled={busy} onClick={()=>{setConfirmUndo(false);setPendingEntry(change.entry_id);}}>Revert</button>
                    )}
                    {change.status==='undone' && <small>Reverted</small>}
                  </span>
                </div>)}
              </div>}
              {detail?.has_more && <button className="hr-button secondary" disabled={busy} onClick={() => openDetail(item,offset + 200)}>Show more</button>}
              {item.can_undo && !confirmUndo && !pendingEntry && <button className="hr-button danger" disabled={busy} onClick={() => setConfirmUndo(true)}>Undo Changes</button>}
              {confirmUndo && <div className="hr-activity-undo-confirm">
                <span>Reverse this action? Records changed afterwards will be protected.</span>
                <button className="hr-button danger" disabled={busy} onClick={() => undo(item)}>{busy ? "Reversing..." : "Confirm Undo"}</button>
                <button className="hr-button secondary" disabled={busy} onClick={() => setConfirmUndo(false)}>Cancel</button>
              </div>}
              {!["bulk_mark_present","add_attendance","edit_attendance"].includes(item.action) &&
                <p className="hr-activity-hint">This is a reference record; there is no attendance change to undo here.</p>}
            </div>}
          </div>))}
    </section>
  );
}

const REPORT_LEAVE_TYPES = [
  ["sick", "Sick"],
  ["casual", "Casual"],
  ["mandatory", "Privileged"],
  ["festival", "Holiday Leave"],
];

function formatReportAdjustments(adjustments) {
  return [...REPORT_LEAVE_TYPES, ["other", "Other leave"]].flatMap(([type, label]) => {
    const { added = 0, reduced = 0 } = adjustments?.[type] || {};
    return [
      added > 0 && `+${added} ${label} added`,
      reduced > 0 && `−${reduced} ${label} reduced`,
    ].filter(Boolean);
  }).join(" · ");
}

function HrLeaveReport({ revision, paused }) {
  const currentMonth = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
  const [month, setMonth] = useState(currentMonth);
  const [months, setMonths] = useState("1");
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (paused) return;

    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.get("/hr-attendance/leave-report", {
      params: { month, months },
      signal: controller.signal,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setReport(data);
    }).catch((requestError) => {
      if (!controller.signal.aborted) {
        setReport(null);
        setError(requestError.response?.data?.message || "Failed to load the leave report.");
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });

    return () => controller.abort();
  }, [month, months, revision, paused]);

  const employees = report?.employees || [];
  const departments = [...new Set(employees.map((row) => row.department_name).filter(Boolean))].sort();
  const search = name.trim().toLowerCase();
  const filteredRows = employees.filter((row) =>
    (!department || row.department_name === department) &&
    [row.full_name, row.employee_code].some((value) => String(value || "").toLowerCase().includes(search))
  );
  const adjustedRows = filteredRows.filter((row) =>
    Object.values(row.adjustments || {}).some(({ added, reduced }) => added > 0 || reduced > 0)
  );
  const adjustedIds = new Set(adjustedRows.map((row) => row.user_id));
  const rows = [...adjustedRows, ...filteredRows.filter((row) => !adjustedIds.has(row.user_id))];
  const receivedExtra = adjustedRows.filter((row) =>
    Object.values(row.adjustments).some(({ added }) => added > 0)
  ).length;
  const hadReduction = adjustedRows.filter((row) =>
    Object.values(row.adjustments).some(({ reduced }) => reduced > 0)
  ).length;
  const totalTaken = rows.reduce((sum, row) => sum + row.total_taken, 0);

  return (
    <section className="hr-card hr-leave-report" aria-label="Leave and Holiday Report" aria-busy={loading}>
      <div className="hr-card-header">
        <div>
          <h2>Leave and Holiday Report</h2>
          <p>Leave days taken in the selected period and current balances for active employees.</p>
        </div>
      </div>

      <div className="hr-report-filters">
        <label>
          Period
          <select value={months} onChange={(event) => setMonths(event.target.value)}>
            <option value="1">Month-wise</option>
            <option value="6">6 months</option>
            <option value="12">1 year</option>
          </select>
        </label>
        <label>
          {months === "1" ? "Month" : "Ending month"}
          <input type="month" min="2000-01" max={currentMonth} value={month}
            onChange={(event) => event.target.value && setMonth(event.target.value)} />
        </label>
        <label>
          Employee
          <input type="search" placeholder="Search by name or code" value={name}
            onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          Department
          <select value={department} onChange={(event) => setDepartment(event.target.value)}>
            <option value="">All departments</option>
            {departments.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
      </div>

      {error && <div className="hr-error" role="alert">{error}</div>}
      {loading && <div role="status"><Empty text="Loading leave report…" /></div>}

      {!loading && report && (
        <>
          <div className="hr-report-summary">
            <p>Leave taken from {displayDate(report.from_date)} to {displayDate(report.through_date)}</p>
            <p>Available as of {displayDate(report.balance_date)}</p>
            <p><strong>{rows.length}</strong> employees · <strong>{rows.filter((row) => row.total_taken > 0).length}</strong> took leave · <strong>{totalTaken}</strong> leave days taken</p>
            <p>
              {report.adjustment_credits_dated !== false && <><strong>{receivedExtra}</strong> received extra leave · </>}
              <strong>{hadReduction}</strong> had leave reduced
            </p>
            <p>Fixed company holidays in this period · <strong>{report.company_holidays.elapsed}</strong> elapsed · <strong>{report.company_holidays.remaining}</strong> remaining</p>
          </div>

          <div className="hr-report-table-wrap" tabIndex={0} role="region" aria-label="Employee leave totals and balances">
            <table className="hr-report-table">
              <thead>
                <tr>
                  <th scope="col" rowSpan={2}>Employee</th>
                  <th scope="col" rowSpan={2}>Department</th>
                  {REPORT_LEAVE_TYPES.map(([type, label]) => (
                    <th scope="colgroup" colSpan={2} key={type}>{label}</th>
                  ))}
                  <th scope="col" rowSpan={2}>Unpaid leave<br />taken</th>
                  <th scope="col" rowSpan={2}>Other leave<br />taken</th>
                  <th scope="col" rowSpan={2}>Total leave<br />taken</th>
                </tr>
                <tr>
                  {REPORT_LEAVE_TYPES.flatMap(([type]) => [
                    <th scope="col" key={`${type}-available`}>Available</th>,
                    <th scope="col" key={`${type}-used`}>Taken</th>,
                  ])}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.user_id}>
                    <th scope="row">
                      {row.full_name}
                      {row.employee_code && <small>{row.employee_code}</small>}
                      {adjustedIds.has(row.user_id) && <small>{formatReportAdjustments(row.adjustments)}</small>}
                    </th>
                    <td>{row.department_name || "—"}</td>
                    {REPORT_LEAVE_TYPES.flatMap(([type]) => [
                      <td key={`${type}-available`} className="hr-report-available">
                        {row.available?.[type] ?? <span title="Balance unavailable">—</span>}
                      </td>,
                      <td key={`${type}-used`}>{row.used[type] || 0}</td>,
                    ])}
                    <td>{row.used.unpaid || 0}</td>
                    <td>{row.used.other || 0}</td>
                    <td><strong>{row.total_taken}</strong></td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr><td colSpan={REPORT_LEAVE_TYPES.length * 2 + 5}><Empty text="No employees match these filters." /></td></tr>
                )}
              </tbody>
            </table>
          </div>
          {report.adjustment_credits_dated === false && (
            <p className="hr-report-note">Extra leave credits have no recorded dates for period reporting.</p>
          )}
          {rows.some((row) => !row.available) && (
            <p className="hr-report-note" role="status">Some balances could not be loaded. Refresh to try again.</p>
          )}
        </>
      )}
    </section>
  );
}

function Tab({
  active,
  icon,
  label,
  onClick,
}) {
  return (
    <button
      className={`hr-tab ${
        active ? "active" : ""
      }`}
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  );
}

function Metric({
  label,
  value,
}) {
  return (
    <div className="hr-metric">
      <strong>
        {value ?? 0}
      </strong>

      <span>
        {label}
      </span>
    </div>
  );
}

function SummaryItem({
  label,
  value,
}) {
  return (
    <div className="hr-summary-item">
      <span>
        {label}
      </span>

      <strong>
        {value ?? 0}
      </strong>
    </div>
  );
}

function LeaveBalance({
  label,
  balance,
}) {
  return (
    <div className="hr-summary-item">
      <span>
        {label}
      </span>

      <strong>
        {balance?.available ?? 0}
      </strong>

      <small>
        Used: {balance?.used ?? 0}
      </small>
    </div>
  );
}

function Employee({
  name,
  code,
}) {
  return (
    <div className="hr-employee">
      <strong>
        {name || "-"}
      </strong>

      <small>
        {code || "-"}
      </small>
    </div>
  );
}

function Empty({
  text,
}) {
  return (
    <div className="hr-empty">
      {text}
    </div>
  );
}

function CardHeader({
  title,
  subtitle,
  right,
}) {
  return (
    <div className="hr-card-header">
      <div>
        <h2>
          {title}
        </h2>

        <p>
          {subtitle}
        </p>
      </div>

      {right && (
        <strong>
          {right}
        </strong>
      )}
    </div>
  );
}

function Detail({
  label,
  value,
}) {
  return (
    <div className="hr-detail">
      <span>
        {label}
      </span>

      <strong>
        {value || "-"}
      </strong>
    </div>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
}) {
  return (
    <div className="hr-overlay">
      <div className="hr-modal">
        <div className="hr-modal-header">
          <div>
            <h3>
              {title}
            </h3>

            <p>
              {subtitle}
            </p>
          </div>

          <button
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}

function Pagination({
  page,
  totalPages,
  totalRecords,
  onChange,
}) {
  return (
    <div className="hr-pagination">
      <span>
        {totalRecords} records
      </span>

      <div>
        <button
          disabled={page <= 1}
          onClick={() =>
            onChange(page - 1)
          }
        >
          <ChevronLeft
            size={16}
          />
        </button>

        <strong>
          {page} / {totalPages}
        </strong>

        <button
          disabled={
            page >= totalPages
          }
          onClick={() =>
            onChange(page + 1)
          }
        >
          <ChevronRight
            size={16}
          />
        </button>
      </div>
    </div>
  );
}
