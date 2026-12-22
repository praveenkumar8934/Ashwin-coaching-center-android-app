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
  AuthSessionItem,
  AuthTokenResponse,
  BatchAttendanceHistoryItem,
  BatchItem,
  BatchRosterResponse,
  CollectionReportResponse,
  EnquiryItem,
  FeeInvoiceItem,
  LeaveRequestItem,
  NotificationItem,
  OfflinePaymentResult,
  OnlineOrderResponse,
  OtpRequestResponse,
  ParentDashboardData,
  PaymentMode,
  ReceiptDetail,
  StudentAttendanceDetail,
  StudentDashboardData,
  StudentDetail,
  StudentExamsAndResultsResponse,
  StudentFeesResponse,
  StudentIdCard,
  StudentListItem,
  StudentTimetableResponse,
  SupportedLocale,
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
    listNotifications: (unreadOnly = false) =>
      unwrap<{ items: NotificationItem[]; unread_count: number }>(
        client.get("/api/v1/notifications", { params: { unread_only: unreadOnly } })
      ),

    markNotificationRead: (id: string) =>
      unwrap<{ id: string }>(client.patch(`/api/v1/notifications/${id}/read`)),

    markAllNotificationsRead: () =>
      unwrap<{ marked_all: boolean }>(client.post("/api/v1/notifications/mark-all-read")),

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
  };
}

export type CoachingApiClient = ReturnType<typeof createCoachingApiClient>;
