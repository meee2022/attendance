import PdfCheck from "./PdfCheck";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { VisitsWorkspace } from "../../src/pages/visits/VisitsPage";
import { setup, visits, session } from "./sessionMock";
import "../../src/index.css";
const mobile = new URLSearchParams(location.search).has("mobile");
// the mock keeps its visits in memory: redraw when one of them changes
function Live() {
    const [, update] = useState(0);
    useEffect(() => { const changed = () => update(n => n + 1); window.addEventListener("preview-data", changed); return () => window.removeEventListener("preview-data", changed); }, []);
    return <VisitsWorkspace setup={setup} visits={[...visits]} session={session} onSignOut={() => {}}/>;
}
import MonthlyReport from "../../src/pages/visits/MonthlyReport";
import GradesCheck from "./GradesCheck";
import GradesPage from "../../src/pages/GradesPage";
import GradesAdmin from "../../src/pages/GradesAdmin";
import { MemoryRouter } from "react-router-dom";
import SurveyCheck from "./SurveyCheck";
import GradeCheck from "./GradeCheck";
import StudentOpinionsPage from "../../src/pages/StudentOpinionsPage";
import { ReportView } from "../../src/pages/GuardianReport";
import { sample } from "./PdfCheck";
import { FormPreview } from "../../src/pages/visits/TeacherAcknowledgement";
import EvaluationPages from "../../src/pages/evaluations/EvaluationFormPrint";
import { FORM_PAGE_CSS } from "../../src/pages/visits/VisitFormPrint";
import { INDICATORS, levelOf, totalOf } from "../../convex/evaluationForm";
import { AccountsPanel } from "../../src/components/Accounts";
// ?accounts: the deputy's panel of personal accounts
if (new URLSearchParams(location.search).has("accounts")) createRoot(document.getElementById("root")!).render(<div dir="rtl" style={{ maxWidth: 1000, margin: "auto", padding: 16 }}><AccountsPanel/></div>);
else
// ?evalprint: the printed appraisal form with made-up data (&blank: no marks yet)
if (new URLSearchParams(location.search).has("evalprint")) {
    const scores = new URLSearchParams(location.search).has("blank") ? {} : Object.fromEntries(INDICATORS.map((i, n) => [i.id, n % 6 ? i.max : i.max - 1]));
    createRoot(document.getElementById("root")!).render(<div dir="rtl" className="vfp"><style>{FORM_PAGE_CSS}</style><EvaluationPages form={{
        _id: "e1", teacherName: "معلم تجريبي باسم رباعي", academicYear: "2026 - 2027", schoolName: "مدرسة ابن تيمية الثانوية للبنين", principalName: "مدير تجريبي",
        profile: { employeeNo: "10001", personalNo: "29900000000", hireDate: "01/09/2015", jobTitle: "مدرس مادة تجريبية", nationality: "تجريبي" },
        penalties: [], courses: [{ name: "دورة تجريبية", place: "مركز التدريب", duration: "3 أيام", date: "10/2026" }],
        scores, total: totalOf(scores), level: levelOf(totalOf(scores)), status: "approved", signedAt: null, signatureUrl: null,
        // &coordinator: the coordinator's version as sent
        version: new URLSearchParams(location.search).has("coordinator") ? { name: "منسق تجريبي", at: Date.UTC(2026, 10, 20) } : undefined }}/></div>);
} else
if (new URLSearchParams(location.search).has("gradesheet")) createRoot(document.getElementById("root")!).render(<GradeCheck/>);
else
if (new URLSearchParams(location.search).has("opinions")) createRoot(document.getElementById("root")!).render(<div style={{ padding: 12 }}><StudentOpinionsPage/></div>);
else
if (new URLSearchParams(location.search).has("guardian")) createRoot(document.getElementById("root")!).render(<ReportView data={{ school: "مدرسة ابن تيمية الثانوية للبنين", title: "استطلاع رأي المدرسين في طلاب الصف الثاني عشر", studentName: "طالب تجريبي", className: "12-1",
    subjects: new URLSearchParams(location.search).has("many") ? ["التربية الإسلامية", "اللغة العربية", "اللغة الإنجليزية", "الرياضيات", "الفيزياء", "الكيمياء", "الأحياء", "العلوم الاجتماعية", "الحوسبة وتكنولوجيا المعلومات", "المهارات الحياتية", "التربية البدنية", "الفنون البصرية"]
        .map((subject, i) => ({ subject, academic: 5 - (i % 5), behavior: 5 - ((i + 2) % 5), distraction: ["no", "sometimes", "yes"][i % 3], advice: "متابعة حل الواجبات والمذاكرة اليومية في المنزل، وتشجيعه على المشاركة داخل الصف والحد من استخدام الجوال" })) : [{ subject: "الأحياء", academic: 5, behavior: 5, distraction: "no", advice: "الاستمرار على مستواه المتميز" }, { subject: "الرياضيات", academic: 2, behavior: 3, distraction: "yes", advice: "متابعة حل الواجبات والمذاكرة اليومية في المنزل" }, { subject: "اللغة العربية", academic: 4, behavior: 4, distraction: "sometimes", advice: "" }] }}/>);
else
if (new URLSearchParams(location.search).has("survey")) createRoot(document.getElementById("root")!).render(<SurveyCheck/>);
else
if (new URLSearchParams(location.search).has("signpreview")) createRoot(document.getElementById("root")!).render(<div dir="rtl" style={{ maxWidth: 720, margin: "auto", padding: 16 }}><FormPreview data={sample}/><p>نهاية المعاينة</p></div>);
else
// ?gradesadmin: the deputy's grade settings
if (new URLSearchParams(location.search).has("gradesadmin")) createRoot(document.getElementById("root")!).render(<div style={{ padding: 12, maxWidth: 1000, margin: "auto" }}><GradesAdmin/></div>);
else
if (new URLSearchParams(location.search).has("gradespage")) createRoot(document.getElementById("root")!).render(<MemoryRouter><div style={{ padding: 12 }}><GradesPage/></div></MemoryRouter>);
else
if (new URLSearchParams(location.search).has("grades")) createRoot(document.getElementById("root")!).render(<GradesCheck/>);
else
if (new URLSearchParams(location.search).has("report")) {
    // local data only (.cache is not committed)
    fetch("/.cache/report-data.json").then(r => r.json()).then(d => createRoot(document.getElementById("root")!).render(
        <div style={{ padding: 12 }}><MonthlyReport setup={d.setup} visits={d.visits}/></div>));
} else createRoot(document.getElementById("root")!).render(new URLSearchParams(location.search).has("pdf") ? <PdfCheck/> : mobile ? <iframe title="معاينة الجوال" src="/tests/preview/index.html?frame=1" style={{ width: 390, height: 1400, border: 0, display: "block", margin: "auto" }}/> : <div style={{ width: mobile ? 390 : "100%", maxWidth: "100%", margin: "auto", padding: 12 }}>
    <p style={{ background: "#fff4d6", padding: 10, marginBottom: 16 }}>معاينة اختبار معزولة — جميع الأسماء والبيانات تجريبية</p>
    <Live/>
</div>);
