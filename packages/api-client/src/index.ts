import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from "axios";
import type {
  AdminDashboardData,
  AnnouncementItem,
  ApiEnvelope,
  ApiErrorDetail,
  ApiErrorEnvelope,
  AppConfig,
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
  FeeInvoiceItem,
  HomeworkSubmissionItem,
  LeaveRequestItem,
  ManagedDoubtItem,
  ManagedHomeworkItem,
  ManagedMaterialItem,
  NotificationItem,
  NotificationPreferences,
  OfflinePaymentResult,
  OnlineOrderResponse,
  SendNotificationPayload,
  OtpRequestResponse,
  ParentDashboardData,
  PaymentMode,
  PracticeQuizDetail,
  PracticeQuizSummary,
  QuizAttemptResult,
  ReceiptDetail,
  StudentAttendanceDetail,
  StudentDashboardData,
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
    requestOtp: (phone: string, purpose: "login" | "password_reset" = "login") =>
      unwrap<OtpRequestResponse>(client.post("/api/v1/auth/otp/request", { phone, purpose })),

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
      id_token: string;
      device_name: string;
      device_id: string;
    }) =>
      unwrap<AuthTokenResponse>(
        client.post("/api/v1/auth/google", { ...payload, client_type: "mobile" })
      ),

    logout: (refreshToken?: string | null, pushToken?: string | null) =>
      unwrap<{ logged_out: boolean }>(
        client.post("/api/v1/auth/logout", {
          refresh_token: refreshToken ?? undefined,
          push_token: pushToken ?? undefined,
        })
      ),

    me: () => unwrap<{ user: UserProfile; session_id: string }>(client.get("/api/v1/auth/me")),

    updateProfile: (payload: { full_name?: string; email?: string | null; preferred_language?: SupportedLocale }) =>
      unwrap<UserProfile>(client.patch("/api/v1/profile", payload)),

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

    listTeachers: () => unwrap<TeacherItem[]>(client.get("/api/v1/teachers")),
    createTeacher: (payload: { full_name: string; phone: string; email?: string; designation: string }) =>
      unwrap<TeacherItem>(client.post("/api/v1/teachers", payload)),

    listEnquiries: (status?: string) =>
      unwrap<EnquiryItem[]>(client.get("/api/v1/enquiries", { params: status ? { status } : undefined })),
    createEnquiry: (payload: { student_name: string; phone: string; target_grade: string }) =>
      unwrap<EnquiryItem>(client.post("/api/v1/enquiries", payload)),
    convertEnquiry: (id: string, batchId?: string | null) =>
      unwrap<{ enquiry_id: string; student_id: string; admission_number: string }>(
        client.post(`/api/v1/enquiries/${id}/convert`, { batch_id: batchId ?? null })
      ),

    listAnnouncements: () => unwrap<AnnouncementItem[]>(client.get("/api/v1/announcements")),
    createAnnouncement: (payload: { title: string; body: string; priority: "normal" | "important" | "urgent" }) =>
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
    listStudentDoubts: (studentId: string) =>
      unwrap<StudentDoubtItem[]>(client.get(`/api/v1/doubts/student/${studentId}`)),
    createStudentDoubt: (payload: { subject_name: string; question: string }) =>
      unwrap<StudentDoubtItem>(client.post("/api/v1/doubts", payload)),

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
    answerDoubt: (doubtId: string, answer: string) =>
      unwrap<{ id: string; status: string }>(client.patch(`/api/v1/doubts/${doubtId}/answer`, { answer })),

    listSyllabus: (batchId?: string) =>
      unwrap<SyllabusTopicItem[]>(
        client.get("/api/v1/syllabus", { params: batchId && batchId !== "all" ? { batch_id: batchId } : undefined })
      ),
    createSyllabusTopic: (payload: { batch_id: string; subject_name: string; title: string }) =>
      unwrap<{ id: string }>(client.post("/api/v1/syllabus", payload)),
    toggleSyllabusTopic: (topicId: string) =>
      unwrap<{ id: string; is_completed: boolean }>(client.patch(`/api/v1/syllabus/${topicId}/toggle`)),

    listAuditLogs: () => unwrap<AuditLogItem[]>(client.get("/api/v1/audit-logs")),
  };
}

export type CoachingApiClient = ReturnType<typeof createCoachingApiClient>;
