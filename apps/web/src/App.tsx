import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  Clock,
  GraduationCap,
  Layers,
  Mail,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  Star,
  Users,
  X,
} from "lucide-react";

const API_URL = import.meta.env.VITE_API_URL || "https://ashwin-coaching-api.vercel.app";

interface PublicSiteData {
  institute: {
    name: string;
    short_code: string;
    support_phone: string;
    email: string | null;
    address: string;
  };
  stats: {
    active_students: number;
    total_teachers: number;
    active_batches: number;
  };
  batches: Array<{
    id: string;
    name: string;
    code: string;
    grade_name: string;
    batch_type: string;
    teacher_name: string;
  }>;
  gallery: Array<{
    id: string;
    title: string;
    category: string;
    image_url: string;
    caption: string;
  }>;
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    priority: string;
    published_at: string;
  }>;
  events: Array<{
    id: string;
    title: string;
    event_type: string;
    event_date: string;
    description: string;
  }>;
}

const DEFAULT_COURSES = [
  { id: "c1", name: "Class 1 to 5 Primary Coaching", code: "CLS-1-5", grade_name: "Class 1 - 5", batch_type: "concept_coaching", teacher_name: "Dedicated Primary Mentors" },
  { id: "c2", name: "Class 6 to 8 Middle School Coaching", code: "CLS-6-8", grade_name: "Class 6 - 8", batch_type: "concept_coaching", teacher_name: "Core Subject Faculty" },
  { id: "c3", name: "Class 9 & 10 Board Coaching", code: "CLS-9-10", grade_name: "Class 9 - 10", batch_type: "concept_coaching", teacher_name: "Senior Board Faculty" },
  { id: "c4", name: "Class 11 & 12 Senior Coaching", code: "CLS-11-12", grade_name: "Class 11 - 12", batch_type: "concept_coaching", teacher_name: "Subject Specialists" },
];

const REVIEWS = [
  { name: "Rohan Verma", role: "Class 10 Student", quote: "Daily practice sheets and weekly tests boosted my Maths and Science scores from 74% to 95%." },
  { name: "Sunita Sharma", role: "Parent (Class 4)", quote: "Teachers give personal attention to every young child and keep parents updated on attendance every day." },
  { name: "Ananya Gupta", role: "Class 12 Science", quote: "Concept clarity in Physics and Chemistry plus quick doubt support helped me top my pre-boards." },
  { name: "Rajesh Mishra", role: "Parent (Class 8)", quote: "The mobile app makes it effortless to track homework, test marks, and fee receipts from home." },
  { name: "Aarav Patel", role: "Class 10 Student", quote: "Small batch sizes ensure every single doubt is solved right in the classroom." },
  { name: "Priya Nair", role: "Parent (Class 2 & 7)", quote: "Both my children study here from primary to middle school—disciplined, caring, and result-oriented." },
];

const APP_HIGHLIGHTS = [
  "Monthly attendance calendar with instant parent absence alerts",
  "Daily class timetable, teacher details, and holiday updates",
  "Online homework submission, PDF notes, and practice quizzes",
  "Exam schedules, subject-wise marks, and digital report cards",
  "Online UPI fee payments with instant digital receipts",
  "24×7 AI Study Assistant for instant concept and formula help",
];

export default function App() {
  const [site, setSite] = useState<PublicSiteData | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);

  const [studentName, setStudentName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [targetGrade, setTargetGrade] = useState("Class 10");
  const [schoolName, setSchoolName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState<string | null>(null);
  const [submitErr, setSubmitErr] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/v1/public/site-data`)
      .then((r) => r.json())
      .then((json) => {
        if (json?.success && json.data) {
          setSite(json.data);
        }
      })
      .catch(() => {
        // Fallback defaults render cleanly if offline
      });
  }, []);

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitErr(null);
    setSubmitMsg(null);
    if (studentName.trim().length < 2) {
      setSubmitErr("Please enter the student's full name.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 10) {
      setSubmitErr("Please enter a valid 10-digit mobile number.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/public/enquiry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_name: studentName.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
          target_grade: targetGrade,
          school_name: schoolName.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || "Could not submit enquiry.");
      }
      setSubmitMsg(json.data.message);
      setStudentName("");
      setPhone("");
      setEmail("");
      setSchoolName("");
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  const inst = site?.institute ?? {
    name: "Ashwin Coaching Center",
    short_code: "ACC",
    support_phone: "+919820000000",
    email: "admissions@ashwincoaching.in",
    address: "Main Road, Academic Campus",
  };
  const batches = site && site.batches.length > 0 ? site.batches : DEFAULT_COURSES;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-paper)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-paper)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-8">
          <a href="#top" className="flex items-center gap-3.5 cursor-pointer rounded-lg">
            <img
              src="/logo.jpg"
              alt="Ashwin Coaching Center Logo"
              className="h-11 w-11 rounded-lg border border-[var(--border-hairline)] object-contain bg-white p-0.5"
            />
            <div>
              <span className="block text-base font-semibold tracking-tight text-[var(--bg-ink)] sm:text-lg">
                {inst.name}
              </span>
              <span className="block text-xs font-medium text-[var(--accent)]">
                Coaching Institute for Class 1 to 12
              </span>
            </div>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--text-secondary)]" aria-label="Main navigation">
            <a href="#courses" className="hover:text-[var(--text-primary)] transition-colors cursor-pointer">Courses</a>
            <a href="#features" className="hover:text-[var(--text-primary)] transition-colors cursor-pointer">Student App</a>
            <a href="#gallery" className="hover:text-[var(--text-primary)] transition-colors cursor-pointer">Toppers</a>
            <a href="#notices" className="hover:text-[var(--text-primary)] transition-colors cursor-pointer">Notices</a>
            <a href="#contact" className="hover:text-[var(--text-primary)] transition-colors cursor-pointer">Contact</a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Toggle Menu"
              onClick={() => setMobileMenu((v) => !v)}
              className="inline-flex md:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer"
            >
              {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenu ? (
          <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-4 md:hidden">
            <div className="flex flex-col gap-3 text-sm font-medium text-[var(--text-secondary)]">
              <a href="#courses" onClick={() => setMobileMenu(false)} className="py-2">Courses & Batches</a>
              <a href="#features" onClick={() => setMobileMenu(false)} className="py-2">Student App</a>
              <a href="#gallery" onClick={() => setMobileMenu(false)} className="py-2">Toppers & Gallery</a>
              <a href="#notices" onClick={() => setMobileMenu(false)} className="py-2">Notices & Events</a>
              <a
                href="#enquiry"
                onClick={() => setMobileMenu(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--bg-ink)] px-4 py-2.5 text-white font-semibold"
              >
                Apply for Admission
              </a>
            </div>
          </div>
        ) : null}
      </header>

      <main id="top" className="flex-1">
        {/* Hero */}
        <section className="bg-[var(--bg-ink)] text-[var(--text-on-ink)] border-b border-[var(--border-ink-hairline)]">
          <div className="mx-auto grid max-w-7xl gap-12 px-6 py-16 sm:py-20 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-24">
            <div className="lg:col-span-7 space-y-6">
              <p className="text-sm font-medium text-[var(--accent-warm)]">
                Admissions open for 2026–27 (Class 1 to 12)
              </p>
              <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl lg:text-[3.25rem] leading-[1.1]">
                Master every concept with purposeful classroom coaching
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-[var(--text-on-ink-muted)] sm:text-lg">
                Dedicated tuition for Classes 1 to 12 built around deep conceptual clarity, daily attendance tracking, weekly evaluations, and our connected mobile app.
              </p>

              <div className="flex flex-wrap gap-4 pt-2">
                <a
                  href="#enquiry"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-[var(--accent-warm)] px-6 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 cursor-pointer"
                >
                  <span>Apply Now</span>
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#courses"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-[var(--border-ink-hairline)] bg-transparent px-6 py-3 text-sm font-medium text-[var(--text-on-ink)] transition-colors hover:bg-white/10 cursor-pointer"
                >
                  Explore Coaching Batches
                </a>
              </div>

              {/* Live Stats */}
              <div className="grid grid-cols-3 gap-6 pt-6 border-t border-[var(--border-ink-hairline)] max-w-lg tabular-nums">
                <div>
                  <div className="text-2xl font-semibold text-white sm:text-3xl">
                    {site ? `${Math.max(site.stats.active_students, 1)}+` : "250+"}
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-on-ink-muted)]">Active students</div>
                </div>
                <div>
                  <div className="text-2xl font-semibold text-[var(--accent-warm)] sm:text-3xl">
                    {site ? `${Math.max(site.stats.total_teachers, 1)}+` : "15+"}
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-on-ink-muted)]">Faculty mentors</div>
                </div>
                <div>
                  <div className="text-2xl font-semibold text-white sm:text-3xl">
                    {site ? site.stats.active_batches : "8+"}
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-on-ink-muted)]">Focused batches</div>
                </div>
              </div>
            </div>

            {/* Hero Right: Interactive Hairline Concept Ladder + Student App */}
            <div className="lg:col-span-5 space-y-5">
              <div className="overflow-hidden rounded-2xl border border-[var(--border-ink-hairline)] bg-[#0a0a0c]">
                <iframe
                  src="/hairline-concept-ladder.html?theme=dark"
                  title="Concept Ladder — Class 1 to 12 progression"
                  className="h-[510px] w-full border-0 block"
                />
              </div>

              <div className="rounded-2xl border border-[var(--border-ink-hairline)] bg-[var(--bg-ink-elevated)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <img src="/logo.jpg" alt="Ashwin Coaching Center" className="h-11 w-11 rounded-lg bg-white p-0.5 object-contain" />
                    <div>
                      <h2 className="text-base font-semibold text-white">Student &amp; Parent App</h2>
                      <p className="text-xs text-[var(--text-on-ink-muted)]">Attendance, homework, fees, and AI tutor</p>
                    </div>
                  </div>
                </div>
                <a
                  href="https://expo.dev/accounts/praveen_kumar_89/projects/ashwin-coaching-student/builds/241351c6-9e33-40ff-a3c0-250b1af963f1"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-white text-sm font-semibold text-[var(--bg-ink)] transition-colors hover:bg-slate-100 cursor-pointer"
                >
                  <span>Download Student App</span>
                  <ArrowRight className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Courses & Batches */}
        <section id="courses" className="mx-auto max-w-7xl px-6 py-20 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[var(--accent)]">Coaching programs</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--bg-ink)] sm:text-4xl">
              Concept mastery batches (Class 1 to 12)
            </h2>
            <p className="mt-3 text-base text-[var(--text-secondary)]">
              Dedicated classroom coaching designed to build rock-solid fundamentals, conceptual clarity, and academic confidence.
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {batches.map((b) => (
              <div
                key={b.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 transition-colors hover:border-[var(--accent)]/40"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--bg-ink)]">
                      <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
                      {b.grade_name}
                    </span>
                    <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">{b.code}</span>
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-[var(--bg-ink)]">{b.name}</h3>
                  <p className="mt-2 text-sm text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                    <span>Mentor: {b.teacher_name}</span>
                  </p>
                </div>
                <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--accent)]">Concept Coaching</span>
                  <a
                    href="#enquiry"
                    className="inline-flex items-center gap-1 text-sm font-medium text-[var(--bg-ink)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                  >
                    <span>Enquire</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Student & Parent App Deep Dive */}
        <section id="features" className="bg-[var(--bg-surface)] border-y border-[var(--border-hairline)] py-20">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-4 space-y-4">
                <p className="text-sm font-medium text-[var(--accent)]">Connected learning ecosystem</p>
                <h2 className="text-3xl font-semibold tracking-tight text-[var(--bg-ink)] sm:text-4xl">
                  Inside the Ashwin Student &amp; Parent App
                </h2>
                <p className="text-base leading-relaxed text-[var(--text-secondary)]">
                  Every classroom session connects directly to our mobile app so students stay organized and parents stay informed in real time.
                </p>
                <ul className="space-y-2.5 pt-2 text-sm text-[var(--text-secondary)]">
                  {APP_HIGHLIGHTS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="h-4 w-4 mt-0.5 shrink-0 text-[var(--accent)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-8 grid gap-6 sm:grid-cols-2">
                {[
                  { icon: CalendarDays, title: "Monthly attendance calendar", desc: "Track daily presence, absences, and late marks on an interactive calendar with instant parent shortage alerts." },
                  { icon: BookOpen, title: "Homework & study materials", desc: "View subject-wise homework deadlines, submit assignments online, and download chapter PDFs and revision notes." },
                  { icon: Award, title: "Exams, quizzes & report cards", desc: "Check upcoming test schedules, attempt practice quizzes, and inspect subject-wise marks and rankings." },
                  { icon: GraduationCap, title: "24×7 AI Study Assistant", desc: "Get step-by-step explanations for Physics, Chemistry, and Maths concepts or check attendance and homework." },
                  { icon: Bell, title: "Real-time push alerts", desc: "Receive instant notifications for new homework, uploaded notes, exam timetables, holidays, and class updates." },
                  { icon: ShieldCheck, title: "Online fees & digital receipts", desc: "View pending fee invoices, pay securely via UPI, and download verified official payment receipts anytime." },
                ].map((f) => {
                  const Icon = f.icon;
                  return (
                    <div key={f.title} className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-6">
                      <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--bg-ink)] text-[var(--accent-warm)]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <h3 className="mt-4 text-base font-semibold text-[var(--bg-ink)]">{f.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{f.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Toppers & Gallery */}
        <section id="gallery" className="mx-auto max-w-7xl px-6 py-20 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[var(--accent)]">Academic outcomes</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--bg-ink)]">Toppers &amp; campus highlights</h2>
          </div>

          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {site && site.gallery.length > 0 ? (
              site.gallery.map((g) => (
                <div key={g.id} className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                  {g.image_url.startsWith("http") ? (
                    <img src={g.image_url} alt={g.title} className="h-48 w-full object-cover" loading="lazy" />
                  ) : null}
                  <div className="p-5">
                    <span className="inline-block rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--bg-ink)]">
                      {g.category}
                    </span>
                    <h3 className="mt-2 text-base font-semibold text-[var(--text-primary)]">{g.title}</h3>
                    {g.caption ? <p className="mt-1 text-sm text-[var(--text-secondary)]">{g.caption}</p> : null}
                  </div>
                </div>
              ))
            ) : (
              [
                { title: "Board & school toppers", tag: "Toppers", desc: "Consistent 95%+ scores in Class 10 & 12 board and school examinations." },
                { title: "Focused doubt clinics", tag: "Mentorship", desc: "One-on-one concept revision before every unit and final exam." },
                { title: "Structured classroom environment", tag: "Campus", desc: "Disciplined, motivating batches with regular parent-teacher meetings." },
              ].map((item) => (
                <div key={item.title} className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
                  <Award className="h-6 w-6 text-[var(--accent)]" />
                  <span className="mt-3 inline-block rounded-md bg-[var(--bg-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--bg-ink)]">
                    {item.tag}
                  </span>
                  <h3 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">{item.title}</h3>
                  <p className="mt-1.5 text-sm text-[var(--text-secondary)]">{item.desc}</p>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Notices & Upcoming Events */}
        <section id="notices" className="bg-[var(--bg-surface)] border-y border-[var(--border-hairline)] py-20">
          <div className="mx-auto grid max-w-7xl gap-8 px-6 lg:grid-cols-2 lg:px-8">
            <div>
              <h2 className="text-2xl font-semibold text-[var(--text-primary)] flex items-center gap-2.5">
                <Bell className="h-5 w-5 text-[var(--accent)]" />
                <span>Latest notice board</span>
              </h2>
              <div className="mt-5 space-y-3">
                {site && site.announcements.length > 0 ? (
                  site.announcements.map((a) => (
                    <div key={a.id} className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-[var(--text-primary)]">{a.title}</h3>
                        <span className="rounded-md bg-[var(--bg-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--bg-ink)]">
                          {a.priority}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-[var(--text-secondary)]">{a.body}</p>
                    </div>
                  ))
                ) : (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-5 text-sm text-[var(--text-secondary)]">
                    New batch registrations for Session 2026–27 are now open. Submit an enquiry below to apply for admission.
                  </div>
                )}
              </div>
            </div>

            <div>
              <h2 className="text-2xl font-semibold text-[var(--text-primary)] flex items-center gap-2.5">
                <CalendarDays className="h-5 w-5 text-[var(--accent)]" />
                <span>Upcoming academic events</span>
              </h2>
              <div className="mt-5 space-y-3">
                {site && site.events.length > 0 ? (
                  site.events.map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-4">
                      <div>
                        <span className="text-xs font-medium text-[var(--accent)]">{ev.event_type.replace("_", " ")}</span>
                        <h3 className="font-semibold text-[var(--text-primary)]">{ev.title}</h3>
                        {ev.description ? <p className="text-xs text-[var(--text-secondary)] mt-0.5">{ev.description}</p> : null}
                      </div>
                      <div className="flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] border border-[var(--border-hairline)] tabular-nums shrink-0">
                        <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>{ev.event_date}</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-5 text-sm text-[var(--text-secondary)]">
                    Academic calendar events, holidays, and PTM dates published by Admin appear here automatically.
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Student & Parent Reviews */}
        <section id="reviews" className="overflow-hidden bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] py-20">
          <div className="mx-auto max-w-7xl px-6 lg:px-8 mb-8">
            <p className="text-sm font-medium text-[var(--accent)]">Testimonials</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              From students and parents (Class 1 to 12)
            </h2>
          </div>

          <div className="relative w-full overflow-hidden">
            <div className="animate-marquee-ltr gap-5 px-4">
              {[...REVIEWS, ...REVIEWS].map((rev, idx) => (
                <div
                  key={`${rev.name}-${idx}`}
                  className="w-[320px] shrink-0 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6"
                >
                  <div className="flex items-center gap-1 text-[var(--accent-warm)] mb-3" aria-label="5 out of 5 stars">
                    {[0, 1, 2, 3, 4].map((s) => (
                      <Star key={s} className="h-4 w-4 fill-[var(--accent-warm)]" />
                    ))}
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">"{rev.quote}"</p>
                  <div className="mt-4 pt-3 border-t border-[var(--border-hairline)]">
                    <div className="text-sm font-semibold text-[var(--bg-ink)]">{rev.name}</div>
                    <div className="text-xs font-medium text-[var(--accent)]">{rev.role}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Online Admission Enquiry Form */}
        <section id="enquiry" className="mx-auto max-w-4xl px-6 py-20 lg:px-8">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-10">
            <div className="text-center max-w-xl mx-auto">
              <p className="text-sm font-medium text-[var(--accent)]">Online admissions</p>
              <h2 className="mt-2 text-3xl font-semibold text-[var(--bg-ink)]">Apply for admission</h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Your enquiry goes directly to the Ashwin Coaching Center Admin team for immediate follow-up.
              </p>
            </div>

            <form onSubmit={handleEnquirySubmit} className="mt-8 grid gap-5 sm:grid-cols-2">
              {submitMsg ? (
                <div className="sm:col-span-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
                  {submitMsg}
                </div>
              ) : null}
              {submitErr ? (
                <div className="sm:col-span-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
                  {submitErr}
                </div>
              ) : null}

              <div>
                <label htmlFor="stName" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Student full name *
                </label>
                <input
                  id="stName"
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full min-h-[46px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-4 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="stPhone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Mobile number (10 digits) *
                </label>
                <input
                  id="stPhone"
                  type="tel"
                  required
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                  placeholder="9876543210"
                  className="w-full min-h-[46px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-4 text-sm text-[var(--text-primary)] tabular-nums focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="stGrade" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Class / target course *
                </label>
                <select
                  id="stGrade"
                  value={targetGrade}
                  onChange={(e) => setTargetGrade(e.target.value)}
                  className="w-full min-h-[46px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-4 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:bg-white focus:outline-none cursor-pointer"
                >
                  {[
                    "Class 1",
                    "Class 2",
                    "Class 3",
                    "Class 4",
                    "Class 5",
                    "Class 6",
                    "Class 7",
                    "Class 8",
                    "Class 9",
                    "Class 10",
                    "Class 11",
                    "Class 12",
                  ].map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="stEmail" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Email address (optional)
                </label>
                <input
                  id="stEmail"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[46px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-4 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="stSchool" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Current school name (optional)
                </label>
                <input
                  id="stSchool"
                  type="text"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="Delhi Public School"
                  className="w-full min-h-[46px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-4 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[48px] w-full rounded-lg bg-[var(--bg-ink)] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--bg-ink-elevated)] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? "Submitting Enquiry..." : "Submit Admission Enquiry"}
                </button>
              </div>
            </form>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer id="contact" className="bg-[var(--bg-ink)] text-[var(--text-on-ink-muted)] py-12 border-t border-[var(--border-ink-hairline)]">
        <div className="mx-auto grid max-w-7xl gap-8 px-6 md:grid-cols-3 lg:px-8">
          <div>
            <div className="flex items-center gap-3">
              <img src="/logo.jpg" alt="Ashwin Coaching Center" className="h-10 w-10 rounded-lg bg-white p-0.5 object-contain" />
              <span className="text-lg font-semibold text-white">{inst.name}</span>
            </div>
            <p className="mt-3 text-sm text-[var(--text-on-ink-muted)]">
              Learn, practice, and excel — a coaching institute empowering Class 1 to 12 students to master every concept with personal mentorship.
            </p>
          </div>

          <div className="space-y-2.5 text-sm">
            <h3 className="font-semibold text-white text-sm">Contact information</h3>
            <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-[var(--accent-warm)]" /> {inst.support_phone}</p>
            <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-[var(--accent-warm)]" /> {inst.email || "admissions@ashwincoaching.in"}</p>
            <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-[var(--accent-warm)]" /> {inst.address}</p>
          </div>

          <div className="space-y-2 text-sm">
            <h3 className="font-semibold text-white text-sm">Quick links</h3>
            <div className="flex flex-col gap-1.5">
              <a href="#courses" className="hover:text-white transition-colors">Courses &amp; Batches</a>
              <a href="#gallery" className="hover:text-white transition-colors">Toppers &amp; Gallery</a>
              <a href="#notices" className="hover:text-white transition-colors">Notices &amp; Calendar</a>
              <a href="#enquiry" className="hover:text-white transition-colors">Admission Enquiry</a>
              <a
                href="https://expo.dev/accounts/praveen_kumar_89/projects/ashwin-coaching-staff/builds/fa05556f-7a47-4f66-aca3-1f130a746128"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[var(--accent-warm)] font-medium hover:text-amber-300 transition-colors"
              >
                <span>Download Staff App</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-10 max-w-7xl border-t border-[var(--border-ink-hairline)] px-6 pt-6 text-center text-xs text-[var(--text-on-ink-muted)] lg:px-8">
          © {new Date().getFullYear()} {inst.name}. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
