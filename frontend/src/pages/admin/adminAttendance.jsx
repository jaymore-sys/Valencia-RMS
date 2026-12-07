import "./adminRemainingPolish.css";
// VALENCIA_APPROVALS_V3_FIX: preserve Admin Approvals, add adjacent Employee Approvals.
// VALENCIA_PREMAL_EMPLOYEE_APPROVALS_V2
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bold, Highlighter, List } from "lucide-react";
import api from "../../api/axios";
import FieldVisitDocuments from "../../components/FieldVisitDocuments";
import { ReadMoreButton, firstWords, useIsPhone } from "../../components/ReadMoreText";
const getInitials = (name) => {
  const cleanName = String(name || "User").trim();
  const initials = cleanName
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return initials || "U";
};
const getVisitDurationLabel = (visit) => {
  const durationType = String(
    visit?.duration_type || ""
  ).toLowerCase();
  const halfDaySession = String(
    visit?.half_day_session || ""
  ).toLowerCase();
  if (durationType === "half_day") {
    if (halfDaySession === "first_half") {
      return "Half Day - First Half";
    }
    if (halfDaySession === "second_half") {
      return "Half Day - Second Half";
    }
    return "Half Day";
  }
  if (durationType === "full_day") {
    return "Full Day";
  }
  // Keeps old Field Visit records readable.
  if (visit?.start_time || visit?.end_time) {
    return `${visit.start_time || "-"} - ${visit.end_time || "-"
      }`;
  }
  return "-";
};
const createEmptyVisitStop = () => ({
  location: "",visit_time: "",description: "",conclusion: "",remark: "",pendingFiles: [],
});
const getVisitStops = (visit = {}) => {
  const savedStops = Array.isArray(visit.visit_stops)
    ? visit.visit_stops
        .filter((stop) =>
          String(stop?.location || "").trim() ||
          String(stop?.description || "").trim()
        )
        .sort(
          (a, b) =>
            Number(a?.sequence_no || 0) -
            Number(b?.sequence_no || 0)
        )
    : [];
  if (savedStops.length) {
    return savedStops;
  }
  if (visit.location || visit.comment) {
    return [
      {
        stop_id: null,
        sequence_no: 1,
        location: visit.location || "",
        visit_time: null,
        description: visit.comment || "",
        conclusion: visit.conclusion || "",remark: visit.remark || "",
        is_legacy: true,
      },
    ];
  }
  return [];
};
const escapeVisitHtml = (value) =>
  String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const visitInlineMarkupToHtml = (value) =>
  escapeVisitHtml(value)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(
      /==(.+?)==/g,
      '<span style="background-color:#fef3c7;color:#92400e;padding:0 2px;border-radius:3px;">$1</span>'
    );

const visitMarkupToEditorHtml = (value) => {
  const lines = String(value || "").split(/\r?\n/);
  const html = [];
  let bulletItems = [];

  const flushBullets = () => {
    if (!bulletItems.length) return;
    html.push(
      `<ul>${bulletItems
        .map((item) => `<li>${visitInlineMarkupToHtml(item)}</li>`)
        .join("")}</ul>`
    );
    bulletItems = [];
  };

  lines.forEach((line) => {
    if (/^\s*-\s+/.test(line)) {
      bulletItems.push(line.replace(/^\s*-\s+/, ""));
      return;
    }

    flushBullets();
    html.push(
      `<div>${line ? visitInlineMarkupToHtml(line) : "<br>"}</div>`
    );
  });

  flushBullets();
  return html.join("");
};

const editorNodeToVisitMarkup = (node) => {
  if (!node) return "";

  if (node.nodeType === Node.TEXT_NODE) {
    return node.nodeValue || "";
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return "";
  }

  const tag = node.tagName?.toLowerCase();
  const children = Array.from(node.childNodes)
    .map(editorNodeToVisitMarkup)
    .join("");

  if (tag === "br") return "\n";
  if (tag === "strong" || tag === "b") {
    return children ? `**${children}**` : "";
  }
  if (tag === "mark") {
    return children ? `==${children}==` : "";
  }
  if (tag === "span") {
    const background = String(
      node.style?.backgroundColor || ""
    )
      .trim()
      .toLowerCase();

    const isHighlight =
      background &&
      ![
        "transparent",
        "white",
        "#fff",
        "#ffffff",
        "rgb(255, 255, 255)",
        "rgba(0, 0, 0, 0)",
      ].includes(background);

    if (isHighlight) {
      return children ? `==${children}==` : "";
    }
  }
  if (tag === "li") return children;
  if (tag === "ul") {
    const items = Array.from(node.children)
      .filter((child) => child.tagName?.toLowerCase() === "li")
      .map((item) => `- ${editorNodeToVisitMarkup(item).trim()}`)
      .join("\n");
    return items ? `${items}\n` : "";
  }
  if (tag === "div" || tag === "p") {
    return `${children}\n`;
  }

  return children;
};

const editorToVisitMarkup = (element) =>
  Array.from(element?.childNodes || [])
    .map(editorNodeToVisitMarkup)
    .join("")
    .replace(/\u00a0/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n+$/, "");


const renderVisitInline = (value, keyPrefix = "visit") => {
  const parts = String(value || "").split(/(\*\*.*?\*\*|==.*?==)/g);

  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;

    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }

    if (part.startsWith("==") && part.endsWith("==") && part.length >= 4) {
      return (
        <mark
          key={key}
          style={{
            background: "#fef3c7",
            color: "#92400e",
            padding: "0 2px",
            borderRadius: "3px",
          }}
        >
          {part.slice(2, -2)}
        </mark>
      );
    }

    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
};

const FormattedVisitText = ({ value }) => {
  const [open, setOpen] = useState(false);
  const phone = useIsPhone();
  const fullText = String(value || "").trim();

  if (!fullText) {
    return <span>-</span>;
  }

  // phones: long text collapses after 20 words (see ReadMoreText)
  const short = phone ? firstWords(fullText, 20) : null;
  const text = short && !open ? short : fullText;

  const lines = text.split(/\r?\n/);
  const content = [];
  let bullets = [];

  const flushBullets = () => {
    if (!bullets.length) return;

    content.push(
      <ul
        key={`bullets-${content.length}`}
        style={{ margin: "4px 0 4px 18px", padding: 0 }}
      >
        {bullets.map((item, index) => (
          <li key={index} style={{ marginBottom: "2px" }}>
            {renderVisitInline(item, `bullet-${content.length}-${index}`)}
          </li>
        ))}
      </ul>
    );

    bullets = [];
  };

  lines.forEach((line, index) => {
    if (/^\s*-\s+/.test(line)) {
      bullets.push(line.replace(/^\s*-\s+/, ""));
      return;
    }

    flushBullets();

    content.push(
      <div key={`line-${index}`} style={{ minHeight: line ? "auto" : "1em" }}>
        {line ? renderVisitInline(line, `line-${index}`) : <br />}
      </div>
    );
  });

  flushBullets();

  return (
    <div style={{ whiteSpace: "normal", overflowWrap: "anywhere", lineHeight: 1.5 }}>
      {content}
      {short && (
        <ReadMoreButton open={open} onToggle={() => setOpen((previous) => !previous)} />
      )}
    </div>
  );
};

const RichVisitEditor = ({ value, onChange, placeholder, style }) => {
  const editorRef = useRef(null);
  const [isEmpty, setIsEmpty] = useState(!String(value || "").trim());
  const [selectionState, setSelectionState] = useState({
    hasSelection: false,
    bold: false,
    highlight: false,
    bullet: false,
  });

  const getSelectionInfo = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();

    if (!editor || !selection?.rangeCount) {
      return { editor, selection, inside: false, hasSelection: false };
    }

    const anchor = selection.anchorNode;
    const focus = selection.focusNode;
    const inside = Boolean(
      anchor && focus && editor.contains(anchor) && editor.contains(focus)
    );
    const hasSelection = inside && !selection.isCollapsed && Boolean(selection.toString().trim());

    return { editor, selection, inside, hasSelection };
  };

  const nodeHasHighlight = (node, editor) => {
    let element = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;

    while (element && element !== editor) {
      const tag = element.tagName?.toLowerCase();
      const background = String(element.style?.backgroundColor || "")
        .trim()
        .toLowerCase();

      if (tag === "mark") return true;

      if (
        background &&
        ![
          "transparent",
          "white",
          "#fff",
          "#ffffff",
          "rgb(255, 255, 255)",
          "rgba(0, 0, 0, 0)",
        ].includes(background)
      ) {
        return true;
      }

      element = element.parentElement;
    }

    return false;
  };

  const selectedTextHasHighlight = () => {
    const { editor, selection, hasSelection } = getSelectionInfo();
    if (!editor || !selection || !hasSelection) return false;

    const range = selection.getRangeAt(0);
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();

    while (node) {
      try {
        if (
          node.textContent?.trim() &&
          range.intersectsNode(node) &&
          nodeHasHighlight(node, editor)
        ) {
          return true;
        }
      } catch {
        // Ignore nodes the browser cannot test against this range.
      }

      node = walker.nextNode();
    }

    return false;
  };

  const updateSelectionState = () => {
    const { hasSelection } = getSelectionInfo();

    if (!hasSelection) {
      setSelectionState({
        hasSelection: false,
        bold: false,
        highlight: false,
        bullet: false,
      });
      return;
    }

    let bold = false;
    let bullet = false;

    try {
      bold = document.queryCommandState("bold");
      bullet = document.queryCommandState("insertUnorderedList");
    } catch {
      bold = false;
      bullet = false;
    }

    setSelectionState({
      hasSelection: true,
      bold: Boolean(bold),
      highlight: selectedTextHasHighlight(),
      bullet: Boolean(bullet),
    });
  };

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || document.activeElement === editor) return;

    const html = visitMarkupToEditorHtml(value);
    if (editor.innerHTML !== html) editor.innerHTML = html;
    setIsEmpty(!String(value || "").trim());
  }, [value]);

  useEffect(() => {
    const handleSelectionChange = () => updateSelectionState();
    document.addEventListener("selectionchange", handleSelectionChange);
    return () => document.removeEventListener("selectionchange", handleSelectionChange);
  }, []);

  const syncValue = () => {
    const nextValue = editorToVisitMarkup(editorRef.current);
    setIsEmpty(!nextValue.trim());
    onChange(nextValue);
  };

  const applyFormat = (command) => {
    const { editor, hasSelection } = getSelectionInfo();
    if (!editor || !hasSelection) return;

    editor.focus();

    if (command === "bold") {
      document.execCommand("bold", false);
    } else if (command === "highlight") {
      const removeHighlight = selectedTextHasHighlight();
      const color = removeHighlight ? "#ffffff" : "#fef3c7";
      const applied = document.execCommand("hiliteColor", false, color);
      if (!applied) document.execCommand("backColor", false, color);
    } else if (command === "bullet") {
      document.execCommand("insertUnorderedList", false);
    }

    syncValue();
    updateSelectionState();
  };

  const baseButton = {
    width: "34px",
    height: "34px",
    border: "1px solid #d6dde8",
    background: "#ffffff",
    borderRadius: "8px",
    display: "grid",
    placeItems: "center",
    padding: 0,
    color: "#111827",
  };

  const buttonStyle = (active) => ({
    ...baseButton,
    cursor: selectionState.hasSelection ? "pointer" : "default",
    opacity: selectionState.hasSelection ? 1 : 0.55,
    ...(active
      ? {
          background: "#fff0eb",
          border: "1px solid #ff5733",
          color: "#ff5733",
          boxShadow: "0 0 0 2px rgba(255,87,51,0.08)",
        }
      : {}),
  });

  const toolbarButton = (command, title, active, icon) => (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={!selectionState.hasSelection}
      style={buttonStyle(active)}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => applyFormat(command)}
    >
      {icon}
    </button>
  );

  return (
    <div>
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "7px" }}>
        {toolbarButton(
          "bold",
          "Bold selected text",
          selectionState.bold,
          <Bold size={16} strokeWidth={2.6} />
        )}
        {toolbarButton(
          "highlight",
          selectionState.highlight ? "Remove highlight" : "Highlight selected text",
          selectionState.highlight,
          <Highlighter size={16} strokeWidth={2.4} />
        )}
        {toolbarButton(
          "bullet",
          "Toggle bullet list",
          selectionState.bullet,
          <List size={17} strokeWidth={2.4} />
        )}
      </div>

      <div style={{ position: "relative" }}>
        {isEmpty && (
          <div
            style={{
              position: "absolute",
              top: "13px",
              left: "13px",
              right: "13px",
              color: "#64748b",
              pointerEvents: "none",
              fontSize: "14px",
              fontWeight: 400,
              lineHeight: 1.45,
            }}
          >
            {placeholder}
          </div>
        )}

        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          style={{
            ...style,
            height: "auto",
            overflowY: "auto",
            whiteSpace: "pre-wrap",
            lineHeight: 1.5,
          }}
          onInput={() => {
            syncValue();
            updateSelectionState();
          }}
          onMouseUp={updateSelectionState}
          onKeyUp={updateSelectionState}
          onFocus={updateSelectionState}
          onBlur={() => {
            syncValue();
            setTimeout(updateSelectionState, 0);
          }}
          onPaste={(event) => {
            event.preventDefault();
            const text = event.clipboardData?.getData("text/plain") || "";
            document.execCommand("insertText", false, text);
            syncValue();
            updateSelectionState();
          }}
        />
      </div>
    </div>
  );
};
const formatVisitDate = (value) => {
  if (!value) return "-";
  const text = String(value).trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return text || "-";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const getStatusBadgeStyle = (status) => {
  const value = String(status || "").toLowerCase();
  if (value === "present") return { ...styles.statusBadge, ...styles.presentBadge };
  if (value === "absent") return { ...styles.statusBadge, ...styles.absentBadge };
  if (value === "late") return { ...styles.statusBadge, ...styles.lateBadge };
  if (value === "leave" || value.endsWith(" leave")) return { ...styles.statusBadge, ...styles.leaveBadge };
  return styles.statusBadge;
};
const SummaryBox = ({ label, value, compact = false }) => {
  return (
    <div style={compact ? styles.compactSummaryBox : styles.summaryBox}>
      <span style={compact ? styles.compactSummaryLabel : styles.summaryLabel}>
        {label}
      </span>
      <strong style={compact ? styles.compactSummaryValue : styles.summaryValue}>
        {value ?? 0}
      </strong>
    </div>
  );
};
// Attendance records already contain eligible working dates calculated by the backend.
// Filter those dates instead of rebuilding working days on the client.
const monthOfAttendanceDate = (value) => {
  const date = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(0, 7) : "";
};

const monthlyAttendance = (person, selectedMonth) => {
  if (!person) return null;
  const records = (Array.isArray(person.records) ? person.records : []).filter(
    (record) => (selectedMonth === "all" || monthOfAttendanceDate(record.attendance_date) === selectedMonth)
  );
  const totals = { present: 0, absent: 0, late: 0, leave: 0, half_day: 0, holiday: 0 };
  records.forEach((record) => {
    const status = String(record.status || "").trim().toLowerCase().replace(/\s+/g, "_");
    if (status === "late") { totals.present += 1; totals.late += 1; }
    else if (status === "present") totals.present += 1;
    else if (status === "absent") totals.absent += 1;
    else if (status === "leave" || status.endsWith("_leave")) totals.leave += 1;
    else if (status === "half_day") totals.half_day += 1;
    else if (status === "holiday") totals.holiday += 1;
  });
  return {
    ...person,
    ...totals,
    total: records.length,
    records,
    latest_attendance_date: records.find((r) => !r.is_missing_date)?.attendance_date || "-",
  };
};

const AdminAttendance = ({
  mode = "attendance",
}) => {
  const fieldVisitsOnly =
    mode === "fieldVisits";
    const storedUser = JSON.parse(
  sessionStorage.getItem("user") ||
  localStorage.getItem("user") ||
  "{}"
);
const loggedInEmail = String(
  storedUser?.email || ""
)
  .trim()
  .toLowerCase();
const isPremal =
  loggedInEmail ===
  "premal.mehta@valencianutrition.com";
  const [activeTab, setActiveTab] =
  useState(
    fieldVisitsOnly
      ? "fieldVisits"
      : "myAttendance"
  );
  const [myAttendance, setMyAttendance] = useState(null);
  const [employeeSummary, setEmployeeSummary] = useState([]);
  const [dateRange, setDateRange] = useState(null);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
const [employeeView, setEmployeeView] = useState("grid");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fieldVisitMode, setFieldVisitMode] = useState("team");
  const [teamVisits, setTeamVisits] = useState([]);
  const [otherEmployeeVisits, setOtherEmployeeVisits] = useState([]);
  const [canApproveFieldVisits, setCanApproveFieldVisits] = useState(false);
  const [myVisits, setMyVisits] = useState([]);
  const [adminApprovalVisits,setAdminApprovalVisits] = useState([]);
  const [visitSearch, setVisitSearch] = useState("");
  const [visitStatus, setVisitStatus] = useState("all");
  const [visitLoading, setVisitLoading] = useState(false);
  const [visitError, setVisitError] = useState("");
  const [fieldVisitToken, setFieldVisitToken] = useState("");
  const [visitMessage, setVisitMessage] = useState("");
  const [rejectVisitTarget, setRejectVisitTarget] = useState(null);
  const [rejectRemark, setRejectRemark] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);
  const [showVisitModal, setShowVisitModal] = useState(false);
  const [editVisitTarget, setEditVisitTarget] = useState(null);
  const [manageDocumentsVisit,setManageDocumentsVisit] = useState(null);
  const [editVisitSaving, setEditVisitSaving] = useState(false);
  const [editVisitors, setEditVisitors] = useState([]);
  const [savingVisit, setSavingVisit] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [selectedVisitors, setSelectedVisitors] = useState([]);
  const [visitorSearch, setVisitorSearch] = useState("");
  const [visitForm, setVisitForm] = useState({
    visit_type: "Sales Visit",
    visit_date: "",
    end_date: "",
    duration_type: "full_day",
    half_day_session: "",
    visit_stops: [createEmptyVisitStop()],
    conclusion: "",
    remark: "",
  });
  useEffect(() => {
  const params =
    new URLSearchParams(
      window.location.search
    );
  const token =
    params.get("fieldVisitToken");
  if (token) {
    setFieldVisitToken(token);
  }
  if (
    fieldVisitsOnly ||
    token
  ) {
    setActiveTab("fieldVisits");
  }
}, [fieldVisitsOnly]);
  const fetchAttendance = async () => {
    try {
      setLoading(true);
      setError("");
      const response = await api.get("/admin-attendance/department-attendance");
      setMyAttendance(response.data?.my_attendance || null);
      setEmployeeSummary(response.data?.employee_summary || []);
      setDateRange(response.data?.date_range || null);
    } catch (err) {
      console.error("Fetch admin attendance error:", err);
      setError(
        err?.response?.data?.sqlMessage ||
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        "Failed to fetch admin attendance."
      );
    } finally {
      setLoading(false);
    }
  };
  const fetchTeamVisits = async (scope = "team") => {
    try {
      setVisitLoading(true);
      setVisitError("");
      const response = await api.get("/admin-attendance/field-visits", { params: { scope } });
      let visits = Array.isArray(response.data?.visits)
        ? response.data.visits
        : [];
      // Do not show Admin's own visit under Team Visits.
      const adminId = Number(myAttendance?.user_id || 0);
      if (adminId) {
        visits = visits.filter(
          (visit) => Number(visit.employee_id) !== adminId
        );
      }
      if (scope === "others") {
        setOtherEmployeeVisits(visits);
      } else {
        setTeamVisits(visits);
        setCanApproveFieldVisits(response.data?.can_approve_field_visit === true);
      }
    } catch (err) {
      console.error("Fetch team field visits error:", err);
      setVisitError(
        err?.response?.data?.message ||
        "Failed to fetch team field visits."
      );
    } finally {
      setVisitLoading(false);
    }
  };
  const fetchMyVisits = async () => {
    try {
      setVisitLoading(true);
      setVisitError("");
      const response = await api.get(
        "/admin-attendance/field-visits/my"
      );
      setMyVisits(
        Array.isArray(response.data?.visits)
          ? response.data.visits
          : []
      );
    } catch (err) {
      console.error("Fetch Admin field visits error:", err);
      setVisitError(
        err?.response?.data?.message ||
        "Failed to fetch your field visits."
      );
    } finally {
      setVisitLoading(false);
    }
  };
  const fetchAdminApprovalVisits = async () => {
  if (!isPremal) {
    return;
  }
  try {
    setVisitLoading(true);
    setVisitError("");
    const response = await api.get(
      "/superadmin/field-visits"
    );
    const visits = Array.isArray(
      response.data?.visits
    )
      ? response.data.visits.map(
          (visit) => ({
            ...visit,
            all_people: [
              visit.full_name,
            ].filter(Boolean),
          })
        )
      : [];
    setAdminApprovalVisits(visits);
  } catch (err) {
    console.error(
      "Fetch Admin field visit approvals:",
      err
    );
    setVisitError(
      err?.response?.data?.message ||
        "Failed to fetch Admin field visit approvals."
    );
  } finally {
    setVisitLoading(false);
  }
};
  const fetchEmployees = async () => {
    try {
      const response = await api.get(
        "/admin-attendance/field-visit-employees"
      );
      setEmployees(
        response.data?.users ||
        response.data?.employees ||
        []
      );
    } catch (err) {
      console.error(
        "Fetch employees error:",
        err
      );
    }
  };
  const fetchFieldVisits = async () => {
    await Promise.all([
      fetchTeamVisits(),
      fetchMyVisits(),
    ]);
  };
  const openReviewCorrection = async (visit) => {
    setVisitError("");
    setVisitMessage("");
    setEditVisitTarget({
      ...visit,
      visit_type: visit.visit_type || "Sales Visit",
      duration_type: visit.duration_type || "full_day",
      half_day_session: visit.half_day_session || "",
      visit_stops: getVisitStops(visit).map((stop) => ({
        location: stop.location || "",
        visit_time: String(stop.visit_time || "").slice(0, 5),
        description: stop.description || "",stop_id:stop.stop_id,
        conclusion:stop.conclusion||"",remark:stop.remark||"",pendingFiles:[],
      })),
      conclusion: visit.conclusion || "",
      remark: visit.remark || "",
    });
    // The existing API does not return member IDs, so leave membership unchanged
    // unless a future API adds an explicitly populated member-ID list.
    setEditVisitors([]);
  };

  const submitReviewCorrection = async () => {
    if(!editVisitTarget||editVisitSaving)return;
    const visit=editVisitTarget;
    const stops=visit.visit_stops||[];
    if(!stops.length||stops.some(stop=>!String(stop.description||"").trim())){
      setVisitError("Each location needs a description.");return;
    }
    const correction=String(visit.status||"").toLowerCase()==="changes_requested";
    const clean=stops.map(stop=>({stop_id:stop.stop_id,description:String(stop.description||"").trim(),
      conclusion:String(stop.conclusion||"").trim(),remark:String(stop.remark||"").trim(),
      ...(correction?{location:stop.location,visit_time:stop.visit_time||null}:{})}));
    try{
      setEditVisitSaving(true);setVisitError("");
      const response=correction
        ?await api.put(`/admin-attendance/field-visits/${visit.visit_id}/resubmit`,{visit_stops:clean})
        :await api.patch(`/field-visit-locations/visits/${visit.visit_id}/report`,{visit_stops:clean});
      setEditVisitTarget(null);
      setVisitMessage(response.data?.message||"Field Visit report saved.");
      await fetchMyVisits();
    }catch(err){setVisitError(err.response?.data?.message||"Could not update Field Visit report.");}
    finally{setEditVisitSaving(false);}
  };

  const submitAdminVisit = async () => {
    setVisitError("");
    setVisitMessage("");
    const visitStops = Array.isArray(visitForm.visit_stops)
      ? visitForm.visit_stops
          .map((stop) => ({
            location: String(stop?.location || "").trim(),
            visit_time: String(stop?.visit_time || "").trim() || null,
            description: String(stop?.description || "").trim(),
            conclusion: String(stop?.conclusion || "").trim(),
            remark: String(stop?.remark || "").trim(),
          }))
          .filter((stop) => stop.location || stop.description)
      : [];
    if (
      !visitForm.visit_date ||
      !visitForm.duration_type ||
      !visitStops.length ||
      visitStops.some(
        (stop) =>
          !stop.location ||
          !stop.description
      )
    ) {
      setVisitError(
        "Please complete the date, duration and every visit location with its description."
      );
      return;
    }
    if (visitForm.end_date && visitForm.end_date < visitForm.visit_date) {
      setVisitError("End Date cannot be earlier than Visit Date.");
      return;
    }
    if (
      visitForm.duration_type === "half_day" &&
      ![
        "first_half",
        "second_half",
      ].includes(visitForm.half_day_session)
    ) {
      setVisitError(
        "Please select First Half or Second Half."
      );
      return;
    }
    const pending=Array.isArray(visitForm.visit_stops)?visitForm.visit_stops.map(stop=>Array.isArray(stop.pendingFiles)?stop.pendingFiles:[]):[];
    if(pending.some(files=>files.length>5||files.some(file=>file.size>10*1024*1024))){
      setVisitError("Up to 5 documents per location, maximum 10 MB each.");return;
    }
    try {
      setSavingVisit(true);
      const firstStop = visitStops[0];
      const submittedResponse=await api.post(
        "/admin-attendance/field-visits",
        {
          visit_type: visitForm.visit_type,
          visit_date: visitForm.visit_date,
          end_date: visitForm.end_date || null,
          duration_type:
            visitForm.duration_type,
          half_day_session:
            visitForm.duration_type === "half_day"
              ? visitForm.half_day_session
              : null,
          // Keep old fields populated for attendance and
          // any older Field Visit screens.
          location: firstStop.location,
          comment: firstStop.description,
          visit_stops: visitStops,
          conclusion:firstStop.conclusion,remark:firstStop.remark,
          visitor_ids: selectedVisitors,
        }
      );
      const savedStops=submittedResponse.data?.visit?.visit_stops||[];
      let filesFailed=0;
      for(let i=0;i<pending.length;i++){
        for(const file of pending[i]){
          const stopId=Number(savedStops[i]?.stop_id);
          if(!stopId){filesFailed++;continue;}
          const body=new FormData();body.append("file",file);
          try{await api.post(`/field-visit-locations/stops/${stopId}/documents`,body);}
          catch(err){console.error("Field Visit document upload failed",err);filesFailed++;}
        }
      }
      setVisitForm({
        visit_type: "Sales Visit",
        visit_date: "",
        end_date: "",
        duration_type: "full_day",
        half_day_session: "",
        visit_stops: [createEmptyVisitStop()],
        conclusion: "",
        remark: "",
      });
      setSelectedVisitors([]);
      setVisitorSearch("");
      setShowVisitModal(false);
      setFieldVisitMode("my");
      setVisitMessage(filesFailed ? `Field Visit saved, but ${filesFailed} document(s) failed to upload. Use Documents to retry.` : "Field visit added successfully.");
      await fetchMyVisits();
    } catch (err) {
      setVisitError(
        err?.response?.data?.message ||
        "Failed to add field visit."
      );
    } finally {
      setSavingVisit(false);
    }
  };
  const submitVisitReview = async (
    visit,
    status,
    remark = ""
  ) => {
    try {
      setVisitError("");
      setVisitMessage("");
      if (!canApproveFieldVisits) {
      setVisitError("Field Visit approval permission disabled.");
      return false;
    }
    setReviewSaving(true);
      if (
  fieldVisitMode === "adminApprovals"
) {
  await api.patch(
    `/superadmin/field-visits/${visit.visit_id}/review`,
    {
      status,
      review_remark:
        remark.trim(),
    }
  );
} else {
  await api.post(
    `/admin-attendance/field-visits/${visit.visit_id}/review`,
    {
      status,
      review_remark:
        remark.trim(),
    }
  );
}
      setVisitMessage(
        status === "approved"
          ? "Field visit approved successfully."
          : status === "changes_requested" ? "Review remark sent for corrections." : "Field visit rejected."
      );
      if (fieldVisitMode === "adminApprovals") {
        await fetchAdminApprovalVisits();
      } else if (fieldVisitMode === "employeeApprovals") {
        await fetchTeamVisits("others");
      } else {
        await fetchTeamVisits();
      }
            // Advance to the next pending card automatically after any successful review.
      window.requestAnimationFrame(() => {
        document.getElementById('valencia-field-visit-queue')?.scrollIntoView({behavior:'smooth',block:'start'});
      });
      return true;
    } catch (err) {
      setVisitError(
        err?.response?.data?.message ||
        "Failed to review field visit."
      );
      return false;
    } finally {
      setReviewSaving(false);
    }
  };
  const reviewVisit = async (visit, status) => {
    if (status === "rejected" || status === "changes_requested") {
      setRejectVisitTarget({ ...visit, requestedAction: status });
      setRejectRemark("");
      setVisitError("");
      return;
    }
    await submitVisitReview(
      visit,
      "approved",
      ""
    );
  };
  const confirmRejectVisit = async () => {
    if (!rejectRemark.trim()) {
      setVisitError(
        "Review remark is required."
      );
      return;
    }
    if (!rejectVisitTarget) return;
    const success =
      await submitVisitReview(
        rejectVisitTarget,
        rejectVisitTarget.requestedAction || "rejected",
        rejectRemark
      );
    if (success) {
      setRejectVisitTarget(null);
      setRejectRemark("");
    }
  };
  useEffect(() => {
    fetchAttendance();
  }, []);
  useEffect(() => {
  if (
    fieldVisitsOnly &&
    myAttendance
  ) {
    fetchFieldVisits();
  }
}, [
  fieldVisitsOnly,
  myAttendance?.user_id,
]);
  const availableMonths = useMemo(() => {
    const start = monthOfAttendanceDate(dateRange?.start_date);
    const end = monthOfAttendanceDate(dateRange?.end_date);
    if (!start || !end || start > end) return [];
    const months = [];
    let [year, month] = start.split("-").map(Number);
    while (`${year}-${String(month).padStart(2, "0")}` <= end) {
      months.push(`${year}-${String(month).padStart(2, "0")}`);
      month += 1;
      if (month === 13) { month = 1; year += 1; }
    }
    return months.reverse();
  }, [dateRange]);

  // Select the most recent available month after the initial fetch.
  useEffect(() => {
    if (selectedMonth !== "all" && availableMonths.length && !availableMonths.includes(selectedMonth)) {
      setSelectedMonth(availableMonths[0]);
    }
  }, [availableMonths, selectedMonth]);

  const monthlyMyAttendance = useMemo(
    () => monthlyAttendance(myAttendance, selectedMonth),
    [myAttendance, selectedMonth]
  );
  const monthlyEmployees = useMemo(
    () => employeeSummary.map((person) => monthlyAttendance(person, selectedMonth)),
    [employeeSummary, selectedMonth]
  );
  const selectedMonthLabel = selectedMonth === "all" ? "All Records" : selectedMonth
    ? new Date(`${selectedMonth}-01T12:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
    : "Selected month";

  const filteredEmployees = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return monthlyEmployees;
    return monthlyEmployees.filter((employee) => {
      return (
        String(employee.full_name || "").toLowerCase().includes(term) ||
        String(employee.email || "").toLowerCase().includes(term) ||
        String(employee.department_name || "").toLowerCase().includes(term)
      );
    });
  }, [monthlyEmployees, searchTerm]);
  const myRecords = useMemo(() => {
    return Array.isArray(monthlyMyAttendance?.records) ? monthlyMyAttendance.records : [];
  }, [monthlyMyAttendance]);
  const exportAttendanceWorkbook = async () => {
    try {
      const XLSX = await import("xlsx");
      const personal = activeTab === "myAttendance";
      const people = personal ? (monthlyMyAttendance ? [monthlyMyAttendance] : []) : filteredEmployees;
      const summary = [["Employee", "Email", "Department", "Working Days", "Present", "Absent", "Late", "Leave"], ...people.map(p => [p.full_name, p.email, p.department_name, p.total, p.present, p.absent, p.late, p.leave])];
      const records = [["Employee", "Date", "Status", "Check In", "Check Out", "Working Hours", "Remarks"], ...people.flatMap(p => (p.records || []).map(r => [p.full_name, r.attendance_date, r.status, r.check_in_time, r.check_out_time, r.working_hours, r.remarks]))];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), "Summary");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(records), "Daily Records");
      XLSX.writeFile(wb, `attendance-${personal ? "personal" : "department"}-${selectedMonth || "all"}.xlsx`);
    } catch (err) { console.error(err); window.alert("Unable to export attendance."); }
  };
  const currentVisits =
    fieldVisitMode === "team"
      ? teamVisits
      : fieldVisitMode === "adminApprovals"
        ? adminApprovalVisits
        : fieldVisitMode === "employeeApprovals"
        ? otherEmployeeVisits
          : myVisits;
  const visitSummary = useMemo(() => {
    return {
      total: currentVisits.length,
      approved: currentVisits.filter(
        (visit) => String(visit.status).toLowerCase() === "approved"
      ).length,
      pending: currentVisits.filter(
        (visit) => String(visit.status).toLowerCase() === "pending"
      ).length,
      rejected: currentVisits.filter(
        (visit) => String(visit.status).toLowerCase() === "rejected"
      ).length,
    };
  }, [currentVisits]);
  const filteredVisits = useMemo(() => {
    const query = visitSearch.trim().toLowerCase();
    return currentVisits.filter((visit) => {
      const status = String(visit.status || "").toLowerCase();
      const matchesStatus =
        visitStatus === "all" || status === visitStatus;
      const stopSearchText = getVisitStops(visit)
        .flatMap((stop) => [
          stop.location,
          stop.visit_time,
          stop.description,
        ])
        .join(" ");
      const searchable = [
        visit.full_name,
        visit.employee_code,
        Array.isArray(visit.all_people)
          ? visit.all_people.join(" ")
          : visit.all_people,
        visit.team_members,
        visit.visit_type,
        visit.visit_date,
        visit.duration_type,
        visit.half_day_session,
        visit.location,
        visit.comment,
        stopSearchText,
        visit.conclusion,
        visit.remark,
        visit.review_remark,
        visit.reviewed_by_name,
        visit.status,
      ]
        .join(" ")
        .toLowerCase();
      return (
        matchesStatus &&
        (!query || searchable.includes(query))
      );
    });
  }, [currentVisits, visitSearch, visitStatus]);
  const employeeVisitSummary = useMemo(() => {
    const map = {};
    teamVisits.forEach((visit) => {
      const people =
        visit.all_people ||
        [visit.full_name];
      people.forEach((person) => {
        const id = person;
        if (!map[id]) {
          map[id] = {
            employee_id: id,
            full_name: id,
            employee_code: "-",
            total: 0,
            approved: 0,
            pending: 0,
            rejected: 0
          };
        }
        map[id].total += 1;
        const status =
          String(visit.status || "").toLowerCase();
        if (status === "approved")
          map[id].approved++;
        if (status === "pending")
          map[id].pending++;
        if (status === "rejected")
          map[id].rejected++;
      });
    });
    return Object.values(map);
  }, [teamVisits]);
 const pendingTeamVisits = useMemo(() => {
    const source = fieldVisitMode === "adminApprovals" ? adminApprovalVisits :
      fieldVisitMode === "employeeApprovals"
        ? otherEmployeeVisits
        : teamVisits;
    return source.filter(visit => String(visit.status || "").toLowerCase() === "pending");
  }, [teamVisits, otherEmployeeVisits, adminApprovalVisits, fieldVisitMode]);
  useEffect(() => {
    if (!visitMessage) return;
    const timer = setTimeout(() => {
      setVisitMessage("");
    }, 3000);
    return () => clearTimeout(timer);
  }, [visitMessage]);
  const EmployeeCard = ({ employee }) => {
    return (
      <div style={styles.employeeCard}>
        <div style={styles.employeeTop}>
          <div style={styles.employeeAvatar}>{getInitials(employee.full_name)}</div>
          <div style={styles.employeeInfo}>
            <h3 style={styles.employeeName}>{employee.full_name || "-"}</h3>
            <p style={styles.employeeEmail}>{employee.email || "-"}</p>
            <span style={styles.employeeDepartment}>
              {employee.department_name || "-"}
            </span>
          </div>
        </div>
        <div className="rms-attendance-employee-stats" style={styles.employeeStatsGrid}>
          <SummaryBox compact label="Working Days" value={employee.total} />
          <SummaryBox compact label="Present" value={employee.present} />
          <SummaryBox compact label="Absent" value={employee.absent} />
          <SummaryBox compact label="Late" value={employee.late} />
          <SummaryBox compact label="Leave" value={employee.leave} />
        </div>
        <div style={styles.employeeBottom}>
          <strong>Latest Attendance:</strong>{" "}
          <span>{employee.latest_attendance_date || "-"}</span>
        </div>
      </div>
    );
  };
  return (
    <div style={styles.page}>
      {error && <div style={styles.errorBox}>{error}</div>}
      {!fieldVisitsOnly && (
  <section style={styles.tabBlock}>
        <button
          type="button"
          style={
            activeTab === "myAttendance"
              ? styles.activeTabButton
              : styles.tabButton
          }
          onClick={() => setActiveTab("myAttendance")}
        >
          My Attendance
        </button>
        <button
          type="button"
          style={
            activeTab === "employeeSummary"
              ? styles.activeTabButton
              : styles.tabButton
          }
          onClick={() => setActiveTab("employeeSummary")}
        >
          Employee Summary
        </button>
        <button type="button" disabled={loading} onClick={exportAttendanceWorkbook} style={{padding:"10px 16px",border:"1px solid #ff5733",borderRadius:10,background:"#fff",color:"#ff5733",fontWeight:700,cursor:"pointer"}}>Export Excel</button>
        <label htmlFor="admin-attendance-month" style={{display:"inline-flex",alignItems:"center",gap:8,fontWeight:800,color:"#334155",marginLeft:8}}>Month
          <select id="admin-attendance-month" value={selectedMonth} onChange={e=>setSelectedMonth(e.target.value)} disabled={loading||!availableMonths.length} style={{height:44,padding:"0 12px",borderRadius:11,border:"1px solid #cbd5e1",background:"#fff",fontWeight:700,minWidth:160}}>
            <option value="all">All Records</option>
            {availableMonths.map(m=><option key={m} value={m}>{new Date(`${m}-01T12:00:00`).toLocaleDateString("en-IN",{month:"long",year:"numeric"})}</option>)}
          </select>
        </label>
       </section>
)}
      {activeTab === "myAttendance" && (
        <section style={styles.contentBlock}>
          <div style={styles.myAttendanceHeader}>
            <div style={styles.myAvatar}>{getInitials(monthlyMyAttendance?.full_name)}</div>
            <div style={styles.myDetails}>
              <p style={styles.smallLabel}>My Attendance</p>
              <h2 style={styles.myName}>{monthlyMyAttendance?.full_name || "-"}</h2>
              <p style={styles.myEmail}>{monthlyMyAttendance?.email || "-"}</p>
              <span style={styles.myDepartment}>
                <strong style={styles.myDepartmentText}>
                  {monthlyMyAttendance?.department_name || "-"}
                </strong>
              </span>
            </div>
          </div>
          <div className="rms-attendance-my-stats" style={styles.myStatsGrid}>
            <SummaryBox label="Working Days" value={monthlyMyAttendance?.total || 0} />
            <SummaryBox label="Present" value={monthlyMyAttendance?.present || 0} />
            <SummaryBox label="Absent" value={monthlyMyAttendance?.absent || 0} />
            <SummaryBox label="Late" value={monthlyMyAttendance?.late || 0} />
            <SummaryBox label="Leave" value={monthlyMyAttendance?.leave || 0} />
          </div>
          <div style={styles.sectionTitleRow}>
            <div>
              <h2 style={styles.sectionTitle}>My Attendance Records — {selectedMonthLabel}</h2>
              <p style={styles.sectionSubtitle}>
                {selectedMonthLabel} · Absent is calculated from missing dates only. Sundays are not counted.
              </p>
            </div>
          </div>
          <div style={styles.tableBlock}>
            {loading ? (
              <div style={styles.emptyBox}>Loading attendance...</div>
            ) : myRecords.length === 0 ? (
              <div style={styles.emptyBox}>No attendance records found.</div>
            ) : (
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Date</th>
                    <th style={styles.th}>Status</th>
                    <th style={styles.th}>Check In</th>
                    <th style={styles.th}>Check Out</th>
                    <th style={styles.th}>Working Hours</th>
                    <th style={styles.th}>Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {myRecords.map((record) => (
                    <tr
                      key={`${record.attendance_date}-${record.attendance_id || "missing"}`}
                    >
                      <td style={styles.td}>{record.attendance_date || "-"}</td>
                      <td style={styles.td}>
                        <span style={getStatusBadgeStyle(record.status)}>
                          {record.status || "-"}
                        </span>
                      </td>
                      <td style={styles.td}>{record.check_in_time || "-"}</td>
                      <td style={styles.td}>{record.check_out_time || "-"}</td>
                      <td style={styles.td}>{record.working_hours || "-"}</td>
                      <td style={styles.td}>{record.remarks || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}
      {activeTab === "employeeSummary" && (
        <section style={styles.contentBlock}>
          <div className="rms-attendance-summary-header" style={styles.employeeSummaryHeader}>
            <div>
              <h2 style={styles.sectionTitle}>
                {employeeSummary[0]?.department_name || "Department"} Users
              </h2>
              <p style={styles.sectionSubtitle}>
                Employee attendance management · {selectedMonthLabel}
              </p>
            </div>
            <button
              type="button"
              style={styles.refreshButton}
              onClick={fetchAttendance}
            >
              Refresh
            </button>
          </div>
          <div className="rms-attendance-search-row" style={styles.searchRow}>
            <input
              style={styles.searchInput}
              type="text"
              placeholder="Search employee, email, department..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
            <div className="rms-attendance-view-controls">
    <div className="rms-attendance-total" style={styles.totalBadge}>
        Total: {filteredEmployees.length}
    </div>

    <div className="rms-attendance-view-switch">
        {[
            ["grid", "Grid"],
            ["list", "List"]
        ].map(([value, label]) => (
            <button
                key={value}
                type="button"
                aria-pressed={employeeView === value}
                className={
                    employeeView === value
                        ? "rms-view-button active"
                        : "rms-view-button"
                }
                onClick={() => setEmployeeView(value)}
            >
                {label}
            </button>
        ))}
    </div>
</div>
          </div>
          {loading ? (
            <div style={styles.emptyBox}>Loading employee summary...</div>
          ) : filteredEmployees.length === 0 ? (
            <div style={styles.emptyBox}>No employees found.</div>
          ) : (
            <div
    className={`rms-attendance-employees rms-attendance-${employeeView}`}
    style={styles.employeeGrid}
>
              {filteredEmployees.map((employee) => (
                <EmployeeCard employee={employee} key={employee.user_id} />
              ))}
            </div>
          )}
        </section>
      )}
            {fieldVisitsOnly && (
  <section className="valencia-premal-field-visits" style={styles.contentBlock}>
    {/* VALENCIA_PREMAL_MOBILE_QUEUE_V1: phone-only field-visit layout */}
    <style>{`
      @media (max-width: 680px) {
        .valencia-premal-field-visits {max-width:100%;min-width:0;overflow:hidden;}
        .valencia-premal-field-visits .premal-visit-tabs {display:flex!important;max-width:100%;overflow-x:auto!important;gap:6px!important;scroll-snap-type:x proximity;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;padding-bottom:8px!important;}
        .valencia-premal-field-visits .premal-visit-tabs > button {flex:0 0 auto!important;min-width:106px!important;white-space:normal!important;max-width:132px;line-height:1.25!important;text-align:center;scroll-snap-align:start;padding:10px 9px!important;}
        .valencia-premal-field-visits .premal-visit-queue-table {display:block!important;min-width:0!important;width:100%!important;}
        .valencia-premal-field-visits .premal-visit-queue-table colgroup,.valencia-premal-field-visits .premal-visit-queue-table thead {display:none!important;}
        .valencia-premal-field-visits .premal-visit-queue-table tbody {display:block!important;width:100%!important;}
        .valencia-premal-field-visits .premal-visit-queue-table tbody tr {display:block!important;margin:10px 0!important;padding:12px!important;border:1px solid #e2e8f0!important;border-radius:14px!important;background:white;}
        .valencia-premal-field-visits .premal-visit-queue-table tbody td {display:block!important;width:100%!important;max-width:100%!important;box-sizing:border-box!important;white-space:normal!important;padding:9px 2px!important;border-top:0!important;overflow-wrap:anywhere;}
        .valencia-premal-field-visits .premal-visit-queue-table tbody td+td {border-top:1px solid #f1f5f9!important;}
        .valencia-premal-field-visits .premal-visit-queue-table tbody td[data-label]:before {content:attr(data-label);display:block;color:#64748b;font-weight:800;font-size:11px;text-transform:uppercase;letter-spacing:.04em;margin-bottom:6px;}
        .valencia-premal-field-visits .premal-visit-queue-table button {max-width:100%;}
      }
    `}</style>
          {/* HEADER */}
          <div style={styles.visitHeader}>
            <div>
              <h2 style={styles.sectionTitle}>Field Visits</h2>
              <p style={styles.sectionSubtitle}>
                Manage your department field visits and your own visits.
              </p>
            </div>
            <div style={styles.visitHeaderActions}>
              {fieldVisitMode === "my" && (
                <button
                  type="button"
                  style={styles.outlineVisitButton}
                  onClick={() => {
                    setVisitError("");
                    setVisitMessage("");
                    fetchEmployees();
                    setShowVisitModal(true);
                  }}
                >
                  + Add Visit
                </button>
              )}
              <button
                type="button"
                style={styles.refreshButton}
                onClick={() => {
  if (fieldVisitMode === "adminApprovals") {
    fetchAdminApprovalVisits();
  } else if (fieldVisitMode === "employeeApprovals") {
    fetchTeamVisits("others");
  } else {
    fetchFieldVisits();
  }
}}
              >
                Refresh
              </button>
            </div>
          </div>
          {/* TEAM / MY */}
          <div className="premal-visit-tabs" style={styles.visitSwitch}>
            <button
              type="button"
              style={{
                ...styles.visitSwitchButton,
                ...(fieldVisitMode === "team"
                  ? styles.visitSwitchActive
                  : {}),
              }}
              onClick={() => {
                setFieldVisitMode("team");
                setVisitSearch("");
                setVisitStatus("all");
                fetchTeamVisits();
              }}
            >
              Team Visits
            </button>
            <button
              type="button"
              style={{
                ...styles.visitSwitchButton,
                ...(fieldVisitMode === "my"
                  ? styles.visitSwitchActive
                  : {}),
              }}
              onClick={() => {
                setFieldVisitMode("my");
                setVisitSearch("");
                setVisitStatus("all");
                fetchMyVisits();
              }}
            >
              My Visits
            </button>
            {isPremal && (
  <button
    type="button"
    style={{
      ...styles.visitSwitchButton,
      ...(fieldVisitMode ===
      "adminApprovals"
        ? styles.visitSwitchActive
        : {}),
    }}
    onClick={() => {
      setFieldVisitMode(
        "adminApprovals"
      );
      setVisitSearch("");
      setVisitStatus("all");
      fetchAdminApprovalVisits();
    }}
  >
    Admin Approvals
  </button>
)}
            {isPremal && (
              <button
                type="button"
                style={{
                  ...styles.visitSwitchButton,
                  ...(fieldVisitMode === "employeeApprovals" ? styles.visitSwitchActive : {}),
                }}
                onClick={() => {
                  setFieldVisitMode("employeeApprovals");
                  setVisitSearch("");
                  setVisitStatus("all");
                  fetchTeamVisits("others");
                }}
              >
                Employee Approvals
              </button>
            )}
          </div>
          {visitError && (
            <div style={styles.errorBox}>
              {visitError}
            </div>
          )}
          {visitMessage && (
            <div style={styles.visitSuccessBox}>
              {visitMessage}
            </div>
          )}
          {/* =====================================================
        TEAM VISITS
    ===================================================== */}
          {(
  fieldVisitMode === "team" ||
  fieldVisitMode === "adminApprovals" ||
  fieldVisitMode === "employeeApprovals"
) && (
            <>
              {/* 1. ACTION REQUIRED FIRST */}
              <div id="valencia-field-visit-queue" style={styles.actionSection}>
                <div style={styles.actionSectionHeader}>
                  <div>
                    <h3 style={styles.actionSectionTitle}>
                      Action Required
                    </h3>
                    <p style={styles.sectionSubtitle}>
                      Pending field visits waiting for your review.
                    </p>
                  </div>
                  <span style={styles.actionCount}>
                    {pendingTeamVisits.length} Pending
                  </span>
                </div>
                <div style={styles.visitTableBox}>
                  {visitLoading ? (
                    <div style={styles.emptyBox}>
                      Loading pending visits...
                    </div>
                  ) : pendingTeamVisits.length === 0 ? (
                    <div style={styles.noActionBox}>
                      No pending field visits. You're all caught up.
                    </div>
                  ) : (
                    <table className="premal-visit-queue-table" style={{...styles.table, minWidth: 920, tableLayout: "fixed"}}>
                      <colgroup><col style={{width:"23%"}}/><col style={{width:"17%"}}/><col style={{width:"40%"}}/><col style={{width:"20%"}}/></colgroup>
                      <thead>
                        <tr>
                          <th style={styles.th}>Employee</th>
                          <th style={styles.th}>Date</th>
                          <th style={styles.th}>Visit Details</th>
                          <th style={styles.actionTh}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pendingTeamVisits.map((visit) => (
                          <tr key={visit.visit_id}>
                            <td data-label="Employee" style={styles.td}>
                              <strong>
                                {visit.all_people?.map((person, index) => (
                                  <div key={index}>
                                    {person}
                                  </div>
                                )) || "-"}
                              </strong>
                              {visit.employee_code && (
                                <div style={styles.visitSecondaryText}>
                                  Code: {visit.employee_code}
                                </div>
                              )}
                              <div style={{marginTop:7,fontSize:12,lineHeight:1.55,whiteSpace:"normal",color:"#475569",fontWeight:600}}>
                                <div><strong>Department:</strong> {visit.department_name || "Not assigned"}</div>
                                <div><strong>Department Admin:</strong> {visit.reporting_admin || "Not assigned"}</div>
                              </div>
                            </td>
                            <td data-label="Date" style={styles.td}>
                              <strong>
                                {formatVisitDate(visit.visit_date)}{visit.end_date && formatVisitDate(visit.end_date) !== formatVisitDate(visit.visit_date) ? ` – ${formatVisitDate(visit.end_date)}` : ""}
                              </strong>
                            </td>
                            <td data-label="Visit Details" style={styles.visitDetailsTd}>
                              <strong style={styles.visitTypeText}>
                                {visit.visit_type || "-"}
                              </strong>
                              <div style={styles.visitDetailLine}>
                                {getVisitDurationLabel(visit)}
                              </div>
                              <div style={styles.visitJourneyCompact}>
                                {getVisitStops(visit).map((stop, index) => (
                                  <div
                                    key={
                                      stop.stop_id ||
                                      `${visit.visit_id}-pending-stop-${index}`
                                    }
                                    style={styles.visitStopCompact}
                                  >
                                    <strong>
                                      {stop.location || "-"}
                                      {stop.visit_time
                                        ? ` · ${String(stop.visit_time).slice(0, 5)}`
                                        : ""}
                                    </strong>
                                    <FormattedVisitText value={stop.description} />
                                    {(stop.conclusion||stop.remark) && <div style={{fontSize:12,lineHeight:1.6,marginTop:5}}>
                                      {stop.conclusion&&<div><strong>Conclusion: </strong><FormattedVisitText value={stop.conclusion}/></div>}
                                      {stop.remark&&<div><strong>Remark / Follow-up: </strong><FormattedVisitText value={stop.remark}/></div>}
                                      {Number(stop.needs_review)===1&&<div style={{color:"#b45309"}}>Report updated after approval</div>}
                                    </div>}
                                  </div>
                                ))}
                              </div>
                              {getVisitStops(visit).some(stop=>Number(stop.stop_id)>0) && (
<button type="button" style={{border:"1px solid #dce3eb",padding:"6px 10px",borderRadius:7,background:"#fff",color:"#334155",cursor:"pointer",marginTop:8,fontWeight:750,whiteSpace:"nowrap"}}
                                onClick={()=>setManageDocumentsVisit(visit)}>Documents ({getVisitStops(visit).reduce((sum,stop)=>sum+Number(stop.document_count||0),0)})</button>
)}
                              {(!getVisitStops(visit).some(stop=>stop.conclusion||stop.remark) && (visit.conclusion || visit.remark)) && (
                                <div style={styles.visitOutcomeCompact}>
                                  {visit.conclusion && (
                                    <div>
                                      <strong>Conclusion:</strong>{" "}
                                      <FormattedVisitText value={visit.conclusion} />
                                    </div>
                                  )}
                                  {visit.remark && (
                                    <div>
                                      <strong>Remark:</strong>{" "}
                                      <FormattedVisitText value={visit.remark} />
                                    </div>
                                  )}
                                </div>
                              )}
                              {
                                visit.all_people && visit.all_people.length > 1 && (
                                  <div
                                    style={{
                                      marginTop: "6px",
                                      color: "#64748b",
                                      fontSize: "12px",
                                      fontWeight: 800,
                                    }}
                                  >
                                    Team: {visit.all_people.slice(1).join(", ")}
                                  </div>
                                )
                              }
                            </td>
                            <td data-label="Actions" style={{...styles.actionTd, width:"auto", textAlign:"left", verticalAlign:"top"}}>
                              <div style={{...styles.visitActionButtons, flexWrap:"wrap", justifyContent:"flex-start", whiteSpace:"normal"}}>
                                <button
                                  type="button"
                                  style={styles.approveVisitButton}
                                  onClick={() =>
                                    reviewVisit(visit, "approved")
                                  }
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  style={styles.rejectVisitButton}
                                  onClick={() =>
                                    reviewVisit(visit, "rejected")
                                  }
                                >
                                  Reject
                                </button>
                                <button type="button" disabled={reviewSaving}
                                  style={{background:"transparent",border:"none",padding:"3px 1px",fontSize:12,textDecoration:"underline",fontWeight:800,color:"#a16207",cursor:"pointer"}}
                                  onClick={() => reviewVisit(visit, "changes_requested")}>Review</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
              {/* 2. TOTAL SUMMARY */}
              <div style={styles.visitStatsGrid}>
                <SummaryBox
                  label="Total Visits"
                  value={visitSummary.total}
                />
                <SummaryBox
                  label="Approved"
                  value={visitSummary.approved}
                />
                <SummaryBox
                  label="Pending"
                  value={visitSummary.pending}
                />
                <SummaryBox
                  label="Rejected"
                  value={visitSummary.rejected}
                />
              </div>
              {/* 3. ALL FIELD VISITS */}
              <div style={styles.allVisitsHeader}>
                <div>
                  <h3 style={styles.visitSubTitle}>
                    All Field Visits
                  </h3>
                  <p style={styles.sectionSubtitle}>
                    Complete history of your department field visits.
                  </p>
                </div>
              </div>
              <div style={styles.visitFilterRow}>
                <input
                  type="text"
                  style={styles.visitSearchInput}
                  placeholder="Search employee, date, stop, description, conclusion or remark..."
                  value={visitSearch}
                  onChange={(event) =>
                    setVisitSearch(event.target.value)
                  }
                />
                <select
                  style={styles.visitStatusSelect}
                  value={visitStatus}
                  onChange={(event) =>
                    setVisitStatus(event.target.value)
                  }
                >
                  <option value="all">All Status</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="changes_requested">Changes Requested</option>
                </select>
              </div>
              <div style={styles.visitTableBox}>
                {visitLoading ? (
                  <div style={styles.emptyBox}>
                    Loading field visits...
                  </div>
                ) : filteredVisits.length === 0 ? (
                  <div style={styles.emptyBox}>
                    No field visits found.
                  </div>
                ) : (
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        <th style={styles.th}>Employee</th>
                        <th style={styles.th}>Date</th>
                        <th style={styles.th}>Visit Details</th>
                        <th style={styles.th}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredVisits.map((visit) => {
                        const status = String(
                          visit.status || "pending"
                        ).toLowerCase();
                        return (
                          <tr key={visit.visit_id}>
                            <td style={styles.td}>
                              <strong>
                                {visit.all_people?.map((person, index) => (
                                  <div key={index}>
                                    {person}
                                  </div>
                                )) || "-"}
                              </strong>
                              {visit.employee_code && (
                                <div style={styles.visitSecondaryText}>
                                  Code: {visit.employee_code}
                                </div>
                              )}
                              <div style={{marginTop:7,fontSize:12,lineHeight:1.55,whiteSpace:"normal",color:"#475569",fontWeight:600}}>
                                <div><strong>Department:</strong> {visit.department_name || "Not assigned"}</div>
                                <div><strong>Department Admin:</strong> {visit.reporting_admin || "Not assigned"}</div>
                              </div>
                            </td>
                            <td style={styles.td}>
                              <strong>
                                {formatVisitDate(visit.visit_date)}{visit.end_date && formatVisitDate(visit.end_date) !== formatVisitDate(visit.visit_date) ? ` – ${formatVisitDate(visit.end_date)}` : ""}
                              </strong>
                            </td>
                            <td style={styles.visitDetailsTd}>
                              <strong style={styles.visitTypeText}>
                                {visit.visit_type || "-"}
                              </strong>
                              <div style={styles.visitDetailLine}>
                                {getVisitDurationLabel(visit)}
                              </div>
                              <div style={styles.visitJourneyCompact}>
                                {getVisitStops(visit).map((stop, index) => (
                                  <div
                                    key={
                                      stop.stop_id ||
                                      `${visit.visit_id}-history-stop-${index}`
                                    }
                                    style={styles.visitStopCompact}
                                  >
                                    <strong>
                                      {stop.location || "-"}
                                      {stop.visit_time
                                        ? ` · ${String(stop.visit_time).slice(0, 5)}`
                                        : ""}
                                    </strong>
                                    <FormattedVisitText value={stop.description} />
                                    {(stop.conclusion||stop.remark) && <div style={{fontSize:12,lineHeight:1.6,marginTop:5}}>
                                      {stop.conclusion&&<div><strong>Conclusion: </strong><FormattedVisitText value={stop.conclusion}/></div>}
                                      {stop.remark&&<div><strong>Remark / Follow-up: </strong><FormattedVisitText value={stop.remark}/></div>}
                                      {Number(stop.needs_review)===1&&<div style={{color:"#b45309"}}>Report updated after approval</div>}
                                    </div>}
                                  </div>
                                ))}
                              </div>
                              {getVisitStops(visit).some(stop=>Number(stop.stop_id)>0) && (
<button type="button" style={{border:"1px solid #dce3eb",padding:"6px 10px",borderRadius:7,background:"#fff",color:"#334155",cursor:"pointer",marginTop:8,fontWeight:750,whiteSpace:"nowrap"}}
                                onClick={()=>setManageDocumentsVisit(visit)}>Documents ({getVisitStops(visit).reduce((sum,stop)=>sum+Number(stop.document_count||0),0)})</button>
)}
                              {(!getVisitStops(visit).some(stop=>stop.conclusion||stop.remark) && (visit.conclusion || visit.remark)) && (
                                <div style={styles.visitOutcomeCompact}>
                                  {visit.conclusion && (
                                    <div>
                                      <strong>Conclusion:</strong>
                                      <FormattedVisitText value={visit.conclusion} />
                                    </div>
                                  )}
                                  {visit.remark && (
                                    <div>
                                      <strong>Remark / Follow-up:</strong>
                                      <FormattedVisitText value={visit.remark} />
                                    </div>
                                  )}
                                </div>
                              )}
                              {visit.review_remark && (
                                <div style={styles.reviewRemark}>
                                  <strong>Review Remark:</strong>
                                  <FormattedVisitText value={visit.review_remark} />
                                </div>
                              )}
                            </td>
                            <td style={styles.td}>
                              <span
                                style={{
                                  ...styles.visitStatusBadge,
                                  ...(status === "approved"
                                    ? styles.visitApproved
                                    : status === "rejected"
                                      ? styles.visitRejected
                                      : styles.visitPending),
                                }}
                              >
                                {status.charAt(0).toUpperCase() +
                                  status.slice(1)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
             {/* 4. EMPLOYEE SUMMARY LAST */}
{fieldVisitMode === "team" && (
  <div style={styles.employeeVisitSummarySection}>
                <div style={styles.visitSubHeader}>
                  <h3 style={styles.visitSubTitle}>
                    Employee Visit Summary
                  </h3>
                  <p style={styles.sectionSubtitle}>
                    Employee-wise totals for your department.
                  </p>
                </div>
                <div style={styles.visitTableBox}>
                  {employeeVisitSummary.length === 0 ? (
                    <div style={styles.emptyBox}>
                      No employee field visits found.
                    </div>
                  ) : (
                    <table style={styles.table}>
                      <thead>
                        <tr>
                          <th style={styles.th}>Employee</th>
                          <th style={styles.th}>Code</th>
                          <th style={styles.th}>Total</th>
                          <th style={styles.th}>Approved</th>
                          <th style={styles.th}>Pending</th>
                          <th style={styles.th}>Rejected</th>
                        </tr>
                      </thead>
                      <tbody>
                        {employeeVisitSummary.map((employee) => (
                          <tr key={employee.employee_id}>
                            <td style={styles.td}>
                              <strong>
                                {employee.full_name}
                              </strong>
                            </td>
                            <td style={styles.td}>
                              {employee.employee_code}
                            </td>
                            <td style={styles.td}>
                              {employee.total}
                            </td>
                            <td style={styles.td}>
                              {employee.approved}
                            </td>
                            <td style={styles.td}>
                              {employee.pending}
                            </td>
                            <td style={styles.td}>
                              {employee.rejected}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
              )}
            </>
          )}
          {/* =====================================================
        MY VISITS
    ===================================================== */}
          {fieldVisitMode === "my" && (
            <>
              <div style={styles.myVisitOverview}>
                <div>
                  <h3 style={styles.myVisitTitle}>
                    My Visit History
                  </h3>
                  <p style={styles.sectionSubtitle}>
                    Your recorded field, sales and business visits.
                  </p>
                </div>
                <div style={styles.myVisitCount}>
                  <strong
                    style={{
                      fontSize: "24px",
                      color: "#111827",
                    }}
                  >
                    {myVisits.length}
                  </strong>
                  <span
                    style={{
                      color: "#64748b",
                      fontSize: "12px",
                      fontWeight: 800,
                    }}
                  >
                    Recorded Visits
                  </span>
                </div>
              </div>
              <div style={styles.myVisitSearchRow}>
                <input
                  type="text"
                  style={styles.myVisitSearchInput}
                  placeholder="Search by date, visit type, stop, description, conclusion or remark..."
                  value={visitSearch}
                  onChange={(event) =>
                    setVisitSearch(event.target.value)
                  }
                />
              </div>
              <div style={styles.myVisitTableCard}>
                {visitLoading ? (
                  <div style={styles.myVisitEmpty}>
                    Loading your visits...
                  </div>
                ) : filteredVisits.length === 0 ? (
                  <div style={styles.myVisitEmpty}>
                    <div style={styles.myVisitEmptyIcon}>
                      ↗
                    </div>
                    <h3 style={styles.myVisitEmptyTitle}>
                      No field visits yet
                    </h3>
                    <p style={styles.myVisitEmptyText}>
                      Add your first field visit to start building your visit history.
                    </p>
                    <button
                      type="button"
                      style={styles.myVisitEmptyButton}
                      onClick={() => {
                        setVisitError("");
                        setVisitMessage("");
                        setShowVisitModal(true);
                      }}
                    >
                      + Add First Visit
                    </button>
                  </div>
                ) : (
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        <th style={styles.th}>Date</th>
                        <th style={styles.th}>Visit Details</th>
                        <th style={styles.th}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredVisits.map((visit) => (
                        <tr key={visit.visit_id}>
                          <td style={styles.myVisitDateTd}>
                            <strong>
                              {formatVisitDate(visit.visit_date)}{visit.end_date && formatVisitDate(visit.end_date) !== formatVisitDate(visit.visit_date) ? ` – ${formatVisitDate(visit.end_date)}` : ""}
                            </strong>
                          </td>
                          <td style={styles.myVisitDetailsTd}>
                            <div style={styles.myVisitType}>
                              {visit.visit_type || "-"}
                            </div>
                            <div style={styles.myVisitMeta}>
                              {getVisitDurationLabel(visit)}
                            </div>
                            <div style={styles.visitJourneyCompact}>
                              {getVisitStops(visit).map((stop, index) => (
                                <div
                                  key={
                                    stop.stop_id ||
                                    `${visit.visit_id}-my-stop-${index}`
                                  }
                                  style={styles.visitStopCompact}
                                >
                                  <strong>
                                    {stop.location || "-"}
                                    {stop.visit_time
                                      ? ` · ${String(stop.visit_time).slice(0, 5)}`
                                      : ""}
                                  </strong>
                                  <FormattedVisitText value={stop.description} />
                                    {(stop.conclusion||stop.remark) && <div style={{fontSize:12,lineHeight:1.6,marginTop:5}}>
                                      {stop.conclusion&&<div><strong>Conclusion: </strong><FormattedVisitText value={stop.conclusion}/></div>}
                                      {stop.remark&&<div><strong>Remark / Follow-up: </strong><FormattedVisitText value={stop.remark}/></div>}
                                      {Number(stop.needs_review)===1&&<div style={{color:"#b45309"}}>Report updated after approval</div>}
                                    </div>}
                                </div>
                              ))}
                            </div>
                            <button type="button" style={{border:"1px solid #dce3eb",padding:"6px 10px",borderRadius:7,background:"#fff",color:"#334155",cursor:"pointer",marginTop:8,fontWeight:750,whiteSpace:"nowrap"}}
                                onClick={()=>setManageDocumentsVisit(visit)}>Documents</button>
                              {(!getVisitStops(visit).some(stop=>stop.conclusion||stop.remark) && (visit.conclusion || visit.remark)) && (
                              <div style={styles.visitOutcomeCompact}>
                                {visit.conclusion && (
                                  <div>
                                    <strong>Conclusion:</strong>
                                    <FormattedVisitText value={visit.conclusion} />
                                  </div>
                                )}
                                {visit.remark && (
                                  <div>
                                    <strong>Remark / Follow-up:</strong>
                                    <FormattedVisitText value={visit.remark} />
                                  </div>
                                )}
                              </div>
                            )}
                            {
                              visit.all_people && visit.all_people.length > 1 && (
                                <div
                                  style={{
                                    marginTop: "6px",
                                    color: "#64748b",
                                    fontSize: "12px",
                                    fontWeight: 800,
                                  }}
                                >
                                  Team: {visit.all_people.slice(1).join(", ")}
                                </div>
                              )
                            }
                          </td>
                          <td style={styles.td}>
                            <span style={{ ...styles.visitStatusBadge, ...(
                              String(visit.status || "").toLowerCase() === "approved" ? styles.visitApproved :
                              String(visit.status || "").toLowerCase() === "rejected" ? styles.visitRejected : styles.visitPending
                            ) }}>
                              {String(visit.status || "pending").replace(/_/g, " ")}
                            </span>
                            {visit.review_remark && (
                              <div style={{ ...styles.reviewRemark, maxWidth: 280, whiteSpace: "normal" }}>
                                <strong>Reviewer's remark:</strong>
                                <FormattedVisitText value={visit.review_remark} />
                              </div>
                            )}
                            {Number(visit.employee_id) === Number(myAttendance?.user_id) && (
                                <button type="button" style={{ ...styles.outlineVisitButton, marginTop: 10 }}
                                  onClick={() => openReviewCorrection(visit)}>
                                  {String(visit.status||"").toLowerCase()==="changes_requested"?"Edit & Resubmit":"Edit Report"}
                                </button>
                              )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </section>
      )}
      {editVisitTarget && (
        <div style={styles.visitModalOverlay}>
          <div style={styles.visitModal} role="dialog" aria-modal="true" aria-label="Correct field visit">
            <div style={styles.visitModalHeader}>
              <div><h2 style={styles.visitModalTitle}>Edit Field Visit Report</h2>
                <p style={styles.sectionSubtitle}>Only Description, Conclusion and Remark can be edited. Visit details remain locked.</p>
              </div>
              <button type="button" style={styles.visitCloseButton} disabled={editVisitSaving}
                onClick={() => { setEditVisitTarget(null); setVisitError(""); }}>×</button>
            </div>
            {editVisitTarget.review_remark && <div style={{ ...styles.reviewRemark, marginBottom: 18, padding: 14 }}>
              <strong>Reviewer's remark:</strong><FormattedVisitText value={editVisitTarget.review_remark} />
            </div>}
            {visitError && <div style={styles.errorBox}>{visitError}</div>}
            <div style={styles.visitFormGrid}>
              <label style={styles.visitFormGroup}><span>Visit Date (Locked)</span>
                <input style={styles.visitFormInput} type="date" disabled value={formatVisitDate(editVisitTarget.visit_date)} />
              </label>
              <label style={styles.visitFormGroup}><span>End Date (Locked)</span>
                <input style={styles.visitFormInput} type="date" disabled
                  value={editVisitTarget.end_date ? formatVisitDate(editVisitTarget.end_date) : ""} />
              </label>
              <label style={styles.visitFormGroup}><span>Visit Type</span>
                <select style={styles.visitFormInput} disabled value={editVisitTarget.visit_type}
                  onChange={(e) => setEditVisitTarget((v) => ({ ...v, visit_type: e.target.value }))}>
                  {["Sales Visit", "Exhibition Visit", "Manufacturer Visit", "Document Visit", "Procurement Visit"].map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
              <label style={styles.visitFormGroup}><span>Duration</span>
                <select style={styles.visitFormInput} disabled value={editVisitTarget.duration_type}
                  onChange={(e) => setEditVisitTarget((v) => ({ ...v, duration_type: e.target.value }))}>
                  <option value="full_day">Full Day</option><option value="half_day">Half Day</option>
                </select>
              </label>
              {editVisitTarget.duration_type === "half_day" && <label style={styles.visitFormGroup}><span>Half Day Session</span>
                <select style={styles.visitFormInput} disabled value={editVisitTarget.half_day_session}
                  onChange={(e) => setEditVisitTarget((v) => ({ ...v, half_day_session: e.target.value }))}>
                  <option value="">Select Half</option><option value="first_half">First Half</option><option value="second_half">Second Half</option>
                </select>
              </label>}
            </div>
            <section style={styles.visitStopsSection}>
              <div style={styles.visitStopsHeader}><strong>Visit Stops / Locations</strong>

              </div>
              {editVisitTarget.visit_stops.map((stop, index) => (
                <div key={index} style={styles.visitStopCard}>
                  <div style={styles.visitStopCardHeader}><strong>Location {index + 1}</strong>

                  </div>
                  <div style={styles.visitStopGrid}>
                    <label style={styles.visitFormGroup}><span>Location *</span><input style={styles.visitFormInput} disabled value={stop.location}
                      onChange={(e) => setEditVisitTarget((v) => ({ ...v, visit_stops: v.visit_stops.map((x, i) => i === index ? { ...x, location: e.target.value } : x) }))}/></label>
                    <label style={styles.visitFormGroup}><span>Time</span><input style={styles.visitFormInput} type="time" disabled value={stop.visit_time || ""}
                      onChange={(e) => setEditVisitTarget((v) => ({ ...v, visit_stops: v.visit_stops.map((x, i) => i === index ? { ...x, visit_time: e.target.value } : x) }))}/></label>
                  </div>
                  <label style={styles.visitFormGroup}><span>Description *</span>
                    <RichVisitEditor value={stop.description} style={styles.visitTextarea}
                      placeholder="Update the description following the reviewer's feedback."
                      onChange={(value) => setEditVisitTarget((v) => ({ ...v, visit_stops: v.visit_stops.map((x, i) => i === index ? { ...x, description: value } : x) }))}/>
                  </label>
                  <label style={styles.visitFormGroup}><span>Conclusion</span><RichVisitEditor style={styles.visitTextarea}
                    value={stop.conclusion||""} onChange={value=>setEditVisitTarget(v=>({...v,visit_stops:v.visit_stops.map((x,i)=>i===index?{...x,conclusion:value}:x)}))}/></label>
                  <label style={styles.visitFormGroup}><span>Remark / Follow-up</span><RichVisitEditor style={styles.visitTextarea}
                    value={stop.remark||""} onChange={value=>setEditVisitTarget(v=>({...v,visit_stops:v.visit_stops.map((x,i)=>i===index?{...x,remark:value}:x)}))}/></label>
                  {stop.stop_id&&<FieldVisitDocuments stopId={stop.stop_id} canEdit/>}
                </div>
              ))}
            </section>
            <div style={styles.visitModalFooter}>
              <button type="button" style={styles.visitCancelButton} disabled={editVisitSaving}
                onClick={() => { setEditVisitTarget(null); setVisitError(""); }}>Cancel</button>
              <button type="button" style={styles.visitSubmitButton} disabled={editVisitSaving}
                onClick={submitReviewCorrection}>{editVisitSaving ? "Resubmitting..." : String(editVisitTarget.status||"").toLowerCase()==="changes_requested"?"Resubmit for Approval":"Save Changes"}</button>
            </div>
          </div>
        </div>
      )}
      {rejectVisitTarget && (
        <div
          style={styles.rejectModalOverlay}
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !reviewSaving
            ) {
              setRejectVisitTarget(null);
              setRejectRemark("");
              setVisitError("");
            }
          }}
        >
          <div style={styles.rejectModal}>
            <div style={styles.rejectModalHeader}>
              <div>
                <h2 style={styles.rejectModalTitle}>
                  {rejectVisitTarget.requestedAction === "changes_requested" ? "Review Field Visit" : "Reject Field Visit"}
                </h2>
                <p style={styles.rejectModalSubtitle}>
                  {rejectVisitTarget.requestedAction === "changes_requested" ? "Enter corrections requested for" : "Please provide a reason for rejecting"}{" "}
                  <strong>
                    {rejectVisitTarget.full_name ||
                      "this employee"}
                  </strong>
                  's field visit.
                </p>
              </div>
              <button
                type="button"
                style={styles.rejectModalClose}
                disabled={reviewSaving}
                onClick={() => {
                  setRejectVisitTarget(null);
                  setRejectRemark("");
                  setVisitError("");
                }}
              >
                ×
              </button>
            </div>
            <div style={styles.rejectVisitInfo}>
              <div>
                <span style={styles.rejectInfoLabel}>
                  Visit Type
                </span>
                <strong style={styles.rejectInfoValue}>
                  {rejectVisitTarget.visit_type || "-"}
                </strong>
              </div>
              <div>
                <span style={styles.rejectInfoLabel}>
                  Date
                </span>
                <strong style={styles.rejectInfoValue}>
                  {formatVisitDate(rejectVisitTarget.visit_date)}
                </strong>
              </div>
            </div>
            <label style={styles.rejectRemarkGroup}>
              <span>
                {rejectVisitTarget.requestedAction === "changes_requested" ? "Review Remark *" : "Rejection Reason *"}
              </span>
              <textarea
                autoFocus
                style={styles.rejectRemarkInput}
                placeholder={rejectVisitTarget.requestedAction === "changes_requested" ? "Explain which details should be corrected..." : "Enter the reason for rejection..."}
                value={rejectRemark}
                onChange={(event) => {
                  setRejectRemark(
                    event.target.value
                  );
                  if (visitError) {
                    setVisitError("");
                  }
                }}
              />
            </label>
            {visitError && (
              <div style={styles.rejectModalError}>
                {visitError}
              </div>
            )}
            <div style={styles.rejectModalFooter}>
              <button
                type="button"
                style={styles.rejectCancelButton}
                disabled={reviewSaving}
                onClick={() => {
                  setRejectVisitTarget(null);
                  setRejectRemark("");
                  setVisitError("");
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                style={{
                  ...styles.rejectConfirmButton,
                  ...(reviewSaving
                    ? styles.rejectButtonDisabled
                    : {}),
                }}
                disabled={reviewSaving}
                onClick={confirmRejectVisit}
              >
                {reviewSaving
                  ? "Sending..."
                  : rejectVisitTarget.requestedAction === "changes_requested" ? "Send for Review" : "Reject Visit"}
              </button>
            </div>
          </div>
        </div>
      )}
      {showVisitModal && (
        <div
          style={styles.visitModalOverlay}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowVisitModal(false);
            }
          }}
        >
          <div style={styles.visitModal}>
            <div style={styles.visitModalHeader}>
              <div>
                <h2 style={styles.visitModalTitle}>
                  Add Field Visit
                </h2>
                <p style={styles.sectionSubtitle}>
                  Add your sales, client or business visit.
                </p>
              </div>
              <button
                type="button"
                style={styles.visitCloseButton}
                onClick={() => setShowVisitModal(false)}
              >
                ×
              </button>
            </div>
            {visitError && (
              <div style={styles.errorBox}>{visitError}</div>
            )}
            <div style={styles.visitFormGrid}>
              <label style={styles.visitFormGroup}>
                <span>
                  Visitors / Team Members
                </span>
                <input
                  type="text"
                  placeholder="Search employee..."
                  value={visitorSearch}
                  onChange={(e) =>
                    setVisitorSearch(e.target.value)
                  }
                  style={styles.visitFormInput}
                />
                <div
                  style={{
                    border: "1px solid #d6dde8",
                    borderRadius: "12px",
                    padding: "10px",
                    maxHeight: "160px",
                    overflowY: "auto"
                  }}
                >
                  {
                    employees
                      .filter((emp) =>
                        emp.full_name
                          ?.toLowerCase()
                          .includes(
                            visitorSearch.toLowerCase()
                          )
                      )
                      .map((emp) => {
                        const checked =
                          selectedVisitors.includes(
                            Number(emp.user_id)
                          );
                        return (
                          <label
                            key={emp.user_id}
                            style={{
                              display: "flex",
                              gap: "10px",
                              padding: "7px",
                              fontWeight: 700
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                if (checked) {
                                  setSelectedVisitors(prev =>
                                    prev.filter(
                                      id => id !== Number(emp.user_id)
                                    )
                                  );
                                }
                                else {
                                  setSelectedVisitors(prev => [
                                    ...prev,
                                    Number(emp.user_id)
                                  ]);
                                }
                              }}
                            />
                            {emp.full_name}
                          </label>
                        )
                      })
                  }
                </div>
                <div
                  style={{
                    marginTop: "10px",
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "8px",
                    alignItems: "center",
                  }}
                >
                  {
                    selectedVisitors.map((id) => {
                      const employee = employees.find(
                        (emp) => Number(emp.user_id) === Number(id)
                      );
                      return (
                        <div
                          key={id}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            padding: "5px 10px",
                            borderRadius: "20px",
                            background: "#fff5f2",
                            border: "1px solid #ffd5c9",
                            color: "#ff5733",
                            fontSize: "12px",
                            fontWeight: 800,
                          }}
                        >
                          <span>
                            {employee?.full_name || "Employee"}
                          </span>
                          <button
                            type="button"
                            style={{
                              border: "none",
                              background: "transparent",
                              padding: 0,
                              margin: 0,
                              color: "#ff5733",
                              fontSize: "14px",
                              fontWeight: 900,
                              cursor: "pointer",
                              lineHeight: 1,
                            }}
                            onClick={() => {
                              setSelectedVisitors(prev =>
                                prev.filter(
                                  item => item !== id
                                )
                              );
                            }}
                          >
                            ×
                          </button>
                        </div>
                      )
                    })
                  }
                </div>
              </label>
              <label style={styles.visitFormGroup}>
                <span>Visit Type *</span>
                <select
                  style={styles.visitFormInput}
                  value={visitForm.visit_type}
                  onChange={(event) =>
                    setVisitForm((previous) => ({
                      ...previous,
                      visit_type: event.target.value,
                    }))
                  }
                >
                  <option value="Sales Visit">
                    Sales Visit
                  </option>
                  <option value="Exhibition Visit">
                    Exhibition Visit
                  </option>
                  <option value="Manufacturer Visit">
                    Manufacturer Visit
                  </option>
                  <option value="Document Visit">
                    Document Visit
                  </option>
                  <option value="Procurement Visit">
                    Procurement Visit
                  </option>
                </select>
              </label>
              <label style={styles.visitFormGroup}>
                <span>Date *</span>
                <input
                  type="date"
                  style={styles.visitFormInput}
                  value={visitForm.visit_date}
                  onChange={(event) =>
                    setVisitForm((previous) => ({
                      ...previous,
                      visit_date: event.target.value,
                    }))
                  }
                />
              </label>
              <label style={styles.visitFormGroup}>
                <span>End Date (Optional)</span>
                <input
                  type="date"
                  style={styles.visitFormInput}
                  min={visitForm.visit_date || undefined}
                  value={visitForm.end_date}
                  onChange={(event) =>
                    setVisitForm((previous) => ({
                      ...previous,
                      end_date: event.target.value,
                    }))
                  }
                />
              </label>
              <label style={styles.visitFormGroup}>
                <span>Duration *</span>
                <select
                  style={styles.visitFormInput}
                  value={visitForm.duration_type}
                  onChange={(event) => {
                    const value = event.target.value;
                    setVisitForm((previous) => ({
                      ...previous,
                      duration_type: value,
                      half_day_session:
                        value === "half_day"
                          ? previous.half_day_session
                          : "",
                    }));
                    setVisitError("");
                  }}
                >
                  <option value="full_day">
                    Full Day
                  </option>
                  <option value="half_day">
                    Half Day
                  </option>
                </select>
              </label>
              {visitForm.duration_type === "half_day" && (
                <label style={styles.visitFormGroup}>
                  <span>Half Day Session *</span>
                  <select
                    style={styles.visitFormInput}
                    value={visitForm.half_day_session}
                    onChange={(event) =>
                      setVisitForm((previous) => ({
                        ...previous,
                        half_day_session:
                          event.target.value,
                      }))
                    }
                  >
                    <option value="">
                      Select Half
                    </option>
                    <option value="first_half">
                      First Half
                    </option>
                    <option value="second_half">
                      Second Half
                    </option>
                  </select>
                </label>
              )}
            </div>
            <section style={styles.visitStopsSection}>
              <div style={styles.visitStopsHeader}>
                <div>
                  <strong>Visit Locations *</strong>
                  <div style={styles.visitFormatHint}>
                    Add each location in sequence. Description is required; time is optional.
                  </div>
                </div>
                <button
                  type="button"
                  style={styles.addVisitStopButton}
                  onClick={() =>
                    setVisitForm((previous) => ({
                      ...previous,
                      visit_stops: [
                        ...(Array.isArray(previous.visit_stops)
                          ? previous.visit_stops
                          : []),
                        createEmptyVisitStop(),
                      ],
                    }))
                  }
                >
                  + Add Location
                </button>
              </div>
              {(Array.isArray(visitForm.visit_stops)
                ? visitForm.visit_stops
                : []
              ).map((stop, index) => (
                <div
                  key={`admin-visit-stop-${index}`}
                  style={styles.visitStopCard}
                >
                  <div style={styles.visitStopCardHeader}>
                    <strong style={styles.visitStopTitle}>
                      Visit Location
                    </strong>
                    {visitForm.visit_stops.length > 1 && (
                      <button
                        type="button"
                        style={styles.removeVisitStopButton}
                        onClick={() =>
                          setVisitForm((previous) => ({
                            ...previous,
                            visit_stops: previous.visit_stops.filter(
                              (_, stopIndex) => stopIndex !== index
                            ),
                          }))
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div style={styles.visitStopGrid}>
                    <label style={styles.visitFormGroup}>
                      <span>Location *</span>
                      <input
                        type="text"
                        style={styles.visitFormInput}
                        placeholder="Example: Vashi, Navi Mumbai"
                        value={stop.location}
                        onChange={(event) =>
                          setVisitForm((previous) => ({
                            ...previous,
                            visit_stops: previous.visit_stops.map(
                              (item, stopIndex) =>
                                stopIndex === index
                                  ? {
                                      ...item,
                                      location: event.target.value,
                                    }
                                  : item
                            ),
                          }))
                        }
                      />
                    </label>
                    <label style={styles.visitFormGroup}>
                      <span>Visit Time</span>
                      <input
                        type="time"
                        style={styles.visitFormInput}
                        value={stop.visit_time || ""}
                        onChange={(event) =>
                          setVisitForm((previous) => ({
                            ...previous,
                            visit_stops: previous.visit_stops.map(
                              (item, stopIndex) =>
                                stopIndex === index
                                  ? {
                                      ...item,
                                      visit_time: event.target.value,
                                    }
                                  : item
                            ),
                          }))
                        }
                      />
                    </label>
                  </div>
                  <label style={styles.visitFormGroup}>
                    <span>Description / Purpose *</span>
                    <RichVisitEditor
                      style={styles.visitTextarea}
                      placeholder="What was discussed, checked or completed at this stop?"
                      value={stop.description}
                      onChange={(nextValue) =>
                        setVisitForm((previous) => ({
                          ...previous,
                          visit_stops: previous.visit_stops.map(
                            (item, stopIndex) =>
                              stopIndex === index
                                ? {
                                    ...item,
                                    description: nextValue,
                                  }
                                : item
                          ),
                        }))
                      }
                    />
                  </label>
                  <label style={styles.visitFormGroup}><span>Conclusion</span>
                    <RichVisitEditor style={styles.visitTextarea} value={stop.conclusion||""}
                      placeholder="Outcome of this location" onChange={value=>setVisitForm(previous=>({...previous,visit_stops:previous.visit_stops.map((x,i)=>i===index?{...x,conclusion:value}:x)}))}/>
                  </label>
                  <label style={styles.visitFormGroup}><span>Remark / Follow-up</span>
                    <RichVisitEditor style={styles.visitTextarea} value={stop.remark||""}
                      placeholder="Next action for this location" onChange={value=>setVisitForm(previous=>({...previous,visit_stops:previous.visit_stops.map((x,i)=>i===index?{...x,remark:value}:x)}))}/>
                  </label>
                  <label style={styles.visitFormGroup}><span>Documents (optional · max 5, up to 10 MB each)</span>
                    <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx"
                      onChange={event=>{const files=Array.from(event.target.files||[]);setVisitForm(previous=>({...previous,visit_stops:previous.visit_stops.map((x,i)=>i===index?{...x,pendingFiles:files}:x)}));}}/>
                  </label>
                </div>
              ))}
            </section>
            <div style={styles.visitModalFooter}>
              <button
                type="button"
                style={styles.visitCancelButton}
                onClick={() => setShowVisitModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                style={styles.visitSubmitButton}
                disabled={savingVisit}
                onClick={submitAdminVisit}
              >
                {savingVisit ? "Adding..." : "Add Visit"}
              </button>
            </div>
          </div>
        </div>
      )}
      {manageDocumentsVisit&&<div style={styles.visitModalOverlay}>
        <div style={{...styles.visitModal,maxHeight:"88vh",overflowY:"auto"}} role="dialog" aria-modal="true" aria-label="Field Visit Documents">
          <div style={styles.visitModalHeader}><h2 style={styles.visitModalTitle}>Field Visit Documents</h2>
            <button type="button" onClick={()=>setManageDocumentsVisit(null)}>Close</button></div>
          {getVisitStops(manageDocumentsVisit).map((stop,index)=><div key={stop.stop_id||index} style={{padding:12}}>
            <strong>{index+1}. {stop.location}</strong>
            {stop.stop_id?<FieldVisitDocuments stopId={stop.stop_id}
              canEdit={Number(manageDocumentsVisit.employee_id)===Number(myAttendance?.user_id)}/>:<div>No saved stop ID</div>}
          </div>)}
        </div>
      </div>}
    </div>
  );
};
const styles = {
  page: {
    width: "100%",
    flex: 1,
    minHeight: "100%",
    boxSizing: "border-box",
    margin: 0,
    padding: "18px 20px 32px",
  },
  errorBox: {
    background: "#fff1f2",
    color: "#b91c1c",
    border: "1px solid #fecdd3",
    borderRadius: "18px",
    padding: "16px 18px",
    fontSize: "15px",
    fontWeight: 800,
    marginBottom: "22px",
  },
  tabBlock: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    padding: "5px",
    marginBottom: "26px",
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: "16px",
    boxShadow: "0 8px 22px rgba(15, 23, 42, 0.05)",
  },
  tabButton: {
    border: "none",
    background: "transparent",
    color: "#64748b",
    borderRadius: "11px",
    padding: "13px 22px",
    fontSize: "14px",
    fontWeight: 900,
    cursor: "pointer",
    transition: "all 0.2s ease",
    minWidth: "155px",
  },
  activeTabButton: {
    border: "none",
    background: "#ff5733",
    color: "#ffffff",
    borderRadius: "11px",
    padding: "13px 22px",
    fontSize: "14px",
    fontWeight: 900,
    cursor: "pointer",
    minWidth: "155px",
    boxShadow: "0 7px 16px rgba(255, 87, 51, 0.22)",
  },
  contentBlock: {
    width: "100%",
    boxSizing: "border-box",
    background: "#ffffff",
    borderRadius: "28px",
    padding: "32px 38px",
    boxShadow: "0 18px 46px rgba(15, 23, 42, 0.07)",
  },
  myAttendanceHeader: {
    display: "grid",
    gridTemplateColumns: "96px 1fr",
    gap: "22px",
    alignItems: "center",
    marginBottom: "24px",
  },
  myAvatar: {
    width: "96px",
    height: "96px",
    borderRadius: "24px",
    background: "#ff5733",
    color: "#ffffff",
    display: "grid",
    placeItems: "center",
    fontSize: "34px",
    fontWeight: 900,
    boxShadow: "0 16px 34px rgba(255, 87, 51, 0.25)",
  },
  myDetails: {
    minWidth: 0,
  },
  smallLabel: {
    margin: "0 0 8px",
    color: "#ff5733",
    fontSize: "14px",
    fontWeight: 900,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  myName: {
    margin: "0 0 6px",
    color: "#111827",
    fontSize: "32px",
    fontWeight: 900,
    lineHeight: 1.15,
  },
  myEmail: {
    margin: "0 0 8px",
    color: "#64748b",
    fontSize: "16px",
    fontWeight: 900,
    overflowWrap: "anywhere",
  },
  myDepartment: {
    display: "inline-flex",
    alignItems: "center",
    background: "#fff1ed",
    color: "#ff5733",
    borderRadius: "999px",
    padding: "8px 16px",
    maxwidth: "auto",
    flex: 1,
  },
  myDepartmentText: {
    color: "#ff5733",
    fontSize: "16px",
    fontWeight: 900,
    lineHeight: 1,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  myStatsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
    gap: "14px",
    marginBottom: "30px",
  },
  summaryBox: {
    background: "#f8fafc",
    border: "1px solid #e5e7eb",
    borderRadius: "18px",
    padding: "18px",
    minHeight: "92px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    gap: "8px",
  },
  summaryLabel: {
    color: "#64748b",
    fontSize: "13px",
    fontWeight: 900,
  },
  summaryValue: {
    color: "#111827",
    fontSize: "28px",
    fontWeight: 900,
    lineHeight: 1,
  },
  compactSummaryBox: {
    background: "#f8fafc",
    border: "1px solid #e5e7eb",
    borderRadius: "16px",
    padding: "12px 10px",
    minHeight: "86px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    gap: "8px",
    minWidth: 0,
  },
  compactSummaryLabel: {
    color: "#64748b",
    fontSize: "11px",
    fontWeight: 900,
    lineHeight: 1.15,
    wordBreak: "normal",
    whiteSpace: "normal",
  },
  compactSummaryValue: {
    color: "#111827",
    fontSize: "24px",
    fontWeight: 900,
    lineHeight: 1,
  },
  sectionTitleRow: {
    marginBottom: "20px",
  },
  employeeSummaryHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "20px",
  },
  searchRow: {
    display: "flex",
    alignItems: "center",
    gap: "18px",
    marginBottom: "24px",
  },
  refreshButton: {
    border: "none",
    background: "#ff5733",
    color: "#ffffff",
    borderRadius: "14px",
    padding: "12px 24px",
    fontSize: "14px",
    fontWeight: 900,
    cursor: "pointer",
    boxShadow: "0 10px 22px rgba(255,87,51,0.22)",
  },
  totalBadge: {
    background: "#111827",
    color: "#ffffff",
    borderRadius: "999px",
    padding: "12px 20px",
    fontSize: "15px",
    fontWeight: 900,
    whiteSpace: "nowrap",
  },
  sectionTitle: {
    margin: "0 0 8px",
    color: "#111827",
    fontSize: "30px",
    fontWeight: 900,
  },
  sectionSubtitle: {
    margin: 0,
    color: "#64748b",
    fontSize: "15px",
    fontWeight: 700,
    lineHeight: 1.45,
  },
  searchInput: {
    width: "auto",
    flex: 1,
    height: "58px",
    border: "1.5px solid #cbd5e1",
    borderRadius: "16px",
    background: "#ffffff",
    padding: "0 22px",
    fontSize: "16px",
    fontWeight: 800,
    color: "#111827",
    outline: "none",
    marginBottom: "24px",
    boxSizing: "border-box",
  },
  tableBlock: {
    width: "100%",
    overflowX: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
  },
  th: {
    textAlign: "left",
    color: "#64748b",
    background: "#f8fafc",
    padding: "16px",
    fontSize: "14px",
    fontWeight: 900,
    whiteSpace: "nowrap",
  },
  td: {
    borderTop: "1px solid #eef2f7",
    padding: "16px",
    color: "#111827",
    fontSize: "14px",
    fontWeight: 800,
    whiteSpace: "nowrap",
  },
  statusBadge: {
    borderRadius: "999px",
    padding: "7px 12px",
    fontSize: "12px",
    fontWeight: 900,
    textAlign: "center",
    display: "inline-block",
  },
  presentBadge: {
    background: "#dcfce7",
    color: "#15803d",
  },
  absentBadge: {
    background: "#fee2e2",
    color: "#b91c1c",
  },
  lateBadge: {
    background: "#fef3c7",
    color: "#b45309",
  },
  leaveBadge: {
    background: "#e0f2fe",
    color: "#0369a1",
  },
  employeeGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: "22px",
  },
  employeeCard: {
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: "24px",
    padding: "24px",
    boxShadow: "0 12px 30px rgba(15, 23, 42, 0.05)",
    minWidth: 0,
    overflow: "hidden",
  },
  employeeTop: {
    display: "grid",
    gridTemplateColumns: "64px minmax(0, 1fr)",
    gap: "16px",
    alignItems: "center",
    marginBottom: "22px",
  },
  employeeAvatar: {
    width: "64px",
    height: "64px",
    borderRadius: "16px",
    background: "#111827",
    color: "#ffffff",
    display: "grid",
    placeItems: "center",
    fontSize: "22px",
    fontWeight: 900,
    flexShrink: 0,
  },
  employeeInfo: {
    minWidth: 0,
  },
  employeeName: {
    margin: "0 0 6px",
    color: "#111827",
    fontSize: "22px",
    fontWeight: 900,
    lineHeight: 1.2,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  employeeEmail: {
    margin: "0 0 6px",
    color: "#64748b",
    fontSize: "14px",
    fontWeight: 800,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  employeeDepartment: {
    display: "inline-flex",
    alignItems: "center",
    background: "#fff1ed",
    color: "#ff5733",
    borderRadius: "999px",
    padding: "7px 13px",
    fontSize: "14px",
    fontWeight: 900,
    maxwidth: "auto",
    flex: 1,
    textTransform: "uppercase",
    letterSpacing: "0.03em",
  },
  employeeStatsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
    gap: "10px",
    marginBottom: "16px",
  },
  employeeBottom: {
    color: "#111827",
    fontSize: "14px",
    fontWeight: 800,
  },
  emptyBox: {
    border: "1px dashed #cbd5e1",
    borderRadius: "16px",
    padding: "28px",
    textAlign: "center",
    color: "#94a3b8",
    fontWeight: 900,
    background: "#f8fafc",
  },
  visitHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "18px",
    marginBottom: "22px",
  },
  visitHeaderActions: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
  },
  outlineVisitButton: {
    border: "1px solid #ff5733",
    background: "#ffffff",
    color: "#ff5733",
    borderRadius: "14px",
    padding: "12px 20px",
    fontSize: "14px",
    fontWeight: 900,
    cursor: "pointer",
  },
  visitSwitch: {
    display: "inline-flex",
    gap: "4px",
    padding: "4px",
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
    borderRadius: "14px",
    marginBottom: "24px",
  },
  visitSwitchButton: {
    border: "none",
    background: "transparent",
    color: "#64748b",
    borderRadius: "10px",
    padding: "11px 20px",
    fontWeight: 900,
    cursor: "pointer",
  },
  visitSwitchActive: {
    background: "#ffffff",
    color: "#ff5733",
    boxShadow: "0 5px 14px rgba(15, 23, 42, 0.08)",
  },
  visitSuccessBox: {
    background: "#dcfce7",
    color: "#166534",
    border: "1px solid #bbf7d0",
    borderRadius: "14px",
    padding: "13px 16px",
    fontWeight: 800,
    marginBottom: "20px",
  },
  visitStatsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
    gap: "14px",
    marginBottom: "26px",
  },
  visitSubHeader: {
    marginBottom: "14px",
  },
  visitSubTitle: {
    margin: "0 0 5px",
    color: "#111827",
    fontSize: "20px",
    fontWeight: 900,
  },
  visitTableBox: {
    border: "1px solid #e5e7eb",
    borderRadius: "18px",
    overflowX: "auto",
    marginBottom: "24px",
  },
  visitFilterRow: {
    display: "grid",
    gridTemplateColumns: "1fr 220px",
    gap: "14px",
    marginBottom: "20px",
  },
  visitSearchInput: {
    height: "54px",
    border: "1px solid #d6dde8",
    borderRadius: "14px",
    padding: "0 16px",
    outline: "none",
    fontSize: "14px",
    fontWeight: 700,
  },
  visitStatusSelect: {
    height: "54px",
    border: "1px solid #d6dde8",
    borderRadius: "14px",
    padding: "0 14px",
    background: "#ffffff",
    outline: "none",
    fontWeight: 800,
  },
  visitTextTd: {
    borderTop: "1px solid #eef2f7",
    padding: "16px",
    color: "#111827",
    fontSize: "14px",
    fontWeight: 700,
    whiteSpace: "normal",
    minWidth: "150px",
    maxWidth: "260px",
  },
  visitStatusBadge: {
    display: "inline-flex",
    borderRadius: "999px",
    padding: "7px 12px",
    fontSize: "12px",
    fontWeight: 900,
  },
  visitApproved: {
    background: "#dcfce7",
    color: "#166534",
  },
  visitPending: {
    background: "#fef3c7",
    color: "#92400e",
  },
  visitRejected: {
    background: "#fee2e2",
    color: "#b91c1c",
  },
  visitActionButtons: {
    display: "flex",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: "7px",
    whiteSpace: "nowrap",
  },
  approveVisitButton: {
    border: "none",
    background: "#16a34a",
    color: "#ffffff",
    borderRadius: "9px",
    padding: "8px 11px",
    fontWeight: 900,
    cursor: "pointer",
  },
  rejectVisitButton: {
    border: "none",
    background: "#ef4444",
    color: "#ffffff",
    borderRadius: "9px",
    padding: "8px 11px",
    fontWeight: 900,
    cursor: "pointer",
  },
  reviewedVisitText: {
    color: "#64748b",
    fontSize: "12px",
    fontWeight: 800,
  },
  rejectModalOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 10000,
    background: "rgba(15, 23, 42, 0.55)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "22px",
  },
  rejectModal: {
    width: "min(520px, 94vw)",
    background: "#ffffff",
    borderRadius: "22px",
    padding: "26px",
    boxSizing: "border-box",
    boxShadow:
      "0 30px 80px rgba(15, 23, 42, 0.28)",
  },
  rejectModalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "18px",
    marginBottom: "20px",
  },
  rejectModalTitle: {
    margin: "0 0 7px",
    color: "#111827",
    fontSize: "23px",
    fontWeight: 900,
  },
  rejectModalSubtitle: {
    margin: 0,
    color: "#64748b",
    fontSize: "14px",
    fontWeight: 700,
    lineHeight: 1.5,
  },
  rejectModalClose: {
    width: "38px",
    height: "38px",
    flexShrink: 0,
    border: "none",
    borderRadius: "10px",
    background: "#f1f5f9",
    color: "#475569",
    fontSize: "22px",
    fontWeight: 700,
    cursor: "pointer",
  },
  rejectVisitInfo: {
    display: "grid",
    gridTemplateColumns:
      "repeat(2, minmax(0, 1fr))",
    gap: "12px",
    padding: "14px",
    marginBottom: "18px",
    background: "#f8fafc",
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
  },
  rejectInfoLabel: {
    display: "block",
    marginBottom: "4px",
    color: "#94a3b8",
    fontSize: "11px",
    fontWeight: 900,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  rejectInfoValue: {
    color: "#111827",
    fontSize: "13px",
    fontWeight: 900,
  },
  rejectRemarkGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    color: "#111827",
    fontSize: "13px",
    fontWeight: 900,
  },
  rejectRemarkInput: {
    width: "100%",
    minHeight: "120px",
    boxSizing: "border-box",
    border: "1.5px solid #cbd5e1",
    borderRadius: "13px",
    padding: "13px 14px",
    outline: "none",
    resize: "vertical",
    fontFamily: "inherit",
    fontSize: "14px",
    color: "#111827",
    background: "#ffffff",
  },
  rejectModalError: {
    marginTop: "10px",
    padding: "10px 12px",
    borderRadius: "10px",
    background: "#fff1f2",
    color: "#b91c1c",
    fontSize: "12px",
    fontWeight: 800,
  },
  rejectModalFooter: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
    marginTop: "22px",
    paddingTop: "18px",
    borderTop: "1px solid #e5e7eb",
  },
  rejectCancelButton: {
    height: "44px",
    padding: "0 20px",
    border: "1px solid #d1d5db",
    borderRadius: "11px",
    background: "#ffffff",
    color: "#374151",
    fontWeight: 900,
    cursor: "pointer",
  },
  rejectConfirmButton: {
    height: "44px",
    padding: "0 22px",
    border: "none",
    borderRadius: "11px",
    background: "#ef4444",
    color: "#ffffff",
    fontWeight: 900,
    cursor: "pointer",
  },
  rejectButtonDisabled: {
    opacity: 0.6,
    cursor: "not-allowed",
  },
  visitModalOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 9999,
    background: "rgba(15, 23, 42, 0.55)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "22px",
  },
  visitModal: {
    width: "min(780px, 95vw)",
    maxHeight: "90vh",
    overflowY: "auto",
    background: "#ffffff",
    borderRadius: "24px",
    padding: "26px",
    boxShadow: "0 30px 80px rgba(15, 23, 42, 0.25)",
  },
  visitModalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "16px",
    marginBottom: "20px",
  },
  visitModalTitle: {
    margin: "0 0 6px",
    color: "#111827",
    fontSize: "25px",
    fontWeight: 900,
  },
  visitCloseButton: {
    width: "40px",
    height: "40px",
    border: "none",
    borderRadius: "11px",
    background: "#f1f5f9",
    color: "#111827",
    fontSize: "24px",
    cursor: "pointer",
  },
  visitFormGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: "14px",
  },
  visitFormGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    marginBottom: "15px",
    color: "#111827",
    fontSize: "13px",
    fontWeight: 900,
  },
  visitFormInput: {
    width: "100%",
    height: "48px",
    boxSizing: "border-box",
    border: "1px solid #d6dde8",
    borderRadius: "12px",
    padding: "0 13px",
    background: "#ffffff",
    outline: "none",
  },
  visitTextarea: {
    width: "100%",
    minHeight: "105px",
    boxSizing: "border-box",
    border: "1px solid #d6dde8",
    borderRadius: "12px",
    padding: "13px",
    outline: "none",
    resize: "vertical",
    fontFamily: "inherit",
  },
  visitStopsSection: {
    marginBottom: "18px",
  },
  visitStopsHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "14px",
    marginBottom: "12px",
  },
  visitFormatHint: {
    marginTop: "4px",
    color: "#64748b",
    fontSize: "12px",
    fontWeight: 700,
    lineHeight: 1.45,
  },
  addVisitStopButton: {
    border: "1px solid #ff5733",
    background: "#ffffff",
    color: "#ff5733",
    borderRadius: "10px",
    padding: "9px 12px",
    fontSize: "12px",
    fontWeight: 900,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  visitStopCard: {
    border: "1px solid #e2e8f0",
    borderRadius: "16px",
    background: "#f8fafc",
    padding: "16px",
    marginBottom: "12px",
  },
  visitStopCardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px",
    marginBottom: "12px",
  },
  visitStopTitle: {
    color: "#111827",
    fontSize: "14px",
    fontWeight: 900,
  },
  removeVisitStopButton: {
    border: "none",
    background: "#fee2e2",
    color: "#b91c1c",
    borderRadius: "9px",
    padding: "7px 10px",
    fontSize: "11px",
    fontWeight: 900,
    cursor: "pointer",
  },
  visitStopGrid: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) 180px",
    gap: "12px",
  },
  visitJourneyCompact: {
    display: "grid",
    gap: "7px",
    marginTop: "7px",
    maxHeight: "190px",
    overflowY: "auto",
    overscrollBehavior: "contain",
    minWidth: 0,
  },
  visitStopCompact: {
    overflowWrap: "anywhere",
    whiteSpace: "normal",
    padding: "7px 9px",
    borderRadius: "9px",
    background: "#f8fafc",
    color: "#475569",
    fontSize: "12px",
    fontWeight: 700,
    lineHeight: 1.45,
  },
  visitOutcomeCompact: {
    display: "grid",
    gap: "7px",
    marginTop: "8px",
    paddingTop: "8px",
    borderTop: "1px solid #eef2f7",
    color: "#334155",
    fontSize: "12px",
    lineHeight: 1.45,
  },
  visitModalFooter: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
    paddingTop: "16px",
    borderTop: "1px solid #e5e7eb",
  },
  visitCancelButton: {
    height: "44px",
    padding: "0 20px",
    border: "1px solid #d1d5db",
    borderRadius: "11px",
    background: "#ffffff",
    color: "#111827",
    fontWeight: 900,
    cursor: "pointer",
  },
  visitSubmitButton: {
    height: "44px",
    padding: "0 22px",
    border: "none",
    borderRadius: "11px",
    background: "#ff5733",
    color: "#ffffff",
    fontWeight: 900,
    cursor: "pointer",
  },
  actionSection: {
    marginBottom: "28px",
  },
  actionSectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "16px",
    marginBottom: "14px",
  },
  actionSectionTitle: {
    margin: "0 0 5px",
    color: "#111827",
    fontSize: "22px",
    fontWeight: 900,
  },
  actionCount: {
    background: "#fff7ed",
    color: "#ea580c",
    border: "1px solid #fed7aa",
    borderRadius: "999px",
    padding: "8px 14px",
    fontSize: "13px",
    fontWeight: 900,
    whiteSpace: "nowrap",
  },
  noActionBox: {
    padding: "24px",
    textAlign: "center",
    color: "#15803d",
    background: "#f0fdf4",
    fontSize: "14px",
    fontWeight: 900,
  },
  actionTh: {
    textAlign: "right",
    color: "#64748b",
    background: "#f8fafc",
    padding: "16px",
    fontSize: "13px",
    fontWeight: 900,
    whiteSpace: "nowrap",
    width: "190px",
  },
  actionTd: {
    borderTop: "1px solid #eef2f7",
    padding: "16px",
    textAlign: "right",
    width: "190px",
    verticalAlign: "middle",
  },
  visitDetailsTd: {
    borderTop: "1px solid #eef2f7",
    padding: "12px",
    color: "#111827",
    verticalAlign: "top",
    width: "40%",
    overflowWrap: "anywhere",
  },
  visitTypeText: {
    display: "block",
    color: "#111827",
    fontSize: "14px",
    fontWeight: 900,
    marginBottom: "6px",
  },
  visitDetailLine: {
    color: "#475569",
    fontSize: "13px",
    fontWeight: 700,
    lineHeight: 1.5,
  },
  visitReasonText: {
    color: "#111827",
    fontSize: "13px",
    fontWeight: 800,
    marginTop: "5px",
    lineHeight: 1.45,
  },
  visitSecondaryText: {
    marginTop: "4px",
    color: "#94a3b8",
    fontSize: "11px",
    fontWeight: 700,
  },
  reviewRemark: {
    marginTop: "6px",
    color: "#64748b",
    fontSize: "12px",
    fontWeight: 400,
    lineHeight: 1.5,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
  },
  allVisitsHeader: {
    marginBottom: "14px",
  },
  employeeVisitSummarySection: {
    marginTop: "30px",
  },
  myVisitOverview: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "20px",
    padding: "20px 22px",
    marginBottom: "18px",
    background: "#f8fafc",
    border: "1px solid #e5e7eb",
    borderRadius: "18px",
  },
  myVisitTitle: {
    margin: "0 0 5px",
    color: "#111827",
    fontSize: "20px",
    fontWeight: 900,
  },
  myVisitCount: {
    minWidth: "145px",
    padding: "12px 18px",
    borderRadius: "14px",
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: "4px",
  },
  myVisitSearchRow: {
    marginBottom: "18px",
  },
  myVisitSearchInput: {
    width: "100%",
    height: "52px",
    boxSizing: "border-box",
    border: "1px solid #d6dde8",
    borderRadius: "14px",
    padding: "0 18px",
    background: "#ffffff",
    color: "#111827",
    outline: "none",
    fontSize: "14px",
    fontWeight: 700,
  },
  myVisitTableCard: {
    border: "1px solid #e5e7eb",
    borderRadius: "18px",
    overflow: "hidden",
    background: "#ffffff",
  },
  myVisitEmpty: {
    minHeight: "220px",
    padding: "34px 20px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    background: "#fbfcfe",
  },
  myVisitEmptyIcon: {
    width: "46px",
    height: "46px",
    borderRadius: "14px",
    display: "grid",
    placeItems: "center",
    marginBottom: "12px",
    background: "#fff1ed",
    color: "#ff5733",
    fontSize: "23px",
    fontWeight: 900,
  },
  myVisitEmptyTitle: {
    margin: "0 0 6px",
    color: "#111827",
    fontSize: "17px",
    fontWeight: 900,
  },
  myVisitEmptyText: {
    margin: "0 0 18px",
    color: "#64748b",
    fontSize: "13px",
    fontWeight: 700,
  },
  myVisitEmptyButton: {
    height: "42px",
    padding: "0 18px",
    border: "none",
    borderRadius: "11px",
    background: "#ff5733",
    color: "#ffffff",
    fontSize: "13px",
    fontWeight: 900,
    cursor: "pointer",
  },
  myVisitDateTd: {
    borderTop: "1px solid #eef2f7",
    padding: "18px",
    color: "#111827",
    fontSize: "14px",
    width: "180px",
    verticalAlign: "top",
  },
  myVisitDetailsTd: {
    borderTop: "1px solid #eef2f7",
    padding: "18px",
    color: "#111827",
    verticalAlign: "top",
  },
  myVisitType: {
    fontSize: "15px",
    fontWeight: 900,
    color: "#111827",
    marginBottom: "5px",
  },
  myVisitMeta: {
    color: "#64748b",
    fontSize: "13px",
    fontWeight: 800,
    marginBottom: "4px",
  },
  myVisitLocation: {
    color: "#334155",
    fontSize: "13px",
    fontWeight: 800,
    marginBottom: "5px",
  },
  myVisitReason: {
    color: "#64748b",
    fontSize: "13px",
    fontWeight: 700,
  },
  recordedBadge: {
    display: "inline-flex",
    padding: "7px 13px",
    borderRadius: "999px",
    background: "#e8f7ee",
    color: "#15803d",
    fontSize: "12px",
    fontWeight: 900,
  },
};
export default AdminAttendance;
