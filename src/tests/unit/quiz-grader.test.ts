import { describe, expect, it } from "vitest";
import { gradeObjectiveQuestion } from "@/lib/quiz/grader";

describe("Quiz Objective Grader", () => {
  it("grades MCQ answers ignoring case and punctuation", () => {
    const res = gradeObjectiveQuestion(
      {
        id: "q1",
        question_type: "mcq",
        prompt: "Powerhouse of the cell?",
        correct_answer: "Mitochondria",
        points: 2,
      },
      "  mitochondria. "
    );
    expect(res.isCorrect).toBe(true);
    expect(res.scoreEarned).toBe(2);
    expect(res.gradingMethod).toBe("auto");
  });

  it("grades True/False accurately", () => {
    const wrong = gradeObjectiveQuestion(
      {
        id: "q2",
        question_type: "true_false",
        prompt: "Water boils at 50C at sea level.",
        correct_answer: "False",
        points: 1,
      },
      "True"
    );
    expect(wrong.isCorrect).toBe(false);
    expect(wrong.scoreEarned).toBe(0);
  });

  it("grades Fill in the Blanks with multiple accepted variants", () => {
    const res = gradeObjectiveQuestion(
      {
        id: "q3",
        question_type: "fill_blank",
        prompt: "DNA stands for ____ acid.",
        correct_answer: ["deoxyribonucleic", "Deoxyribonucleic"],
        points: 1,
      },
      "deoxyribonucleic"
    );
    expect(res.isCorrect).toBe(true);
  });

  it("awards proportional partial credit for Matching questions", () => {
    const res = gradeObjectiveQuestion(
      {
        id: "q4",
        question_type: "matching",
        prompt: "Match terms",
        correct_answer: { ATP: "Energy", DNA: "Genetics", RNA: "Messenger", Ribosome: "Protein" },
        points: 4,
      },
      { ATP: "Energy", DNA: "Genetics", RNA: "Wrong", Ribosome: "Wrong" }
    );
    expect(res.isCorrect).toBe(false);
    expect(res.scoreEarned).toBe(2);
    expect(res.scoreMax).toBe(4);
  });
});
