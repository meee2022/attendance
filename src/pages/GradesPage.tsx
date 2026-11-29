import { usePlatformSession } from "../lib/platformSession";
import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation, useConvex } from "../lib/platformSession";
// @ts-ignore
import { api } from "../../convex/_generated/api";
import {
    GraduationCap, BookOpen, Layers, Save, Upload, Download, Printer,
    BarChart3, FileText, Search, ChevronLeft, ChevronRight, AlertCircle,
    CheckCircle2, Filter, Users, X, MessageSquare, RotateCcw, Plus, ArrowDownToLine,
    ClipboardCheck, CircleSlash, CalendarDays,
} from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, PageHeader } from "../components/ui";
import { GradesExportButtons } from "../components/ExportButtons";
import { assessmentIndexOf, dueByNow, weeksFor } from "../lib/planMath";
import AssessmentPlanGrid from "../components/AssessmentPlanGrid";
import ScoreExcelImport from "../components/ScoreExcelImport";
import { computeFinalScore, ASSESSMENT_SLOTS, assessmentLabel, slotsOf, type AssessmentSlot } from "../lib/gradeMath";

type GradeValue = number | "absent" | "excused" | null;

const TRACK_COLORS: Record<string, string> = {
    "عام": "#5C1523",
    "علمي": "#1e40af",
    "أدبي": "#f59e0b",
    "تكنولوجي": "#7c3aed",
};

function formatGrade(v: any): string {
    if (v === undefined || v === null) return "";
    if (v === "absent") return "غ";
    if (v === "excused") return "م";
    return String(v);
}

// Marks typed on an Arabic keyboard: ١٨ and ۱۸ are 18, and «٫» or «,» is the decimal point
export function normalizeDigits(s: string): string {
    return s.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
        .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0))
        .replace(/[٫,،]/g, ".");
}

export function parseInput(s: string, max?: number): GradeValue | { error: string } {
    const t = normalizeDigits(s.trim());
    if (!t) return null;
    if (t === "غ" || t === "غياب" || t.toLowerCase() === "a") return "absent";
    if (t === "م" || t === "معذور" || t.toLowerCase() === "e") return "excused";
    const n = Number(t);
    if (isNaN(n)) return { error: "قيمة غير صالحة" };
    if (n < 0) return { error: "لا يمكن أن تكون أقل من 0" };
    if (max !== undefined && n > max) return { error: `أكبر من الدرجة الكلية للتقييم (${max}) — عدّل خانة «من» أعلى العمود إن كان التقييم من أكثر` };
    return n;
}

// Helper: parse but treat error/null both as null (used for local summary preview)
function cleanParse(s: string, max?: number): GradeValue {
    const r = parseInput(s, max);
    if (r && typeof r === "object" && "error" in r) return null;
    return r as GradeValue;
}

// The final score is taken over the assessments actually recorded — see lib/gradeMath.
function calcSummary(g: any, max = 20, finalOutOf = 5) {
    const f = computeFinalScore(g, max, finalOutOf);
    return { sum: f.sum, cnt: f.counted, total: f.sum, finalScore: f.finalScore, percent: f.percent };
}

export default function GradesPage() {
    const settings = useQuery(api.grades.getSettings) as any;
    const meta = useQuery(api.grades.getClassesAndSubjects) as any;
    const [view, setView] = useState<"entry" | "coverage" | "plan" | "student" | "class" | "analytics">("entry");
    // Only the result tabs need the whole marks table, and only once per visit
    const results = view === "student" || view === "class" || view === "analytics";
    const marks = useOnce<any[]>(api.grades.getAllGrades, results);
    const allGrades = marks.data;

    if (!settings || !meta) return <GradesLoading/>;

    // Entry works off the live class roster, so it is available before any mark
    // exists. Only prompt for an import when there is no class structure either.
    const hasClasses = (meta.classes?.length ?? 0) > 0;
    // the class list also carries any class known only from imported marks
    const isEmpty = !hasClasses;

    return (
        <div dir="rtl" className="grades-page max-w-7xl mx-auto space-y-5">
            {/* Header */}
            <PageHeader icon={<GraduationCap className="w-5 h-5"/>} title="التقييمات القصيرة"
                subtitle="إدخال التقييمات ومتابعة نتائج الطلاب والفصول">
                <span className="grades-header-note">5 أو 6 تقييمات حسب نصاب المادة · {settings.maxPerAssessment} درجة لكل تقييم</span>
            </PageHeader>
            <div className="grades-tabs" role="group" aria-label="طرق عرض الدرجات">
                {([
                    { key: "entry" as const, label: "إدخال الدرجات", icon: <BookOpen className="w-4 h-4"/> },
                    { key: "coverage" as const, label: "متابعة الرصد", icon: <ClipboardCheck className="w-4 h-4"/> },
                    { key: "plan" as const, label: "جدول التقييمات", icon: <CalendarDays className="w-4 h-4"/> },
                    { key: "student" as const, label: "بطاقة الطالب", icon: <Users className="w-4 h-4"/> },
                    { key: "class" as const, label: "ملف الفصل", icon: <Layers className="w-4 h-4"/> },
                    { key: "analytics" as const, label: "التحليل", icon: <BarChart3 className="w-4 h-4"/> },
                ]).map(({ key, label, icon }) => (
                    <button key={key} onClick={() => setView(key)} aria-pressed={view === key}
                        className={`grades-tab ${view === key ? "is-active" : ""}`}>
                        {icon}{label}
                    </button>
                ))}
            </div>

            {isEmpty ? (
                <ImportPrompt/>
            ) : (
                <>
                    {view === "entry" && <EntryView meta={meta} settings={settings}/>}
                    {view === "coverage" && <CoverageView/>}
                    {view === "plan" && <AssessmentPlanGrid grades={settings.includedGrades ?? [10, 11]}/>}
                    {results && !allGrades ? (
                        marks.failed ? <Refresh onClick={marks.reload} failed/> : <GradesLoading/>
                    ) : results && allGrades!.length === 0 ? (
                        <EmptyState icon={<BarChart3 className="w-6 h-6"/>}
                            title="لا توجد درجات مرصودة بعد"
                            description="ابدأ من تبويب «إدخال الدرجات» — ستظهر النتائج والتحليلات هنا فور رصد أول درجة."/>
                    ) : (
                        <>
                            {results && <Refresh onClick={marks.reload} busy={marks.busy}/>}
                            {view === "student" && <StudentView allGrades={allGrades} settings={settings}/>}
                            {view === "class" && <ClassView allGrades={allGrades} settings={settings} meta={meta}/>}
                            {view === "analytics" && <GradesAnalyticsView allGrades={allGrades} settings={settings}/>}
                        </>
                    )}
                </>
            )}
        </div>
    );
}

// A query read once when needed, not a live subscription: a live one re-reads
// everything each time any teacher saves a mark.
function useOnce<T>(ref: any, wanted: boolean) {
    const convex = useConvex();
    const [data, setData] = useState<T>();
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [round, setRound] = useState(0);
    useEffect(() => {
        if (!wanted) return;
        let live = true;
        setBusy(true); setFailed(false);
        convex.query(ref, {}).then((r: any) => { if (live) setData(r); }, () => { if (live) setFailed(true); })
            .finally(() => { if (live) setBusy(false); });
        return () => { live = false; };
    }, [wanted, round]);   // eslint-disable-line react-hooks/exhaustive-deps
    return { data, failed, busy, reload: () => setRound(r => r + 1) };
}

function Refresh({ onClick, busy, failed }: { onClick: () => void; busy?: boolean; failed?: boolean }) {
    return <div className="flex items-center justify-end gap-3 flex-wrap print:hidden">
        <p className={`text-xs font-bold ${failed ? "text-rose-700" : "text-slate-500"}`}>
            {failed ? "تعذّر تحميل البيانات؛ تحقق من الاتصال." : "الأرقام كما كانت وقت فتح الصفحة."}
        </p>
        <button type="button" onClick={onClick} disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-black text-slate-700 hover:border-qatar-maroon disabled:opacity-50">
            <RotateCcw className={`w-4 h-4 ${busy ? "animate-spin" : ""}`}/>تحديث
        </button>
    </div>;
}

function GradesLoading() {
    return <div role="status" aria-label="جاري تحميل الدرجات" className="space-y-4">
        <div className="h-24 rounded-2xl bg-qatar-maroon/5 animate-pulse"/>
        <div className="h-12 rounded-xl bg-slate-100 animate-pulse"/>
        <div className="h-64 rounded-2xl border border-slate-200 bg-white"/>
        <span className="sr-only">جاري تحميل الدرجات…</span>
    </div>;
}

// ── Import Prompt ─────────────────────────────────────────────────────────
function ImportPrompt() {
    return (
        <div className="bg-white rounded-2xl border border-qatar-gray-border qatar-card-shadow flex flex-col items-center py-16 gap-5">
            <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-qatar-maroon/20 flex items-center justify-center">
                <Upload className="w-8 h-8 text-qatar-maroon"/>
            </div>
            <div className="text-center">
                <p className="font-semibold text-slate-700 text-lg">لم يتم استيراد الدرجات بعد</p>
                <p className="text-sm text-slate-400 mt-1 max-w-md">يمكن استيراد بيانات الدرجات من الإعدادات → "إدارة التقييمات القصيرة"</p>
            </div>
            <Link to="/settings"
                className="flex items-center gap-2 px-6 py-3 rounded-2xl text-white font-semibold text-sm hover:opacity-90 qatar-card-shadow"
                style={{ background: "linear-gradient(135deg,#5C1523,#7A1E30)" }}>
                <Plus className="w-4 h-4"/>الذهاب للإعدادات
            </Link>
        </div>
    );
}

// ── Coverage — which class+subject sheets have no marks yet ───────────────
function CoverageView() {
    // @ts-ignore
    const coverage = useOnce<any>(api.grades.getCoverage, true), data = coverage.data;
    const [mode, setMode] = useState<"subject" | "class">("subject");

    if (!data) return coverage.failed ? <Refresh onClick={coverage.reload} failed/> : <GradesLoading/>;

    if (data.totalExpected === 0) {
        return <EmptyState icon={<CircleSlash className="w-6 h-6"/>} title="لا توجد خطة دراسية بعد"
            description="حدّد مواد كل مسار من الإعدادات › المواد والخطة الدراسية، وسيظهر هنا ما رُصد وما لم يُرصد."/>;
    }

    const pct = Math.round((data.recordedCount / data.totalExpected) * 100);

    return (
        <div className="space-y-4">
            <Refresh onClick={coverage.reload} busy={coverage.busy}/>
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                        <p className="font-black text-slate-800">
                            {data.recordedCount} من {data.totalExpected} كشف مرصود
                        </p>
                        <p className="text-xs font-bold text-slate-500 mt-0.5">
                            الكشف = مادة واحدة في شعبة واحدة، حسب الخطة الدراسية المعتمدة.
                        </p>
                        {data.hasPlan && (
                            <p className={`text-xs font-black mt-1 ${data.lateSheets ? "text-rose-700" : "text-emerald-700"}`}>
                                {data.lateSheets
                                    ? `${data.lateSheets} كشف متأخر عن جدول الأسابيع المعتمد`
                                    : "كل الكشوف في موعدها حسب جدول الأسابيع"}
                            </p>
                        )}
                    </div>
                    <span className="text-3xl font-black" style={{ color: pct >= 80 ? "#059669" : pct >= 40 ? "#f59e0b" : "#e11d48" }}>
                        {pct}%
                    </span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, background: pct >= 80 ? "#059669" : pct >= 40 ? "#f59e0b" : "#e11d48" }}/>
                </div>
                <div className="flex gap-2">
                    {([
                        { key: "subject" as const, label: "حسب المادة" },
                        { key: "class" as const, label: "حسب الشعبة" },
                    ]).map(t => (
                        <button key={t.key} onClick={() => setMode(t.key)} aria-pressed={mode === t.key}
                            className={`px-4 py-2 rounded-xl text-xs font-black border transition-colors ${
                                mode === t.key ? "bg-qatar-maroon text-white border-transparent"
                                               : "bg-white text-slate-500 border-slate-200 hover:border-qatar-maroon"}`}>
                            {t.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100">
                    <h3 className="font-bold text-slate-700 text-sm">
                        {mode === "subject" ? "المواد — الأقل رصداً أولاً" : "الشعب — الأقل رصداً أولاً"}
                    </h3>
                </div>
                <div className="overflow-auto max-h-[65vh]">
                    <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-slate-50">
                            <tr>
                                <th className="px-3 py-2 text-right font-semibold text-slate-600">
                                    {mode === "subject" ? "المادة" : "الشعبة"}
                                </th>
                                <th className="px-2 py-2 text-center font-semibold text-slate-600">مرصود</th>
                                <th className="px-3 py-2 text-right font-semibold text-slate-600">التقييمات</th>
                                <th className="px-3 py-2 text-right font-semibold text-slate-600">
                                    {mode === "subject" ? "الشعب التي لم تُرصد" : "المواد التي لم تُرصد"}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {(mode === "subject" ? data.bySubject : data.byClass).map((row: any) => {
                                const missing = mode === "subject" ? row.missingClasses : row.missingSubjects;
                                const done = row.recorded === row.expected;
                                return (
                                    <tr key={mode === "subject" ? row.subjectName : row.className}
                                        className="border-t border-slate-100 hover:bg-slate-50 align-top">
                                        <td className="px-3 py-2 text-right font-black text-slate-700">
                                            {mode === "subject" ? row.subjectName : row.className}
                                        </td>
                                        <td className="px-2 py-2 text-center">
                                            <span className={`px-2 py-0.5 rounded-lg font-black ${
                                                done ? "bg-emerald-50 text-emerald-700"
                                                     : row.recorded === 0 ? "bg-rose-100 text-rose-800"
                                                     : "bg-amber-100 text-amber-800"}`}>
                                                {row.recorded}/{row.expected}
                                            </span>
                                        </td>
                                        <td className="px-3 py-2 text-right">
                                            <div className="flex flex-wrap gap-1 justify-end">
                                                {(row.assessments ?? []).map((a: any, i: number) => {
                                                    const full = a.sheets === a.of;
                                                    return (
                                                        <span key={a.slot} title={`${a.label} — مرصود في ${a.sheets} من ${a.of}`}
                                                            className={`px-1.5 py-0.5 rounded-md font-black text-[10px] ${
                                                                full ? "bg-emerald-50 text-emerald-700"
                                                                     : a.sheets === 0 ? "bg-slate-100 text-slate-400"
                                                                     : "bg-amber-100 text-amber-800"}`}>
                                                            {i + 1}
                                                            <span className="font-bold opacity-70"> {a.sheets}/{a.of}</span>
                                                        </span>
                                                    );
                                                })}
                                            </div>
                                            <p className="text-[10px] font-bold text-slate-400 mt-1">
                                                {row.assessmentsDone} من {(row.assessments ?? []).length} تقييمات مكتملة
                                                {row.assessmentsStarted > row.assessmentsDone
                                                    ? ` · ${row.assessmentsStarted - row.assessmentsDone} قيد الرصد` : ""}
                                                {data.hasPlan ? ` · المستحق حتى اليوم ${row.due}` : ""}
                                            </p>
                                            {row.lateSheets > 0 && (
                                                <p className="text-[10px] font-black text-rose-700 mt-0.5">
                                                    متأخر في {row.lateSheets} {row.lateSheets === 1 ? "كشف" : "كشف"} عن جدول المدرسة
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-3 py-2 text-right">
                                            {done ? (
                                                <span className="text-emerald-700 font-black">مكتمل ✓</span>
                                            ) : (
                                                <div className="flex flex-wrap gap-1">
                                                    {missing.map((m: string) => (
                                                        <span key={m} className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-bold text-[10px]">
                                                            {m}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

// ── Entry View — Spreadsheet-like grade input ─────────────────────────────
// The week the school is in, and whether this subject owes an assessment now.
function WeekBanner({ subjectName, grade, total = 5 }: { subjectName?: string; grade?: number; total?: number }) {
    // @ts-ignore
    const plan = useQuery(api.assessmentPlan.getPlan) as any;
    if (!plan || !plan.weeks?.length || plan.currentWeek == null) return null;

    const weeks: number[] = weeksFor(plan.entries, subjectName, grade);
    const dueNow = subjectName ? weeks.includes(plan.currentWeek) : false;
    const index = subjectName ? assessmentIndexOf(plan.entries, subjectName, grade, plan.currentWeek) : null;
    const due = dueByNow(plan.weeks, plan.entries, subjectName, grade, total);

    return (
        <div className={`rounded-2xl border p-3 flex items-center gap-3 flex-wrap text-xs font-bold ${
            dueNow ? "bg-amber-50 border-amber-200 text-amber-900" : "bg-white border-slate-100 text-slate-600"}`}>
            <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-black">
                الأسبوع {plan.currentWeek} · {plan.currentWeekLabel}
            </span>
            {plan.currentWeekNote && (
                <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-500">{plan.currentWeekNote}</span>
            )}
            {!subjectName ? (
                <span>اختر المادة لمعرفة موعد تقييمها حسب جدول المدرسة.</span>
            ) : weeks.length === 0 ? (
                <span>لا يوجد جدول أسابيع لهذه المادة.</span>
            ) : dueNow ? (
                <span className="font-black">
                    تقييم {index} لمادة {subjectName} هذا الأسبوع.
                </span>
            ) : (
                <span>
                    لا تقييم لمادة {subjectName} هذا الأسبوع · القادم:{" "}
                    {weeks.find(w => w > plan.currentWeek)
                        ? `الأسبوع ${weeks.find(w => w > plan.currentWeek)}`
                        : "انتهت تقييمات الفصل"}
                </span>
            )}
            <span className="text-slate-400">المستحق حتى اليوم: {due} من {total}</span>
        </div>
    );
}

function EntryView({ meta, settings }: { meta: any; settings: any }) {
    const [selectedClass, setSelectedClass] = useState<string>("");
    const [selectedSubject, setSelectedSubject] = useState<string>("");
    const grades = useQuery(api.grades.getGradesByClassSubject,
        selectedClass && selectedSubject ? { className: selectedClass, subjectName: selectedSubject } : "skip" as any
    ) as any[] | undefined;
    const upsert = useMutation(api.grades.upsertGrade);
    // @ts-ignore
    const fillColumn = useMutation(api.grades.fillAssessment);
    // @ts-ignore
    const restoreColumn = useMutation(api.grades.restoreAssessment);
    // What each assessment of this sheet is out of (20 unless the teacher set otherwise)
    const sheetMaxes = useQuery((api as any).grades.getSheetMaxes,
        selectedClass && selectedSubject ? { className: selectedClass, subjectName: selectedSubject } : "skip" as any
    ) as number[] | undefined;
    const setMax = useMutation((api as any).grades.setAssessmentMax);

    const classes = meta.classes ?? [];
    const subjectsFor = (className: string): string[] => {
        const cls = classes.find((c: any) => c.className === className);
        if (!cls) return [];
        return meta.trackSubjects?.find((t: any) => t.trackKey === `${cls.grade}-${cls.track}`)?.subjects ?? [];
    };

    const selectedClassMeta = classes.find((c: any) => c.className === selectedClass);
    const subjectsForClass = subjectsFor(selectedClass);
    // five or six assessment columns, by the subject's periods in this grade and track
    const slots = slotsOf(settings.sixAssessments, selectedClassMeta?.grade, selectedClassMeta?.track, selectedSubject);

    // Moving between classes keeps the chosen subject — teachers grade the same
    // subject across several sections — unless the new track does not offer it.
    const handleClassChange = (className: string) => {
        setSelectedClass(className);
        if (selectedSubject && !subjectsFor(className).includes(selectedSubject)) {
            setSelectedSubject("");
        }
    };

    return (
        <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                    <label htmlFor="grades-class" className="block text-xs font-semibold text-slate-600 mb-1.5">١. اختر الفصل</label>
                    <select id="grades-class" value={selectedClass} onChange={e => handleClassChange(e.target.value)}
                        className="w-full border-2 border-slate-100 rounded-xl px-3 py-2.5 text-sm font-bold bg-slate-50 focus:outline-none focus:border-qatar-maroon">
                        <option value="">— اختر الفصل —</option>
                        {classes.map((c: any) => (
                            <option key={c.className} value={c.className}>
                                {c.className} ({c.track})
                            </option>
                        ))}
                    </select>
                </div>
                <div>
                    <label htmlFor="grades-subject" className="block text-xs font-semibold text-slate-600 mb-1.5">٢. اختر المادة</label>
                    <select id="grades-subject" value={selectedSubject} onChange={e => setSelectedSubject(e.target.value)} disabled={!selectedClass}
                        className="w-full border-2 border-slate-100 rounded-xl px-3 py-2.5 text-sm font-bold bg-slate-50 focus:outline-none focus:border-qatar-maroon disabled:opacity-50">
                        <option value="">— اختر المادة —</option>
                        {subjectsForClass.map((s: string) => <option key={s} value={s}>{s}</option>)}
                    </select>
                </div>
            </div>

            <WeekBanner subjectName={selectedSubject || undefined} grade={selectedClassMeta?.grade} total={slots.length}/>
            {selectedClass && selectedSubject && grades && <ScoreExcelImport
                key={`import-${selectedClass}-${selectedSubject}`} mode="grades" className={selectedClass} subjectName={selectedSubject} title={selectedSubject}
                columns={slots.map((key, i) => ({ key, label: assessmentLabel(settings.assessmentLabels, i), max: sheetMaxes?.[i] ?? settings.maxPerAssessment ?? 20 }))}
                students={grades.filter(g => g.studentId).map(g => ({ id: g.studentId, name: g.studentName, values: g }))}/>} 

            {/* A track with no subjects assigned yet cannot be graded at all */}
            {selectedClass && subjectsForClass.length === 0 && (
                <EmptyState icon={<AlertCircle className="w-6 h-6"/>}
                    title={`لا توجد مواد مُسندة لمسار «${selectedClassMeta?.track ?? ""}» بالصف ${selectedClassMeta?.grade ?? ""}`}
                    description="حدِّد المواد لهذا المسار من الإعدادات › المواد والخطة الدراسية، ثم عد إلى هذه الصفحة."/>
            )}

            {(!selectedClass || (!selectedSubject && subjectsForClass.length > 0)) && <EmptyState icon={<BookOpen className="w-6 h-6"/>}
                title={selectedClass ? "اختر المادة لعرض الدرجات" : "ابدأ باختيار الفصل والمادة"}
                description="سيظهر كشف الطلاب هنا. أدخل الدرجة في خانتها، وسيتم حفظها عند الانتقال إلى الخانة التالية."/>}
            {/* Keep a copy right after recording — Excel or a signed PDF sheet */}
            {selectedClass && selectedSubject && (
                <GradesExportButtons className={selectedClass} subjectName={selectedSubject}/>
            )}
            {selectedClass && selectedSubject && (grades === undefined ? <GradesLoading/> :
                <GradesGrid
                    key={`${selectedClass}|${selectedSubject}`}
                    slots={slots}
                    grades={grades ?? []}
                    settings={settings}
                    classMeta={selectedClassMeta}
                    subjectName={selectedSubject}
                    maxes={sheetMaxes}
                    onSetMax={async (which: string, max: number) => {
                        await setMax({ className: selectedClass, subjectName: selectedSubject, which, max });
                    }}
                    onUpdate={async (data: any) => {
                        await upsert({
                            studentName: data.studentName,
                            className: selectedClass,
                            grade: selectedClassMeta.grade,
                            track: selectedClassMeta.track,
                            subjectName: selectedSubject,
                            ...data.values,
                        });
                    }}
                    onFill={async (which: AssessmentSlot, value: number, studentNames: string[], overwrite: boolean) =>
                        await fillColumn({
                            className: selectedClass,
                            subjectName: selectedSubject,
                            grade: selectedClassMeta.grade,
                            track: selectedClassMeta.track,
                            which, value, studentNames, overwrite,
                        })
                    }
                    onUndoFill={async (which: AssessmentSlot, entries: any[]) =>
                        await restoreColumn({
                            className: selectedClass,
                            subjectName: selectedSubject,
                            grade: selectedClassMeta.grade,
                            track: selectedClassMeta.track,
                            which, entries,
                        })
                    }
                />
            )}
        </div>
    );
}

export function GradesGrid({ grades, settings, classMeta, subjectName, onUpdate, onFill, onUndoFill, maxes, onSetMax, slots = ASSESSMENT_SLOTS.slice(0, 5) }: any) {
    const [search, setSearch] = useState("");
    const [savingMap, setSavingMap] = useState<Record<string, boolean>>({});
    const [savedMap, setSavedMap] = useState<Record<string, boolean>>({});
    // Each assessment has its own total; the school default until the teacher changes it
    const maxOf = (field: string): number => maxes?.[Number(field.slice(1)) - 1] ?? settings.maxPerAssessment;
    const fields: AssessmentSlot[] = slots;
    const maxesByField = Object.fromEntries(fields.map(f => [f, maxOf(f)]));
    const [maxDraft, setMaxDraft] = useState<Record<string, string>>({});
    const [maxError, setMaxError] = useState("");
    const saveMax = async (field: string) => {
        const typed = maxDraft[field];
        if (typed === undefined) return;
        const n = Number(normalizeDigits(typed.trim()));
        setMaxDraft(p => { const next = { ...p }; delete next[field]; return next; });
        if (!typed.trim() || n === maxOf(field)) return;
        if (!Number.isFinite(n) || n < 1 || n > 200) { setMaxError("الدرجة الكلية رقم بين 1 و200"); return; }
        setMaxError("");
        try { await onSetMax?.(field, n); }
        catch (e: any) { setMaxError((typeof e?.data === "string" ? e.data : "") || "تعذّر تغيير الدرجة الكلية"); }
    };
    const finalOutOf = settings.finalScoreOutOf;
    const labels = fields.map((_, i) => assessmentLabel(settings.assessmentLabels, i));

    // What the teacher has typed and the server has not confirmed yet. Saved
    // marks are read straight from `grades`; this buffer is never rebuilt from
    // the server, so a cell typed while an earlier one is still saving is not
    // wiped when that save comes back.
    const [localValues, setLocalValues] = useState<Record<string, Record<string, string>>>({});
    const [errorMap, setErrorMap] = useState<Record<string, string>>({});
    const shown = (g: any, field: string): string => localValues[g.studentName]?.[field] ?? formatGrade(g[field]);
    const withoutEdit = (p: Record<string, Record<string, string>>, studentName: string, field: string) => {
        if (p[studentName]?.[field] === undefined) return p;
        const row = { ...p[studentName] };
        delete row[field];
        const next = { ...p };
        if (Object.keys(row).length) next[studentName] = row; else delete next[studentName];
        return next;
    };
    const unsaved = Object.entries(localValues).flatMap(([name, row]) => Object.keys(row).map(field => ({ name, field })));

    // Leaving with marks that never reached the server would lose them silently
    useEffect(() => {
        if (!unsaved.length) return;
        const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [unsaved.length]);

    const filtered = useMemo(() => {
        if (!search.trim()) return grades;
        return grades.filter((g: any) => g.studentName.includes(search.trim()));
    }, [grades, search]);

    // ── Fill a whole column with the full mark ────────────────────────────
    const [filling, setFilling] = useState<string | null>(null);
    const [fillMsg, setFillMsg] = useState("");
    // Snapshot of each column as it was before it was filled, so a fill can be
    // undone. Keyed by column: pressing ملء twice must not overwrite the
    // original snapshot with the already-filled state.
    type FillSnapshot = { which: string; label: string; entries: { studentName: string; value: any }[] };
    const [pendingFills, setPendingFills] = useState<FillSnapshot[]>([]);
    const [undoing, setUndoing] = useState<string | null>(null);

    const handleFill = async (which: string, label: string) => {
        const names = filtered.map((g: any) => g.studentName);
        if (names.length === 0) return;

        const emptyCount = filtered.filter((g: any) => {
            return shown(g, which).trim() === "";
        }).length;

        // Nothing left to fill — offer to reset the column instead of doing nothing
        let overwrite = false;
        if (emptyCount === 0) {
            if (!window.confirm(
                `كل خانات «${label}» مرصودة بالفعل (${names.length}). هل تريد استبدالها جميعاً بالدرجة الكاملة (${maxOf(which)})؟`
            )) return;
            overwrite = true;
        }

        // Capture the saved values before touching anything
        const before = filtered.map((g: any) => ({
            studentName: g.studentName,
            value: g[which] ?? null,
        }));

        setFilling(which);
        try {
            const res = await onFill(which, maxOf(which), names, overwrite);
            const skipped = res?.skipped ?? 0;
            setFillMsg(
                `تم ملء ${res?.filled ?? 0} خانة في «${label}» بالدرجة ${maxOf(which)}` +
                (skipped > 0 ? ` — وتُركت ${skipped} خانة مرصودة كما هي` : "")
            );
            // Keep the first snapshot for this column — it is the real "before"
            setPendingFills(prev => prev.some(f => f.which === which)
                ? prev
                : [...prev, { which, label, entries: before }]);
        } catch (e: any) {
            setFillMsg(e.message ?? "تعذّر ملء العمود");
            setTimeout(() => setFillMsg(""), 4000);
        } finally {
            setFilling(null);
        }
    };

    const handleUndoFill = async (snapshot: FillSnapshot) => {
        setUndoing(snapshot.which);
        try {
            await onUndoFill(snapshot.which, snapshot.entries);
            setFillMsg(`تم التراجع عن ملء «${snapshot.label}» وإرجاع الدرجات كما كانت.`);
            setPendingFills(prev => prev.filter(f => f.which !== snapshot.which));
        } catch (e: any) {
            setFillMsg(e.message ?? "تعذّر التراجع");
        } finally {
            setUndoing(null);
        }
    };

    const saveCell = async (studentName: string, which: string, val: string) => {
        const key = `${studentName}|${which}`;
        // Validate locally first
        const parsed = parseInput(val, maxOf(which));
        if (parsed && typeof parsed === "object" && "error" in parsed) {
            // stays marked until the teacher corrects the cell
            setErrorMap(p => ({ ...p, [key]: parsed.error }));
            return;
        }
        setErrorMap(p => { const n = { ...p }; delete n[key]; return n; });
        // A manual edit in a filled column makes its snapshot stale — undoing
        // then would wipe what was just typed, so drop that column's undo offer.
        setPendingFills(prev => prev.filter(f => f.which !== which));
        setSavingMap(p => ({ ...p, [key]: true }));
        try {
            await onUpdate({
                studentName,
                values: { [which]: parsed },
            });
            // the server has it now — unless the teacher typed again meanwhile
            setLocalValues(p => (p[studentName]?.[which] === val ? withoutEdit(p, studentName, which) : p));
            setSavedMap(p => ({ ...p, [key]: true }));
            setTimeout(() => setSavedMap(p => ({ ...p, [key]: false })), 1500);
        } catch (e: any) {
            // the typed mark stays in its cell, marked, until it is saved
            setErrorMap(p => ({ ...p, [key]: (typeof e?.data === "string" ? e.data : "") || "لم تُحفظ — تحقّق من الاتصال وأعد المحاولة" }));
        } finally {
            setSavingMap(p => ({ ...p, [key]: false }));
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, studentIdx: number, fieldIdx: number) => {
        if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            const next = e.shiftKey ? fieldIdx - 1 : fieldIdx + 1;
            if (next >= 0 && next < fields.length) {
                const target = document.querySelector<HTMLInputElement>(`input[data-grade-cell="${studentIdx}-${next}"]`);
                target?.focus();
                target?.select();
            } else if (next === fields.length && studentIdx < filtered.length - 1) {
                const target = document.querySelector<HTMLInputElement>(`input[data-grade-cell="${studentIdx + 1}-0"]`);
                target?.focus();
                target?.select();
            }
        } else if (e.key === "ArrowDown" && studentIdx < filtered.length - 1) {
            e.preventDefault();
            const target = document.querySelector<HTMLInputElement>(`input[data-grade-cell="${studentIdx + 1}-${fieldIdx}"]`);
            target?.focus();
            target?.select();
        } else if (e.key === "ArrowUp" && studentIdx > 0) {
            e.preventDefault();
            const target = document.querySelector<HTMLInputElement>(`input[data-grade-cell="${studentIdx - 1}-${fieldIdx}"]`);
            target?.focus();
            target?.select();
        }
    };

    return (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            {/* Header bar */}
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap"
                style={{ background: `linear-gradient(135deg,${TRACK_COLORS[classMeta.track] || "#5C1523"},${TRACK_COLORS[classMeta.track] || "#5C1523"}dd)` }}>
                <div className="text-white">
                    <p className="font-semibold text-base">{subjectName}</p>
                    <p className="text-xs font-bold text-white/80">{classMeta.className} · {classMeta.track}</p>
                </div>
                <div className="text-[10px] text-white/80 font-bold flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-lg">
                    <AlertCircle className="w-3 h-3"/>
                    الدرجة الكلية لكل تقييم تُعدَّل من خانة «من» أعلى عموده · "غ" غياب (صفر) · "م" معذور (لا يُحتسب) · النهائية من المرصود · Enter للانتقال
                </div>
            </div>

            {/* Search */}
            <div className="grade-search p-3 border-b border-slate-100">
                <div className="relative sm:max-w-sm">
                    <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"/>
                    <input value={search} onChange={e => setSearch(e.target.value)} aria-label="بحث باسم الطالب" placeholder="بحث باسم الطالب..."
                        className="w-full border-2 border-slate-100 rounded-xl pr-9 pl-3 py-2 text-sm focus:outline-none focus:border-qatar-maroon bg-slate-50"/>
                </div>
                {Object.keys(errorMap).length > 0 && (
                    <div role="alert" className="mt-2 flex items-center gap-2 flex-wrap text-xs font-bold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                        <AlertCircle className="w-4 h-4"/>
                        <span>{Object.keys(errorMap).length} خانة لم تُحفظ — الخانات المحدَّدة بالأحمر. صحّح الدرجة أو أعد المحاولة قبل مغادرة الصفحة.</span>
                        <span className="basis-full font-semibold">{[...new Set(Object.values(errorMap))].join(" · ")}</span>
                        <button type="button" onClick={() => { for (const u of unsaved) void saveCell(u.name, u.field, localValues[u.name][u.field]); }}
                            className="px-3 py-1 rounded-lg bg-rose-700 text-white">إعادة المحاولة</button>
                    </div>
                )}
                {(fillMsg || pendingFills.length > 0) && (
                    <div role="status" className="mt-2 flex items-center gap-2 flex-wrap text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2 animate-in fade-in">
                        {fillMsg && <span className="ml-1">{fillMsg}</span>}
                        {pendingFills.map(snapshot => (
                            <button key={snapshot.which} type="button" onClick={() => handleUndoFill(snapshot)}
                                disabled={undoing !== null}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 transition-colors">
                                {undoing === snapshot.which
                                    ? <span className="w-3 h-3 border-2 border-emerald-200 border-t-emerald-700 rounded-full animate-spin"/>
                                    : <RotateCcw className="w-3 h-3"/>}
                                تراجع عن ملء «{snapshot.label}»
                            </button>
                        ))}
                        <button type="button" onClick={() => { setFillMsg(""); setPendingFills([]); }}
                            aria-label="إخفاء الرسالة"
                            className="mr-auto text-emerald-600 hover:text-emerald-900">
                            <X className="w-3.5 h-3.5"/>
                        </button>
                    </div>
                )}
                {maxError && (
                    <p role="alert" className="mt-2 text-xs font-bold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{maxError}</p>
                )}
                {search.trim() && (
                    <p className="mt-2 text-[11px] font-bold text-amber-700">
                        البحث مُفعَّل — زر «ملء» سيطبّق على الـ {filtered.length} طالب الظاهرين فقط.
                    </p>
                )}
            </div>

            {/* Grid */}
            <div className="grade-table-scroll overflow-auto max-h-[70vh]" tabIndex={0} role="region" aria-label="كشف إدخال الدرجات">
                <table className="grade-entry-table w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50 z-10">
                        <tr>
                            <th className="px-2 py-2 text-center font-semibold text-slate-500 border-l border-slate-200 w-12">#</th>
                            <th className="sticky right-0 bg-slate-50 px-3 py-2 text-right font-semibold text-slate-700 border-l border-slate-200 min-w-[200px]">الاسم</th>
                            {labels.map((label: string, i: number) => {
                                const field = `a${i + 1}`;
                                return (
                                    <th key={i} className="px-1 py-2 text-center font-semibold text-slate-600 border-l border-slate-100 min-w-[68px]">
                                        <div className="flex flex-col items-center gap-1">
                                            <span>{label}</span>
                                            <label className="flex items-center gap-1 text-[10px] font-bold text-slate-500" title="الدرجة الكلية لهذا التقييم">
                                                من
                                                <input inputMode="numeric" aria-label={`الدرجة الكلية لـ${label}`}
                                                    value={maxDraft[field] ?? String(maxOf(field))}
                                                    onChange={e => setMaxDraft(p => ({ ...p, [field]: e.target.value }))}
                                                    onBlur={() => void saveMax(field)}
                                                    onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                                                    className={`w-10 px-1 py-0.5 text-center rounded-md border bg-white focus:outline-none focus:border-qatar-maroon ${
                                                        maxOf(field) !== settings.maxPerAssessment ? "border-qatar-maroon text-qatar-maroon" : "border-slate-200 text-slate-600"}`}/>
                                            </label>
                                            <button type="button" onClick={() => handleFill(field, label)}
                                                disabled={filling !== null || filtered.length === 0}
                                                title={`ملء العمود بالدرجة الكاملة (${maxOf(field)})`}
                                                className="flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold text-slate-500 bg-white border border-slate-200 hover:text-qatar-maroon hover:border-qatar-maroon/40 disabled:opacity-40 disabled:pointer-events-none transition-colors">
                                                {filling === field
                                                    ? <span className="w-3 h-3 border-2 border-slate-300 border-t-qatar-maroon rounded-full animate-spin"/>
                                                    : <ArrowDownToLine className="w-3 h-3"/>}
                                                ملء
                                            </button>
                                        </div>
                                    </th>
                                );
                            })}
                            <th className="px-2 py-2 text-center font-semibold text-qatar-maroon border-l border-slate-200">المجموع</th>
                            <th className="px-2 py-2 text-center font-semibold text-qatar-maroon">من {finalOutOf}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.length === 0 && (
                            <tr><td colSpan={labels.length + 4} className="text-center py-8 text-slate-500 text-sm">{search.trim() ? "لا يوجد طالب مطابق للبحث. جرّب اسماً آخر." : "لا توجد بيانات لهذا الفصل في هذه المادة. ابدأ بالاستيراد من الإعدادات."}</td></tr>
                        )}
                        {filtered.map((g: any, idx: number) => {
                            const summary = calcSummary({
                                ...Object.fromEntries(fields.map(f => [f, cleanParse(shown(g, f), maxOf(f))])),
                                maxes: maxesByField,
                            }, settings.maxPerAssessment, finalOutOf);
                            const isPass = summary.finalScore >= settings.passThreshold;
                            const isExcellent = summary.finalScore >= settings.excellenceThreshold;
                            // placeholder rows have no _id yet; the name is unique per class+subject
                            return (
                                <tr key={g._id ?? g.studentName} className="border-t border-slate-100 hover:bg-slate-50">
                                    <td className="px-2 py-1 text-center font-bold text-slate-400 border-l border-slate-100">{idx + 1}</td>
                                    <td className="sticky right-0 bg-white px-3 py-1 text-right font-bold text-slate-700 border-l border-slate-200 max-w-[220px] whitespace-normal">
                                        {g.studentName}
                                    </td>
                                    {fields.map((field, fieldIdx) => {
                                        const cellKey = `${g.studentName}|${field}`;
                                        const isSaving = savingMap[cellKey];
                                        const isSaved = savedMap[cellKey];
                                        const errorMsg = errorMap[cellKey];
                                        const value = shown(g, field);
                                        return (
                                            <td key={field} className="border-l border-slate-50 p-0.5">
                                                <div className="relative" title={errorMsg || ""}>
                                                    <input
                                                        data-grade-cell={`${idx}-${fieldIdx}`}
                                                        aria-label={`${g.studentName}، ${labels[fieldIdx]}`}
                                                        aria-invalid={!!errorMsg}
                                                        value={value}
                                                        onChange={e => setLocalValues(p => ({ ...p, [g.studentName]: { ...p[g.studentName], [field]: e.target.value } }))}
                                                        onBlur={e => {
                                                            const original = formatGrade(g[field]);
                                                            if (e.target.value !== original) {
                                                                saveCell(g.studentName, field, e.target.value);
                                                            } else {
                                                                // typed back to the saved mark: nothing to save
                                                                setLocalValues(p => withoutEdit(p, g.studentName, field));
                                                                setErrorMap(p => { const n = { ...p }; delete n[cellKey]; return n; });
                                                            }
                                                        }}
                                                        onKeyDown={e => handleKeyDown(e, idx, fieldIdx)}
                                                        className={`w-full px-1 py-1.5 text-center text-xs font-semibold bg-transparent focus:outline-none rounded transition-all ${
                                                            errorMsg ? "bg-rose-50 ring-2 ring-rose-400 text-rose-600" :
                                                            value === "غ" ? "text-rose-500" : value === "م" ? "text-amber-500" : "text-slate-700"
                                                        } ${!errorMsg ? "focus:bg-white focus:ring-2 focus:ring-qatar-maroon/30" : ""}`}
                                                    />
                                                    {errorMsg && <span className="absolute top-0 left-0 w-1.5 h-1.5 rounded-full bg-rose-500"/>}
                                                    {isSaving && !errorMsg && <span className="absolute top-0 left-0 w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"/>}
                                                    {isSaved && !isSaving && !errorMsg && <span className="absolute top-0 left-0 w-1.5 h-1.5 rounded-full bg-emerald-500"/>}
                                                </div>
                                            </td>
                                        );
                                    })}
                                    <td className="px-2 py-1 text-center font-semibold text-slate-700 border-l border-slate-200 text-[11px]">
                                        {summary.cnt > 0 ? summary.total : "—"}
                                    </td>
                                    <td className="px-2 py-1 text-center font-semibold border-l border-slate-100 text-[11px]"
                                        style={{ color: summary.cnt === 0 ? "#94a3b8" : isExcellent ? "#10b981" : isPass ? "#3b82f6" : "#ef4444" }}>
                                        {summary.cnt > 0 ? summary.finalScore.toFixed(2) : "—"}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Student Card View ─────────────────────────────────────────────────────
function StudentView({ allGrades, settings }: any) {
    const [search, setSearch] = useState("");
    const [selected, setSelected] = useState<string>("");
    const platformRole = usePlatformSession()?.role;
    const guardianPhone = useQuery(api.grades.getGuardianPhone, selected && (platformRole === "admin" || platformRole === "deputy") ? { studentName: selected } : "skip" as any);

    const students = useMemo(() => {
        const set = new Set<string>();
        for (const g of allGrades ?? []) set.add(g.studentName);
        return Array.from(set).sort((a, b) => a.localeCompare(b, "ar"));
    }, [allGrades]);

    const filtered = students.filter(s => !search.trim() || s.includes(search.trim()));

    if (!selected) {
        return (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-100">
                    <div className="relative">
                        <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"/>
                        <input value={search} onChange={e => setSearch(e.target.value)} aria-label="بحث باسم الطالب" placeholder="بحث باسم الطالب..."
                            className="w-full border-2 border-slate-100 rounded-xl pr-9 pl-3 py-2.5 text-sm focus:outline-none focus:border-qatar-maroon bg-slate-50"/>
                    </div>
                </div>
                <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                    {filtered.map(s => {
                        const studentGrades = allGrades.filter((g: any) => g.studentName === s);
                        const subjects = studentGrades.length;
                        const avg = subjects > 0 ? studentGrades.reduce((a: number, g: any) => a + calcSummary(g, settings.maxPerAssessment, settings.finalScoreOutOf).finalScore, 0) / subjects : 0;
                        const cls = studentGrades[0]?.className;
                        return (
                            <button key={s} onClick={() => setSelected(s)}
                                className="w-full text-right px-4 py-3 hover:bg-slate-50 flex items-center justify-between gap-2">
                                <span className="text-base font-semibold flex-shrink-0" style={{ color: avg >= settings.excellenceThreshold ? "#10b981" : avg >= settings.passThreshold ? "#3b82f6" : "#ef4444" }}>
                                    {avg.toFixed(2)}
                                </span>
                                <div className="text-right flex-1 min-w-0">
                                    <p className="font-semibold text-slate-700 text-sm truncate">{s}</p>
                                    <p className="text-[10px] text-slate-400 font-bold">{cls} · {subjects} مادة</p>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    }

    const studentGrades = allGrades.filter((g: any) => g.studentName === selected);
    // six columns as soon as one subject has six; the others' sixth is shaded
    const countOf = (g: any) => slotsOf(settings.sixAssessments, g.grade, g.track, g.subjectName).length;
    const columns = ASSESSMENT_SLOTS.slice(0, Math.max(5, ...studentGrades.map(countOf)));
    const cls = studentGrades[0]?.className;
    const overallAvg = studentGrades.length > 0
        ? studentGrades.reduce((a: number, g: any) => a + calcSummary(g, settings.maxPerAssessment, settings.finalScoreOutOf).finalScore, 0) / studentGrades.length
        : 0;

    const buildWhatsApp = () => {
        if (!guardianPhone) {
            alert("لا يوجد رقم ولي أمر مسجّل لهذا الطالب");
            return;
        }
        const lines = [
            `السلام عليكم، ولي أمر الطالب: *${selected}*`,
            `الفصل: ${cls}`,
            `المعدل العام: *${overallAvg.toFixed(2)} / ${settings.finalScoreOutOf}*`,
            `\nالدرجات حسب المواد:`,
            ...studentGrades.map((g: any) => {
                const s = calcSummary(g, settings.maxPerAssessment, settings.finalScoreOutOf);
                return `▪️ ${g.subjectName}: ${s.finalScore.toFixed(2)} / ${settings.finalScoreOutOf}`;
            }),
            `\nمدرسة ابن تيمية الثانوية للبنين`,
        ].join("\n");
        const phone = guardianPhone.replace(/[^\d]/g, "");
        const url = `https://wa.me/${phone.startsWith("974") ? phone : "974" + phone}?text=${encodeURIComponent(lines)}`;
        window.open(url, "_blank");
    };

    return (
        <div className="space-y-4">
            <div className="bg-qatar-maroon rounded-2xl px-5 py-3.5 flex items-center justify-between gap-2 flex-wrap">
                <button onClick={() => setSelected("")} className="text-white/80 hover:text-white text-sm font-semibold flex items-center gap-1">
                    <ChevronRight className="w-4 h-4"/>قائمة الطلاب
                </button>
                <div className="text-right flex-1">
                    <p className="font-semibold text-white text-base">{selected}</p>
                    <p className="text-white/70 text-xs font-bold">{cls} · {studentGrades.length} مادة</p>
                </div>
                <div className="flex gap-2">
                    {guardianPhone && (
                        <button onClick={buildWhatsApp}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600">
                            <MessageSquare className="w-3.5 h-3.5"/>WhatsApp
                        </button>
                    )}
                    <button onClick={() => window.open(`/grades/print/student/${encodeURIComponent(selected)}`, "_blank")}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/15 text-white text-xs font-semibold hover:bg-white/25">
                        <Printer className="w-3.5 h-3.5"/>طباعة
                    </button>
                </div>
            </div>

            {/* Overall card */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 text-center">
                <p className="text-xs font-semibold text-slate-500 mb-1">المعدل العام</p>
                <p className="text-3xl font-semibold" style={{ color: overallAvg >= settings.excellenceThreshold ? "#10b981" : overallAvg >= settings.passThreshold ? "#3b82f6" : "#ef4444" }}>
                    {overallAvg.toFixed(2)}
                </p>
                <p className="text-xs font-bold text-slate-400 mt-1">من {settings.finalScoreOutOf}</p>
            </div>

            {/* Subjects table */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100 bg-slate-50">
                    <span className="font-semibold text-slate-700 text-sm">الدرجات حسب المواد</span>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-50">
                            <tr>
                                <th className="px-3 py-2 text-right font-semibold text-slate-500">المادة</th>
                                {columns.map((k, i) => (
                                    <th key={k} className="px-2 py-2 text-center font-semibold text-slate-500">{assessmentLabel(settings.assessmentLabels, i)}</th>
                                ))}
                                <th className="px-2 py-2 text-center font-semibold text-qatar-maroon">المجموع</th>
                                <th className="px-2 py-2 text-center font-semibold text-qatar-maroon">من {settings.finalScoreOutOf}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {studentGrades.sort((a: any, b: any) => a.subjectName.localeCompare(b.subjectName, "ar")).map((g: any) => {
                                const s = calcSummary(g, settings.maxPerAssessment, settings.finalScoreOutOf);
                                const isPass = s.finalScore >= settings.passThreshold;
                                const isExcellent = s.finalScore >= settings.excellenceThreshold;
                                return (
                                    <tr key={g._id} className="border-t border-slate-100">
                                        <td className="px-3 py-2 text-right font-semibold text-slate-700">{g.subjectName}</td>
                                        {columns.map((field, i) => i < countOf(g) ? (
                                            <td key={field} className="px-2 py-2 text-center font-bold text-slate-600">
                                                {formatGrade(g[field]) || "—"}
                                            </td>
                                        ) : <td key={field} title="لا ينطبق: المادة لها 5 تقييمات" className="bg-slate-200"/>)}
                                        <td className="px-2 py-2 text-center font-semibold text-slate-700">{s.cnt > 0 ? s.total : "—"}</td>
                                        <td className="px-2 py-2 text-center font-semibold"
                                            style={{ color: s.cnt === 0 ? "#94a3b8" : isExcellent ? "#10b981" : isPass ? "#3b82f6" : "#ef4444" }}>
                                            {s.cnt > 0 ? s.finalScore.toFixed(2) : "—"}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

// ── Class View ────────────────────────────────────────────────────────────
function ClassView({ allGrades, settings, meta }: any) {
    const [selectedClass, setSelectedClass] = useState<string>("");
    const classes = meta.classes ?? [];

    if (!selectedClass) {
        return (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
                <p className="text-xs font-semibold text-slate-500 mb-3">اختر فصلاً</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {classes.map((c: any) => (
                        <button key={c.className} onClick={() => setSelectedClass(c.className)}
                            className="p-3 rounded-xl border-2 transition-all hover:border-qatar-maroon hover:bg-rose-50 text-center"
                            style={{ borderColor: TRACK_COLORS[c.track] + "40" }}>
                            <p className="font-semibold text-slate-700 text-sm">{c.className}</p>
                            <p className="text-[10px] font-bold mt-0.5" style={{ color: TRACK_COLORS[c.track] }}>{c.track}</p>
                        </button>
                    ))}
                </div>
            </div>
        );
    }

    const classGrades = allGrades.filter((g: any) => g.className === selectedClass);
    const students = Array.from(new Set(classGrades.map((g: any) => g.studentName))).sort((a, b) => (a as string).localeCompare(b as string, "ar"));
    const subjects = Array.from(new Set(classGrades.map((g: any) => g.subjectName))).sort();

    return (
        <div className="space-y-4">
            <div className="bg-qatar-maroon rounded-2xl px-5 py-3.5 flex items-center justify-between">
                <button onClick={() => setSelectedClass("")} className="text-white/80 hover:text-white text-sm font-semibold flex items-center gap-1">
                    <ChevronRight className="w-4 h-4"/>الفصول
                </button>
                <p className="font-semibold text-white text-base">فصل {selectedClass}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-auto max-h-[70vh]">
                    <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-slate-50 z-10">
                            <tr>
                                <th className="sticky right-0 bg-slate-50 px-3 py-2 text-right font-semibold text-slate-700 border-l border-slate-200 min-w-[180px]">الطالب</th>
                                {subjects.map(s => (
                                    <th key={s as string} className="px-2 py-2 text-center font-semibold text-slate-600 border-l border-slate-100 min-w-[80px]">
                                        <span className="block min-w-24 max-w-40 whitespace-normal" title={s as string}>{s as string}</span>
                                    </th>
                                ))}
                                <th className="px-2 py-2 text-center font-semibold text-qatar-maroon">المعدل</th>
                            </tr>
                        </thead>
                        <tbody>
                            {students.map((stud) => {
                                const sName = stud as string;
                                let sumF = 0, cntF = 0;
                                const cells = subjects.map(sub => {
                                    const g = classGrades.find((x: any) => x.studentName === sName && x.subjectName === sub);
                                    if (!g) return { f: null };
                                    const s = calcSummary(g, settings.maxPerAssessment, settings.finalScoreOutOf);
                                    if (s.cnt > 0) { sumF += s.finalScore; cntF++; }
                                    return { f: s.cnt > 0 ? s.finalScore : null };
                                });
                                const avg = cntF > 0 ? sumF / cntF : 0;
                                return (
                                    <tr key={sName} className="border-t border-slate-100 hover:bg-slate-50">
                                        <td className="sticky right-0 bg-white px-3 py-1.5 text-right font-bold text-slate-700 border-l border-slate-200 max-w-[220px] whitespace-normal">{sName}</td>
                                        {cells.map((cell, i) => (
                                            <td key={i} className="px-2 py-1.5 text-center font-semibold border-l border-slate-50"
                                                style={{ color: cell.f === null ? "#cbd5e1" : cell.f >= settings.excellenceThreshold ? "#10b981" : cell.f >= settings.passThreshold ? "#3b82f6" : "#ef4444" }}>
                                                {cell.f === null ? "—" : cell.f.toFixed(2)}
                                            </td>
                                        ))}
                                        <td className="px-2 py-1.5 text-center font-semibold border-l border-slate-100"
                                            style={{ color: cntF === 0 ? "#94a3b8" : avg >= settings.excellenceThreshold ? "#10b981" : avg >= settings.passThreshold ? "#3b82f6" : "#ef4444" }}>
                                            {cntF > 0 ? avg.toFixed(2) : "—"}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

// ── Analytics View ────────────────────────────────────────────────────────
function GradesAnalyticsView({ allGrades, settings }: any) {
    // Per-subject averages
    const bySubject: Record<string, { sum: number; cnt: number }> = {};
    const byClass: Record<string, { sum: number; cnt: number }> = {};
    let totalSum = 0, totalCnt = 0;
    let absentCount = 0, excusedCount = 0, gradedCount = 0;
    let excellent = 0, pass = 0, fail = 0;

    for (const g of allGrades) {
        for (const k of ASSESSMENT_SLOTS) {
            const v = g[k];
            if (typeof v === "number") gradedCount++;
            else if (v === "absent") absentCount++;
            else if (v === "excused") excusedCount++;
        }
        const s = calcSummary(g, settings.maxPerAssessment, settings.finalScoreOutOf);
        if (s.cnt > 0) {
            if (!bySubject[g.subjectName]) bySubject[g.subjectName] = { sum: 0, cnt: 0 };
            bySubject[g.subjectName].sum += s.finalScore; bySubject[g.subjectName].cnt++;
            if (!byClass[g.className]) byClass[g.className] = { sum: 0, cnt: 0 };
            byClass[g.className].sum += s.finalScore; byClass[g.className].cnt++;
            totalSum += s.finalScore; totalCnt++;
            if (s.finalScore >= settings.excellenceThreshold) excellent++;
            else if (s.finalScore >= settings.passThreshold) pass++;
            else fail++;
        }
    }

    const subjectStats = Object.entries(bySubject).map(([k, v]) => ({ name: k, avg: v.sum / v.cnt, cnt: v.cnt })).sort((a, b) => b.avg - a.avg);
    const classStats = Object.entries(byClass).map(([k, v]) => ({ name: k, avg: v.sum / v.cnt, cnt: v.cnt })).sort((a, b) => b.avg - a.avg);
    const overallAvg = totalCnt > 0 ? totalSum / totalCnt : 0;

    const HBar = ({ label, value, max, color, total }: any) => (
        <div>
            <div className="flex items-center justify-between mb-1 gap-2">
                <span className="text-[11px] font-bold text-slate-700 truncate flex-1">{label}</span>
                <span className="text-[11px] font-semibold flex-shrink-0" style={{ color }}>
                    {value.toFixed(2)}{total && <span className="text-slate-400 mr-1 font-bold">{total}</span>}
                </span>
            </div>
            <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all duration-700" style={{ width: `${(value / max) * 100}%`, background: color }}/>
            </div>
        </div>
    );

    const pctColor = (avg: number) => avg >= settings.excellenceThreshold ? "#10b981" : avg >= settings.passThreshold ? "#3b82f6" : "#ef4444";

    return (
        <div className="space-y-5">
            {/* KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
                    <p className="text-[10px] font-semibold text-slate-400">المعدل العام</p>
                    <p className="text-2xl font-semibold" style={{ color: pctColor(overallAvg) }}>{overallAvg.toFixed(2)}</p>
                    <p className="text-[10px] font-bold text-slate-400">من {settings.finalScoreOutOf}</p>
                </div>
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
                    <p className="text-[10px] font-semibold text-slate-400">متميزون</p>
                    <p className="text-2xl font-semibold text-emerald-600">{excellent}</p>
                    <p className="text-[10px] font-bold text-slate-400">{totalCnt > 0 ? Math.round(excellent / totalCnt * 100) : 0}%</p>
                </div>
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
                    <p className="text-[10px] font-semibold text-slate-400">ناجحون</p>
                    <p className="text-2xl font-semibold text-blue-600">{pass}</p>
                    <p className="text-[10px] font-bold text-slate-400">{totalCnt > 0 ? Math.round(pass / totalCnt * 100) : 0}%</p>
                </div>
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
                    <p className="text-[10px] font-semibold text-slate-400">دون النجاح</p>
                    <p className="text-2xl font-semibold text-rose-600">{fail}</p>
                    <p className="text-[10px] font-bold text-slate-400">{totalCnt > 0 ? Math.round(fail / totalCnt * 100) : 0}%</p>
                </div>
            </div>

            {/* Subjects ranking */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between" style={{ background: "linear-gradient(135deg,#0f172a,#1e293b)" }}>
                    <span className="bg-white/15 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full">{subjectStats.length}</span>
                    <span className="font-semibold text-white text-sm">ترتيب المواد حسب المعدل</span>
                </div>
                <div className="p-4 space-y-2.5 max-h-96 overflow-y-auto">
                    {subjectStats.map(s => <HBar key={s.name} label={s.name} value={s.avg} max={settings.finalScoreOutOf} color={pctColor(s.avg)} total={` · ${s.cnt} طالب`}/>)}
                </div>
            </div>

            {/* Classes ranking */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between" style={{ background: "linear-gradient(135deg,#0f172a,#1e293b)" }}>
                    <span className="bg-white/15 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full">{classStats.length}</span>
                    <span className="font-semibold text-white text-sm">ترتيب الفصول</span>
                </div>
                <div className="p-4 space-y-2.5 max-h-96 overflow-y-auto">
                    {classStats.map(c => <HBar key={c.name} label={`فصل ${c.name}`} value={c.avg} max={settings.finalScoreOutOf} color={pctColor(c.avg)} total={` · ${c.cnt} مادة`}/>)}
                </div>
            </div>

            {/* Activity stats */}
            <div className="grid grid-cols-3 gap-3">
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-center">
                    <p className="text-2xl font-semibold text-emerald-600">{gradedCount}</p>
                    <p className="text-[10px] font-bold text-emerald-700 mt-1">درجة مرصودة</p>
                </div>
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-center">
                    <p className="text-2xl font-semibold text-rose-600">{absentCount}</p>
                    <p className="text-[10px] font-bold text-rose-700 mt-1">غياب</p>
                </div>
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-center">
                    <p className="text-2xl font-semibold text-amber-600">{excusedCount}</p>
                    <p className="text-[10px] font-bold text-amber-700 mt-1">معذور</p>
                </div>
            </div>
        </div>
    );
}
