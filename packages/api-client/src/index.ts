import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from "axios";
import type {
  AdminDashboardData,
  AdminTimetableSlotItem,
  AiAssistantMessage,
  AiAssistantReply,
  AnnouncementItem,
  AnnouncementReadReceipt,
  ApiEnvelope,
  ApiErrorDetail,
  ApiErrorEnvelope,
  AppConfig,
  AtRiskStudentItem,
  AttendanceMarkResult,
  AttendanceStatus,
  AuditLogItem,
  AuthSessionItem,
  AuthTokenResponse,
  BatchAttendanceHistoryItem,
  BatchItem,
  BatchRosterResponse,
  CollectionReportResponse,
  EnquiryItem,
  ExamItem,
  ExamMarkEntry,
  ExpenseItem,
  FacultyRatingItem,
  FeeInvoiceItem,
  FlashcardItem,
  HomeworkSubmissionItem,
  LeaveRequestItem,
  ManagedDoubtItem,
  ManagedHomeworkItem,
  ManagedMaterialItem,
  NotificationItem,
  NotificationPreferences,
  OfflinePaymentResult,
  OnlineOrderResponse,
  ParentWeeklyReport,
  SendNotificationPayload,
  StarStudentItem,
  StudentAdmitCard,
  StudentReportCard,
  TeacherRequestItem,
  OtpRequestResponse,
  ParentDashboardData,
  PaymentMode,
  PracticeQuizDetail,
  PracticeQuizSummary,
  PtmSlotItem,
  QuizAttemptResult,
  QuizLeaderboardEntry,
  ReceiptDetail,
  ReferralCouponItem,
  StudentAttendanceDetail,
  StudentAchievements,
  StudentDashboardData,
  StudentReferralInfo,
  StudentSyllabusSubject,
  TeacherPayrollItem,
  StudentDetail,
  StudentDoubtItem,
  StudentExamsAndResultsResponse,
  StudentFeesResponse,
  StudentHomeworkItem,
  StudentIdCard,
  StudentListItem,
  StudentTimetableResponse,
  StudyMaterialItem,
  SupportedLocale,
  SyllabusTopicItem,
  TeacherDashboardData,
  TeacherItem,
  UserProfile,
} from "@coachingos/shared-types";

export class CoachingApiError extends Error {
  status: number;
  code: string;
  requestId?: string;
  details?: ApiErrorDetail[];

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId?: string;
    details?: ApiErrorDetail[];
  }) {
    super(params.message);
    this.name = "CoachingApiError";
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
  }
}

export interface ApiClientConfig {
  baseUrl: string;
  getAccessToken: () => string | null;
  getRefreshToken: () => Promise<string | null>;
  getDeviceId: () => Promise<string>;
  getAppVersion?: () => string;
  onTokensRefreshed: (tokens: AuthTokenResponse) => Promise<void>;
  onSessionExpired: () => Promise<void>;
}

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

export function createCoachingApiClient(config: ApiClientConfig) {
  const client: AxiosInstance = axios.create({
    baseURL: config.baseUrl.replace(/\/$/, ""),
    timeout: 20000,
    headers: {
      "Content-Type": "application/json",
      "X-Client-Type": "mobile",
      "Bypass-Tunnel-Reminder": "1",
    },
  });

  let refreshPromise: Promise<string | null> | null = null;

  async function refreshSingleFlight(): Promise<string | null> {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
      try {
        const refreshToken = await config.getRefreshToken();
        if (!refreshToken) return null;
        const deviceId = await config.getDeviceId();
        const res = await axios.post<ApiEnvelope<AuthTokenResponse>>(
          `${config.baseUrl.replace(/\/$/, "")}/api/v1/auth/refresh`,
          { refresh_token: refreshToken, device_id: deviceId },
          { timeout: 15000, headers: { "X-Client-Type": "mobile" } }
        );
        if (res.data.success && res.data.data?.access_token) {
          await config.onTokensRefreshed(res.data.data);
          return res.data.data.access_token;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();

    return refreshPromise;
  }

  client.interceptors.request.use(async (reqConfig) => {
    const token = config.getAccessToken();
    if (token) {
      reqConfig.headers.Authorization = `Bearer ${token}`;
    }
    const deviceId = await config.getDeviceId();
    reqConfig.headers["X-Device-Id"] = deviceId;
    if (config.getAppVersion) {
      reqConfig.headers["X-App-Version"] = config.getAppVersion();
    }
    return reqConfig;
  });

  client.interceptors.response.use(
    (res) => res,
    async (error: AxiosError<ApiErrorEnvelope>) => {
      const original = error.config as RetryableConfig | undefined;
      const status = error.response?.status ?? 0;
      const path = original?.url ?? "";
      const isAuthEndpoint =
        path.includes("/auth/otp/") || path.includes("/auth/login") || path.includes("/auth/refresh");

      if ((status === 502 || status === 503) && original && !original._retry) {
        original._retry = true;
        await new Promise((r) => setTimeout(r, 250));
        return client(original);
      }

      if (status === 401 && original && !original._retry && !isAuthEndpoint) {
        original._retry = true;
        const nextToken = await refreshSingleFlight();
        if (nextToken) {
          original.headers.Authorization = `Bearer ${nextToken}`;
          return client(original);
        }
        await config.onSessionExpired();
      }

      const payload = error.response?.data;
      throw new CoachingApiError({
        status,
        code: payload?.error?.code ?? (status === 0 ? "NETWORK_ERROR" : "REQUEST_FAILED"),
        message:
          payload?.error?.message ??
          (status === 0
            ? "Unable to reach Ashwin Coaching Center server. Check your internet connection."
            : error.message || "Request failed"),
        requestId: payload?.meta?.request_id,
        details: payload?.error?.details,
      });
    }
  );

  async function unwrap<T>(promise: Promise<{ data: ApiEnvelope<T> }>): Promise<T> {
    const res = await promise;
    return res.data.data;
  }

  return {
    raw: client,
    refreshSession: refreshSingleFlight,

    // App & Config
    getAppConfig: () => unwrap<AppConfig>(client.get("/api/v1/app/config")),

    // Mobile + OTP Authentication
    requestOtp: (phone: string, purpose: "login" | "password_reset" = "login", allowStudentSignup = false) =>
      unwrap<OtpRequestResponse>(
        client.post("/api/v1/auth/otp/request", { phone, purpose, allow_student_signup: allowStudentSignup })
      ),

    verifyOtp: (payload: {
      phone: string;
      code: string;
      device_name: string;
      device_id: string;
    }) =>
      unwrap<AuthTokenResponse>(
        client.post("/api/v1/auth/otp/verify", { ...payload, client_type: "mobile" })
      ),

    googleLogin: (payload: {
      id_token?: string;
      access_token?: string;
      device_name: string;
      device_id: string;
    }) =>
      unwrap<AuthTokenResponse>(
        client.post("/api/v1/auth/google", { ...payload, client_type: "mobile" })
      ),

    exchangeNeonGoogleToken: (payload: {
      token: string;
      device_name: string;
      device_id: string;
      allow_student_signup?: boolean;
      allow_teacher_signup?: boolean;
    }) =>
      unwrap<AuthTokenResponse>(
        client.post("/api/v1/auth/neon-google/exchange", { ...payload, client_type: "mobile" })
      ),

    emailLogin: (payload: {
      email: string;
      password: string;
      device_name: string;
      device_id: string;
    }) =>
      unwrap<AuthTokenResponse>(
        client.post("/api/v1/auth/email/login", { ...payload, client_type: "mobile" })
      ),

    emailRegister: (payload: {
      full_name: string;
      email: string;
      password: string;
      phone?: string;
      account_role?: "student" | "teacher";
      target_grade?: string;
      preferred_batch_id?: string | null;
      parent_name?: string;
      parent_phone?: string;
      school_name?: string;
      referral_code?: string;
      device_name: string;
      device_id: string;
    }) =>
      unwrap<AuthTokenResponse>(
        client.post("/api/v1/auth/email/register", { ...payload, client_type: "mobile" })
      ),

    verifyReferralCode: (code: string) =>
      unwrap<{ valid: boolean; code: string; referrer_name: string; discount_percent: number }>(
        client.get("/api/v1/auth/verify-referral", { params: { code } })
      ),

    getPublicBatches: () =>
      unwrap<Array<{ id: string; code: string; name: string; grade_name: string }>>(
        client.get("/api/v1/auth/public-batches")
      ),

    submitStudentSelfProfile: (payload: {
      full_name: string;
      target_grade: string;
      phone: string;
      preferred_batch_id?: string | null;
      parent_name?: string;
      parent_phone?: string;
      school_name?: string;
      address?: string;
    }) =>
      unwrap<{ enquiry_id: string; admission_status: string; user: UserProfile }>(
        client.post("/api/v1/auth/student/self-profile", payload)
      ),

    rejectEnquiry: (enquiryId: string, reason?: string) =>
      unwrap<{ enquiry_id: string; status: string }>(
        client.post(`/api/v1/enquiries/${enquiryId}/reject`, null, { params: reason ? { reason } : undefined })
      ),

    submitTeacherSelfProfile: (payload: {
      full_name: string;
      phone: string;
      designation: string;
      subjects: string;
      qualification?: string;
      experience_years?: string;
    }) =>
      unwrap<{ request_id: string; admission_status: string; user: UserProfile }>(
        client.post("/api/v1/auth/teacher/self-profile", payload)
      ),

    listTeacherRequests: () =>
      unwrap<TeacherRequestItem[]>(client.get("/api/v1/teacher-requests")),

    approveTeacherRequest: (requestId: string) =>
      unwrap<{ request_id: string; staff_id: string; employee_code: string }>(
        client.post(`/api/v1/teacher-requests/${requestId}/approve`)
      ),

    rejectTeacherRequest: (requestId: string, reason?: string) =>
      unwrap<{ request_id: string; status: string }>(
        client.post(`/api/v1/teacher-requests/${requestId}/reject`, null, { params: reason ? { reason } : undefined })
      ),

    logout: (refreshToken?: string | null, pushToken?: string | null) =>
      unwrap<{ logged_out: boolean }>(
        client.post("/api/v1/auth/logout", {
          refresh_token: refreshToken ?? undefined,
          push_token: pushToken ?? undefined,
        })
      ),

    me: () => unwrap<{ user: UserProfile; session_id: string }>(client.get("/api/v1/auth/me")),

    updateProfile: (payload: {
      full_name?: string;
      email?: string | null;
      phone?: string | null;
      preferred_language?: SupportedLocale;
      avatar_url?: string | null;
      grade_name?: string | null;
      parent_name?: string | null;
      parent_phone?: string | null;
      school_name?: string | null;
      address?: string | null;
      designation?: string | null;
    }) => unwrap<UserProfile>(client.patch("/api/v1/profile", payload)),

    changePassword: (payload: { current_password: string; new_password: string }) =>
      unwrap<{ changed: boolean }>(client.post("/api/v1/profile/change-password", payload)),

    listSessions: () => unwrap<AuthSessionItem[]>(client.get("/api/v1/auth/sessions")),

    revokeSession: (sessionId: string) =>
      unwrap<{ revoked: boolean }>(client.delete(`/api/v1/auth/sessions/${sessionId}`)),

    // Push Tokens
    registerPushToken: (expoPushToken: string, deviceId: string) =>
      unwrap<{ registered: boolean }>(
        client.post("/api/v1/users/me/push-tokens", {
          expo_push_token: expoPushToken,
          device_id: deviceId,
          platform: "android",
        })
      ),

    unregisterPushToken: (expoPushToken: string) =>
      unwrap<{ removed: boolean }>(
        client.delete("/api/v1/users/me/push-tokens", { data: { expo_push_token: expoPushToken } })
      ),

    // Notifications
    registerDeviceToken: (payload: {
      device_token: string;
      platform: "android" | "ios" | "web";
      device_name?: string;
      device_id?: string;
      token_type?: "expo" | "fcm";
    }) => unwrap<{ registered: boolean; id: string }>(client.post("/api/v1/notifications/register-device", payload)),

    listNotifications: (params?: boolean | { unread_only?: boolean; category?: string; limit?: number; offset?: number }) => {
      const query =
        typeof params === "boolean"
          ? { unread_only: params }
          : params ?? {};
      return unwrap<{ items: NotificationItem[]; total?: number; unread_count: number }>(
        client.get("/api/v1/notifications", { params: query })
      );
    },

    getUnreadNotificationCount: () =>
      unwrap<{ unread_count: number }>(client.get("/api/v1/notifications/unread-count")),

    markNotificationRead: (id: string) =>
      unwrap<{ id: string; unread_count?: number }>(client.patch(`/api/v1/notifications/${id}/read`)),

    markAllNotificationsRead: () =>
      unwrap<{ marked_all: boolean; unread_count?: number }>(client.patch("/api/v1/notifications/read-all")),

    deleteNotification: (id: string) =>
      unwrap<{ deleted: boolean; unread_count?: number }>(client.delete(`/api/v1/notifications/${id}`)),

    clearAllNotifications: () =>
      unwrap<{ cleared: boolean; unread_count?: number }>(client.delete("/api/v1/notifications")),

    getNotificationPreferences: () =>
      unwrap<NotificationPreferences>(client.get("/api/v1/notifications/preferences")),

    updateNotificationPreferences: (payload: NotificationPreferences) =>
      unwrap<NotificationPreferences>(client.put("/api/v1/notifications/preferences", payload)),

    sendNotification: (payload: SendNotificationPayload) =>
      unwrap<{ sent_count: number }>(client.post("/api/v1/notifications/send", payload)),

    // Role Dashboards
    getAdminDashboard: () => unwrap<AdminDashboardData>(client.get("/api/v1/dashboard/admin")),
    getTeacherDashboard: () => unwrap<TeacherDashboardData>(client.get("/api/v1/dashboard/teacher")),
    getStudentDashboard: () => unwrap<StudentDashboardData>(client.get("/api/v1/dashboard/student")),
    getParentDashboard: (studentId?: string) =>
      unwrap<ParentDashboardData>(
        client.get("/api/v1/dashboard/parent", { params: studentId ? { student_id: studentId } : undefined })
      ),

    // Phase 4 — Admin Management
    listStudents: (params?: { search?: string; batch_id?: string; status?: string; page?: number }) =>
      unwrap<StudentListItem[]>(client.get("/api/v1/students", { params })),
    createStudent: (payload: {
      full_name: string;
      grade_name: string;
      batch_id?: string | null;
      phone?: string;
      guardian_name?: string;
      guardian_phone?: string;
    }) => unwrap<StudentListItem>(client.post("/api/v1/students", payload)),
    getStudentDetail: (id: string) => unwrap<StudentDetail>(client.get(`/api/v1/students/${id}`)),
    updateStudent: (
      id: string,
      payload: {
        full_name?: string;
        grade_name?: string;
        batch_id?: string | null;
        phone?: string;
        status?: "active" | "inactive" | "suspended" | "graduated";
      }
    ) => unwrap<{ id: string; full_name: string; grade_name: string; batch_id: string | null; status: string }>(client.patch(`/api/v1/students/${id}`, payload)),
    deleteStudent: (id: string) => unwrap<{ deleted: boolean; id: string }>(client.delete(`/api/v1/students/${id}`)),
    updateStudentStatus: (id: string, status: "active" | "inactive" | "suspended" | "graduated") =>
      unwrap<{ id: string; status: string }>(client.patch(`/api/v1/students/${id}/status`, { status })),
    getStudentIdCard: (id: string) => unwrap<StudentIdCard>(client.get(`/api/v1/students/${id}/id-card`)),

    listBatches: () => unwrap<BatchItem[]>(client.get("/api/v1/batches")),
    createBatch: (payload: {
      name: string;
      code: string;
      grade_name: string;
      batch_type: "school_tuition" | "competitive" | "foundation" | "crash_course";
      primary_teacher_id?: string | null;
    }) => unwrap<BatchItem>(client.post("/api/v1/batches", payload)),
    updateBatch: (
      id: string,
      payload: {
        name?: string;
        grade_name?: string;
        batch_type?: "school_tuition" | "competitive" | "foundation" | "crash_course";
        primary_teacher_id?: string | null;
        status?: "active" | "inactive";
      }
    ) => unwrap<{ id: string; name: string; grade_name: string; status: string }>(client.patch(`/api/v1/batches/${id}`, payload)),
    deleteBatch: (id: string) => unwrap<{ deleted: boolean; id: string }>(client.delete(`/api/v1/batches/${id}`)),

    listTeachers: () => unwrap<TeacherItem[]>(client.get("/api/v1/teachers")),
    createTeacher: (payload: { full_name: string; phone: string; email?: string; designation: string }) =>
      unwrap<TeacherItem>(client.post("/api/v1/teachers", payload)),
    updateTeacher: (
      id: string,
      payload: {
        full_name?: string;
        phone?: string;
        email?: string | null;
        designation?: string;
        status?: "active" | "inactive";
        batch_ids?: string[];
      }
    ) => unwrap<{ id: string; full_name: string; designation: string; status: string }>(client.patch(`/api/v1/teachers/${id}`, payload)),
    deleteTeacher: (id: string) => unwrap<{ deleted: boolean; id: string }>(client.delete(`/api/v1/teachers/${id}`)),

    listAdminTimetable: (batchId?: string) =>
      unwrap<AdminTimetableSlotItem[]>(client.get("/api/v1/timetable", { params: batchId ? { batch_id: batchId } : undefined })),
    createTimetableSlot: (payload: {
      batch_id: string;
      subject_name: string;
      teacher_staff_id?: string | null;
      room_name: string;
      day_of_week: number;
      start_time: string;
      end_time: string;
    }) => unwrap<{ id: string; batch_id: string; subject_name: string }>(client.post("/api/v1/timetable", payload)),
    deleteTimetableSlot: (id: string) => unwrap<{ deleted: boolean; id: string }>(client.delete(`/api/v1/timetable/${id}`)),

    listEnquiries: (status?: string) =>
      unwrap<EnquiryItem[]>(client.get("/api/v1/enquiries", { params: status ? { status } : undefined })),
    createEnquiry: (payload: { student_name: string; phone: string; target_grade: string }) =>
      unwrap<EnquiryItem>(client.post("/api/v1/enquiries", payload)),
    convertEnquiry: (id: string, batchId?: string | null) =>
      unwrap<{ enquiry_id: string; student_id: string; admission_number: string }>(
        client.post(`/api/v1/enquiries/${id}/convert`, { batch_id: batchId ?? null })
      ),

    listAnnouncements: () => unwrap<AnnouncementItem[]>(client.get("/api/v1/announcements")),
    createAnnouncement: (payload: { title: string; body: string; priority: "normal" | "important" | "urgent"; attachment_url?: string | null }) =>
      unwrap<AnnouncementItem & { notified_users: number }>(client.post("/api/v1/announcements", payload)),

    listLeaves: (status?: string) =>
      unwrap<LeaveRequestItem[]>(client.get("/api/v1/leaves", { params: status ? { status } : undefined })),
    reviewLeave: (id: string, status: "approved" | "rejected") =>
      unwrap<{ id: string; status: string }>(client.patch(`/api/v1/leaves/${id}/review`, { status })),

    // Phase 5 — Teacher Attendance & Leave Submission
    getBatchRoster: (batchId: string, attendanceDate?: string) =>
      unwrap<BatchRosterResponse>(
        client.get(`/api/v1/attendance/batches/${batchId}/roster`, {
          params: attendanceDate ? { attendance_date: attendanceDate } : undefined,
        })
      ),
    markBatchAttendance: (
      batchId: string,
      payload: {
        attendance_date: string;
        base_version: number;
        client_mutation_id: string;
        records: Array<{ student_id: string; status: AttendanceStatus }>;
      }
    ) =>
      unwrap<AttendanceMarkResult>(
        client.post(`/api/v1/attendance/batches/${batchId}/mark`, payload, {
          headers: { "Idempotency-Key": payload.client_mutation_id },
        })
      ),
    getBatchAttendanceHistory: (batchId: string) =>
      unwrap<BatchAttendanceHistoryItem[]>(client.get(`/api/v1/attendance/batches/${batchId}/history`)),
    getStudentAttendance: (studentId: string) =>
      unwrap<StudentAttendanceDetail>(client.get(`/api/v1/attendance/student/${studentId}`)),
    listMyLeaves: () => unwrap<LeaveRequestItem[]>(client.get("/api/v1/leaves/my")),
    createLeaveRequest: (payload: {
      from_date: string;
      to_date: string;
      reason: string;
      student_id?: string | null;
    }) => unwrap<LeaveRequestItem>(client.post("/api/v1/leaves", payload)),

    // Phase 6 & 7 — Student & Parent Timetable & Exams
    getStudentTimetable: (studentId: string) =>
      unwrap<StudentTimetableResponse>(client.get(`/api/v1/timetable/student/${studentId}`)),
    getStudentExamsAndResults: (studentId: string) =>
      unwrap<StudentExamsAndResultsResponse>(client.get(`/api/v1/students/${studentId}/exams-and-results`)),

    // Phase 8 — Fees, Razorpay Online/Offline Payments & Receipts
    getStudentFees: (studentId: string) =>
      unwrap<StudentFeesResponse>(client.get(`/api/v1/fees/student/${studentId}`)),
    createFeeInvoice: (payload: {
      student_id: string;
      period_label: string;
      due_date: string;
      total_paise: number;
    }) => unwrap<FeeInvoiceItem>(client.post("/api/v1/fees/invoices", payload)),
    recordOfflinePayment: (payload: {
      student_id: string;
      invoice_id: string;
      amount_paise: number;
      payment_mode: Exclude<PaymentMode, "online">;
      client_mutation_id: string;
    }) =>
      unwrap<OfflinePaymentResult>(
        client.post("/api/v1/fees/payments/offline", payload, {
          headers: { "Idempotency-Key": payload.client_mutation_id },
        })
      ),
    createOnlineOrder: (payload: {
      student_id: string;
      invoice_id: string;
      amount_paise: number;
      client_mutation_id: string;
    }) =>
      unwrap<OnlineOrderResponse>(
        client.post("/api/v1/fees/payments/online-orders", payload, {
          headers: { "Idempotency-Key": payload.client_mutation_id },
        })
      ),
    verifyOnlineOrder: (payload: {
      provider_order_id: string;
      provider_payment_id: string;
      provider_signature: string;
    }) =>
      unwrap<{ verified: boolean; payment_id: string; receipt_id: string | null; receipt_number: string | null }>(
        client.post("/api/v1/fees/payments/online-orders/verify", payload)
      ),
    getReceiptDetail: (receiptId: string) =>
      unwrap<ReceiptDetail>(client.get(`/api/v1/fees/receipts/${receiptId}`)),
    getCollectionReport: () =>
      unwrap<CollectionReportResponse>(client.get("/api/v1/fees/reports/collection")),

    // Student Learning Features (Homework, Materials, Practice Quizzes, Doubts)
    listStudentHomework: (studentId: string) =>
      unwrap<StudentHomeworkItem[]>(client.get(`/api/v1/homework/student/${studentId}`)),
    submitHomework: (homeworkId: string, textAnswer: string) =>
      unwrap<{ homework_id: string; submission_status: string; text_answer: string }>(
        client.post(`/api/v1/homework/${homeworkId}/submit`, { text_answer: textAnswer })
      ),
    listStudyMaterials: (studentId: string, subject?: string) =>
      unwrap<StudyMaterialItem[]>(
        client.get(`/api/v1/materials/student/${studentId}`, {
          params: subject && subject !== "all" ? { subject } : undefined,
        })
      ),
    listPracticeQuizzes: (studentId: string) =>
      unwrap<PracticeQuizSummary[]>(client.get(`/api/v1/quizzes/student/${studentId}`)),
    getPracticeQuiz: (quizId: string) =>
      unwrap<PracticeQuizDetail>(client.get(`/api/v1/quizzes/${quizId}`)),
    submitQuizAttempt: (quizId: string, answers: Record<string, number>) =>
      unwrap<QuizAttemptResult>(client.post(`/api/v1/quizzes/${quizId}/attempt`, { answers })),
    getQuizLeaderboard: (quizId: string) =>
      unwrap<QuizLeaderboardEntry[]>(client.get(`/api/v1/quizzes/${quizId}/leaderboard`)),
    listStudentDoubts: (studentId: string) =>
      unwrap<StudentDoubtItem[]>(client.get(`/api/v1/doubts/student/${studentId}`)),
    createStudentDoubt: (payload: { subject_name: string; question: string; attachment_url?: string | null }) =>
      unwrap<StudentDoubtItem>(client.post("/api/v1/doubts", payload)),
    getStudentReferral: () => unwrap<StudentReferralInfo>(client.get("/api/v1/student/referral")),

    // Advanced Admin & Teacher Operations
    listExpenses: () => unwrap<{ total_paise: number; items: ExpenseItem[] }>(client.get("/api/v1/expenses")),
    createExpense: (payload: {
      category: string;
      description: string;
      amount_paise: number;
      payment_mode: "cash" | "upi" | "bank_transfer" | "card";
    }) => unwrap<ExpenseItem>(client.post("/api/v1/expenses", payload)),

    listExams: () => unwrap<ExamItem[]>(client.get("/api/v1/exams")),
    createExam: (payload: {
      batch_id: string;
      title: string;
      subject_name: string;
      exam_date: string;
      max_marks: number;
    }) => unwrap<ExamItem>(client.post("/api/v1/exams", payload)),
    getExamMarksRoster: (examId: string) =>
      unwrap<{ exam: ExamItem; entries: ExamMarkEntry[] }>(client.get(`/api/v1/exams/${examId}/marks`)),
    saveExamMarks: (
      examId: string,
      entries: Array<{ student_id: string; marks_obtained: number | null; is_absent: boolean }>
    ) => unwrap<{ saved: number }>(client.put(`/api/v1/exams/${examId}/marks`, { entries })),
    publishExamResults: (examId: string) =>
      unwrap<{ id: string; status: string }>(client.post(`/api/v1/exams/${examId}/publish`)),

    manageHomework: () => unwrap<ManagedHomeworkItem[]>(client.get("/api/v1/homework/manage")),
    createHomework: (payload: { batch_id: string; subject_name: string; title: string; due_date: string }) =>
      unwrap<{ id: string }>(client.post("/api/v1/homework", payload)),
    listHomeworkSubmissions: (homeworkId: string) =>
      unwrap<HomeworkSubmissionItem[]>(client.get(`/api/v1/homework/${homeworkId}/submissions`)),
    gradeHomeworkSubmission: (submissionId: string, payload: { score: number; feedback: string }) =>
      unwrap<{ id: string; status: string }>(client.patch(`/api/v1/homework/submissions/${submissionId}/grade`, payload)),

    manageMaterials: () => unwrap<ManagedMaterialItem[]>(client.get("/api/v1/materials/manage")),
    createMaterial: (payload: {
      batch_id: string;
      subject_name: string;
      title: string;
      description: string;
      material_type: "pdf" | "video" | "worksheet" | "syllabus";
      resource_url: string;
    }) => unwrap<{ id: string }>(client.post("/api/v1/materials", payload)),

    manageDoubts: () => unwrap<ManagedDoubtItem[]>(client.get("/api/v1/doubts/manage")),
    answerDoubt: (doubtId: string, answer: string, answerAttachmentUrl?: string | null) =>
      unwrap<{ id: string; status: string }>(
        client.patch(`/api/v1/doubts/${doubtId}/answer`, {
          answer,
          ...(answerAttachmentUrl ? { answer_attachment_url: answerAttachmentUrl } : {}),
        })
      ),

    listSyllabus: (batchId?: string) =>
      unwrap<SyllabusTopicItem[]>(
        client.get("/api/v1/syllabus", { params: batchId && batchId !== "all" ? { batch_id: batchId } : undefined })
      ),
    createSyllabusTopic: (payload: { batch_id: string; subject_name: string; title: string }) =>
      unwrap<{ id: string }>(client.post("/api/v1/syllabus", payload)),
    toggleSyllabusTopic: (topicId: string) =>
      unwrap<{ id: string; is_completed: boolean }>(client.patch(`/api/v1/syllabus/${topicId}/toggle`)),

    listAuditLogs: () => unwrap<AuditLogItem[]>(client.get("/api/v1/audit-logs")),

    manageQuizzes: () =>
      unwrap<
        Array<{
          id: string;
          batch_id: string;
          batch_name: string;
          subject_name: string;
          title: string;
          duration_minutes: number;
          question_count: number;
          attempt_count: number;
          created_at: string;
        }>
      >(client.get("/api/v1/staff/quizzes/manage")),
    createQuiz: (payload: {
      batch_id: string;
      subject_name: string;
      title: string;
      duration_minutes: number;
      questions: Array<{
        question_text: string;
        options: string[];
        correct_index: number;
        explanation?: string;
      }>;
    }) =>
      unwrap<{ id: string; title: string; batch_name: string; duration_minutes: number; question_count: number }>(
        client.post("/api/v1/staff/quizzes", payload)
      ),

    getReceiptPdfLink: (receiptId: string) =>
      unwrap<{ receipt_id: string; receipt_number: string; pdf_url: string }>(
        client.get(`/api/v1/fees/receipts/${receiptId}/pdf-link`)
      ),

    chatWithAiAssistant: (payload: { message: string; history?: AiAssistantMessage[] }) =>
      unwrap<AiAssistantReply>(client.post("/api/v1/student/ai-assistant/chat", payload)),

    // Admin 20-Module Control Endpoints
    promoteStudents: (payload: { student_ids: string[]; next_grade_name: string; next_batch_id?: string | null }) =>
      unwrap<{ promoted_count: number }>(client.post("/api/v1/admin/students/promote", payload)),
    importStudentsCsv: (payload: { csv_text: string; default_grade_name?: string; default_batch_id?: string | null }) =>
      unwrap<{ imported_count: number }>(client.post("/api/v1/admin/students/import-csv", payload)),
    exportStudentsCsv: () => unwrap<{ csv: string; count: number }>(client.get("/api/v1/admin/students/export-csv")),

    listParents: () =>
      unwrap<Array<{ id: string; user_id: string; full_name: string; phone: string; email: string | null; login_status: string; children: Array<{ id: string; full_name: string; grade_name: string; relationship: string }> }>>(
        client.get("/api/v1/admin/parents")
      ),
    createParent: (payload: { full_name: string; phone: string; email?: string; student_ids: string[]; relationship?: string }) =>
      unwrap<{ id: string; full_name: string; phone: string }>(client.post("/api/v1/admin/parents", payload)),
    updateParent: (guardianId: string, payload: { full_name?: string; email?: string | null; student_ids?: string[]; login_active?: boolean }) =>
      unwrap<{ id: string; full_name: string }>(client.patch(`/api/v1/admin/parents/${guardianId}`, payload)),

    getTeacherAttendance: (attendanceDate?: string) =>
      unwrap<{ date: string; items: Array<{ teacher_staff_id: string; full_name: string; designation: string; status: string }> }>(
        client.get("/api/v1/admin/teacher-attendance", { params: attendanceDate ? { attendance_date: attendanceDate } : undefined })
      ),
    markTeacherAttendance: (payload: { attendance_date: string; records: Array<{ teacher_staff_id: string; status: string }> }) =>
      unwrap<{ saved: number }>(client.post("/api/v1/admin/teacher-attendance", payload)),
    getAttendanceShortage: (threshold = 75) =>
      unwrap<Array<{ student_id: string; full_name: string; admission_number: string; grade_name: string; attendance_pct: number; present: number; total: number }>>(
        client.get("/api/v1/admin/attendance/shortage", { params: { threshold } })
      ),
    notifyAbsentParents: () =>
      unwrap<{
        notified_count: number;
        absent_contacts?: Array<{ student_name: string; parent_name: string; parent_phone: string; whatsapp_text: string }>;
      }>(client.post("/api/v1/admin/attendance/notify-absent")),

    listFeeStructures: () =>
      unwrap<Array<{ id: string; title: string; grade_name: string; batch_id: string | null; frequency: string; amount_paise: number; late_fee_paise: number; discount_paise: number }>>(
        client.get("/api/v1/admin/fee-structures")
      ),
    createFeeStructure: (payload: { title: string; grade_name: string; batch_id?: string | null; frequency: "monthly" | "quarterly" | "yearly" | "one_time"; amount_paise: number; late_fee_paise?: number; discount_paise?: number }) =>
      unwrap<{ id: string; title: string }>(client.post("/api/v1/admin/fee-structures", payload)),
    deleteFeeStructure: (id: string) => unwrap<{ deleted: boolean }>(client.delete(`/api/v1/admin/fee-structures/${id}`)),
    assignBatchFee: (payload: { batch_id: string; period_label: string; due_date: string; amount_paise: number; discount_paise?: number }) =>
      unwrap<{ invoices_created: number }>(client.post("/api/v1/admin/fees/assign-batch", payload)),
    sendFeeDueReminders: (dueWithinDays = 3, onlyDueSoon = false) =>
      unwrap<{
        reminders_sent: number;
        due_contacts?: Array<{ student_name: string; parent_phone: string; amount_inr: number; due_date: string; whatsapp_text: string }>;
      }>(client.post("/api/v1/admin/fees/send-reminders", undefined, { params: { due_within_days: dueWithinDays, only_due_soon: onlyDueSoon } })),

    getExamToppers: (batchId?: string) =>
      unwrap<{
        exam_id: string;
        exam_title: string;
        subject_name: string;
        batch_name: string;
        max_marks: number;
        toppers: Array<{ rank: number; student_id: string; student_name: string; marks_obtained: number; percentage: number }>;
      } | null>(client.get("/api/v1/exams/toppers", { params: batchId ? { batch_id: batchId } : undefined })),
    refundPayment: (payload: { payment_id: string; reason: string }) =>
      unwrap<{ refunded: boolean; payment_id: string }>(client.post("/api/v1/admin/fees/refund", payload)),

    getReportsSummary: () =>
      unwrap<{ total_students: number; active_students: number; overall_attendance_pct: number; collected_paise: number; pending_paise: number; total_homework: number; total_submissions: number; total_exams: number; open_enquiries: number }>(
        client.get("/api/v1/admin/reports/summary")
      ),

    getCommunicationDirectory: () =>
      unwrap<Array<{ id: string; name: string; phone: string; role: string; subtitle: string }>>(client.get("/api/v1/admin/directory")),
    listCommunications: () =>
      unwrap<Array<{ id: string; recipient_name: string; recipient_phone: string; recipient_role: string; channel: string; message: string; created_at: string }>>(
        client.get("/api/v1/admin/communications")
      ),
    logCommunication: (payload: { recipient_name: string; recipient_phone: string; recipient_role?: string; channel: "whatsapp" | "call" | "sms" | "in_app"; message: string }) =>
      unwrap<{ id: string }>(client.post("/api/v1/admin/communications", payload)),

    listGallery: () =>
      unwrap<Array<{ id: string; title: string; category: string; image_url: string; caption: string }>>(client.get("/api/v1/admin/gallery")),
    createGalleryItem: (payload: { title: string; category: "campus" | "event" | "topper" | "achievement"; image_url: string; caption: string }) =>
      unwrap<{ id: string }>(client.post("/api/v1/admin/gallery", payload)),
    deleteGalleryItem: (id: string) => unwrap<{ deleted: boolean }>(client.delete(`/api/v1/admin/gallery/${id}`)),

    listEvents: () =>
      unwrap<Array<{ id: string; title: string; event_type: string; event_date: string; description: string }>>(client.get("/api/v1/admin/events")),
    createEvent: (payload: { title: string; event_type: "holiday" | "exam" | "ptm" | "event" | "fee_due"; event_date: string; description: string }) =>
      unwrap<{ id: string }>(client.post("/api/v1/admin/events", payload)),
    deleteEvent: (id: string) => unwrap<{ deleted: boolean }>(client.delete(`/api/v1/admin/events/${id}`)),

    listAdminUsers: () =>
      unwrap<Array<{ id: string; full_name: string; email: string | null; phone: string; role_code: string; role_name: string; status: string }>>(
        client.get("/api/v1/admin/users")
      ),
    updateUserAccessStatus: (userId: string, status: "active" | "suspended" | "deactivated") =>
      unwrap<{ id: string; status: string }>(client.patch(`/api/v1/admin/users/${userId}/status`, { status })),
    createStaffOrAdminUser: (payload: { full_name: string; email: string; phone: string; password: string; role_code: "admin" | "teacher" | "accountant" | "receptionist" }) =>
      unwrap<{ id: string; email: string; role_code: string }>(client.post("/api/v1/admin/users/create-admin", payload)),

    getInstituteSettings: () =>
      unwrap<{ name: string; short_code: string; support_phone: string; email: string | null; address: string; attendance_mode: "session" | "daily"; timezone: string; currency: string }>(
        client.get("/api/v1/admin/settings")
      ),
    updateInstituteSettings: (payload: { name?: string; support_phone?: string; email?: string | null; address?: string; attendance_mode?: "session" | "daily" }) =>
      unwrap<{ updated: boolean; name: string }>(client.patch("/api/v1/admin/settings", payload)),

    qrAttendanceCheckin: (qrPayload: string) =>
      unwrap<{ student_id: string; student_name: string; admission_number: string; status: string; attendance_date: string }>(
        client.post("/api/v1/attendance/qr-checkin", { qr_payload: qrPayload }, { timeout: 8000 })
      ),
    deleteMyAccount: () => unwrap<{ deleted: boolean }>(client.delete("/api/v1/profile/me")),
    uploadFile: (formData: FormData, folder = "doubts") => {
      formData.append("folder", folder);
      return unwrap<{ url: string; key: string; content_type: string; bytes: number }>(
        client.post("/api/v1/storage/upload", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        })
      );
    },
    getAtRiskStudents: () => unwrap<AtRiskStudentItem[]>(client.get("/api/v1/dashboard/at-risk-students")),
    getParentWeeklyReport: (studentId: string) =>
      unwrap<ParentWeeklyReport>(client.get(`/api/v1/dashboard/parent/weekly-report/${studentId}`)),
    listCoupons: () => unwrap<ReferralCouponItem[]>(client.get("/api/v1/admin/coupons")),
    createCoupon: (payload: { code: string; discount_percent: number; max_discount_paise?: number }) =>
      unwrap<ReferralCouponItem>(client.post("/api/v1/admin/coupons", payload)),
    applyCouponToInvoice: (payload: { invoice_id: string; code: string }) =>
      unwrap<{ invoice_id: string; code: string; discount_applied_paise: number; new_balance_paise: number }>(
        client.post("/api/v1/fees/apply-coupon", payload)
      ),
    getStudentSyllabus: (studentId: string) =>
      unwrap<StudentSyllabusSubject[]>(client.get(`/api/v1/syllabus/student/${studentId}`)),
    getStudentAchievements: (studentId: string) =>
      unwrap<StudentAchievements>(client.get(`/api/v1/student/achievements/${studentId}`)),
    listPtmSlots: () => unwrap<PtmSlotItem[]>(client.get("/api/v1/admin/ptm/slots")),
    createPtmSlot: (payload: { title: string; ptm_date: string; time_slot: string; teacher_name: string }) =>
      unwrap<{ id: string }>(client.post("/api/v1/admin/ptm/slots", payload)),
    bookPtmSlot: (slotId: string, studentId: string) =>
      unwrap<{ id: string; status: string }>(client.post(`/api/v1/admin/ptm/slots/${slotId}/book`, { student_id: studentId })),
    getTeacherPayroll: () => unwrap<TeacherPayrollItem[]>(client.get("/api/v1/admin/teacher-payroll")),
    exportFullBackup: () => unwrap<Record<string, unknown>>(client.get("/api/v1/admin/backup/export")),
    listFlashcards: (studentId: string) => unwrap<FlashcardItem[]>(client.get(`/api/v1/flashcards/student/${studentId}`)),
    createFlashcard: (payload: { batch_id: string; subject_name: string; front_text: string; back_text: string }) =>
      unwrap<{ id: string }>(client.post("/api/v1/flashcards", payload)),
    getReportCard: (studentId: string) => unwrap<StudentReportCard>(client.get(`/api/v1/student/report-card/${studentId}`)),
    submitReview: (payload: { rating: number; comment: string; class_label?: string }) =>
      unwrap<{ id: string; name: string; rating: number; quote: string; published: boolean }>(client.post("/api/v1/reviews", payload)),
    createInstallments: (payload: { student_id: string; total_amount_paise: number; num_installments: number; first_due_date: string; title_prefix?: string }) =>
      unwrap<{ invoices_created: number; invoice_ids: string[] }>(client.post("/api/v1/admin/fees/create-installments", payload)),
    getAnnouncementReads: (announcementId: string) =>
      unwrap<AnnouncementReadReceipt>(client.get(`/api/v1/admin/announcements/${announcementId}/reads`)),
    assignSubstitute: (slotId: string, payload: { substitute_teacher_name: string; note?: string }) =>
      unwrap<{ notified_count: number; substitute_teacher: string }>(client.post(`/api/v1/admin/timetable/${slotId}/substitute`, payload)),
    updateEnquiryFollowup: (enquiryId: string, payload: { follow_up_date?: string | null; lead_tag: "hot" | "warm" | "cold"; follow_up_notes?: string }) =>
      unwrap<{ id: string; lead_tag: string }>(client.patch(`/api/v1/admin/enquiries/${enquiryId}/followup`, payload)),
    getStarStudents: () => unwrap<StarStudentItem[]>(client.get("/api/v1/admin/star-students")),
    getAdmitCard: (studentId: string) => unwrap<StudentAdmitCard>(client.get(`/api/v1/student/admit-card/${studentId}`)),
    submitFacultyRating: (payload: { teacher_name: string; subject_name: string; rating: number; feedback?: string }) =>
      unwrap<{ id: string; submitted: boolean }>(client.post("/api/v1/student/faculty-ratings", payload)),
    listFacultyRatings: () => unwrap<FacultyRatingItem[]>(client.get("/api/v1/admin/faculty-ratings")),
    chatWithAdminAiAssistant: (payload: { message: string; history?: AiAssistantMessage[] }) =>
      unwrap<AiAssistantReply>(client.post("/api/v1/admin/ai-assistant/chat", payload)),
  };
}

export type CoachingApiClient = ReturnType<typeof createCoachingApiClient>;
