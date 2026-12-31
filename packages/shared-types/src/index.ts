export type RoleCode =
  | "owner"
  | "admin"
  | "accountant"
  | "receptionist"
  | "teacher"
  | "student"
  | "parent";

export type DataScope = "ALL" | "ASSIGNED_BATCH" | "SELF" | "LINKED_CHILDREN";

export type SupportedLocale = "en" | "hi";

export type AttendanceStatus = "present" | "absent" | "late" | "excused";

export type PaymentMode = "online" | "cash" | "cheque" | "bank_transfer" | "upi_manual";

export interface OffsetPagination {
  mode: "offset";
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface ApiMeta {
  request_id: string;
  timestamp: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  pagination?: OffsetPagination;
  meta: ApiMeta;
}

export interface ApiErrorDetail {
  field: string;
  code: string;
  message: string;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
  meta: ApiMeta;
}

export interface LinkedChildSummary {
  id: string;
  admission_number: string;
  full_name: string;
  grade_name: string;
  batch_name: string;
  relationship: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  role_code: RoleCode;
  role_name: string;
  data_scope: DataScope;
  permissions: string[];
  status: "active" | "suspended" | "deactivated";
  admission_status?: "approved" | "pending_approval" | "needs_profile" | "rejected";
  preferred_language: SupportedLocale;
  avatar_url: string | null;
  profile_details?: {
    grade_name?: string | null;
    admission_number?: string | null;
    batch_name?: string | null;
    parent_name?: string | null;
    parent_phone?: string | null;
    school_name?: string | null;
    address?: string | null;
    designation?: string | null;
    employee_code?: string | null;
  } | null;
  linked_children: LinkedChildSummary[];
  last_login_at: string | null;
}

export interface AppConfig {
  app_name: string;
  institute_name: string;
  min_supported_version: string;
  latest_version: string;
  force_update: boolean;
  otp_login_enabled: boolean;
  password_login_enabled: boolean;
  payment_provider: "razorpay";
  razorpay_enabled: boolean;
  support_phone: string;
}

export interface AuthTokenResponse {
  access_token: string;
  access_token_expires_at: string;
  refresh_token: string;
  session_id: string;
  user: UserProfile;
}

export interface OtpRequestResponse {
  phone: string;
  expires_in_seconds: number;
  resend_after_seconds: number;
  message: string;
  /** Populated ONLY when backend APP_ENV=development for QA without SMS provider */
  dev_otp_code?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: string;
  severity: "info" | "success" | "warning" | "error" | "urgent";
  sender_id?: string | null;
  sender_name?: string | null;
  sender_role?: string | null;
  recipient_role?: string | null;
  batch_id?: string | null;
  attachment_url?: string | null;
  entity_type: string | null;
  entity_id: string | null;
  student_id: string | null;
  is_read?: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPreferences {
  push_enabled: boolean;
  homework_enabled: boolean;
  assignment_enabled: boolean;
  announcement_enabled: boolean;
  exam_enabled: boolean;
  fee_enabled: boolean;
  timetable_enabled: boolean;
  result_enabled: boolean;
}

export interface SendNotificationPayload {
  title: string;
  message: string;
  notification_type?: string;
  severity?: "info" | "success" | "warning" | "urgent";
  audience_type: "all_students" | "all_parents" | "all_teachers" | "batches" | "classes" | "users" | "all_users";
  batch_ids?: string[];
  grade_ids?: string[];
  user_ids?: string[];
  reference_id?: string;
  reference_type?: string;
  attachment_url?: string;
}

export interface AuthSessionItem {
  id: string;
  client_type: string;
  device_name: string;
  ip_address: string | null;
  is_current: boolean;
  last_used_at: string;
  created_at: string;
}

export interface AdminDashboardData {
  total_students: number;
  active_students: number;
  inactive_students?: number;
  total_teachers: number;
  today_attendance_pct: number;
  present_today: number;
  absent_today: number;
  monthly_collection_paise: number;
  pending_fees_paise: number;
  upcoming_exams: number;
  recent_admissions: Array<{
    id: string;
    full_name: string;
    admission_number: string;
    batch_name: string;
    admission_date: string;
  }>;
  open_enquiries: number;
  pending_leave_requests: number;
}

export interface TeacherDashboardData {
  teacher_name: string;
  employee_code: string;
  assigned_batches: Array<{
    id: string;
    name: string;
    grade_name: string;
    subject_name: string;
    student_count: number;
  }>;
  today_schedule: Array<{
    id: string;
    batch_id: string;
    batch_name: string;
    subject_name: string;
    start_time: string;
    end_time: string;
    room_name: string;
    attendance_marked: boolean;
  }>;
  pending_homework_reviews: number;
  upcoming_exams: number;
  unread_notifications: number;
}

export interface StudentDashboardData {
  student_id: string;
  admission_number: string;
  full_name: string;
  grade_name: string;
  batch_name: string;
  attendance_pct: number;
  pending_homework_count: number;
  upcoming_exams_count: number;
  pending_fee_paise: number;
  today_schedule: Array<{
    id: string;
    subject_name: string;
    teacher_name: string;
    start_time: string;
    end_time: string;
    room_name: string;
  }>;
  recent_results: Array<{
    exam_title: string;
    subject_name: string;
    marks_obtained: number | null;
    max_marks: number;
    is_absent: boolean;
  }>;
  latest_announcements: Array<{
    id: string;
    title: string;
    body: string;
    priority: string;
    published_at: string;
  }>;
}

export interface ParentDashboardData {
  children: LinkedChildSummary[];
  selected_child: StudentDashboardData | null;
  unread_absent_alerts: number;
}

// Phase 4 — Admin Management Types
export interface StudentListItem {
  id: string;
  admission_number: string;
  full_name: string;
  grade_name: string;
  batch_id: string | null;
  batch_name: string;
  admission_date: string;
  status: string;
}

export interface StudentDetail extends StudentListItem {
  attendance_pct: number;
  total_attendance_days: number;
  pending_fee_paise: number;
  guardians: Array<{ id: string; full_name: string; phone: string; relationship: string }>;
  recent_results: Array<{
    exam_title: string;
    subject_name: string;
    marks_obtained: number | null;
    max_marks: number;
    is_absent: boolean;
  }>;
}

export interface StudentIdCard {
  institute_name: string;
  institute_phone: string;
  student_name: string;
  admission_number: string;
  grade_name: string;
  batch_name: string;
  admission_date: string;
  status: string;
  qr_payload: string;
}

export interface BatchItem {
  id: string;
  code: string;
  name: string;
  grade_name: string;
  batch_type: string;
  primary_teacher_name: string;
  student_count: number;
  status: string;
}

export interface TeacherItem {
  id: string;
  user_id: string;
  employee_code: string;
  full_name: string;
  phone: string;
  email: string | null;
  designation: string;
  assigned_batches_count: number;
  assigned_batch_ids?: string[];
  status: string;
}

export interface AdminTimetableSlotItem {
  id: string;
  batch_id: string;
  batch_name: string;
  subject_name: string;
  teacher_staff_id: string | null;
  teacher_name: string;
  room_name: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
}

export interface EnquiryItem {
  id: string;
  user_id?: string | null;
  student_name: string;
  phone: string;
  email?: string | null;
  target_grade: string;
  preferred_batch_id?: string | null;
  parent_name?: string | null;
  parent_phone?: string | null;
  school_name?: string | null;
  status: string;
  rejection_reason?: string | null;
  created_at: string;
}

export interface TeacherRequestItem {
  id: string;
  user_id: string;
  full_name: string;
  phone: string;
  email: string | null;
  designation: string;
  subjects: string;
  qualification: string | null;
  experience_years: string | null;
  status: string;
  rejection_reason: string | null;
  created_at: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  priority: "normal" | "important" | "urgent";
  published_at: string;
}

export interface LeaveRequestItem {
  id: string;
  applicant_name: string;
  student_name: string | null;
  from_date: string;
  to_date: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

// Phase 5 — Teacher Attendance & Offline Sync Types
export interface BatchRosterStudent {
  student_id: string;
  admission_number: string;
  full_name: string;
  status: AttendanceStatus | null;
  version: number;
}

export interface BatchRosterResponse {
  batch: {
    id: string;
    code: string;
    name: string;
    grade_name: string;
  };
  attendance_date: string;
  current_version: number;
  students: BatchRosterStudent[];
}

export interface AttendanceMarkResult {
  batch_id: string;
  attendance_date: string;
  version: number;
  present_count: number;
  absent_count: number;
  late_count: number;
  alerts_created: number;
}

export interface BatchAttendanceHistoryItem {
  attendance_date: string;
  present: number;
  absent: number;
  late: number;
}

export interface StudentAttendanceDetail {
  student_id: string;
  full_name: string;
  attendance_pct: number;
  records: Array<{
    id: string;
    attendance_date: string;
    status: AttendanceStatus;
  }>;
}

// Phase 6 & 7 — Student & Parent Timetable + Exams Types
export interface StudentTimetableSlot {
  id: string;
  day_of_week: number;
  day_name: string;
  subject_name: string;
  teacher_name: string;
  room_name: string;
  start_time: string;
  end_time: string;
}

export interface StudentTimetableResponse {
  student_id: string;
  batch_name: string;
  slots: StudentTimetableSlot[];
}

export interface StudentExamsAndResultsResponse {
  upcoming_exams: Array<{
    id: string;
    title: string;
    subject_name: string;
    exam_date: string;
    max_marks: number;
  }>;
  published_results: Array<{
    exam_id: string;
    exam_title: string;
    subject_name: string;
    exam_date: string;
    marks_obtained: number | null;
    max_marks: number;
    is_absent: boolean;
  }>;
}

// Phase 8 — Fees, Razorpay Online/Offline Payments & Receipts
export interface FeeInvoiceItem {
  id: string;
  invoice_number: string;
  period_label: string;
  due_date: string;
  total_paise: number;
  paid_paise: number;
  balance_paise: number;
  status: "draft" | "issued" | "partially_paid" | "paid" | "overdue" | "void";
}

export interface PaymentHistoryItem {
  id: string;
  payment_reference: string;
  amount_paise: number;
  payment_mode: string;
  status: string;
  paid_at: string;
  receipt_id: string | null;
  receipt_number: string | null;
}

export interface StudentFeesResponse {
  student_id: string;
  full_name: string;
  admission_number: string;
  pending_total_paise: number;
  paid_total_paise: number;
  invoices: FeeInvoiceItem[];
  payments: PaymentHistoryItem[];
}

export interface OfflinePaymentResult {
  payment_id: string;
  payment_reference: string;
  receipt_id: string;
  receipt_number: string;
  amount_paise: number;
  invoice_balance_paise: number;
  invoice_status: string;
}

export interface OnlineOrderResponse {
  payment_id: string;
  payment_reference: string;
  provider: "razorpay";
  mode: "live_or_rzp_test" | "dev_sandbox";
  provider_order_id: string;
  key_id: string;
  amount_paise: number;
  currency: "INR";
  dev_sandbox_payment_id?: string;
  dev_sandbox_signature?: string;
}

export interface ReceiptDetail {
  id: string;
  receipt_number: string;
  amount_paise: number;
  payment_mode: string;
  status: string;
  issued_at: string;
  snapshot: {
    institute_name: string;
    institute_phone: string;
    student_name: string;
    admission_number: string;
    grade_name: string;
    batch_name: string;
    invoice_number: string;
    period_label: string;
    payment_reference: string;
    payment_mode: string;
    amount_paise: number;
  };
}

// Student Learning Features (Homework, Materials, Practice Quizzes, Doubts)
export interface StudentHomeworkItem {
  id: string;
  subject_name: string;
  title: string;
  due_date: string;
  submission_status: "pending" | "submitted" | "checked";
  text_answer: string | null;
  score: number | null;
  feedback: string | null;
}

export interface StudyMaterialItem {
  id: string;
  subject_name: string;
  title: string;
  description: string;
  material_type: "pdf" | "video" | "worksheet" | "syllabus";
  resource_url: string;
  published_at: string;
}

export interface PracticeQuizSummary {
  id: string;
  subject_name: string;
  title: string;
  duration_minutes: number;
  question_count: number;
  attempts_count: number;
  best_score: number | null;
}

export interface PracticeQuizDetail {
  id: string;
  subject_name: string;
  title: string;
  duration_minutes: number;
  questions: Array<{
    id: string;
    question_text: string;
    options: string[];
  }>;
}

export interface QuizAttemptResult {
  attempt_id: string;
  score: number;
  total_questions: number;
  accuracy_pct: number;
  rank?: number;
  total_participants?: number;
  review: Array<{
    question_id: string;
    question_text: string;
    selected_index: number;
    correct_index: number;
    is_correct: boolean;
    explanation: string;
  }>;
}

export interface QuizLeaderboardEntry {
  rank: number;
  student_id: string;
  student_name: string;
  score: number;
  total_questions: number;
  accuracy_pct: number;
}

export interface StudentDoubtItem {
  id: string;
  subject_name: string;
  question: string;
  attachment_url?: string | null;
  answer: string | null;
  answer_attachment_url?: string | null;
  answered_by_name: string | null;
  status: "open" | "answered";
  created_at: string;
}

// Advanced Admin & Teacher Operations Types
export interface ExpenseItem {
  id: string;
  category: string;
  description: string;
  amount_paise: number;
  expense_date: string;
  payment_mode: string;
}

export interface ExamItem {
  id: string;
  batch_id: string;
  batch_name: string;
  title: string;
  subject_name: string;
  exam_date: string;
  max_marks: number;
  status: string;
}

export interface ExamMarkEntry {
  student_id: string;
  admission_number: string;
  full_name: string;
  marks_obtained: number | null;
  is_absent: boolean;
}

export interface ManagedHomeworkItem {
  id: string;
  batch_id: string;
  batch_name: string;
  subject_name: string;
  title: string;
  due_date: string;
  submission_count: number;
}

export interface HomeworkSubmissionItem {
  id: string;
  student_name: string;
  admission_number: string;
  text_answer: string;
  status: string;
  score: number | null;
  feedback: string | null;
}

export interface ManagedMaterialItem {
  id: string;
  batch_name: string;
  subject_name: string;
  title: string;
  material_type: "pdf" | "video" | "worksheet" | "syllabus";
  resource_url: string;
}

export interface ManagedDoubtItem {
  id: string;
  student_name: string;
  subject_name: string;
  question: string;
  attachment_url?: string | null;
  answer: string | null;
  answer_attachment_url?: string | null;
  answered_by_name: string | null;
  status: "open" | "answered";
  created_at: string;
}

export interface AtRiskStudentItem {
  student_id: string;
  full_name: string;
  admission_number: string;
  batch_name: string;
  attendance_pct: number;
  pending_homework_count: number;
  parent_phone?: string | null;
  reasons: string[];
}

export interface ParentWeeklyReport {
  student_id: string;
  student_name: string;
  batch_name: string;
  week_range: string;
  weekly_present_days: number;
  weekly_total_days: number;
  weekly_attendance_pct: number;
  homework_completed: number;
  homework_total: number;
  latest_exam_title: string | null;
  latest_exam_score: string | null;
  pending_fee_paise: number;
}

export interface ReferralCouponItem {
  id: string;
  code: string;
  discount_percent: number;
  max_discount_paise: number;
  used_count: number;
  is_active: boolean;
}

export interface StudentReferralInfo {
  code: string;
  discount_percent: number;
  max_discount_paise: number;
  used_count: number;
  is_active: boolean;
}

export interface StudentSyllabusSubject {
  subject_name: string;
  completed: number;
  total: number;
  pct: number;
  topics: Array<{ id: string; title: string; is_completed: boolean }>;
}

export interface StudentAchievements {
  attendance_streak: number;
  homework_done: number;
  quizzes_done: number;
  badges: Array<{ id: string; title: string; desc: string }>;
}

export interface PtmSlotItem {
  id: string;
  title: string;
  ptm_date: string;
  time_slot: string;
  teacher_name: string;
  status: "open" | "booked";
  booked_by_me: boolean;
  booked_student_id: string | null;
}

export interface TeacherPayrollItem {
  teacher_staff_id: string;
  full_name: string;
  designation: string;
  present_days: number;
  absent_days: number;
  leave_days: number;
  base_salary_paise: number;
  net_payable_paise: number;
}

export interface FlashcardItem {
  id: string;
  subject_name: string;
  front_text: string;
  back_text: string;
}

export interface StudentReportCard {
  student_id: string;
  student_name: string;
  admission_number: string;
  grade_name: string;
  batch_name: string;
  total_obtained: number;
  total_max: number;
  overall_pct: number;
  grade: string;
  subjects: Array<{
    exam_title: string;
    subject_name: string;
    exam_date: string;
    marks_obtained: number;
    max_marks: number;
    is_absent: boolean;
    percentage: number;
  }>;
}

export interface AnnouncementReadReceipt {
  announcement_id: string;
  total_sent: number;
  read_count: number;
  unread_count: number;
  readers: Array<{ name: string; read_at: string }>;
}

export interface StarStudentItem {
  student_id: string;
  full_name: string;
  admission_number: string;
  batch_name: string;
  points: number;
  attendance_pct: number;
}

export interface StudentAdmitCard {
  student_id: string;
  student_name: string;
  admission_number: string;
  roll_number: string;
  grade_name: string;
  batch_name: string;
  exam_center: string;
  exams: Array<{
    id: string;
    title: string;
    subject_name: string;
    exam_date: string;
    max_marks: number;
    room_name: string;
  }>;
}

export interface FacultyRatingItem {
  id: string;
  teacher_name: string;
  subject_name: string;
  rating: number;
  feedback: string;
  created_at: string;
}

export interface SyllabusTopicItem {
  id: string;
  batch_id: string;
  batch_name: string;
  subject_name: string;
  title: string;
  is_completed: boolean;
}

export interface AuditLogItem {
  id: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  created_at: string;
}

export interface CollectionReportResponse {
  online_total_paise: number;
  offline_total_paise: number;
  total_collected_paise: number;
  pending_dues_paise: number;
  recent_payments: Array<{
    id: string;
    payment_reference: string;
    student_id: string;
    student_name: string;
    amount_paise: number;
    payment_mode: string;
    receipt_id: string | null;
    receipt_number: string | null;
    paid_at: string;
  }>;
}

export interface AiAssistantMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiAssistantReply {
  reply: string;
  source: string;
  suggestions: string[];
}
