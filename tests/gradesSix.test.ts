import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";
import { computeFinalScore, slotsOf } from "../src/lib/gradeMath";

const A = api as any;
const modules = import.meta.glob("../convex/**/*.ts");

// Four or more weekly periods → six short assessments, otherwise five.
describe("six short assessments", () => {
    it("follows the subject's grade and track", () => {
        expect(slotsOf(undefined, 11, "علمي", "الفيزياء")).toHaveLength(6);   // 4 periods
        expect(slotsOf(undefined, 10, "عام", "الفيزياء")).toHaveLength(5);    // 2 periods
        expect(slotsOf(["10-عام|الفيزياء"], 10, "عام", "الفيزياء")).toHaveLength(6);
        expect(slotsOf([], 11, "علمي", "الفيزياء")).toHaveLength(5);
        expect(computeFinalScore({ a1: 20, a2: 20, a3: 20, a4: 20, a5: 20, a6: 8 }, 20, 5).finalScore).toBeCloseTo(4.5);
    });

    it("takes a sixth mark only on a six-assessment sheet, and keeps it from being hidden", async () => {
        const t = convexTest(schema, modules);
        await t.run(async ctx => {
            await ctx.db.insert("schools", { name: "مدرسة اختبار", code: "TEST", createdAt: "2026", teacherPin: "teacher-test", adminPin: "admin-test" } as any);
        });
        const sessionToken = "d".repeat(64);
        await t.mutation(A.supervisionSessions.login, { role: "teacher", pin: "teacher-test", token: sessionToken, name: "x" });
        const mark = (grade: number, track: string) => t.mutation(A.grades.upsertGrade, {
            sessionToken, studentName: "طالب", className: `${grade}-1`, grade, track, subjectName: "الفيزياء", a6: 15,
        });

        await expect(mark(10, "عام")).rejects.toThrow("5 تقييمات");
        await mark(11, "علمي");
        const [row] = await t.query(A.grades.getGradesByClassSubject, { sessionToken, className: "11-1", subjectName: "الفيزياء" });
        expect(row.a6).toBe(15);
    });
});
