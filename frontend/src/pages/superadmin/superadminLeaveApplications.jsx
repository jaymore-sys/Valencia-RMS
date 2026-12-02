import { getEffectiveLeaveStatus } from "../../utils/effectiveLeaveStatus";
import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Check,
  Eye,
  RefreshCw,
  X,
  XCircle,
} from "lucide-react";

import api from "../../api/axios";
import { useIsPhone } from "../../components/ReadMoreText";

// phones show the list in pages of this size ("Show more" adds another page)
const PHONE_PAGE_SIZE = 20;

const SuperadminLeaveApplications = () => {
  const [applications, setApplications] =
    useState([]);

  const [summary, setSummary] =
    useState({
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
    });

  

  const [filter, setFilter] = useState(new URLSearchParams(window.location.search).get("status") === "pending" ? "pending" : "all");

  const [selectedLeave, setSelectedLeave] =
    useState(null);

  const [showModal, setShowModal] =
    useState(false);

  const [reviewRemark, setReviewRemark] =
    useState("");

  const [confirmation, setConfirmation] =
    useState(null);

  const [loading, setLoading] =
    useState(true);

  const [reviewing, setReviewing] =
    useState(false);

  const [error, setError] =
    useState("");

  const [modalError, setModalError] =
    useState("");

  const [success, setSuccess] =
    useState("");

  const formatDate = (value) => {
    if (!value) return "-";

    const clean =
      String(value).slice(0, 10);

    const parts =
      clean.split("-");

    if (parts.length !== 3) {
      return clean;
    }

    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  };

  const formatDateTime = (value) => {
    if (!value) return "-";

    const text =
      String(value);

    const date =
      text.slice(0, 10);

    const time =
      text.includes(" ")
        ? text.split(" ")[1]?.slice(
            0,
            5
          )
        : "";

    return `${formatDate(date)}${
      time ? ` · ${time}` : ""
    }`;
  };

  const formatDays = (value) => {
    const number =
      Number(value || 0);

    return Number.isInteger(number)
      ? String(number)
      : number.toFixed(1);
  };

  const getLeaveLabel = (type) => {
  if (type === "sick") return "Sick Leave";
  if (type === "casual") return "Casual Leave";
  if (type === "mandatory") return "Privileged Leave";
  if (type === "festival") return "Festival Leave";

  return type || "-";
};

const getStatusLabel = (leave) => {
  if (String(leave?.revert_status || "").toLowerCase() === "pending") {
    return "Reversal Pending";
  }
  const status = getEffectiveLeaveStatus(leave);

  if (
    status === "pending" &&
    Number(
      leave?.escalated_for_approval
    ) === 1
  ) {
    return "Pending – Escalated";
  }

  return (
    status.charAt(0).toUpperCase() +
    status.slice(1)
  );
};

  const getDurationLabel = (
    leave
  ) => {
    if (
      leave.duration_type ===
        "half_day" ||
      Number(
        leave.total_days
      ) === 0.5
    ) {
      if (
        leave.half_day_session === "first_half"
      ) {
        return "Half Day · First Half";
      }

      if (
        leave.half_day_session === "second_half"
      ) {
        return "Half Day · Second Half";
      }

      return "Half Day";
    }

    return "Full Day";
  };

  const fetchLeaves = async () => {
    try {
      setLoading(true);
      setError("");

      const response =
        await api.get(
          "/superadmin/leaves"
        );

      setApplications(
        Array.isArray(
          response.data
            ?.applications
        )
          ? response.data
              .applications
          : []
      );

      setSummary({
        total:
          Number(
            response.data
              ?.summary?.total ||
              0
          ),

        pending:
          Number(
            response.data
              ?.summary?.pending ||
              0
          ),

        approved:
          Number(
            response.data
              ?.summary?.approved ||
              0
          ),

        rejected:
          Number(
            response.data
              ?.summary?.rejected ||
              0
          ),
      });
    } catch (err) {
      console.error(
        "Fetch admin leaves error:",
        err
      );

      setError(
        err?.response?.data
          ?.sqlMessage ||
          err?.response?.data
            ?.error ||
          err?.response?.data
            ?.message ||
          "Failed to load leave applications."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaves();
  }, []);

  const phone = useIsPhone();
  const [visibleCount, setVisibleCount] =
    useState(PHONE_PAGE_SIZE);

  // employees / admins / escalated are shown separately
  const [group, setGroup] = useState(() => { const g = new URLSearchParams(window.location.search).get("group"); return ["all", "escalated"].includes(g) ? g : "employees"; });

  useEffect(() => {
    setVisibleCount(PHONE_PAGE_SIZE);
  }, [filter, group]);

  const groupOf = (application) => {
    if (
      Number(application.escalated_for_approval) === 1 ||
      application.escalated_for_approval === true
    ) {
      return "escalated";
    }

    const role = String(
      application.applicant_role || ""
    ).toLowerCase();

    return role === "admin" || role === "administrator"
      ? "admins"
      : "employees";
  };

  const groupedApplications = useMemo(
    () => ({
      all: applications,
      employees: applications.filter((a) => groupOf(a) === "employees"),
      admins: applications.filter((a) => groupOf(a) === "admins"),
      escalated: applications.filter((a) => groupOf(a) === "escalated"),
    }),
    [applications]
  );

  const groupApplications = groupedApplications[group] || [];

  const filteredApplications =
    useMemo(() => {
      if (filter === "all") {
        return groupApplications;
      }

      return groupApplications.filter(
        (application) =>
          getEffectiveLeaveStatus(application) ===
          filter && (filter !== "pending" || String(application.revert_status || "none").toLowerCase() !== "approved")
      );
    }, [
      groupApplications,
      filter,
    ]);

  const shownApplications = phone
    ? filteredApplications.slice(0, visibleCount)
    : filteredApplications;

  /*
  ================================================
  CALCULATE CURRENT EMPLOYEE BALANCE
  FROM ALL APPLICATIONS LOADED FOR ADMIN
  ================================================
  */
  const selectedBalance =
    useMemo(() => {
      if (!selectedLeave) {
        return null;
      }

      const employeeId =
        Number(
          selectedLeave.employee_id
        );

      const leaveType =
  selectedLeave.leave_type;

if (
  leaveType === "unpaid"
) {
  return null;
}

const leaveYear =
  Number(
    String(
      selectedLeave.start_date ||
        ""
    ).slice(0, 4)
  ) ||
  new Date().getFullYear();

const currentYear =
  new Date().getFullYear();

const currentMonth =
  new Date().getMonth() + 1;

let earned = 0;

if (leaveType === "sick") {
  earned =
    leaveYear >= 2027
      ? 7
      : 2;
} else if (leaveType === "casual") {
  earned =
    leaveYear >= 2027
      ? 7
      : 2;
} else if (leaveType === "festival") {
  earned =
    leaveYear >= 2027
      ? 4
      : 2;
} else if (leaveType === "mandatory") {
  if (leaveYear === 2026) {
    const monthsEarned =
      currentYear > 2026
        ? 4
        : Math.max(
            0,
            currentMonth - 8
          );

    earned = Math.min(
      6,
      monthsEarned * 1.5
    );
  } else {
    const monthsEarned =
      leaveYear < currentYear
        ? 12
        : currentMonth;

    earned = Math.min(
      18,
      monthsEarned * 1.5
    );
  }
}

      const matching =
        applications.filter(
          (application) =>
            Number(
              application.employee_id
            ) === employeeId &&
            application.leave_type ===
              leaveType &&
            Number(
              String(
                application.start_date ||
                  ""
              ).slice(0, 4)
            ) === leaveYear
        );

      const used =
        matching
          .filter(
            (item) =>
              getEffectiveLeaveStatus(item) ===
              "approved"
          )
          .reduce(
            (total, item) =>
              total +
              Number(
                item.total_days ||
                  0
              ),
            0
          );

      const pending =
        matching
          .filter(
            (item) =>
              getEffectiveLeaveStatus(item) ===
              "pending"
          )
          .reduce(
            (total, item) =>
              total +
              Number(
                item.total_days ||
                  0
              ),
            0
          );

      const available =
        Math.max(
          0,
          earned -
            used -
            pending
        );

      const requestDays =
        Number(
          selectedLeave.total_days ||
            0
        );

      const selectedIsPending =
        getEffectiveLeaveStatus(selectedLeave) ===
        "pending";

      return {
        earned,
        used,
        pending,
        available,

        afterApprovalUsed:
          selectedIsPending
            ? used +
              requestDays
            : used,

        afterApprovalPending:
          selectedIsPending
            ? Math.max(
                0,
                pending -
                  requestDays
              )
            : pending,

        /*
        Request is already reserved
        while pending, therefore
        available normally stays the same
        after approval.
        */
        afterApprovalAvailable:
          available,
      };
    }, [
      selectedLeave,
      applications,
    ]);

  const openDetails = (
    leave
  ) => {
    setSelectedLeave(leave);

    setReviewRemark(
      leave.review_remark || ""
    );

    setModalError("");
    setConfirmation(null);
  };

  const closeDetails = () => {
    if (reviewing) return;

    setSelectedLeave(null);
    setReviewRemark("");
    setModalError("");
    setConfirmation(null);
  };

  const requestReview = (
    action
  ) => {
    setModalError("");

    if (
      action === "rejected" &&
      !reviewRemark.trim()
    ) {
      setModalError(
        "Please enter a reason before rejecting this leave application."
      );

      return;
    }

    setConfirmation(action);
  };

  const confirmReview =
    async () => {
      if (
        !selectedLeave ||
        !confirmation
      ) {
        return;
      }

      try {
        setReviewing(true);
        setModalError("");

        const response =
          await api.patch(
            `/superadmin/leaves/${selectedLeave.leave_id}/status`,
            {
              status:
                confirmation,

              review_remark:
                reviewRemark.trim(),
            }
          );

        setSuccess(
          response.data?.message ||
            (confirmation ===
            "approved"
              ? "Leave approved successfully."
              : "Leave rejected successfully.")
        );

        setConfirmation(null);
        setSelectedLeave(null);
        setReviewRemark("");

        await fetchLeaves();
      } catch (err) {
        console.error(
          "Review leave error:",
          err
        );

        setConfirmation(null);

        setModalError(
          err?.response?.data
            ?.sqlMessage ||
            err?.response?.data
              ?.error ||
            err?.response?.data
              ?.message ||
            "Failed to review leave application."
        );
      } finally {
        setReviewing(false);
      }
    };

  const countStatus = (list, status) =>
    list.filter(
      (a) =>
        getEffectiveLeaveStatus(a) === status
    ).length;

  const cards = [
    {
      key: "total",
      label: "Total",
      value: groupApplications.length,
    },

    {
      key: "pending",
      label: "Pending",
      value: countStatus(groupApplications, "pending"),
    },

    {
      key: "approved",
      label: "Approved",
      value: countStatus(groupApplications, "approved"),
    },

    {
      key: "rejected",
      label: "Rejected",
      value: countStatus(groupApplications, "rejected"),
    },
  ];

  const groupTabs = [
    { id: "all", label: "All Applicants" },
    { id: "employees", label: "Employees" },
    { id: "admins", label: "Admins" },
    { id: "escalated", label: "Escalated" },
  ];

  
// OPEN_LEAVE_AUTO_POPUP
useEffect(() => {

  const pendingLeave =
    new URLSearchParams(window.location.search)
      .get("openLeave")
      ||
      localStorage.getItem("openLeaveAfterLogin");

  if (
    pendingLeave &&
    applications.length
  ) {

    const found =
      applications.find(
        (item) =>
          String(item.leave_id) ===
          String(pendingLeave)
      );

    if(found){

      setGroup(groupOf(found));
      setSelectedLeave(found);
      setShowModal(true);

      localStorage.removeItem(
        "openLeaveAfterLogin"
      );

      window.history.replaceState(
        {},
        document.title,
        window.location.pathname
      );
    }

  }

},[applications]);
// END OPEN_LEAVE_AUTO_POPUP

return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>
            Leave Applications
          </h1>

          <p style={styles.subtitle}>
            Review and manage leave requests from all employees.
          </p>
        </div>

        <button
          type="button"
          style={styles.refreshBtn}
          onClick={fetchLeaves}
          disabled={loading}
        >
          <RefreshCw size={18} />

          {loading
            ? "Refreshing..."
            : "Refresh"}
        </button>
      </div>

      {error && (
        <div style={styles.errorBox}>
          {error}
        </div>
      )}

      {success && (
        <div style={styles.successBox}>
          {success}
        </div>
      )}

      <div
        role="tablist"
        aria-label="Leave applications by applicant"
        style={styles.groupTabs}
      >
        {groupTabs.map((tab) => {
          const list = groupedApplications[tab.id];
          const pending = countStatus(list, "pending");

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={group === tab.id}
              style={
                group === tab.id
                  ? styles.activeGroupTab
                  : styles.groupTab
              }
              onClick={() => {
                setGroup(tab.id);
                setFilter("all");
              }}
            >
              {tab.label}
              <span style={styles.groupTabCount}>
                {list.length}
              </span>
              {pending > 0 && (
                <span style={styles.groupTabPending}>
                  {pending} pending
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div style={styles.summaryGrid}>
        {cards.map((card) => (
          <div
            key={card.key}
            style={styles.summaryCard}
          >
            <strong
              style={
                styles.summaryNumber
              }
            >
              {card.value}
            </strong>

            <span
              style={
                styles.summaryLabel
              }
            >
              {card.label}
            </span>
          </div>
        ))}
      </div>

      <section style={styles.section}>
        <div style={styles.toolbar}>
          <div>
            <h2 style={styles.sectionTitle}>
  {group === "escalated"
    ? "Escalated Leave Requests"
    : group === "admins"
    ? "Admin Leave Requests"
    : group === "all" ? "All Leave Requests" : "Employee Leave Requests"}
</h2>

           <p style={styles.sectionSubtitle}>
  {group === "escalated"
    ? "Requests escalated by an admin for your approval."
    : group === "admins"
    ? "Leave requests from Admins and Administrators."
    : group === "all" ? "Leave requests from all applicants." : "Leave requests from Employees."}
</p>
          </div>

          <div style={styles.filters}>
            {[
              "all",
              "pending",
              "approved",
              "rejected", "reverted",
            ].map((item) => (
              <button
                type="button"
                key={item}
                style={
                  filter === item
                    ? styles.activeFilter
                    : styles.filterBtn
                }
                onClick={() =>
                  setFilter(item)
                }
              >
                {item
                  .charAt(0)
                  .toUpperCase() +
                  item.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div style={styles.emptyBox}>
            Loading leave
            applications...
          </div>
        ) : filteredApplications.length ===
          0 ? (
          <div style={styles.emptyBox}>
            No leave applications
            found.
          </div>
        ) : (
          <div style={styles.tableWrapper}>
            <table style={styles.table}>
              <thead>
                <tr>
                 <th
  style={
    styles.headCell
  }
>
  Applicant
</th>

<th style={styles.headCell}>
  Admin
</th>

<th
  style={
    styles.headCell
  }
>
  Role
</th>

<th
  style={
    styles.headCell
  }
>
  Department
</th>
                  <th
                    style={
                      styles.headCell
                    }
                  >
                    Leave Type
                  </th>

                  <th
                    style={
                      styles.headCell
                    }
                  >
                    From
                  </th>

                  <th
                    style={
                      styles.headCell
                    }
                  >
                    To
                  </th>

                  <th
                    style={
                      styles.headCell
                    }
                  >
                    Duration
                  </th>

                  <th
                    style={
                      styles.headCell
                    }
                  >
                    Days
                  </th>

                  <th
                    style={
                      styles.headCell
                    }
                  >
                    Status
                  </th>

                  <th
                    style={
                      styles.headCell
                    }
                  >
                    Action
                  </th>
                </tr>
              </thead>

              <tbody>
                {shownApplications.map(
                  (leave) => (
                    <tr
                      key={
                        leave.leave_id
                      }
                    >
                      <td
  style={
    styles.cell
  }
>
  <strong>
    {leave.employee_name ||
      "-"}
  </strong>

  <small
    style={
      styles.cellSmall
    }
  >
    {leave.employee_code ||
      "-"}
  </small>
</td>

<td style={styles.cell}>
  <strong>
    {leave.admin_name || "-"}
  </strong>
</td>

<td
  style={
    styles.cell
  }
>
  <span
    style={{
      ...styles.roleBadge,

      ...(String(
        leave.applicant_role ||
          ""
      ).toLowerCase() ===
      "admin"
        ? styles.adminRoleBadge
        : styles.employeeRoleBadge),
    }}
  >
    {String(
      leave.applicant_role ||
        "employee"
    )
      .charAt(0)
      .toUpperCase() +
      String(
        leave.applicant_role ||
          "employee"
      ).slice(1)}
  </span>
</td>

<td
  style={
    styles.cell
  }
>
  {leave.department_name || "-"}
</td>

                      <td
                        style={
                          styles.cell
                        }
                      >
                        {getLeaveLabel(
                          leave.leave_type
                        )}
                      </td>

                      <td
                        style={
                          styles.cell
                        }
                      >
                        {formatDate(
                          leave.start_date
                        )}
                      </td>

                      <td
                        style={
                          styles.cell
                        }
                      >
                        {formatDate(
                          leave.end_date
                        )}
                      </td>

                      <td
                        style={
                          styles.cell
                        }
                      >
                        {getDurationLabel(
                          leave
                        )}
                      </td>

                      <td
                        style={
                          styles.cell
                        }
                      >
                        {formatDays(
                          leave.total_days
                        )}
                      </td>

                      <td
                        style={
                          styles.cell
                        }
                      >
                        <span
                          style={{
                            ...styles.statusBadge,

                            ...(["approved", "reverted"].includes(getEffectiveLeaveStatus(leave))
  ? styles.approvedBadge
  : getEffectiveLeaveStatus(leave) === "rejected"
  ? styles.rejectedBadge
  : Number(
      leave.escalated_for_approval
    ) === 1
  ? styles.escalatedBadge
  : styles.pendingBadge),
                          }}
                        >
                          {getStatusLabel(leave)}
                        </span>
                      </td>

                      <td
                        style={
                          styles.cell
                        }
                      >
                        <button
                          type="button"
                          style={
                            styles.viewBtn
                          }
                          onClick={() =>
                            openDetails(
                              leave
                            )
                          }
                        >
                          <Eye
                            size={16}
                          />
                          View Details
                        </button>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}

        {phone &&
          filteredApplications.length >
            visibleCount && (
            <button
              type="button"
              className="rms-show-more"
              onClick={() =>
                setVisibleCount(
                  (count) =>
                    count +
                    PHONE_PAGE_SIZE
                )
              }
            >
              Show more (
              {filteredApplications.length -
                visibleCount}{" "}
              remaining)
            </button>
          )}
      </section>

      {selectedLeave && (
        <div
          style={styles.overlay}
          onMouseDown={
            closeDetails
          }
        >
          <div
            style={styles.modal}
            onMouseDown={(
              event
            ) =>
              event.stopPropagation()
            }
          >
            <button
              type="button"
              style={styles.closeBtn}
              onClick={
                closeDetails
              }
            >
              <X size={20} />
            </button>

            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>
                Leave Application
              </h2>

              <span
                style={{
                  ...styles.statusBadge,

                 ...(["approved", "reverted"].includes(getEffectiveLeaveStatus(selectedLeave))
  ? styles.approvedBadge
  : getEffectiveLeaveStatus(selectedLeave) === "rejected"
  ? styles.rejectedBadge
  : Number(
      selectedLeave.escalated_for_approval
    ) === 1
  ? styles.escalatedBadge
  : styles.pendingBadge),
                }}
              >
                {getStatusLabel(selectedLeave)}
              </span>
            </div>

            <section
              style={styles.employeeBox}
            >
              <div
                style={styles.avatar}
              >
                {String(
                  selectedLeave.employee_name ||
                    "E"
                )
                  .charAt(0)
                  .toUpperCase()}
              </div>

              <div>
                <h3
                  style={
                    styles.employeeName
                  }
                >
                  {selectedLeave.employee_name ||
                    "-"}
                </h3>

                <p
  style={
    styles.employeeMeta
  }
>
  {String(
    selectedLeave.applicant_role ||
      "employee"
  )
    .charAt(0)
    .toUpperCase() +
    String(
      selectedLeave.applicant_role ||
        "employee"
    ).slice(1)}
  {" · "}
  {selectedLeave.employee_code ||
    "-"}
  {" · "}
  {selectedLeave.designation ||
    "-"}
  {" · "}
  {selectedLeave.department_name ||
    "-"}
</p>

                <p
                  style={
                    styles.employeeEmail
                  }
                >
                  {selectedLeave.employee_email ||
                    "-"}
                </p>
              </div>
            </section>

            <div style={styles.infoGrid}>
              <div style={styles.infoBox}>
                <span>Leave Type</span>
                <strong>
                  {getLeaveLabel(
                    selectedLeave.leave_type
                  )}
                </strong>
              </div>

              <div style={styles.infoBox}>
                <span>Duration</span>
                <strong>
                  {getDurationLabel(
                    selectedLeave
                  )}
                </strong>
              </div>

              <div style={styles.infoBox}>
                <span>From</span>
                <strong>
                  {formatDate(
                    selectedLeave.start_date
                  )}
                </strong>
              </div>

              <div style={styles.infoBox}>
                <span>To</span>
                <strong>
                  {formatDate(
                    selectedLeave.end_date
                  )}
                </strong>
              </div>

              <div style={styles.infoBox}>
                <span>Leave Days</span>
                <strong>
                  {formatDays(
                    selectedLeave.total_days
                  )}
                </strong>
              </div>

              <div style={styles.infoBox}>
                <span>Applied On</span>
                <strong>
                  {formatDateTime(
                    selectedLeave.applied_at
                  )}
                </strong>
              </div>
            </div>

            <div
              style={
                styles.reasonBox
              }
            >
              <span>Reason</span>

              <p>
                {selectedLeave.reason ||
                  "-"}
              </p>
            </div>

            {Number(
  selectedLeave.escalated_for_approval
) === 1 && (
  <div style={styles.reasonBox}>
    <span
      style={{
        color: "#b91c1c",
        fontWeight: 900,
      }}
    >
      Escalated
    </span>

    <p>
      <strong>Escalated By:</strong>{" "}
      {selectedLeave.escalated_by_name ||
        selectedLeave.escalated_by_email ||
        "-"}
    </p>

    <p>
      <strong>Escalated On:</strong>{" "}
      {formatDateTime(
        selectedLeave.escalated_at
      )}
    </p>

    <p>
      <strong>Escalation Remark:</strong>{" "}
      {selectedLeave.escalation_remark ||
        "-"}
    </p>
  </div>
)}

            {selectedBalance && (
              <section
                style={
                  styles.balanceSection
                }
              >
                <h3
                  style={
                    styles.balanceTitle
                  }
                >
                  Leave Balance
                </h3>

                <div
                  style={
                    styles.balanceGrid
                  }
                >
                  <div
                    style={
                      styles.balanceBox
                    }
                  >
                    <strong>
                      {formatDays(
                        selectedBalance.earned
                      )}
                    </strong>
                    <span>
                      Total / Earned
                    </span>
                  </div>

                  <div
                    style={
                      styles.balanceBox
                    }
                  >
                    <strong>
                      {formatDays(
                        selectedBalance.used
                      )}
                    </strong>
                    <span>Used</span>
                  </div>

                  <div
                    style={
                      styles.balanceBox
                    }
                  >
                    <strong>
                      {formatDays(
                        selectedBalance.pending
                      )}
                    </strong>
                    <span>
                      Pending
                    </span>
                  </div>

                  <div
                    style={
                      styles.balanceBox
                    }
                  >
                    <strong>
                      {formatDays(
                        selectedBalance.available
                      )}
                    </strong>
                    <span>
                      Available
                    </span>
                  </div>
                </div>

                {getEffectiveLeaveStatus(selectedLeave) === "pending" && (
                  <div
                    style={
                      styles.afterApproval
                    }
                  >
                    <span>
                      If approved
                    </span>

                    <strong>
                      Used:{" "}
                      {formatDays(
                        selectedBalance.afterApprovalUsed
                      )}
                      {" · "}
                      Pending:{" "}
                      {formatDays(
                        selectedBalance.afterApprovalPending
                      )}
                      {" · "}
                      Available:{" "}
                      {formatDays(
                        selectedBalance.afterApprovalAvailable
                      )}
                    </strong>
                  </div>
                )}
              </section>
            )}

            {modalError && (
              <div
                style={
                  styles.modalError
                }
              >
                {modalError}
              </div>
            )}

         {getEffectiveLeaveStatus(selectedLeave) === "pending" &&
[
  "employee",
  "admin",
  "administrator",
].includes(
  String(
    selectedLeave.applicant_role || ""
  )
    .trim()
    .toLowerCase()
) ? (  
  <>
    <label
      style={
        styles.remarkField
      }
    >
      <span>
        Superadmin Remark
      </span>

      <textarea
        value={
          reviewRemark
        }
        onChange={(
          event
        ) =>
          setReviewRemark(
            event.target.value
          )
        }
        placeholder="Required when rejecting. Optional when approving."
        disabled={
          reviewing
        }
      />
    </label>

    <div
      style={
        styles.actions
      }
    >
      <button
        type="button"
        style={
          styles.approveBtn
        }
        onClick={() =>
          requestReview(
            "approved"
          )
        }
        disabled={
          reviewing
        }
      >
        <Check size={18} />
        Approve
      </button>

      <button
        type="button"
        style={
          styles.rejectBtn
        }
        onClick={() =>
          requestReview(
            "rejected"
          )
        }
        disabled={
          reviewing
        }
      >
        <XCircle
          size={18}
        />
        Reject
      </button>
    </div>
  </>
) : getEffectiveLeaveStatus(selectedLeave) === "pending" ? (
  <section
    style={
      styles.employeePendingBox
    }
  >
    <strong>
      Awaiting Department Admin Review
    </strong>

    <span>
      This employee leave request is
      visible to Superadmin for
      reference. Approval or rejection
      becomes available only after the
      Department Admin escalates the
      request.
    </span>
  </section>
) : (
  <section
    style={
      styles.reviewedBox
    }
  >
    <div
      style={
        styles.reviewedItem
      }
    >
      <span
        style={
          styles.reviewedLabel
        }
      >
        Reviewed By
      </span>

      <strong
        style={
          styles.reviewedValue
        }
      >
        {selectedLeave.reviewed_by_name ||
          "Not available"}
      </strong>
    </div>

    <div
      style={
        styles.reviewedItem
      }
    >
      <span
        style={
          styles.reviewedLabel
        }
      >
        Reviewed On
      </span>

      <strong
        style={
          styles.reviewedValue
        }
      >
        {formatDateTime(
          selectedLeave.reviewed_at
        )}
      </strong>
    </div>

    <div
      style={
        styles.reviewedItem
      }
    >
      <span
        style={
          styles.reviewedLabel
        }
      >
        Reviewed As
      </span>

      <strong
        style={
          styles.reviewedValue
        }
      >
        {String(
          selectedLeave.applicant_role ||
            ""
        )
          .trim()
          .toLowerCase() ===
        "admin"
          ? "Superadmin Review"
          : Number(
              selectedLeave
                .escalated_for_approval
            ) === 1
          ? "Superadmin Review"
          : "Department Admin Review"}
      </strong>
    </div>

    {selectedLeave.review_remark && (
      <div
        style={{
          ...styles.reviewedItem,
          ...styles.reviewedRemarkItem,
        }}
      >
        <span
          style={
            styles.reviewedLabel
          }
        >
          {String(
            selectedLeave.applicant_role ||
              ""
          )
            .trim()
            .toLowerCase() ===
            "admin" ||
          Number(
            selectedLeave
              .escalated_for_approval
          ) === 1
            ? "Superadmin Remark"
            : "Admin Remark"}
        </span>

        <strong
          style={
            styles.reviewedValue
          }
        >
          {selectedLeave.review_remark}
        </strong>
      </div>
    )}
  </section>
)}
              
          
          </div>
        </div>
      )}

      {confirmation &&
        selectedLeave && (
          <div
            style={
              styles.confirmOverlay
            }
          >
            <div
              style={
                styles.confirmBox
              }
            >
              <h3>
                {confirmation ===
                "approved"
                  ? "Approve Leave?"
                  : "Reject Leave?"}
              </h3>

              <p>
                {selectedLeave.employee_name}
                <br />

                {getLeaveLabel(
                  selectedLeave.leave_type
                )}
                <br />

                {formatDate(
                  selectedLeave.start_date
                )}
                {" → "}
                {formatDate(
                  selectedLeave.end_date
                )}
                <br />

                {formatDays(
                  selectedLeave.total_days
                )}{" "}
                day(s)
              </p>

              {confirmation ===
                "rejected" &&
                reviewRemark && (
                  <div
                    style={
                      styles.confirmRemark
                    }
                  >
                    <span>
                      Rejection Reason
                    </span>

                    <strong>
                      {reviewRemark}
                    </strong>
                  </div>
                )}

              <div
                style={
                  styles.confirmActions
                }
              >
                <button
                  type="button"
                  style={
                    styles.cancelConfirmBtn
                  }
                  onClick={() =>
                    setConfirmation(
                      null
                    )
                  }
                  disabled={
                    reviewing
                  }
                >
                  Cancel
                </button>

                <button
                  type="button"
                  style={
                    confirmation ===
                    "approved"
                      ? styles.confirmApproveBtn
                      : styles.confirmRejectBtn
                  }
                  onClick={
                    confirmReview
                  }
                  disabled={
                    reviewing
                  }
                >
                  {reviewing
                    ? "Processing..."
                    : confirmation ===
                      "approved"
                    ? "Yes, Approve"
                    : "Yes, Reject"}
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
};

const styles = {
  page: {
    width: "100%",
    paddingBottom: "40px",
  },

  header: {
    display: "flex",
    alignItems: "center",
    justifyContent:
      "space-between",
    gap: "18px",
    marginBottom: "24px",
  },

  title: {
    margin: "0 0 6px",
    color: "#111827",
    fontSize: "34px",
    fontWeight: 900,
  },

  subtitle: {
    margin: 0,
    color: "#64748b",
    fontSize: "15px",
  },

  refreshBtn: {
    border: 0,
    background: "#ff5733",
    color: "#ffffff",
    minHeight: "46px",
    borderRadius: "14px",
    padding: "0 18px",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    fontWeight: 900,
    cursor: "pointer",
  },

  summaryGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(4, minmax(0, 1fr))",
    gap: "16px",
    marginBottom: "24px",
  },

  summaryCard: {
    background: "#ffffff",
    border:
      "1px solid #e5e7eb",
    borderRadius: "18px",
    padding: "20px",
    display: "flex",
    flexDirection: "column",
    gap: "5px",
    boxShadow:
      "0 8px 20px rgba(15,23,42,0.05)",
  },

  summaryNumber: {
    fontSize: "29px",
    fontWeight: 900,
    color: "#111827",
  },

  summaryLabel: {
    color: "#64748b",
    fontWeight: 800,
    fontSize: "13px",
  },

  section: {
    background: "#ffffff",
    border:
      "1.5px solid #d1d5db",
    borderRadius: "22px",
    padding: "24px",
    boxShadow:
      "0 8px 20px rgba(15,23,42,0.05)",
  },

  toolbar: {
    display: "flex",
    justifyContent:
      "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "16px",
    paddingBottom: "18px",
    marginBottom: "16px",
    borderBottom:
      "1px solid #e5e7eb",
  },

  sectionTitle: {
    margin: "0 0 5px",
    color: "#111827",
    fontSize: "23px",
    fontWeight: 900,
  },

  sectionSubtitle: {
    margin: 0,
    color: "#64748b",
    fontSize: "14px",
  },

  filters: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
  },

  groupTabs: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
    marginBottom: "18px",
  },

  groupTab: {
    minHeight: "46px",
    padding: "0 18px",
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
    background: "#ffffff",
    color: "#334155",
    fontWeight: 900,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
  },

  activeGroupTab: {
    minHeight: "46px",
    padding: "0 18px",
    border: "1px solid #ff5733",
    borderRadius: "14px",
    background: "#ff5733",
    color: "#ffffff",
    fontWeight: 900,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
  },

  groupTabCount: {
    minWidth: "24px",
    padding: "2px 8px",
    borderRadius: "999px",
    background: "rgba(15, 23, 42, 0.1)",
    fontSize: "12px",
    textAlign: "center",
  },

  groupTabPending: {
    padding: "2px 8px",
    borderRadius: "999px",
    background: "#fff3cd",
    color: "#8a5a00",
    fontSize: "11px",
  },

  filterBtn: {
    minHeight: "38px",
    padding: "0 15px",
    border:
      "1px solid #e5e7eb",
    borderRadius: "999px",
    background: "#ffffff",
    color: "#475569",
    fontWeight: 900,
    cursor: "pointer",
  },

  activeFilter: {
    minHeight: "38px",
    padding: "0 15px",
    border:
      "1px solid #ff5733",
    borderRadius: "999px",
    background: "#ff5733",
    color: "#ffffff",
    fontWeight: 900,
    cursor: "pointer",
  },

  tableWrapper: {
    overflowX: "auto",
  },

  table: {
    width: "100%",
    minWidth: "1050px",
    borderCollapse:
      "separate",
    borderSpacing: "0 10px",
  },

  headCell: {
    background: "#f8fafc",
    padding: "14px",
    borderTop:
      "1px solid #e5e7eb",
    borderBottom:
      "1px solid #e5e7eb",
    textAlign: "center",
    fontSize: "13px",
    fontWeight: 900,
    color: "#111827",
  },

  cell: {
    background: "#ffffff",
    padding: "15px 14px",
    borderTop:
      "1px solid #e5e7eb",
    borderBottom:
      "1px solid #e5e7eb",
    textAlign: "center",
    fontSize: "13px",
    color: "#111827",
  },

  cellSmall: {
    display: "block",
    marginTop: "4px",
    color: "#94a3b8",
    fontSize: "11px",
  },

  roleBadge: {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "6px 10px",
  borderRadius: "999px",
  fontSize: "11px",
  fontWeight: 900,
  whiteSpace: "nowrap",
},

employeeRoleBadge: {
  background: "#eff6ff",
  color: "#1d4ed8",
},

adminRoleBadge: {
  background: "#fff1eb",
  color: "#ea4b28",
},

  statusBadge: {
    display: "inline-flex",
    padding: "7px 10px",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: 900,
  },

  pendingBadge: {
    background: "#fef3c7",
    color: "#92400e",
  },

  escalatedBadge: {
  background: "#fee2e2",
  color: "#b91c1c",
  border: "1px solid #fecaca",
},



  approvedBadge: {
    background: "#dcfce7",
    color: "#166534",
  },

  rejectedBadge: {
    background: "#fee2e2",
    color: "#991b1b",
  },

  viewBtn: {
    border: 0,
    borderRadius: "10px",
    padding: "9px 12px",
    background: "#111827",
    color: "#ffffff",
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    fontWeight: 800,
    cursor: "pointer",
  },

  emptyBox: {
    border:
      "1px dashed #d1d5db",
    borderRadius: "15px",
    padding: "28px",
    textAlign: "center",
    color: "#94a3b8",
    fontWeight: 800,
  },

  errorBox: {
    marginBottom: "18px",
    padding: "13px",
    border:
      "1px solid #fecdd3",
    borderRadius: "13px",
    background: "#fff1f2",
    color: "#b91c1c",
    fontWeight: 800,
  },

  successBox: {
    marginBottom: "18px",
    padding: "13px",
    border:
      "1px solid #bbf7d0",
    borderRadius: "13px",
    background: "#f0fdf4",
    color: "#15803d",
    fontWeight: 800,
  },

  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 20000,
    background:
      "rgba(15,23,42,0.58)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    padding: "24px",
  },

  modal: {
    width: "min(800px, 96vw)",
    maxHeight: "92vh",
    overflowY: "auto",
    background: "#ffffff",
    borderRadius: "24px",
    padding: "28px",
    position: "relative",
    boxShadow:
      "0 30px 90px rgba(15,23,42,0.3)",
  },

  closeBtn: {
    position: "absolute",
    top: "20px",
    right: "20px",
    width: "40px",
    height: "40px",
    border: 0,
    borderRadius: "12px",
    background: "#111827",
    color: "#ffffff",
    display: "grid",
    placeItems: "center",
    cursor: "pointer",
  },

  modalHeader: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    marginBottom: "20px",
    paddingRight: "55px",
  },

  modalTitle: {
    margin: 0,
    color: "#111827",
    fontSize: "28px",
    fontWeight: 900,
  },

  employeeBox: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    background: "#f8fafc",
    border:
      "1px solid #e5e7eb",
    borderRadius: "16px",
    padding: "16px",
    marginBottom: "18px",
  },

  avatar: {
    width: "50px",
    height: "50px",
    borderRadius: "15px",
    background: "#ff5733",
    color: "#ffffff",
    display: "grid",
    placeItems: "center",
    fontSize: "20px",
    fontWeight: 900,
  },

  employeeName: {
    margin: "0 0 4px",
    color: "#111827",
    fontSize: "19px",
    fontWeight: 900,
  },

  employeeMeta: {
    margin: "0 0 3px",
    color: "#64748b",
    fontSize: "12px",
  },

  employeeEmail: {
    margin: 0,
    color: "#64748b",
    fontSize: "12px",
  },

  infoGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(3, minmax(0, 1fr))",
    gap: "12px",
    marginBottom: "16px",
  },

  infoBox: {
    border:
      "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "13px",
    display: "flex",
    flexDirection: "column",
    gap: "5px",
  },

  reasonBox: {
    border:
      "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "14px",
    marginBottom: "18px",
  },

  balanceSection: {
    border:
      "1px solid #e5e7eb",
    background: "#f8fafc",
    borderRadius: "16px",
    padding: "16px",
    marginBottom: "18px",
  },

  balanceTitle: {
    margin: "0 0 14px",
    fontSize: "17px",
    fontWeight: 900,
    color: "#111827",
  },

  balanceGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(4, minmax(0, 1fr))",
    gap: "10px",
  },

  balanceBox: {
    background: "#ffffff",
    border:
      "1px solid #e5e7eb",
    borderRadius: "12px",
    padding: "12px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "4px",
  },

  afterApproval: {
    marginTop: "12px",
    border:
      "1px solid #bbf7d0",
    background: "#f0fdf4",
    color: "#166534",
    borderRadius: "12px",
    padding: "12px",
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },

  modalError: {
    background: "#fff1f2",
    border:
      "1px solid #fecdd3",
    color: "#b91c1c",
    borderRadius: "13px",
    padding: "12px",
    marginBottom: "15px",
    fontWeight: 800,
  },

  remarkField: {
    display: "grid",
    gap: "7px",
    fontWeight: 900,
    color: "#111827",
  },

  actions: {
    marginTop: "18px",
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
  },

  rejectBtn: {
    minHeight: "44px",
    padding: "0 18px",
    border: 0,
    borderRadius: "12px",
    background: "#dc2626",
    color: "#ffffff",
    fontWeight: 900,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "7px",
  },

  approveBtn: {
    minHeight: "44px",
    padding: "0 18px",
    border: 0,
    borderRadius: "12px",
    background: "#16a34a",
    color: "#ffffff",
    fontWeight: 900,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "7px",
  },

  reviewedBox: {
  display: "grid",
  gridTemplateColumns:
    "repeat(3, minmax(0, 1fr))",
  gap: "12px",
  background: "#f8fafc",
  border:
    "1px solid #e5e7eb",
  borderRadius: "15px",
  padding: "16px",
},

reviewedItem: {
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  gap: "5px",
  minWidth: 0,
  padding: "12px",
  background: "#ffffff",
  border:
    "1px solid #e5e7eb",
  borderRadius: "12px",
},

reviewedRemarkItem: {
  gridColumn: "1 / -1",
},

reviewedLabel: {
  color: "#64748b",
  fontSize: "11px",
  fontWeight: 800,
},

reviewedValue: {
  color: "#111827",
  fontSize: "13px",
  fontWeight: 900,
  lineHeight: 1.4,
  overflowWrap: "anywhere",
},

employeePendingBox: {
  display: "flex",
  flexDirection: "column",
  gap: "6px",
  padding: "15px",
  background: "#fffbeb",
  border:
    "1px solid #fde68a",
  borderRadius: "14px",
  color: "#92400e",
  fontSize: "13px",
  lineHeight: 1.5,
},

  confirmOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 30000,
    background:
      "rgba(15,23,42,0.65)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    padding: "20px",
  },

  confirmBox: {
    width: "min(430px, 94vw)",
    background: "#ffffff",
    borderRadius: "20px",
    padding: "24px",
    boxShadow:
      "0 30px 90px rgba(15,23,42,0.35)",
  },

  confirmRemark: {
    marginTop: "14px",
    padding: "12px",
    background: "#f8fafc",
    border:
      "1px solid #e5e7eb",
    borderRadius: "12px",
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },

  confirmActions: {
    marginTop: "20px",
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
  },

  cancelConfirmBtn: {
    minHeight: "42px",
    padding: "0 16px",
    border:
      "1px solid #d1d5db",
    borderRadius: "11px",
    background: "#ffffff",
    color: "#111827",
    fontWeight: 900,
    cursor: "pointer",
  },

  confirmApproveBtn: {
    minHeight: "42px",
    padding: "0 16px",
    border: 0,
    borderRadius: "11px",
    background: "#16a34a",
    color: "#ffffff",
    fontWeight: 900,
    cursor: "pointer",
  },

  confirmRejectBtn: {
    minHeight: "42px",
    padding: "0 16px",
    border: 0,
    borderRadius: "11px",
    background: "#dc2626",
    color: "#ffffff",
    fontWeight: 900,
    cursor: "pointer",
  },
};

export default SuperadminLeaveApplications;