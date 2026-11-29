import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";

const A = api as any;
const modules = import.meta.glob("../convex/**/*.ts");

// The class list walks the marks index one (class, subject) at a time; it must
// still find every pair that reading the whole table found.
describe("class list built without reading every mark", () => {
    it("keeps classes and subjects that only the marks know, and one class's extras", async () => {
        const t = convexTest(schema, modules);
        await t.run(async ctx => {
            const schoolId = await ctx.db.insert("schools", { name: "مدرسة اختبار", code: "TEST", createdAt: "2026", teacherPin: "teacher-test" });
            const classId = await ctx.db.insert("classes", { schoolId, name: "11-1", grade: 11, track: "علمي", isActive: true });
            await ctx.db.insert("students", { schoolId, classId, fullName: "طالب في الفصل", isActive: true });
            await ctx.db.insert("subjects", { schoolId, name: "الفيزياء", code: "PHY", targetClasses: ["11-علمي"] });
            const row = (className: string, subjectName: string, studentName: string) =>
                ctx.db.insert("studentGrades", { schoolId, className, subjectName, studentName, grade: 11, track: "علمي", a1: 10, updatedAt: 1 });
            // several rows per pair, so the walk has to step over them
            for (const name of ["طالب في الفصل", "طالب منقول"]) for (const subject of ["الأحياء", "الفيزياء", "تكنولوجيا المعلومات"]) await row("11-1", subject, name);
            await row("11-9", "الكيمياء", "طالب شعبة قديمة");
            await row("11-9", "الأحياء", "طالب شعبة قديمة");
        });
        const sessionToken = "c".repeat(64);
        await t.mutation(A.supervisionSessions.login, { role: "teacher", pin: "teacher-test", token: sessionToken, name: "x" });

        const meta = await t.query(A.grades.getClassesAndSubjects, { sessionToken });
        expect(meta.classes.map((c: any) => c.className)).toEqual(["11-1", "11-9"]);
        expect([...meta.subjects].sort()).toEqual(["الأحياء", "الفيزياء", "الكيمياء", "تكنولوجيا المعلومات"].sort());

        const roster = await t.query(A.grades.getClassRoster, { sessionToken, className: "11-1" });
        expect(roster.map((r: any) => r.studentName)).toEqual(["طالب في الفصل", "طالب منقول"]);

        // a saved row with no student id still carries the roster's, for the Excel import
        const sheet = await t.query(A.grades.getGradesByClassSubject, { sessionToken, className: "11-1", subjectName: "الفيزياء" });
        expect(sheet[0].studentId).toBeTruthy();
    });
});
