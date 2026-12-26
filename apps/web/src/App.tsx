import React, { useEffect, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { Section } from "@astryxdesign/core/Section";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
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

const GRADE_OPTIONS = [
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

const STUDENT_APP_URL =
  "https://expo.dev/accounts/praveen_kumar_89/projects/ashwin-coaching-student/builds/241351c6-9e33-40ff-a3c0-250b1af963f1";
const STAFF_APP_URL =
  "https://expo.dev/accounts/praveen_kumar_89/projects/ashwin-coaching-staff/builds/fa05556f-7a47-4f66-aca3-1f130a746128";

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

  const scrollTo = (id: string) => {
    setMobileMenu(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <VStack gap={0} minHeight="100vh">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-8">
          <a href="#top" className="flex items-center gap-3.5 cursor-pointer rounded-lg">
            <img
              src="/logo.jpg"
              alt="Ashwin Coaching Center Logo"
              className="h-11 w-11 rounded-lg border border-slate-200 object-contain bg-white p-0.5"
            />
            <VStack gap={0}>
              <Text weight="semibold" size="base" display="block">
                {inst.name}
              </Text>
              <Text size="xsm" color="secondary" display="block">
                Coaching Institute for Class 1 to 12
              </Text>
            </VStack>
          </a>

          <nav className="hidden md:flex items-center gap-7" aria-label="Main navigation">
            <Link href="#courses">Courses</Link>
            <Link href="#features">Student App</Link>
            <Link href="#gallery">Toppers</Link>
            <Link href="#notices">Notices</Link>
            <Link href="#contact">Contact</Link>
          </nav>

          <div className="flex items-center gap-3">
            <div className="hidden md:block">
              <Button label="Apply Now" variant="primary" size="md" onClick={() => scrollTo("enquiry")} />
            </div>
            <div className="md:hidden">
              <Button
                label="Toggle Menu"
                isIconOnly
                variant="secondary"
                icon={mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                onClick={() => setMobileMenu((v) => !v)}
              />
            </div>
          </div>
        </div>

        {mobileMenu ? (
          <div className="border-t border-slate-200 bg-white px-6 py-4 md:hidden">
            <VStack gap={3}>
              <Link href="#courses" onClick={() => setMobileMenu(false)}>Courses &amp; Batches</Link>
              <Link href="#features" onClick={() => setMobileMenu(false)}>Student App</Link>
              <Link href="#gallery" onClick={() => setMobileMenu(false)}>Toppers &amp; Gallery</Link>
              <Link href="#notices" onClick={() => setMobileMenu(false)}>Notices &amp; Events</Link>
              <Button label="Apply for Admission" variant="primary" width="100%" onClick={() => scrollTo("enquiry")} />
            </VStack>
          </div>
        ) : null}
      </header>

      <main id="top" className="flex-1">
        {/* Hero */}
        <Section variant="section" paddingBlock={10} paddingInline={6} dividers={["bottom"]}>
          <div className="mx-auto max-w-7xl py-6 lg:py-10">
            <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7">
                <VStack gap={5}>
                  <div>
                    <Badge label="Admissions open for 2026–27 · Class 1 to 12" variant="info" />
                  </div>
                  <Heading level={1} type="display-1" weight="semibold">
                    Master every concept with purposeful classroom coaching
                  </Heading>
                  <Text type="large" color="secondary" as="p">
                    Dedicated tuition for Classes 1 to 12 built around deep conceptual clarity, daily attendance tracking, weekly evaluations, and our connected mobile app.
                  </Text>

                  <HStack gap={3}>
                    <Button
                      label="Apply Now"
                      variant="primary"
                      size="lg"
                      endContent={<ArrowRight className="h-4 w-4" />}
                      onClick={() => scrollTo("enquiry")}
                    />
                    <Button
                      label="Explore Coaching Batches"
                      variant="secondary"
                      size="lg"
                      onClick={() => scrollTo("courses")}
                    />
                  </HStack>

                  <Divider />

                  <Grid columns={3} gap={6}>
                    <VStack gap={1}>
                      <Heading level={3} type="display-3" weight="semibold">
                        <span className="tabular-nums">{site ? `${Math.max(site.stats.active_students, 1)}+` : "250+"}</span>
                      </Heading>
                      <Text size="sm" color="secondary">Active students</Text>
                    </VStack>
                    <VStack gap={1}>
                      <Heading level={3} type="display-3" weight="semibold">
                        <span className="tabular-nums">{site ? `${Math.max(site.stats.total_teachers, 1)}+` : "15+"}</span>
                      </Heading>
                      <Text size="sm" color="secondary">Faculty mentors</Text>
                    </VStack>
                    <VStack gap={1}>
                      <Heading level={3} type="display-3" weight="semibold">
                        <span className="tabular-nums">{site ? site.stats.active_batches : "8+"}</span>
                      </Heading>
                      <Text size="sm" color="secondary">Focused batches</Text>
                    </VStack>
                  </Grid>
                </VStack>
              </div>

              <div className="lg:col-span-5">
                <Card padding={6} elevation="low">
                  <VStack gap={5}>
                    <HStack gap={3}>
                      <img
                        src="/logo.jpg"
                        alt="Ashwin Coaching Center"
                        className="h-12 w-12 rounded-lg border border-slate-200 bg-white p-0.5 object-contain"
                      />
                      <VStack gap={0.5}>
                        <Heading level={2}>Student &amp; Parent App</Heading>
                        <Text size="sm" color="secondary">Connected directly with classroom operations</Text>
                      </VStack>
                    </HStack>

                    <Divider />

                    <VStack gap={2}>
                      {APP_HIGHLIGHTS.map((item) => (
                        <HStack key={item} gap={2}>
                          <Check className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
                          <Text size="sm" color="secondary">{item}</Text>
                        </HStack>
                      ))}
                    </VStack>

                    <Button
                      label="Download Student App"
                      variant="primary"
                      width="100%"
                      endContent={<ArrowRight className="h-4 w-4" />}
                      onClick={() => window.open(STUDENT_APP_URL, "_blank", "noopener,noreferrer")}
                    />
                  </VStack>
                </Card>
              </div>
            </div>
          </div>
        </Section>

        {/* Courses & Batches */}
        <Section id="courses" variant="muted" paddingBlock={10} paddingInline={6} dividers={["bottom"]}>
          <div className="mx-auto max-w-7xl py-6">
            <VStack gap={3}>
              <Text size="sm" weight="medium" color="accent">Coaching programs</Text>
              <Heading level={2} type="display-2" weight="semibold">
                Concept mastery batches (Class 1 to 12)
              </Heading>
              <Text type="body" color="secondary" as="p">
                Dedicated classroom coaching designed to build rock-solid fundamentals, conceptual clarity, and academic confidence.
              </Text>
            </VStack>

            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {batches.map((b) => (
                <Card key={b.id} padding={6}>
                  <VStack gap={4}>
                    <HStack hAlign="between">
                      <Badge label={b.grade_name} variant="orange" icon={<Layers className="h-3.5 w-3.5" />} />
                      <Text size="xsm" color="secondary">
                        <span className="tabular-nums">{b.code}</span>
                      </Text>
                    </HStack>
                    <Heading level={3}>{b.name}</Heading>
                    <HStack gap={1.5}>
                      <Users className="h-4 w-4 text-slate-400 shrink-0" />
                      <Text size="sm" color="secondary">Mentor: {b.teacher_name}</Text>
                    </HStack>
                    <Divider />
                    <HStack hAlign="between">
                      <Text size="xsm" weight="medium" color="accent">Concept Coaching</Text>
                      <Button label="Enquire" variant="ghost" size="sm" onClick={() => scrollTo("enquiry")} />
                    </HStack>
                  </VStack>
                </Card>
              ))}
            </div>
          </div>
        </Section>

        {/* Student & Parent App Deep Dive */}
        <Section id="features" variant="section" paddingBlock={10} paddingInline={6} dividers={["bottom"]}>
          <div className="mx-auto max-w-7xl py-6">
            <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-4">
                <VStack gap={4}>
                  <Text size="sm" weight="medium" color="accent">Connected learning ecosystem</Text>
                  <Heading level={2} type="display-2" weight="semibold">
                    Inside the Ashwin Student &amp; Parent App
                  </Heading>
                  <Text type="body" color="secondary" as="p">
                    Every classroom session connects directly to our mobile app so students stay organized and parents stay informed in real time.
                  </Text>
                </VStack>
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
                    <Card key={f.title} padding={6} variant="muted">
                      <VStack gap={3}>
                        <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B1F3A] text-amber-400">
                          <Icon className="h-5 w-5" />
                        </div>
                        <Heading level={3}>{f.title}</Heading>
                        <Text size="sm" color="secondary" as="p">{f.desc}</Text>
                      </VStack>
                    </Card>
                  );
                })}
              </div>
            </div>
          </div>
        </Section>

        {/* Toppers & Gallery */}
        <Section id="gallery" variant="muted" paddingBlock={10} paddingInline={6} dividers={["bottom"]}>
          <div className="mx-auto max-w-7xl py-6">
            <VStack gap={2}>
              <Text size="sm" weight="medium" color="accent">Academic outcomes</Text>
              <Heading level={2} type="display-2" weight="semibold">
                Toppers &amp; campus highlights
              </Heading>
            </VStack>

            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {site && site.gallery.length > 0 ? (
                site.gallery.map((g) => (
                  <Card key={g.id} padding={5}>
                    <VStack gap={3}>
                      {g.image_url.startsWith("http") ? (
                        <img src={g.image_url} alt={g.title} className="h-48 w-full rounded-lg object-cover" loading="lazy" />
                      ) : null}
                      <div>
                        <Badge label={g.category} variant="orange" />
                      </div>
                      <Heading level={3}>{g.title}</Heading>
                      {g.caption ? <Text size="sm" color="secondary">{g.caption}</Text> : null}
                    </VStack>
                  </Card>
                ))
              ) : (
                [
                  { title: "Board & school toppers", tag: "Toppers", desc: "Consistent 95%+ scores in Class 10 & 12 board and school examinations." },
                  { title: "Focused doubt clinics", tag: "Mentorship", desc: "One-on-one concept revision before every unit and final exam." },
                  { title: "Structured classroom environment", tag: "Campus", desc: "Disciplined, motivating batches with regular parent-teacher meetings." },
                ].map((item) => (
                  <Card key={item.title} padding={6}>
                    <VStack gap={3}>
                      <Award className="h-6 w-6 text-amber-600" />
                      <div>
                        <Badge label={item.tag} variant="neutral" />
                      </div>
                      <Heading level={3}>{item.title}</Heading>
                      <Text size="sm" color="secondary">{item.desc}</Text>
                    </VStack>
                  </Card>
                ))
              )}
            </div>
          </div>
        </Section>

        {/* Notices & Upcoming Events */}
        <Section id="notices" variant="section" paddingBlock={10} paddingInline={6} dividers={["bottom"]}>
          <div className="mx-auto grid max-w-7xl gap-8 py-6 lg:grid-cols-2">
            <VStack gap={4}>
              <HStack gap={2}>
                <Bell className="h-5 w-5 text-amber-600" />
                <Heading level={2}>Latest notice board</Heading>
              </HStack>
              <VStack gap={3}>
                {site && site.announcements.length > 0 ? (
                  site.announcements.map((a) => (
                    <Card key={a.id} padding={4} variant="muted">
                      <VStack gap={2}>
                        <HStack hAlign="between">
                          <Heading level={3}>{a.title}</Heading>
                          <Badge label={a.priority} variant="info" />
                        </HStack>
                        <Text size="sm" color="secondary">{a.body}</Text>
                      </VStack>
                    </Card>
                  ))
                ) : (
                  <Card padding={5} variant="muted">
                    <Text size="sm" color="secondary">
                      New batch registrations for Session 2026–27 are now open. Submit an enquiry below to apply for admission.
                    </Text>
                  </Card>
                )}
              </VStack>
            </VStack>

            <VStack gap={4}>
              <HStack gap={2}>
                <CalendarDays className="h-5 w-5 text-amber-600" />
                <Heading level={2}>Upcoming academic events</Heading>
              </HStack>
              <VStack gap={3}>
                {site && site.events.length > 0 ? (
                  site.events.map((ev) => (
                    <Card key={ev.id} padding={4} variant="muted">
                      <HStack hAlign="between">
                        <VStack gap={1}>
                          <Text size="xsm" weight="medium" color="accent">{ev.event_type.replace("_", " ")}</Text>
                          <Heading level={3}>{ev.title}</Heading>
                          {ev.description ? <Text size="xsm" color="secondary">{ev.description}</Text> : null}
                        </VStack>
                        <Badge
                          label={ev.event_date}
                          variant="neutral"
                          icon={<Clock className="h-3.5 w-3.5" />}
                        />
                      </HStack>
                    </Card>
                  ))
                ) : (
                  <Card padding={5} variant="muted">
                    <Text size="sm" color="secondary">
                      Academic calendar events, holidays, and PTM dates published by Admin appear here automatically.
                    </Text>
                  </Card>
                )}
              </VStack>
            </VStack>
          </div>
        </Section>

        {/* Testimonials */}
        <Section id="reviews" variant="muted" paddingBlock={10} paddingInline={0} dividers={["bottom"]}>
          <div className="mx-auto max-w-7xl px-6 mb-8">
            <VStack gap={2}>
              <Text size="sm" weight="medium" color="accent">Testimonials</Text>
              <Heading level={2} type="display-2" weight="semibold">
                From students and parents (Class 1 to 12)
              </Heading>
            </VStack>
          </div>

          <div className="relative w-full overflow-hidden">
            <div className="animate-marquee-ltr gap-5 px-4">
              {[...REVIEWS, ...REVIEWS].map((rev, idx) => (
                <div key={`${rev.name}-${idx}`} className="w-[320px] shrink-0">
                  <Card padding={6}>
                    <VStack gap={3}>
                      <div className="flex items-center gap-1 text-amber-500" aria-label="5 out of 5 stars">
                        {[0, 1, 2, 3, 4].map((s) => (
                          <Star key={s} className="h-4 w-4 fill-amber-500" />
                        ))}
                      </div>
                      <Text size="sm" color="secondary" as="p">"{rev.quote}"</Text>
                      <Divider />
                      <VStack gap={0.5}>
                        <Text size="sm" weight="semibold">{rev.name}</Text>
                        <Text size="xsm" color="accent">{rev.role}</Text>
                      </VStack>
                    </VStack>
                  </Card>
                </div>
              ))}
            </div>
          </div>
        </Section>

        {/* Online Admission Enquiry Form */}
        <Section id="enquiry" variant="section" paddingBlock={10} paddingInline={6}>
          <div className="mx-auto max-w-3xl py-6">
            <Card padding={8} elevation="low">
              <VStack gap={6}>
                <VStack gap={2} hAlign="center">
                  <Text size="sm" weight="medium" color="accent">Online admissions</Text>
                  <Heading level={2} type="display-2" weight="semibold">Apply for admission</Heading>
                  <Text size="sm" color="secondary">
                    Your enquiry goes directly to the Ashwin Coaching Center Admin team for immediate follow-up.
                  </Text>
                </VStack>

                <form onSubmit={handleEnquirySubmit}>
                  <VStack gap={5}>
                    {submitMsg ? <Banner status="success" title={submitMsg} /> : null}
                    {submitErr ? <Banner status="error" title={submitErr} /> : null}

                    <div className="grid gap-5 sm:grid-cols-2">
                      <TextInput
                        label="Student full name"
                        value={studentName}
                        onChange={setStudentName}
                        isRequired
                        placeholder="Aarav Sharma"
                      />
                      <TextInput
                        label="Mobile number (10 digits)"
                        type="tel"
                        value={phone}
                        onChange={(v) => setPhone(v.replace(/\D/g, "").slice(0, 10))}
                        isRequired
                        placeholder="9876543210"
                      />
                      <Selector
                        label="Class / target course"
                        value={targetGrade}
                        onChange={(val) => setTargetGrade(val ?? "Class 10")}
                        options={GRADE_OPTIONS}
                      />
                      <TextInput
                        label="Email address"
                        type="email"
                        value={email}
                        onChange={setEmail}
                        isOptional
                        placeholder="name@example.com"
                      />
                    </div>

                    <TextInput
                      label="Current school name"
                      value={schoolName}
                      onChange={setSchoolName}
                      isOptional
                      placeholder="Delhi Public School"
                    />

                    <Button
                      type="submit"
                      label={submitting ? "Submitting Enquiry..." : "Submit Admission Enquiry"}
                      variant="primary"
                      size="lg"
                      width="100%"
                      isLoading={submitting}
                    />
                  </VStack>
                </form>
              </VStack>
            </Card>
          </div>
        </Section>
      </main>

      {/* Footer */}
      <footer id="contact" className="bg-[#0B1F3A] text-slate-300 py-12 border-t border-white/10">
        <div className="mx-auto grid max-w-7xl gap-8 px-6 md:grid-cols-3 lg:px-8">
          <VStack gap={3}>
            <HStack gap={3}>
              <img src="/logo.jpg" alt="Ashwin Coaching Center" className="h-10 w-10 rounded-lg bg-white p-0.5 object-contain" />
              <span className="text-lg font-semibold text-white">{inst.name}</span>
            </HStack>
            <p className="text-sm text-slate-300">
              Learn, practice, and excel — a coaching institute empowering Class 1 to 12 students to master every concept with personal mentorship.
            </p>
          </VStack>

          <VStack gap={2}>
            <h3 className="font-semibold text-white text-sm">Contact information</h3>
            <p className="flex items-center gap-2 text-sm"><Phone className="h-4 w-4 text-amber-400" /> {inst.support_phone}</p>
            <p className="flex items-center gap-2 text-sm"><Mail className="h-4 w-4 text-amber-400" /> {inst.email || "admissions@ashwincoaching.in"}</p>
            <p className="flex items-center gap-2 text-sm"><MapPin className="h-4 w-4 text-amber-400" /> {inst.address}</p>
          </VStack>

          <VStack gap={2}>
            <h3 className="font-semibold text-white text-sm">Quick links</h3>
            <div className="flex flex-col gap-1.5 text-sm">
              <a href="#courses" className="hover:text-white transition-colors">Courses &amp; Batches</a>
              <a href="#gallery" className="hover:text-white transition-colors">Toppers &amp; Gallery</a>
              <a href="#notices" className="hover:text-white transition-colors">Notices &amp; Calendar</a>
              <a href="#enquiry" className="hover:text-white transition-colors">Admission Enquiry</a>
              <a
                href={STAFF_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-amber-300 font-medium hover:text-amber-200 transition-colors"
              >
                <span>Download Staff App</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </VStack>
        </div>
        <div className="mx-auto mt-10 max-w-7xl border-t border-white/10 px-6 pt-6 text-center text-xs text-slate-400 lg:px-8">
          © {new Date().getFullYear()} {inst.name}. All rights reserved.
        </div>
      </footer>
    </VStack>
  );
}
