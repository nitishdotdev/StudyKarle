import { subjectCodeFinderPath } from "./academic-collections.mjs";

export const accessGuide = {
  heading: "How StudyKarle Access Works",
  intro: "Browse notes and question-paper listings before deciding which protected files you want to open.",
  steps: [
    {
      title: "Browse by year and semester",
      description: "Open Browse Resources, choose a folder, and find notes, previous-year papers, assignments or lab material for your subject.",
      helper: {
        question: "Not sure which syllabus applies?",
        path: subjectCodeFinderPath,
        label: "Check your AKTU subject code",
      },
    },
    {
      title: "Open the file you need",
      description: "When a file requires semester access, checkout shows the UPI amount before payment. A one-time ₹9 payment covers protected materials until the current semester ends, subject to approval.",
    },
    {
      title: "Submit payment proof",
      description: "Send your payment details for review. If you paid as a guest, StudyKarle sends sign-in details to the email you provided after approval.",
    },
  ],
};
