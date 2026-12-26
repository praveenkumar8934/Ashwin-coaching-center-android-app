import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  GraduationCap,
  Layers,
  Mail,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  Sparkles,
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
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Sticky Luxury Glass Navbar */}
      <header className="sticky top-0 z-40 border-b border-amber-200/40 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <a href="#top" className="flex items-center gap-3.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded-lg">
            <img src="/logo.jpg" alt="Ashwin Coaching Center Logo" className="h-12 w-12 rounded-xl border border-amber-300/60 object-contain bg-white p-0.5 shadow-sm" />
            <div>
              <span className="block text-base font-extrabold tracking-tight text-[#0B1F3A] sm:text-lg">{inst.name}</span>
              <span className="block text-[10px] font-bold tracking-[0.22em] text-amber-600 uppercase">Coaching Institute · Class 1–12</span>
            </div>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-700" aria-label="Main navigation">
            <a href="#courses" className="hover:text-[#2563EB] transition-colors cursor-pointer">Courses</a>
            <a href="#features" className="hover:text-[#2563EB] transition-colors cursor-pointer">Why Us</a>
            <a href="#gallery" className="hover:text-[#2563EB] transition-colors cursor-pointer">Toppers</a>
            <a href="#notices" className="hover:text-[#2563EB] transition-colors cursor-pointer">Notices</a>
            <a href="#contact" className="hover:text-[#2563EB] transition-colors cursor-pointer">Contact</a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Toggle Menu"
              onClick={() => setMobileMenu((v) => !v)}
              className="inline-flex md:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 cursor-pointer"
            >
              {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenu ? (
          <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
            <div className="flex flex-col gap-3 text-sm font-semibold text-slate-700">
              <a href="#courses" onClick={() => setMobileMenu(false)} className="py-2">Courses & Batches</a>
              <a href="#features" onClick={() => setMobileMenu(false)} className="py-2">Why Choose Us</a>
              <a href="#gallery" onClick={() => setMobileMenu(false)} className="py-2">Toppers & Gallery</a>
              <a href="#notices" onClick={() => setMobileMenu(false)} className="py-2">Notices & Events</a>
              <a href="#enquiry" onClick={() => setMobileMenu(false)} className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#173B68] px-4 py-2.5 text-white font-bold">
                Apply for Admission
              </a>
            </div>
          </div>
        ) : null}
      </header>

      <main id="top" className="flex-1">
        {/* Luxury Hero Section */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#061224] via-[#0F2849] to-[#173B68] text-white">
          <div className="absolute -top-28 -right-28 h-96 w-96 rounded-full bg-amber-400/15 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-28 -left-28 h-96 w-96 rounded-full bg-blue-400/15 blur-3xl pointer-events-none" />

          <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-28">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/35 bg-amber-400/10 px-4 py-1.5 text-xs font-bold tracking-[0.14em] uppercase text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Admissions Open 2026–27 · Coaching Institute (Class 1–12)
              </div>
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl leading-[1.08]">
                Master Every Concept with{" "}
                <span className="font-['Playfair_Display'] italic text-amber-300">Purposeful</span> Coaching
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-slate-200/90 sm:text-lg">
                A dedicated coaching institute for Class 1 to 12 focused on deep conceptual clarity, structured classroom mentorship, daily attendance tracking, and weekly evaluations.
              </p>

              <div className="flex flex-wrap gap-4 pt-2">
                <a
                  href="#enquiry"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-7 py-3 text-sm font-extrabold text-slate-950 shadow-xl shadow-amber-500/20 transition-all duration-200 hover:brightness-105 cursor-pointer"
                >
                  Apply Now
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#courses"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-xl border border-amber-200/30 bg-white/5 px-7 py-3 text-sm font-bold text-white backdrop-blur-sm transition-all duration-200 hover:bg-white/15 cursor-pointer"
                >
                  Explore Coaching Batches
                </a>
              </div>

              {/* Live Stats from Neon DB */}
              <div className="grid grid-cols-3 gap-4 pt-6 border-t border-white/15 max-w-lg">
                <div>
                  <div className="text-2xl font-extrabold text-white sm:text-3xl">
                    {site ? `${Math.max(site.stats.active_students, 1)}+` : "250+"}
                  </div>
                  <div className="text-xs font-medium text-slate-300">Active Students</div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-amber-400 sm:text-3xl">
                    {site ? `${Math.max(site.stats.total_teachers, 1)}+` : "15+"}
                  </div>
                  <div className="text-xs font-medium text-slate-300">Expert Faculty</div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-white sm:text-3xl">
                    {site ? site.stats.active_batches : "8+"}
                  </div>
                  <div className="text-xs font-medium text-slate-300">Focused Batches</div>
                </div>
              </div>
            </div>

            {/* Hero Feature Card */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-white/20 bg-white/10 p-6 backdrop-blur-md shadow-2xl space-y-5">
                <div className="flex items-center gap-4">
                  <img src="/logo.jpg" alt="Ashwin Coaching Center" className="h-16 w-16 rounded-2xl bg-white p-1 object-contain shadow-md" />
                  <div>
                    <h2 className="text-xl font-extrabold text-white">Smart Student & Parent App</h2>
                    <p className="text-xs text-slate-200">Connected directly with classroom operations</p>
                  </div>
                </div>
                <ul className="space-y-3 text-sm text-slate-100">
                  {[
                    "Monthly attendance calendar with instant parent absence alerts",
                    "Daily class timetable, teacher details & holiday updates",
                    "Online homework submission, PDF notes & practice quizzes",
                    "Exam schedules, subject-wise marks & digital report cards",
                    "Online UPI fee payments with instant digital receipts",
                    "24×7 AI Study Assistant for instant concept & formula help",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-amber-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <a
                  href="https://expo.dev/accounts/praveen_kumar_89/projects/ashwin-coaching-student/builds/241351c6-9e33-40ff-a3c0-250b1af963f1"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-white text-sm font-extrabold text-[#173B68] transition-colors hover:bg-slate-100 cursor-pointer"
                >
                  Download Student App
                  <ArrowRight className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Courses & Batches */}
        <section id="courses" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="text-xs font-extrabold tracking-[0.2em] text-amber-600 uppercase">Coaching Programs</span>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#0B1F3A] sm:text-4xl">
              Concept Mastery Batches (Class 1 to 12)
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Dedicated classroom coaching designed to build rock-solid fundamentals, conceptual clarity, and academic confidence.
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {batches.map((b) => (
              <div
                key={b.id}
                className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-amber-300 hover:shadow-xl hover:shadow-slate-200/60"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200/60 px-3 py-1 text-xs font-bold text-[#0B1F3A]">
                    <Layers className="h-3.5 w-3.5 text-amber-600" />
                    {b.grade_name}
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{b.code}</span>
                </div>
                <h3 className="mt-4 text-lg font-extrabold text-[#0B1F3A] group-hover:text-[#173B68]">{b.name}</h3>
                <p className="mt-2 text-sm text-slate-600 flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-slate-400" />
                  Mentor: {b.teacher_name}
                </p>
                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-amber-600">
                    Concept Coaching
                  </span>
                  <a href="#enquiry" className="text-sm font-bold text-[#173B68] hover:text-amber-600 transition-colors cursor-pointer">
                    Enquire →
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Why Ashwin Coaching Center + Student App Deep Dive */}
        <section id="features" className="bg-white border-y border-slate-200/80 py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto">
              <span className="text-xs font-extrabold tracking-[0.2em] text-amber-600 uppercase">Connected Learning Ecosystem</span>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#0B1F3A] sm:text-4xl">
                Inside the Ashwin Student & Parent App
              </h2>
              <p className="mt-3 text-base text-slate-600">
                Every classroom session connects directly to our dedicated mobile app so students stay organized and parents stay informed in real time.
              </p>
            </div>

            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { icon: CalendarDays, title: "Monthly Attendance Calendar", desc: "Track daily presence, absences, and late marks on an interactive calendar with instant parent shortage alerts." },
                { icon: BookOpen, title: "Homework & Study Materials", desc: "View subject-wise homework deadlines, submit assignments online, and download chapter PDFs and revision notes." },
                { icon: Award, title: "Exams, Quizzes & Report Cards", desc: "Check upcoming test schedules, attempt practice quizzes, and inspect subject-wise marks and rankings." },
                { icon: Sparkles, title: "24×7 AI Study Assistant", desc: "Get instant step-by-step explanations for Physics, Chemistry, and Maths concepts or check attendance & homework." },
                { icon: Bell, title: "Real-Time Push Alerts", desc: "Receive instant notifications for new homework, uploaded notes, exam timetables, holidays, and class updates." },
                { icon: ShieldCheck, title: "Online Fees & Digital Receipts", desc: "View pending fee invoices, pay securely via UPI, and download verified official payment receipts anytime." },
              ].map((f) => {
                const Icon = f.icon;
                return (
                  <div key={f.title} className="rounded-2xl border border-slate-200/90 bg-[#F8FAFC] p-6 transition-all duration-200 hover:border-amber-300 hover:shadow-md">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B1F3A] text-amber-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-base font-extrabold text-[#0B1F3A]">{f.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Toppers & Gallery */}
        <section id="gallery" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="text-xs font-extrabold tracking-widest text-[#2563EB] uppercase">Excellence</span>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#0F172A]">Toppers & Campus Highlights</h2>
            </div>
          </div>

          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {site && site.gallery.length > 0 ? (
              site.gallery.map((g) => (
                <div key={g.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  {g.image_url.startsWith("http") ? (
                    <img src={g.image_url} alt={g.title} className="h-48 w-full object-cover" loading="lazy" />
                  ) : null}
                  <div className="p-5">
                    <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-amber-800">
                      {g.category}
                    </span>
                    <h3 className="mt-2 text-base font-extrabold text-[#0F172A]">{g.title}</h3>
                    {g.caption ? <p className="mt-1 text-sm text-slate-600">{g.caption}</p> : null}
                  </div>
                </div>
              ))
            ) : (
              [
                { title: "Board & School Toppers", tag: "Toppers", desc: "Consistent 95%+ scores in Class 10 & 12 board and school examinations." },
                { title: "Focused Doubt Clinics", tag: "Mentorship", desc: "One-on-one concept revision before every unit and final exam." },
                { title: "Smart Classroom Environment", tag: "Campus", desc: "Disciplined, motivating batches with regular parent-teacher meetings." },
              ].map((item) => (
                <div key={item.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <Award className="h-8 w-8 text-amber-500" />
                  <span className="mt-3 inline-block rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#2563EB]">
                    {item.tag}
                  </span>
                  <h3 className="mt-2 text-lg font-extrabold text-[#0F172A]">{item.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600">{item.desc}</p>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Notices & Upcoming Events */}
        <section id="notices" className="bg-white border-y border-slate-200/80 py-16">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
            <div>
              <h2 className="text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
                <Bell className="h-5 w-5 text-[#2563EB]" />
                Latest Notice Board
              </h2>
              <div className="mt-5 space-y-3">
                {site && site.announcements.length > 0 ? (
                  site.announcements.map((a) => (
                    <div key={a.id} className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-[#0F172A]">{a.title}</h3>
                        <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#173B68]">
                          {a.priority}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-slate-600">{a.body}</p>
                    </div>
                  ))
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 text-sm text-slate-600">
                    New batch registrations for Session 2026–27 are now open. Submit an enquiry below to book a free demo class.
                  </div>
                )}
              </div>
            </div>

            <div>
              <h2 className="text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
                <CalendarDays className="h-5 w-5 text-amber-500" />
                Upcoming Academic Events
              </h2>
              <div className="mt-5 space-y-3">
                {site && site.events.length > 0 ? (
                  site.events.map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                      <div>
                        <span className="text-[11px] font-bold uppercase text-[#2563EB]">{ev.event_type.replace("_", " ")}</span>
                        <h3 className="font-bold text-[#0F172A]">{ev.title}</h3>
                        {ev.description ? <p className="text-xs text-slate-600 mt-0.5">{ev.description}</p> : null}
                      </div>
                      <div className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-slate-700 border border-slate-200">
                        <Clock className="h-3.5 w-3.5 text-amber-500" />
                        {ev.event_date}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 text-sm text-slate-600">
                    Academic calendar events, holidays, and PTM dates published by Admin appear here automatically.
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Student & Parent Reviews (Moving Left to Right) */}
        <section id="reviews" className="overflow-hidden bg-[#F1F5F9] border-t border-slate-200/80 py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 mb-8">
            <span className="text-xs font-extrabold tracking-widest text-[#2563EB] uppercase">Testimonials</span>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#0F172A]">
              Loved by Students & Parents (Class 1 to 12)
            </h2>
          </div>

          <div className="relative w-full overflow-hidden">
            <div className="animate-marquee-ltr gap-5 px-4">
              {[...REVIEWS, ...REVIEWS].map((rev, idx) => (
                <div
                  key={`${rev.name}-${idx}`}
                  className="w-[320px] shrink-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex items-center gap-1 text-amber-400 mb-3">
                    {[0, 1, 2, 3, 4].map((s) => (
                      <Star key={s} className="h-4 w-4 fill-amber-400" />
                    ))}
                  </div>
                  <p className="text-sm leading-relaxed text-slate-700">"{rev.quote}"</p>
                  <div className="mt-4 pt-3 border-t border-slate-100">
                    <div className="text-sm font-extrabold text-[#173B68]">{rev.name}</div>
                    <div className="text-xs font-semibold text-[#2563EB]">{rev.role}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Online Admission Enquiry Form */}
        <section id="enquiry" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lg sm:p-10">
            <div className="text-center max-w-xl mx-auto">
              <span className="text-xs font-extrabold tracking-[0.2em] text-amber-600 uppercase">Online Admissions</span>
              <h2 className="mt-2 text-3xl font-extrabold text-[#0B1F3A]">Apply for Admission</h2>
              <p className="mt-2 text-sm text-slate-600">
                Your enquiry goes directly to the Ashwin Coaching Center Admin team for immediate follow-up.
              </p>
            </div>

            <form onSubmit={handleEnquirySubmit} className="mt-8 grid gap-5 sm:grid-cols-2">
              {submitMsg ? (
                <div className="sm:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
                  {submitMsg}
                </div>
              ) : null}
              {submitErr ? (
                <div className="sm:col-span-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
                  {submitErr}
                </div>
              ) : null}

              <div>
                <label htmlFor="stName" className="block text-xs font-bold uppercase tracking-wide text-slate-700 mb-1.5">
                  Student Full Name *
                </label>
                <input
                  id="stName"
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g., Aarav Sharma"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="stPhone" className="block text-xs font-bold uppercase tracking-wide text-slate-700 mb-1.5">
                  Mobile Number (10 digits) *
                </label>
                <input
                  id="stPhone"
                  type="tel"
                  required
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                  placeholder="9876543210"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="stGrade" className="block text-xs font-bold uppercase tracking-wide text-slate-700 mb-1.5">
                  Class / Target Course *
                </label>
                <select
                  id="stGrade"
                  value={targetGrade}
                  onChange={(e) => setTargetGrade(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none cursor-pointer"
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
                <label htmlFor="stEmail" className="block text-xs font-bold uppercase tracking-wide text-slate-700 mb-1.5">
                  Email Address (Optional)
                </label>
                <input
                  id="stEmail"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="stSchool" className="block text-xs font-bold uppercase tracking-wide text-slate-700 mb-1.5">
                  Current School Name (Optional)
                </label>
                <input
                  id="stSchool"
                  type="text"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="e.g., Delhi Public School"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[48px] w-full rounded-xl bg-[#173B68] px-6 py-3 text-sm font-extrabold text-white shadow-md transition-all duration-200 hover:bg-[#102A4B] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? "Submitting Enquiry..." : "Submit Admission Enquiry"}
                </button>
              </div>
            </form>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer id="contact" className="bg-[#0B1F3A] text-slate-300 py-12">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 md:grid-cols-3 lg:px-8">
          <div>
            <div className="flex items-center gap-3">
              <img src="/logo.jpg" alt="Ashwin Coaching Center" className="h-10 w-10 rounded-lg bg-white p-0.5 object-contain" />
              <span className="text-lg font-extrabold text-white">{inst.name}</span>
            </div>
            <p className="mt-3 text-sm text-slate-400">
              Learn • Practice • Excel — A coaching institute empowering Class 1 to 12 students to master every concept with personal mentorship.
            </p>
          </div>

          <div className="space-y-2.5 text-sm">
            <h3 className="font-bold text-white uppercase tracking-wider text-xs">Contact Information</h3>
            <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-amber-400" /> {inst.support_phone}</p>
            <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-amber-400" /> {inst.email || "admissions@ashwincoaching.in"}</p>
            <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-amber-400" /> {inst.address}</p>
          </div>

          <div className="space-y-2 text-sm">
            <h3 className="font-bold text-white uppercase tracking-wider text-xs">Quick Links</h3>
            <div className="flex flex-col gap-1.5">
              <a href="#courses" className="hover:text-white transition-colors">Courses & Batches</a>
              <a href="#gallery" className="hover:text-white transition-colors">Toppers & Gallery</a>
              <a href="#notices" className="hover:text-white transition-colors">Notices & Calendar</a>
              <a href="#enquiry" className="hover:text-white transition-colors">Admission Enquiry</a>
              <a
                href="https://expo.dev/accounts/praveen_kumar_89/projects/ashwin-coaching-staff/builds/fa05556f-7a47-4f66-aca3-1f130a746128"
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-300 font-semibold hover:text-amber-200 transition-colors"
              >
                Download Staff App →
              </a>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-10 max-w-7xl border-t border-white/10 px-4 pt-6 text-center text-xs text-slate-400 sm:px-6 lg:px-8">
          © {new Date().getFullYear()} {inst.name}. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
