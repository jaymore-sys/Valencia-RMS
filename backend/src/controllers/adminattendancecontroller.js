// VALENCIA_APPROVALS_V3_FIX: saved Admin permission enforced; role for split tabs.
const db = require("../config/db");
const { getScopedHrAttendanceRecords } = require("./hrattendancecontroller");

const crypto = require("crypto");

const {

  sendMail,

} = require("../utils/emailservice");

const HR_FIELD_VISIT_EMAIL =

  "rathika.haleangadi@valencianutrition.com";

const ATTENDANCE_SYSTEM_START_DATE =

  "2026-04-01";

const OFFICE_START_MINUTES = 11 * 60; // 11:00 AM

const OFFICE_END_MINUTES = 19 * 60 + 30; // 7:30 PM

const formatDateOnly = (value) => {

  if (!value) return null;

  if (typeof value === "string") {

    return value.slice(0, 10);

  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {

    return null;

  }

  const year = date.getFullYear();

  const month = String(date.getMonth() + 1).padStart(2, "0");

  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;

};

const getEffectiveAttendanceStartDate = (

  joiningDate,

  importedStartDate

) => {

  const formattedImportedStartDate =

    formatDateOnly(

      importedStartDate

    );

  if (!formattedImportedStartDate) {

    return null;

  }

  const formattedJoiningDate =

    formatDateOnly(

      joiningDate

    );

  if (

    formattedJoiningDate &&

    formattedJoiningDate >

      formattedImportedStartDate

  ) {

    return formattedJoiningDate;

  }

  return formattedImportedStartDate;

};

const parseDateOnly = (dateString) => {

  return new Date(`${dateString}T00:00:00`);

};

const addOneDay = (date) => {

  const next = new Date(date);

  next.setDate(next.getDate() + 1);

  return next;

};

const buildWorkingDates = (startDate, endDate) => {

  if (!startDate || !endDate) {

    return [];

  }

  const dates = [];

  let current = parseDateOnly(startDate);

  const last = parseDateOnly(endDate);

  while (current <= last) {

    const day = current.getDay();

    // Sunday = 0

    if (day !== 0) {

      const year = current.getFullYear();

      const month = String(

        current.getMonth() + 1

      ).padStart(2, "0");

      const date = String(

        current.getDate()

      ).padStart(2, "0");

      dates.push(

        `${year}-${month}-${date}`

      );

    }

    current = addOneDay(current);

  }

  return dates;

};

const normalizeStatus = (status) => {

  const value = String(status || "")

    .toLowerCase()

    .trim();

  if (value.includes("leave")) {

    return "leave";

  }

  if (value.includes("late")) {

    return "late";

  }

  if (value.includes("absent")) {

    return "absent";

  }

  if (value.includes("present")) {

    return "present";

  }

  return value || "present";

};

const getDisplayStatus = (status) => {

  const value = normalizeStatus(status);

  if (value === "leave") {

    return "Leave";

  }

  if (value === "late") {

    return "Late";

  }

  if (value === "absent") {

    return "Absent";

  }

  return "Present";

};

const timeToMinutes = (timeValue) => {

  if (!timeValue) {

    return null;

  }

  const parts = String(timeValue).split(":");

  if (parts.length < 2) {

    return null;

  }

  const hours = Number(parts[0]);

  const minutes = Number(parts[1]);

  if (

    Number.isNaN(hours) ||

    Number.isNaN(minutes)

  ) {

    return null;

  }

  return hours * 60 + minutes;

};

const formatMinutes = (minutes) => {

  const value = Number(minutes || 0);

  if (!value || value <= 0) {

    return "-";

  }

  const hours = Math.floor(

    value / 60

  );

  const mins = value % 60;

  if (hours && mins) {

    return `${hours}h ${mins}m`;

  }

  if (hours) {

    return `${hours}h`;

  }

  return `${mins}m`;

};

const calculateWorkingHours = (

  record

) => {

  if (

    record.total_minutes &&

    Number(record.total_minutes) > 0

  ) {

    return formatMinutes(

      Number(record.total_minutes)

    );

  }

  const checkIn = timeToMinutes(

    record.check_in_time

  );

  const checkOut = timeToMinutes(

    record.check_out_time

  );

  if (

    checkIn === null ||

    checkOut === null

  ) {

    return "-";

  }

  let diff = checkOut - checkIn;

  if (diff < 0) {

    diff += 24 * 60;

  }

  return formatMinutes(diff);

};

/*

  IMPORTANT ATTENDANCE RULE

  Office starts at 11:00 AM.

  Check in at 11:00:00 = Present

  Check in after 11:00:00 = Late

  Leave and Absent always take priority.

*/

const deriveAttendanceStatus = (

  record

) => {

  const storedStatus =

    normalizeStatus(record.status);

  // Never override leave.

  if (storedStatus === "leave") {

    return "leave";

  }

  // Never override explicitly absent.

  if (storedStatus === "absent") {

    return "absent";

  }

  const checkInMinutes =

    timeToMinutes(

      record.check_in_time

    );

  if (checkInMinutes !== null) {

    if (

      checkInMinutes >

      OFFICE_START_MINUTES

    ) {

      return "late";

    }

    return "present";

  }

  // No usable check-in time.

  // Fall back to DB status.

  return storedStatus || "present";

};

const getLateRemark = (

  record,

  finalStatus

) => {

  const originalRemark =

    String(

      record.remarks || ""

    ).trim();

  if (finalStatus !== "late") {

    return originalRemark || "-";

  }

  const checkInMinutes =

    timeToMinutes(

      record.check_in_time

    );

  if (checkInMinutes === null) {

    return (

      originalRemark ||

      "Late"

    );

  }

  const minutesLate =

    checkInMinutes -

    OFFICE_START_MINUTES;

  const automaticRemark =

    minutesLate > 0

      ? `Late by ${minutesLate} minute${

          minutesLate === 1 ? "" : "s"

        }`

      : "Late";

  if (!originalRemark) {

    return automaticRemark;

  }

  // Avoid repeating a late remark if the CSV/DB already contains it.

  if (

    originalRemark

      .toLowerCase()

      .includes("late")

  ) {

    return originalRemark;

  }

  return `${originalRemark} · ${automaticRemark}`;

};

const getLoggedInAdmin = async (

  req

) => {

  const loggedInUserId =

    req.user?.user_id ||

    req.user?.id ||

    req.user?.userId ||

    req.user?.uid;

  if (!loggedInUserId) {

    return {

      error: {

        status: 401,

        message:

          "Unauthorized. User not found in token.",

      },

    };

  }

  const [rows] = await db.query(

    `

      SELECT

        u.user_id,

        u.employee_code,

        u.full_name,

        u.email,
        u.can_approve_field_visit,

        u.phone,

        u.designation,

        u.department_id,

u.status,

DATE_FORMAT(

  ep.joining_date,

  '%Y-%m-%d'

) AS joining_date,

r.role_name,

d.department_name

FROM users u

LEFT JOIN employee_profiles ep

  ON ep.user_id =

     u.user_id

LEFT JOIN roles r

        ON r.role_id = u.role_id

      LEFT JOIN departments d

        ON d.department_id =

        u.department_id

      WHERE u.user_id = ?

      LIMIT 1

    `,

    [loggedInUserId]

  );

  if (!rows.length) {

    return {

      error: {

        status: 404,

        message:

          "Logged-in admin not found.",

      },

    };

  }

  const admin = rows[0];

  const roleName = String(

    admin.role_name || ""

  )

    .toLowerCase()

    .trim();

  const premalGlobal = String(admin.email||"").trim().toLowerCase() === "premal.mehta@valencianutrition.com";
  if (roleName !== "admin" && !premalGlobal) {

    return {

      error: {

        status: 403,

        message:

          "Only admin users can access this attendance page.",

      },

    };

  }

  if (!admin.department_id && !premalGlobal) {

    return {

      error: {

        status: 400,

        message:

          "Admin department is not assigned.",

      },

    };

  }

  return {

    admin: {...admin, is_global_field_visit_approver: premalGlobal},

  };

};

const buildUserAttendanceSummary = ({

  user,

  records,

  workingDates,

  hrRecords = new Map(),

}) => {

  const recordMap = new Map();

  records.forEach((record) => {

    const date = formatDateOnly(

      record.attendance_date

    );

    if (!date) {

      return;

    }

    if (!recordMap.has(date)) {

      recordMap.set(

        date,

        record

      );

    }

  });

  let present = 0;

  let absent = 0;

  let late = 0;

  let leave = 0;

  const completedRecords =

    workingDates.map((date) => {

      const record =

        recordMap.get(date);

      // Correct only approved leave and HR WFH. Keep all other existing rules.
      const hr = hrRecords.get(`${Number(user.user_id)}|${date}`);
      if (hr && (hr.source === "rms_leave" || hr.source === "hr_wfh")) {
        const isLeave = hr.source === "rms_leave";
        if (isLeave) leave += 1;
        else present += 1;
        return {
          attendance_id: hr.attendance_id ?? null,
          employee_id: user.user_id,
          attendance_date: date,
          status: isLeave ? hr.final_status : "Present",
          check_in_time: hr.check_in_time || "-",
          check_out_time: hr.check_out_time || "-",
          total_minutes: Number(hr.total_minutes || 0),
          working_hours: hr.working_hours || "-",
          remarks: isLeave ? (hr.leave_type || "Approved Leave") : "Work From Home (HR approved)",
          is_missing_date: false,
          is_late: false,
          office_start_time: "11:00:00",
          office_end_time: "19:30:00",
        };
      }

      if (!record) {

        absent += 1;

        return {

          attendance_id: null,

          employee_id: user.user_id,

          attendance_date: date,

          status: "Absent",

          check_in_time: "-",

          check_out_time: "-",

          total_minutes: 0,

          working_hours: "-",

          remarks:

            "No attendance record",

          is_missing_date: true,

        };

      }

      /*

        THIS IS THE IMPORTANT CHANGE.

        We calculate status based on

        check-in time instead of blindly

        trusting attendance.status.

      */

      const finalStatus =

        deriveAttendanceStatus(

          record

        );

      if (finalStatus === "leave") {

        leave += 1;

      } else if (

        finalStatus === "absent"

      ) {

        absent += 1;

      } else if (

        finalStatus === "late"

      ) {

        /*

          A late employee is still present,

          so both numbers increase.

          Example:

          Present = 37

          Late = 5

          The five late days are included

          within the 37 present days.

        */

        present += 1;

        late += 1;

      } else {

        present += 1;

      }

      return {

        attendance_id:

          record.attendance_id,

        employee_id:

          record.employee_id,

        attendance_date:

          date,

        status:

          getDisplayStatus(

            finalStatus

          ),

        check_in_time:

          record.check_in_time ||

          "-",

        check_out_time:

          record.check_out_time ||

          "-",

        total_minutes:

          Number(

            record.total_minutes ||

              0

          ),

        working_hours:

          calculateWorkingHours(

            record

          ),

        remarks:

          getLateRemark(

            record,

            finalStatus

          ),

        is_missing_date:

          false,

        /*

          Additional information.

          This will be useful later if

          you want early-leaving logic.

        */

        is_late:

          finalStatus === "late",

        office_start_time:

          "11:00:00",

        office_end_time:

          "19:30:00",

      };

    });

  const sortedActualRecords =

    records

      .map((record) => ({

        ...record,

        attendance_date:

          formatDateOnly(

            record.attendance_date

          ),

      }))

      .filter(

        (record) =>

          record.attendance_date

      )

      .sort((a, b) =>

        String(

          b.attendance_date

        ).localeCompare(

          String(

            a.attendance_date

          )

        )

      );

  const latestAttendance = completedRecords.filter(row => !row.is_missing_date)
    .map(row => row.attendance_date).sort().pop() ||
    sortedActualRecords[0]?.attendance_date || "-";

  return {

    user_id:

      user.user_id,

    employee_code:

      user.employee_code,

    full_name:

      user.full_name,

    email:

      user.email,

    phone:

      user.phone,

    designation:

      user.designation,

    department_id:

      user.department_id,

    department_name:

      user.department_name,

    role_name:

      user.role_name,

    status:

      user.status,

    total:

      workingDates.length,

    present,

    absent,

    late,

    leave,

    latest_attendance_date:

      latestAttendance,

    records:

      completedRecords.sort(

        (a, b) =>

          String(

            b.attendance_date

          ).localeCompare(

            String(

              a.attendance_date

            )

          )

      ),

  };

};

const getDepartmentAttendance = async (

  req,

  res

) => {

  try {

    const {

      admin,

      error,

    } =

      await getLoggedInAdmin(

        req

      );

    if (error) {

      return res

        .status(error.status)

        .json({

          success: false,

          message:

            error.message,

        });

    }

    /*

      GET EVERY ACTIVE USER

      IN ADMIN'S DEPARTMENT

    */

    const [users] =

      await db.query(

        `

        SELECT

          u.user_id,

          u.employee_code,

          u.full_name,

          u.email,

          u.phone,

          u.designation,

          u.department_id,

          u.status,

          DATE_FORMAT(

            ep.joining_date,

            '%Y-%m-%d'

          ) AS joining_date,

          r.role_name,

          d.department_name

        FROM users u

        LEFT JOIN employee_profiles ep

          ON ep.user_id =

             u.user_id

        LEFT JOIN roles r

          ON r.role_id =

             u.role_id

        LEFT JOIN departments d

          ON d.department_id =

             u.department_id

        WHERE

  (

    EXISTS (

      SELECT 1

      FROM user_departments employee_ud

      WHERE employee_ud.user_id = u.user_id

        AND employee_ud.department_id IN (

          SELECT admin_ud.department_id

          FROM user_departments admin_ud

          WHERE admin_ud.user_id = ?

        )

    )

    OR u.department_id IN (

      SELECT admin_ud.department_id

      FROM user_departments admin_ud

      WHERE admin_ud.user_id = ?

    )

    OR EXISTS (

      SELECT 1

      FROM user_departments employee_ud

      WHERE employee_ud.user_id = u.user_id

        AND employee_ud.department_id = ?

    )

    OR u.department_id = ?

  )

  AND LOWER(

            COALESCE(

              u.status,

              'active'

            )

          ) NOT IN (

            'deleted'

          )

        ORDER BY

          u.full_name ASC

        `,

        [

           admin.user_id,

  admin.user_id,

  admin.department_id,

  admin.department_id,

        ]

      );

    const userIds =

      users.map(

        (user) =>

          user.user_id

      );

    if (!userIds.length) {

      return res

        .status(200)

        .json({

          success: true,

          admin,

          date_range: {

            start_date: null,

            end_date: null,

            working_days: 0,

          },

          my_attendance:

            null,

          employee_summary:

            [],

          department_totals: {

            people: 0,

            total: 0,

            present: 0,

            absent: 0,

            late: 0,

            leave: 0,

          },

        });

    }

    /*

      GLOBAL IMPORTED

      ATTENDANCE RANGE

      Never use anything

      before 01-Apr-2026.

    */

    const [rangeRows] =

      await db.query(

        `

        SELECT

          DATE_FORMAT(

            MIN(attendance_date),

            '%Y-%m-%d'

          ) AS start_date,

          DATE_FORMAT(

            MAX(attendance_date),

            '%Y-%m-%d'

          ) AS end_date

        FROM attendance

        WHERE

          attendance_date >= ?

          AND attendance_date <=

              CURDATE()

        `,

        [

          ATTENDANCE_SYSTEM_START_DATE,

        ]

      );

    const startDate =

      rangeRows[0]

        ?.start_date ||

      null;

    const endDate =

      rangeRows[0]

        ?.end_date ||

      null;

    /*

      COMPANY WORKING DATES

      BETWEEN IMPORT RANGE.

      Sundays excluded.

    */

    const workingDates =

      buildWorkingDates(

        startDate,

        endDate

      );

    /*

      GET ACTUAL ATTENDANCE

      FOR DEPARTMENT USERS

    */

    let attendanceRows =

      [];

    if (

      startDate &&

      endDate

    ) {

      const [rows] =

        await db.query(

          `

          SELECT

            a.attendance_id,

            a.employee_id,

            a.attendance_date,

            a.check_in_time,

            a.check_out_time,

            a.total_minutes,

            a.status,

            a.remarks

          FROM attendance a

          WHERE

            a.employee_id IN (

              ${userIds

                .map(() => "?")

                .join(",")}

            )

            AND a.attendance_date

              BETWEEN ? AND ?

          ORDER BY

            a.attendance_date DESC

          `,

          [

            ...userIds,

            startDate,

            endDate,

          ]

        );

      attendanceRows =

        rows;

    }

    /*

      BUILD EACH USER'S

      INDIVIDUAL ATTENDANCE

    */

    const hrUsers = users.some(u => Number(u.user_id) === Number(admin.user_id))
      ? users : [...users, admin];
    const hrRows = await getScopedHrAttendanceRecords(hrUsers, startDate, endDate);
    const hrRecords = new Map(hrRows.map(row => [`${Number(row.user_id)}|${row.attendance_date}`, row]));

    const summaries =

      users.map(

        (user) => {

          /*

            Older employee:

            → imported start date

            Joined later:

            → joining date

          */

          const userStartDate =

            getEffectiveAttendanceStartDate(

              user.joining_date,

              startDate

            );

          if (!userStartDate) {

            return (

              buildUserAttendanceSummary(

                {

                  user,

                  records: [],

                  workingDates: [],

                }

              )

            );

          }

          /*

            Only this user's

            real records and only

            from their effective

            start date.

          */

          const records =

            attendanceRows.filter(

              (record) => {

                const recordDate =

                  formatDateOnly(

                    record

                      .attendance_date

                  );

                return (

                  Number(

                    record.employee_id

                  ) ===

                    Number(

                      user.user_id

                    ) &&

                  recordDate &&

                  recordDate >=

                    userStartDate

                );

              }

            );

          /*

            Dates before employee

            joined are completely

            removed.

          */

          const userWorkingDates =

            workingDates.filter(

              (date) =>

                date >=

                userStartDate

            );

          return (

            buildUserAttendanceSummary(

              {

                user,

                records,

                hrRecords,

                workingDates:

                  userWorkingDates,

              }

            )

          );

        }

      );

    /*

      LOGGED-IN ADMIN

      USES SAME START LOGIC

    */

    const adminStartDate =

      getEffectiveAttendanceStartDate(

        admin.joining_date,

        startDate

      );

    const adminWorkingDates =

      adminStartDate

        ? workingDates.filter(

            (date) =>

              date >=

              adminStartDate

          )

        : [];

    const myAttendance =

      summaries.find(

        (item) =>

          Number(

            item.user_id

          ) ===

          Number(

            admin.user_id

          )

      ) ||

      buildUserAttendanceSummary(

        {

          user: admin,

          records: [],

          hrRecords,

          workingDates:

            adminWorkingDates,

        }

      );

    /*

      REMOVE ADMIN FROM

      EMPLOYEE SUMMARY

    */

    const employeeSummary =

      summaries.filter(

        (item) =>

          Number(

            item.user_id

          ) !==

          Number(

            admin.user_id

          )

      );

    /*

      DEPARTMENT TOTALS

    */

    const departmentTotals =

      employeeSummary.reduce(

        (

          acc,

          item

        ) => {

          acc.people += 1;

          acc.total +=

            Number(

              item.total ||

                0

            );

          acc.present +=

            Number(

              item.present ||

                0

            );

          acc.absent +=

            Number(

              item.absent ||

                0

            );

          acc.late +=

            Number(

              item.late ||

                0

            );

          acc.leave +=

            Number(

              item.leave ||

                0

            );

          return acc;

        },

        {

          people: 0,

          total: 0,

          present: 0,

          absent: 0,

          late: 0,

          leave: 0,

        }

      );

    return res

      .status(200)

      .json({

        success: true,

        admin,

        office_hours: {

          start_time:

            "11:00:00",

          end_time:

            "19:30:00",

          late_after:

            "11:00:00",

        },

        date_range: {

          start_date:

            startDate,

          end_date:

            endDate,

          working_days:

            workingDates.length,

          note:

            "Attendance is calculated from the imported attendance range or the employee joining date when the joining date is later. Sundays are excluded.",

        },

        my_attendance:

          myAttendance,

        employee_summary:

          employeeSummary,

        department_totals:

          departmentTotals,

      });

  } catch (error) {

    console.error(

      "Get admin department attendance error:",

      error

    );

    return res

      .status(500)

      .json({

        success: false,

        message:

          "Failed to fetch admin attendance.",

        error:

          error.message,

        sqlMessage:

          error.sqlMessage ||

          null,

      });

  }

};

const normalizeFieldVisitStops = (body = {}) => {

  const suppliedStops =

    Array.isArray(body.visit_stops)

      ? body.visit_stops

      : [];

  const stops = suppliedStops

    .map((stop, index) => ({

      sequence_no: index + 1,

      location: String(

        stop?.location || ""

      ).trim(),

      visit_time:

        String(

          stop?.visit_time || ""

        ).trim() || null,

      description: String(

        stop?.description || ""

      ).trim(),
      conclusion: String(stop?.conclusion || "").trim(),
      remark: String(stop?.remark || "").trim(),

    }))

    .filter(

      (stop) =>

        stop.location ||

        stop.description

    );

  if (stops.length) {

    return stops;

  }

  /*

    BACKWARD COMPATIBILITY

    Existing frontend still sends

    location + comment.

    Treat that as Stop 1.

  */

  const legacyLocation =

    String(

      body.location || ""

    ).trim();

  const legacyComment =

    String(

      body.comment || ""

    ).trim();

  if (

    legacyLocation ||

    legacyComment

  ) {

    return [

      {

        sequence_no: 1,

        location:

          legacyLocation,

        visit_time:

          null,

        description:

          legacyComment,
        conclusion: String(body.conclusion || "").trim(),
        remark: String(body.remark || "").trim(),

      },

    ];

  }

  return [];

};

const attachFieldVisitStops =

async (visits) => {

  if (

    !Array.isArray(visits) ||

    !visits.length

  ) {

    return [];

  }

  const visitIds =

    visits

      .map(

        (visit) =>

          Number(

            visit.visit_id

          )

      )

      .filter(Boolean);

  if (!visitIds.length) {

    return visits;

  }

  const [stopRows] =

    await db.query(

      `

        SELECT

          stop_id,

          visit_id,

          sequence_no,

          location,

          visit_time,

          description,

          conclusion, remark, needs_review, created_at,

          updated_at

        FROM field_visit_stops

        WHERE visit_id IN (?)

        ORDER BY

          visit_id ASC,

          sequence_no ASC,

          stop_id ASC

      `,

      [visitIds]

    );

  const [documentCountRows] = await db.query(
    `SELECT stop_id, COUNT(*) AS total
      FROM field_visit_stop_documents
      WHERE visit_id IN (?) AND deleted_at IS NULL
      GROUP BY stop_id`, [visitIds]
  );
  const documentCounts = new Map(
    documentCountRows.map(r => [Number(r.stop_id), Number(r.total)])
  );
  const stopMap = new Map();

  stopRows.forEach(

    (stop) => {

      const visitId =

        Number(

          stop.visit_id

        );

      if (

        !stopMap.has(

          visitId

        )

      ) {

        stopMap.set(

          visitId,

          []

        );

      }

      stopMap

        .get(visitId)

        .push({...stop, document_count: documentCounts.get(Number(stop.stop_id)) || 0});

    }

  );

  return visits.map(

    (visit) => {

      const visitId =

        Number(

          visit.visit_id

        );

      const savedStops =

        stopMap.get(

          visitId

        ) || [];

      /*

        OLD DATA SAFETY

        Existing visits that pre-date

        field_visit_stops remain visible

        using their original

        location/comment.

      */

      const legacyStops =

        visit.location ||

        visit.comment

          ? [

              {

                stop_id:

                  null,

                visit_id:

                  visit.visit_id,

                sequence_no:

                  1,

                location:

                  visit.location ||

                  "",

                visit_time:

                  null,

                description:

                  visit.comment ||

                  "",
                conclusion: visit.conclusion || "",
                remark: visit.remark || "",

                is_legacy:

                  true,

              },

            ]

          : [];

      return {

        ...visit,

        visit_stops:

          savedStops.length

            ? savedStops

            : legacyStops,

      };

    }

  );

};

const getDepartmentFieldVisits =

async (req, res) => {

  try {

    const {

      admin,

      error,

    } =

      await getLoggedInAdmin(

        req

      );

    if (error) {

      return res

        .status(

          error.status

        )

        .json({

          success: false,

          message:

            error.message,

        });

    }
    // Premal can review employees outside his assigned departments;
    // Team Visits must remain department-scoped even for Premal.
    const outsideTeam = admin.is_global_field_visit_approver &&
      String(req.query.scope || 'team').toLowerCase() === 'others';


    const [visits] =

      await db.query(

        `

          SELECT

            fv.*,

            creator.full_name

              AS full_name,

            creator.employee_code,
            LOWER(creator_role.role_name) AS applicant_role,
            (
              SELECT GROUP_CONCAT(DISTINCT dep.department_name ORDER BY dep.department_name SEPARATOR ', ')
              FROM departments dep
              WHERE dep.department_id = creator.department_id
                 OR dep.department_id IN (
                    SELECT cud.department_id FROM user_departments cud
                    WHERE cud.user_id = creator.user_id
                 )
            ) AS department_name,
            (
              SELECT GROUP_CONCAT(DISTINCT manager.full_name ORDER BY manager.full_name SEPARATOR ', ')
              FROM users manager
              INNER JOIN roles manager_role ON manager_role.role_id = manager.role_id
              WHERE LOWER(manager_role.role_name) = 'admin'
                AND manager.user_id <> creator.user_id
                AND (
                  (manager.department_id IS NOT NULL AND manager.department_id = creator.department_id)
                  OR EXISTS (
                    SELECT 1 FROM user_departments manager_ud
                    WHERE manager_ud.user_id = manager.user_id
                      AND (
                        manager_ud.department_id = creator.department_id
                        OR manager_ud.department_id IN (
                          SELECT employee_ud.department_id FROM user_departments employee_ud
                          WHERE employee_ud.user_id = creator.user_id
                        )
                      )
                  )
                  OR EXISTS (
                    SELECT 1 FROM user_departments employee_ud
                    WHERE employee_ud.user_id = creator.user_id
                      AND employee_ud.department_id = manager.department_id
                  )
                )
            ) AS reporting_admin,
            (

              SELECT GROUP_CONCAT(

                DISTINCT

                member_user.full_name

                ORDER BY

                  member_user.full_name

                SEPARATOR ', '

              )

              FROM field_visit_members

                member_link

              INNER JOIN users

                member_user

                ON

                  member_user.user_id =

                  member_link.employee_id

              WHERE

                member_link.visit_id =

                fv.visit_id

            ) AS team_members

          FROM employee_field_visits fv

          LEFT JOIN users creator

            ON creator.user_id =

               fv.employee_id

          LEFT JOIN roles creator_role

            ON creator_role.role_id =

               creator.role_id

          WHERE

          ( ? = 1 OR (

            EXISTS

            (

              SELECT 1

              FROM user_departments

                creator_ud

              WHERE

                creator_ud.user_id =

                  creator.user_id

                AND

                creator_ud.department_id

                IN

                (

                  SELECT

                    admin_ud.department_id

                  FROM user_departments

                    admin_ud

                  WHERE

                    admin_ud.user_id = ?

                )

            )

            OR

            creator.department_id

            IN

            (

              SELECT

                admin_ud.department_id

              FROM user_departments

                admin_ud

              WHERE

                admin_ud.user_id = ?

            )

            OR

            EXISTS

            (

              SELECT 1

              FROM user_departments

                creator_ud

              WHERE

                creator_ud.user_id =

                  creator.user_id

                AND

                creator_ud.department_id = ?

            )

            OR

            creator.department_id = ?

          ))

          AND

          ( LOWER(COALESCE(creator_role.role_name, '')) = 'employee' )
          AND (
            ? = 0
            OR NOT (
              COALESCE(creator.department_id = ?, 0)
              OR COALESCE(creator.department_id IN (
                SELECT dept.department_id FROM user_departments dept WHERE dept.user_id = ?
              ), 0)
              OR EXISTS (
                SELECT 1 FROM user_departments employee_ud
                WHERE employee_ud.user_id = creator.user_id
                  AND (
                    employee_ud.department_id = ?
                    OR employee_ud.department_id IN (
                      SELECT dept.department_id FROM user_departments dept WHERE dept.user_id = ?
                    )
                  )
              )
            )
          )

          ORDER BY

            fv.visit_date DESC,

            fv.visit_id DESC

        `,

        [
          outsideTeam ? 1 : 0,
          admin.user_id,
          admin.user_id,
          admin.department_id,
          admin.department_id,
          outsideTeam ? 1 : 0,
          admin.department_id,
          admin.user_id,
          admin.department_id,
          admin.user_id,
        ]

      );

    const visitsWithStops =

      await attachFieldVisitStops(

        visits

      );

    visitsWithStops.forEach(

      (visit) => {

        visit.all_people = [

          visit.full_name,

          ...(

            visit.team_members

              ? visit.team_members.split(

                  ", "

                )

              : []

          ),

        ].filter(Boolean);

      }

    );

    const summary = {

      total:

        visitsWithStops.length,

      approved:

        visitsWithStops.filter(

          (visit) =>

            visit.status ===

            "approved"

        ).length,

      pending:

        visitsWithStops.filter(

          (visit) =>

            visit.status ===

            "pending"

        ).length,

      changes_requested:

        visitsWithStops.filter(

          (visit) =>

            visit.status ===

            "changes_requested"

        ).length,

      rejected:

        visitsWithStops.filter(

          (visit) =>

            visit.status ===

            "rejected"

        ).length,

    };

    return res.json({
      success: true,
      can_approve_field_visit: Number(admin.can_approve_field_visit) === 1,
      summary,
      visits: visitsWithStops,

    });

  } catch (error) {

    console.error(

      "Department field visits error",

      error

    );

    return res

      .status(500)

      .json({

        success: false,

        message:

          "Failed to fetch field visits.",

      });

  }

};

/* =========================================================

   ADMIN - REVIEW FIELD VISIT

\========================================================= */

const reviewFieldVisit =

async (

  req,

  res

) => {

  try {

    const {

      admin,

      error,

    } =

      await getLoggedInAdmin(

        req

      );

    if (error) {

      return res

        .status(

          error.status

        )

        .json({

          success: false,

          message:

            error.message,

        });

    }

    if (Number(admin.can_approve_field_visit) !== 1) {
      return res.status(403).json({success:false,message:"Field Visit approval permission disabled."});
    }
    const visitId =

      Number(

        req.params.visitId

      );

    if (!visitId) {

      return res

        .status(400)

        .json({

          success: false,

          message:

            "Invalid field visit.",

        });

    }

    const status =

      String(

        req.body?.status ||

          ""

      )

        .toLowerCase()

        .trim();

    const reviewRemark =

      String(

        req.body

          ?.review_remark ||

          req.body?.remark ||

          ""

      ).trim();

    if (

      ![

        "approved",

        "changes_requested",

        "rejected",

      ].includes(

        status

      )

    ) {

      return res

        .status(400)

        .json({

          success: false,

          message:

            "Status must be approved, changes_requested, or rejected.",

        });

    }

    if (

      status === "changes_requested" &&

      !reviewRemark

    ) {

      return res.status(400).json({

        success: false,

        message:

          "A remark is required when requesting changes.",

      });

    }

    /*

      EXISTING SECURITY:

      Admin can review only an Employee

      Field Visit from their department.

      Admin's own visit is NOT handled here.

    */

    const [visitRows] =

      await db.query(

        `

          SELECT

            fv.visit_id,

            fv.employee_id,

            fv.status,

            employee.full_name,

            employee.department_id

          FROM employee_field_visits fv

          INNER JOIN users employee

            ON employee.user_id =

               fv.employee_id

          INNER JOIN roles employee_role

            ON employee_role.role_id =

               employee.role_id

          WHERE

            fv.visit_id = ?

            AND

            ( ? = 1 OR (

              EXISTS

              (

                SELECT 1

                FROM user_departments

                  employee_ud

                WHERE

                  employee_ud.user_id =

                    employee.user_id

                  AND

                  employee_ud.department_id

                  IN

                  (

                    SELECT

                      admin_ud.department_id

                    FROM user_departments

                      admin_ud

                    WHERE

                      admin_ud.user_id = ?

                  )

              )

              OR

              employee.department_id

              IN

              (

                SELECT

                  admin_ud.department_id

                FROM user_departments

                  admin_ud

                WHERE

                  admin_ud.user_id = ?

              )

              OR

              EXISTS

              (

                SELECT 1

                FROM user_departments

                  employee_ud

                WHERE

                  employee_ud.user_id =

                    employee.user_id

                  AND

                  employee_ud.department_id =

                    ?

              )

              OR

              employee.department_id =

                ?

            ))

            AND

              employee.user_id <> ?

            AND

            ( ? = 1 OR LOWER(

              COALESCE(

                employee_role.role_name,

                ''

              )

            ) = 'employee' )

          LIMIT 1

        `,

        [

          visitId,

          admin.is_global_field_visit_approver ? 1 : 0,

          admin.user_id,

          admin.user_id,

          admin.department_id,

          admin.department_id,

          admin.user_id,

          admin.is_global_field_visit_approver ? 1 : 0,
        ]

      );

    if (!visitRows.length) {

      return res

        .status(404)

        .json({

          success: false,

          message:

            "Only employee field visits from your department can be reviewed by Admin.",

        });

    }

    const currentVisit =

      visitRows[0];

    if (

      String(

        currentVisit.status ||

          ""

      ).toLowerCase() !==

      "pending"

    ) {

      return res

        .status(400)

        .json({

          success: false,

          message:

            "Only pending field visits can be reviewed.",

        });

    }

    const [reviewResult] = await db.query(`
        UPDATE employee_field_visits

        SET

          status = ?,

          reviewed_by = ?,

          reviewed_at = NOW(),

          review_remark = ?,

          updated_at = NOW()

        WHERE visit_id = ? AND LOWER(TRIM(status)) = 'pending'
      `,

      [

        status,

        admin.user_id,

        reviewRemark ||

          null,

        visitId,

      ]

    );

    if (!reviewResult.affectedRows) {
      return res.status(409).json({
        success: false,
        message: "This field visit has already been reviewed."
      });
    }

    const [updatedRows] =

      await db.query(

        `

          SELECT

            fv.visit_id,

            fv.employee_id,

            fv.visit_type,

            DATE_FORMAT(

              fv.visit_date,

              '%Y-%m-%d'

            ) AS visit_date,
            DATE_FORMAT(fv.end_date, '%Y-%m-%d') AS end_date,

            fv.duration_type,

            fv.half_day_session,

            fv.location,

            fv.comment,

            fv.conclusion,

            fv.remark,

            fv.status,

            fv.review_remark,

            DATE_FORMAT(

              fv.reviewed_at,

              '%Y-%m-%d %H:%i:%s'

            ) AS reviewed_at,

            employee.full_name,

            employee.email,

            reviewer.full_name

              AS reviewed_by_name

          FROM employee_field_visits fv

          INNER JOIN users employee

            ON employee.user_id =

               fv.employee_id

          LEFT JOIN users reviewer

            ON reviewer.user_id =

               fv.reviewed_by

          WHERE

            fv.visit_id = ?

          LIMIT 1

        `,

        [

          visitId,

        ]

      );

    const updatedVisits =

      await attachFieldVisitStops(

        updatedRows

      );

    return res.json({

      success: true,

      message:

        status ===

          "approved"

          ? "Field visit approved successfully."

          : status === "changes_requested"

            ? "Field visit returned to the employee for changes."

            : "Field visit rejected successfully.",

      visit:

        updatedVisits[0] ||

        null,

    });

  } catch (error) {

    console.error(

      "Review field visit error:",

      error

    );

    return res

      .status(500)

      .json({

        success: false,

        message:

          "Failed to review field visit.",

        error:

          error.message,

        sqlMessage:

          error.sqlMessage ||

          null,

      });

  }

};

/* =========================================================

   ADMIN - ADD OWN FIELD VISIT

\========================================================= */

const createAdminFieldVisit =

async (

  req,

  res

) => {

  try {

    const {

      admin,

      error,

    } =

      await getLoggedInAdmin(

        req

      );

    if (error) {

      return res

        .status(

          error.status

        )

        .json({

          success: false,

          message:

            error.message,

        });

    }

    const visitType =

      String(

        req.body?.visit_type ||

          "Sales Visit"

      ).trim() ||

      "Sales Visit";

    const visitDate =

      String(

        req.body?.visit_date ||

          ""

      ).trim();
    const endDate = String(req.body?.end_date || "").trim() || null;
    if (endDate && (!/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < visitDate)) {
      return res.status(400).json({ success: false, message: "End Date must be on or after Visit Date." });
    }

    const durationType =

      String(

        req.body?.duration_type ||

          "full_day"

      )

        .trim()

        .toLowerCase();

    const halfDaySession =

      String(

        req.body

          ?.half_day_session ||

          ""

      )

        .trim()

        .toLowerCase();

    /*

      NEW MULTI-LOCATION SUPPORT.

      Existing location/comment request

      automatically becomes Stop 1.

    */

    const visitStops =

      normalizeFieldVisitStops(

        req.body

      );

    const firstStop =

      visitStops[0] ||

      null;

    /*

      KEEP ORIGINAL COLUMNS.

      This protects existing frontend,

      attendance and older APIs.

    */

    const location =

      firstStop?.location ||

      String(

        req.body?.location ||

          ""

      ).trim();

    const comment =

      firstStop?.description ||

      String(

        req.body?.comment ||

          ""

      ).trim();

    const conclusion = String(firstStop?.conclusion ?? req.body?.conclusion ?? "").trim();

    const remark = String(firstStop?.remark ?? req.body?.remark ?? "").trim();

    /*

      VALIDATION

    */

    if (!visitDate) {

      return res

        .status(400)

        .json({

          success: false,

          message:

            "Visit date is required.",

        });

    }

    if (

      ![

        "full_day",

        "half_day",

      ].includes(

        durationType

      )

    ) {

      return res

        .status(400)

        .json({

          success: false,

          message:

            "Please select Full Day or Half Day.",

        });

    }

    if (

      durationType ===

        "half_day" &&

      ![

        "first_half",

        "second_half",

      ].includes(

        halfDaySession

      )

    ) {

      return res

        .status(400)

        .json({

          success: false,

          message:

            "Please select First Half or Second Half.",

        });

    }

    if (!location) {

      return res

        .status(400)

        .json({

          success: false,

          message:

            "Location is required.",

        });

    }

    if (!comment) {

      return res

        .status(400)

        .json({

          success: false,

          message:

            "Comment / reason is required.",

        });

    }

    const invalidStop =

      visitStops.find(

        (stop) =>

          !stop.location ||

          !stop.description

      );

    if (invalidStop) {

      return res

        .status(400)

        .json({

          success: false,

          message:

            "Each field visit location must have a location and description.",

        });

    }

    /*

      EXISTING RULE:

      Admin cannot approve own visit.

      Visit remains pending for

      Superadmin / Premal.

    */

    const [result] =

      await db.query(

        `

          INSERT INTO employee_field_visits

          (

            employee_id,

            visit_type,

            visit_date,

            end_date,
              duration_type,

            half_day_session,

            location,

            comment,

            conclusion,

            remark,

            status

          )

          VALUES

          (

            ?, ?, ?, ?, ?, ?, ?, ?, ?,

            ?, 'pending'

          )

        `,

        [

          admin.user_id,

          visitType,

          visitDate,

          endDate,
            durationType,

          durationType ===

            "half_day"

            ? halfDaySession

            : null,

          location,

          comment,

          conclusion ||

            null,

          remark ||

            null,

        ]

      );

    /*

      EXISTING TEAM MEMBERS

    */

    const teamMembers =

      Array.isArray(

        req.body?.visitor_ids

      )

        ? req.body.visitor_ids

        : [];

    if (

      teamMembers.length

    ) {

      const values =

        teamMembers.map(

          (id) => [

            result.insertId,

            Number(id),

          ]

        );

      await db.query(

        `

          INSERT INTO field_visit_members

          (

            visit_id,

            employee_id

          )

          VALUES ?

        `,

        [

          values,

        ]

      );

    }

    /*

      NEW:

      SAVE ORDERED VISIT LOCATIONS

    */

    if (

      visitStops.length

    ) {

      const stopValues =

        visitStops.map(

          (

            stop,

            index

          ) => [

            result.insertId,

            index + 1,

            stop.location,

            stop.visit_time ||

              null,

            stop.description ||

              null,
            stop.conclusion || null,
            stop.remark || null,

          ]

        );

      await db.query(

        `

          INSERT INTO field_visit_stops

          (

            visit_id,

            sequence_no,

            location,

            visit_time,

            description, conclusion, remark
          )

          VALUES ?

        `,

        [

          stopValues,

        ]

      );

    }

    /*

      EXISTING REVIEW TOKEN

    */

    const reviewToken =

      crypto

        .randomBytes(32)

        .toString("hex");

    await db.query(

      `

        INSERT INTO field_visit_review_tokens

        (

          visit_id,

          token,

          expires_at

        )

        VALUES

        (

          ?,

          ?,

          DATE_ADD(

            NOW(),

            INTERVAL 30 DAY

          )

        )

      `,

      [

        result.insertId,

        reviewToken,

      ]

    );

    /*

      GET SAVED VISIT

    */

    const [visitRows] =

      await db.query(

        `

          SELECT

            fv.visit_id,

            fv.employee_id,

            fv.visit_type,

            DATE_FORMAT(

              fv.visit_date,

              '%Y-%m-%d'

            ) AS visit_date,
              DATE_FORMAT(fv.end_date, '%Y-%m-%d') AS end_date,

            fv.duration_type,

            fv.half_day_session,

            fv.location,

            fv.comment,

            fv.conclusion,

            fv.remark,

            fv.status,

            fv.created_at

          FROM employee_field_visits fv

          WHERE

            fv.visit_id = ?

          LIMIT 1

        `,

        [

          result.insertId,

        ]

      );

    const savedVisits =

      await attachFieldVisitStops(

        visitRows

      );

    const savedVisit =

      savedVisits[0] ||

      null;

    /*

      EXISTING EMAIL FLOW

    */

    let emailResult = {

      sent:

        false,

      skipped:

        true,

    };

    try {

      const durationLabel =

        durationType ===

          "half_day"

          ? halfDaySession ===

              "first_half"

            ? "Half Day - First Half"

            : "Half Day - Second Half"

          : "Full Day";

      const subject =

        `Admin Field Visit - ${

          admin.full_name ||

          "Admin"

        }`;

      /*

        Keep email display unchanged

        for now.

        Stop 1 remains Location / Reason.

      */

      const text = `

An Admin Field Visit has been submitted for Superadmin approval.

Name: ${admin.full_name || "-"}

Email: ${admin.email || "-"}

Department: ${admin.department_name || "-"}

Role: Admin

Visit Type: ${visitType}

Date: ${visitDate}${endDate ? ` to ${endDate}` : ""}

Duration: ${durationLabel}

Location: ${location}

Reason:

${comment}

Status: Pending Superadmin Approval

Review Link:

https://myvol.in/superadmin/field-visits?visitId=${result.insertId}

Regards,

Valencia RMS

`;

      const html = `

        \<div style="font-family:Arial">

          \<h2 style="color:#ff5733">

            Admin Field Visit

          \</h2>

          \<p>

            An Admin Field Visit has been submitted for Superadmin approval.

          \</p>

          \<p>

            \<b>Name:\</b>

            ${admin.full_name || "-"}

            \<br/>

            \<b>Department:\</b>

            ${admin.department_name || "-"}

            \<br/>

            \<b>Visit Type:\</b>

            ${visitType}

            \<br/>

            \<b>Date:\</b>

            ${visitDate}

            \<br/>

            \<b>Duration:\</b>

            ${durationLabel}

            \<br/>

            \<b>Location:\</b>

            ${location}

            \<br/>

            \<b>Reason:\</b>

            ${comment}

            \<br/>

            \<b>Status:\</b>

            Pending Superadmin Approval

          \</p>

          \<table

            cellpadding="0"

            cellspacing="0"

            border="0"

            style="margin:20px 0;"

          >

            \<tr>

              \<td

                style="

                  background:#ff5733;

                  border-radius:8px;

                  text-align:center;

                "

              >

                \<a

                  href="https://myvol.in/superadmin/field-visits?visitId=${result.insertId}"

                  style="

                    display:inline-block;

                    padding:12px 24px;

                    color:#ffffff;

                    text-decoration:none;

                    font-weight:bold;

                    font-family:Arial,sans-serif;

                  "

                >

                  Review Field Visit

                \</a>

              \</td>

            \</tr>

          \</table>

          \<p>

            Regards,\<br/>

            Valencia RMS

          \</p>

        \</div>

      `;

      /*

        EXISTING APPROVERS:

        - all Superadmins

        - Premal Mehta

      */

      const [

        reviewerRows,

      ] =

        await db.query(

          `

            SELECT DISTINCT

              u.email

            FROM users u

            LEFT JOIN roles r

              ON r.role_id =

                 u.role_id

            WHERE

              LOWER(

                COALESCE(

                  u.status,

                  'active'

                )

              ) <> 'deleted'

              AND

              u.email

                IS NOT NULL

              AND

              TRIM(

                u.email

              ) <> ''

              AND

              (

                LOWER(

                  COALESCE(

                    r.role_name,

                    ''

                  )

                ) = 'superadmin'

                OR

                LOWER(

                  TRIM(

                    u.email

                  )

                ) =

                'premal.mehta@valencianutrition.com'

              )

          `

        );

      const toEmails = [

  ...new Set(

    reviewerRows

      .map((row) =>

        String(row.email || "")

          .trim()

          .toLowerCase()

      )

      .filter(

        (email) =>

          email &&

          email !== "manish@valencianutrition.com"

      )

  ),

];

      const ccEmails = [

        HR_FIELD_VISIT_EMAIL,

      ].filter(

        (email) =>

          email &&

          !toEmails.includes(

            String(

              email

            )

              .trim()

              .toLowerCase()

          )

      );

      const excludedFieldVisitEmail =

  "manish@valencianutrition.com";



const mailResponse =

  await sendMail({

    to: toEmails.filter(

      (email) =>

        email.trim().toLowerCase() !==

        excludedFieldVisitEmail

    ),

    cc: ccEmails.filter(

      (email) =>

        email.trim().toLowerCase() !==

        excludedFieldVisitEmail

    ),

    subject,

    text,

    html,

    replyTo: admin.email || undefined,

  });

      emailResult = {

        sent:

          !mailResponse

            ?.skipped,

        skipped:

          Boolean(

            mailResponse

              ?.skipped

          ),

        messageId:

          mailResponse

            ?.messageId ||

          null,

      };

    } catch (

      emailError

    ) {

      console.error(

        "Admin field visit email failed:",

        emailError

      );

      emailResult = {

        sent:

          false,

        skipped:

          false,

        error:

          emailError.message,

      };

    }

    return res

      .status(200)

      .json({

        success:

          true,

        message:

          "Field visit added successfully.",

        visit:

          savedVisit,

        email:

          emailResult,

      });

  } catch (error) {

    console.error(

      "Create Admin field visit error:",

      error

    );

    return res

      .status(500)

      .json({

        success:

          false,

        message:

          "Failed to add field visit.",

        error:

          error.message,

        sqlMessage:

          error.sqlMessage ||

          null,

      });

  }

};

const resubmitAdminFieldVisit = async (req,res) => {
  let connection;
  try {
    const { admin, error } = await getLoggedInAdmin(req);
    if (error) return res.status(error.status).json({success:false,message:error.message});
    const employeeId = Number(admin.user_id);
    const visitId=Number(req.params.visitId);
    if(!Number.isSafeInteger(visitId)||visitId<=0)
      return res.status(400).json({success:false,message:"Invalid field visit."});
    connection=await db.getConnection();await connection.beginTransaction();
    const [rows]=await connection.query(`SELECT visit_id,employee_id,status,visit_type,
      DATE_FORMAT(visit_date,'%Y-%m-%d') AS visit_date,DATE_FORMAT(end_date,'%Y-%m-%d') AS end_date,
      duration_type,half_day_session,location,comment,conclusion,remark
      FROM employee_field_visits WHERE visit_id=? AND employee_id=? LIMIT 1 FOR UPDATE`,[visitId,employeeId]);
    if(!rows.length){await connection.rollback();return res.status(404).json({success:false,message:"Field visit not found."});}
    const original=rows[0];
    if(String(original.status||"").toLowerCase()!=="changes_requested"){
      await connection.rollback();return res.status(409).json({success:false,message:"Only visits returned for review can be resubmitted."});
    }
    // Review corrections can change ONLY individual descriptions, conclusions and remarks.
    // Reject attempts to change original dates, visit type, duration or team.
    for(const k of ["visit_date","end_date","visit_type","duration_type","half_day_session","visitor_ids","location","comment"]){
      if(Object.prototype.hasOwnProperty.call(req.body||{},k)){
        const previous=k==="end_date" ? (original.end_date||null) :
          k==="half_day_session" ? (original.half_day_session||null) : original[k];
        if(k==="visitor_ids" || String(req.body[k]??"")!==String(previous??"")){
          await connection.rollback();return res.status(400).json({success:false,message:"Date, location, visit details and team are locked during correction."});
        }
      }
    }
    const [existing]=await connection.query(`SELECT stop_id,sequence_no,location,visit_time,description,conclusion,remark
      FROM field_visit_stops WHERE visit_id=? ORDER BY sequence_no,stop_id FOR UPDATE`,[visitId]);
    const submitted=req.body?.visit_stops;
    if(!Array.isArray(submitted)||!submitted.length){
      await connection.rollback();return res.status(400).json({success:false,message:"Visit locations are required."});
    }
    // Historic records without a stop row: create their single legacy stop once.
    if(!existing.length && submitted.length===1){
      await connection.query(`INSERT INTO field_visit_stops(visit_id,sequence_no,location,visit_time,description,conclusion,remark)
        VALUES(?,1,?,NULL,?,?,?)`,[visitId,original.location,original.comment,original.conclusion,original.remark]);
      const [created]=await connection.query(`SELECT stop_id,sequence_no,location,visit_time,description,conclusion,remark
        FROM field_visit_stops WHERE visit_id=? ORDER BY sequence_no,stop_id FOR UPDATE`,[visitId]);
      existing.push(...created);
    }
    if(submitted.length!==existing.length){await connection.rollback();return res.status(400).json({success:false,message:"Locations cannot be added or removed after submission."});}
    for(let i=0;i<existing.length;i++){
      const old=existing[i],incoming=submitted[i];
      if(!incoming || (incoming.stop_id!=null && Number(incoming.stop_id)!==Number(old.stop_id)) ||
        String(incoming.location??"")!==String(old.location??"") ||
        String(incoming.visit_time??"").slice(0,5)!==String(old.visit_time??"").slice(0,5)){
        await connection.rollback();return res.status(400).json({success:false,message:"Location names, times and order are locked."});
      }
      const description=String(incoming.description??"").trim();
      const conclusion=String(incoming.conclusion??old.conclusion??"").trim();
      const remark=String(incoming.remark??old.remark??"").trim();
      if(!description || description.length>30000 || conclusion.length>30000 || remark.length>30000){
        await connection.rollback();return res.status(400).json({success:false,message:"Invalid description, conclusion or remark."});
      }
      if(description!==String(old.description??"")||conclusion!==String(old.conclusion??"")||remark!==String(old.remark??"")){
        await connection.query(`UPDATE field_visit_stops SET description=?,conclusion=?,remark=?,updated_at=NOW() WHERE stop_id=? AND visit_id=?`,
          [description,conclusion||null,remark||null,old.stop_id,visitId]);
        await connection.query(`INSERT INTO field_visit_stop_edit_history
          (visit_id,stop_id,edited_by,visit_status,old_description,new_description,old_conclusion,new_conclusion,old_remark,new_remark)
          VALUES(?,?,?,?,?,?,?,?,?,?)`,[visitId,old.stop_id,employeeId,original.status,old.description,description,old.conclusion,conclusion,old.remark,remark]);
      }
    }
    const first=submitted[0];
    await connection.query(`UPDATE employee_field_visits
      SET comment=?,conclusion=?,remark=?,status='pending',reviewed_by=NULL,reviewed_at=NULL,updated_at=NOW()
      WHERE visit_id=? AND employee_id=? AND status='changes_requested'`,
      [String(first.description).trim(),String(first.conclusion??"").trim()||null,
       String(first.remark??"").trim()||null,visitId,employeeId]);
    await connection.commit();
    return res.json({success:true,message:"Field visit corrected and resubmitted for approval. Dates and locations preserved.",visit_id:visitId,status:"pending"});
  } catch(error){
    if(connection) await connection.rollback().catch(()=>{});
    console.error("Resubmit field visit error:",error);
    return res.status(500).json({success:false,message:"Failed to resubmit field visit."});
  } finally{if(connection)connection.release();}
};

/* =========================================================

   ADMIN - GET OWN FIELD VISITS

\========================================================= */

const getAdminFieldVisits =

async (

  req,

  res

) => {

  try {

    const {

      admin,

      error,

    } =

      await getLoggedInAdmin(

        req

      );

    if (error) {

      return res

        .status(

          error.status

        )

        .json({

          success: false,

          message:

            error.message,

        });

    }

    const [visits] =

      await db.query(

        `

          SELECT

            fv.*,

            creator.full_name,

            (

              SELECT GROUP_CONCAT(

                DISTINCT

                member_user.full_name

                ORDER BY

                  member_user.full_name

                SEPARATOR ', '

              )

              FROM field_visit_members

                member_link

              INNER JOIN users

                member_user

                ON

                  member_user.user_id =

                  member_link.employee_id

              WHERE

                member_link.visit_id =

                fv.visit_id

            ) AS team_members

          FROM employee_field_visits fv

          LEFT JOIN users creator

            ON creator.user_id =

               fv.employee_id

          WHERE

          (

            fv.employee_id = ?

            OR

            EXISTS

            (

              SELECT 1

              FROM field_visit_members

                fvm2

              WHERE

                fvm2.visit_id =

                  fv.visit_id

                AND

                fvm2.employee_id = ?

            )

          )

          ORDER BY

            fv.visit_date DESC,

            fv.visit_id DESC

        `,

        [

          admin.user_id,

          admin.user_id,

        ]

      );

    const visitsWithStops =

      await attachFieldVisitStops(

        visits

      );

    visitsWithStops.forEach(

      (visit) => {

        visit.all_people = [

          visit.full_name,

          ...(

            visit.team_members

              ? visit.team_members.split(

                  ", "

                )

              : []

          ),

        ].filter(Boolean);

      }

    );

    return res.json({

      success: true,

      visits:

        visitsWithStops,

    });

  } catch (error) {

    console.error(

      "Get Admin field visits error:",

      error

    );

    return res

      .status(500)

      .json({

        success: false,

        message:

          "Failed to fetch Admin field visits.",

      });

  }

};

const getEmployeesForFieldVisit = async(req,res)=>{

try{

const [rows] = await db.query(

`

SELECT

u.user_id,

u.full_name,

r.role_name

FROM users u

LEFT JOIN roles r

ON r.role_id = u.role_id

WHERE u.user_id != ?

AND LOWER(r.role_name) IN(

'employee',

'admin',

'administrator'

)

ORDER BY u.full_name ASC

`,

[

req.user.user_id

]

);

return res.json({

success:true,

employees:rows

});

}

catch(error){

console.error(

"ADMIN FIELD VISIT EMPLOYEE ERROR",

error

);

return res.status(500).json({

success:false,

message:error.message

});

}

};

module.exports = {

 getDepartmentAttendance,

 getDepartmentFieldVisits,

 reviewFieldVisit,

 getAdminDepartmentAttendance:

 getDepartmentAttendance,

 getAdminAttendance:

 getDepartmentAttendance,

 createAdminFieldVisit,

 resubmitAdminFieldVisit,

 getAdminFieldVisits,

getEmployeesForFieldVisit,

};
