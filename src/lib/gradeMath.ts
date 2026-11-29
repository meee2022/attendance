// Final-score arithmetic for the short assessments, shared by the entry grid,
// the student report and every export so they can never disagree.
//
// The final score is taken over the assessments actually recorded for the
// student, so it means something from the first assessment of the term:
//   • a mark counts at its value
//   • غ (absent without excuse) counts as zero — it was held and missed
//   • م (excused) is left out of the calculation entirely
//   • an empty cell has not been recorded yet and is left out
// Once every assessment of the sheet (five or six) is recorded this equals
// sum ÷ (count × max) × outOf.
//
// An assessment may be out of more than the school default (a 30- or 40-mark
// assessment): the row then carries `maxes`, the totals that differ, and the
// final score is marks obtained ÷ marks available over the counted assessments.

export const ASSESSMENT_SLOTS = ["a1", "a2", "a3", "a4", "a5", "a6"] as const;
export type AssessmentSlot = typeof ASSESSMENT_SLOTS[number];

// A subject with four or more weekly periods in a grade and track takes six
// short assessments, three or fewer takes five. These are the six-assessment
// ones by the 2026-2027 periods per section; the deputy edits the list in the
// grade settings.
const SCIENCES = ["الأحياء", "الفيزياء", "الكيمياء", "الرياضيات", "اللغة الانجليزية"];
const TECH = ["الفيزياء", "الكيمياء", "الرياضيات", "اللغة الانجليزية", "تكنولوجيا المعلومات", "علوم الحاسب"];
const ARTS = ["التاريخ", "الجغرافيا", "العلوم العامة", "اللغة العربية", "اللغة الانجليزية"];
export const DEFAULT_SIX: string[] = Object.entries({
    "10-عام": ["الرياضيات", "اللغة العربية", "اللغة الانجليزية"],
    "11-علمي": SCIENCES, "12-علمي": SCIENCES,
    "11-تكنولوجي": TECH, "12-تكنولوجي": TECH,
    "11-أدبي": ARTS, "12-أدبي": ARTS,
}).flatMap(([track, subjects]) => subjects.map(subject => `${track}|${subject}`));

export const sixKey = (grade: number, track: string, subjectName: string) => `${grade}-${track}|${subjectName}`;

// The assessment columns one sheet has
export function slotsOf(six: string[] | undefined, grade: number, track: string, subjectName: string): AssessmentSlot[] {
    return ASSESSMENT_SLOTS.slice(0, (six ?? DEFAULT_SIX).includes(sixKey(grade, track, subjectName)) ? 6 : 5);
}

export const assessmentLabel = (labels: string[] | undefined, i: number) => labels?.[i]?.trim() || `تقييم ${i + 1}`;

export type FinalScore = {
    sum: number;          // marks obtained (غ adds nothing)
    counted: number;      // assessments in the calculation: marks + غ
    recorded: number;     // every filled cell, م included
    excused: number;
    maxPossible: number;  // the totals of the counted assessments, added up
    percent: number;      // 0..1
    finalScore: number;   // 0 when nothing is counted
    hasFinal: boolean;    // counted > 0
};

export function computeFinalScore(
    row: Record<string, unknown> | null | undefined,
    maxPerAssessment: number,
    finalOutOf: number,
): FinalScore {
    let sum = 0;
    let counted = 0;
    let recorded = 0;
    let excused = 0;
    let maxPossible = 0;
    const maxes = (row?.maxes ?? null) as Record<string, unknown> | null;
    const maxOf = (slot: string) => (typeof maxes?.[slot] === "number" ? maxes[slot] as number : maxPerAssessment);

    for (const slot of ASSESSMENT_SLOTS) {
        const v = row?.[slot];
        if (typeof v === "number") {
            sum += v;
            counted++;
            recorded++;
            maxPossible += maxOf(slot);
        } else if (v === "absent") {
            counted++;
            recorded++;
            maxPossible += maxOf(slot);
        } else if (v === "excused") {
            excused++;
            recorded++;
        }
    }

    const percent = maxPossible > 0 ? sum / maxPossible : 0;

    return {
        sum,
        counted,
        recorded,
        excused,
        maxPossible,
        percent,
        finalScore: percent * finalOutOf,
        hasFinal: counted > 0,
    };
}
