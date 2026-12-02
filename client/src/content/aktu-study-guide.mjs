export const guidePath = "/aktu-study-guide";

export const guide = {
  title: "AKTU B.Tech Study Guide | Semester 3 Practice and Notes",
  description: "Find StudyKarle’s AKTU B.Tech Semester 3 and 4 resources, subject notes and question papers. Try three worked Semester 3 practice questions and a truth table.",
  heading: "AKTU B.Tech Study Guide",
  intro: "Find notes and question papers for your AKTU B.Tech courses. Start with three worked Semester 3 practice questions, then browse the materials available for your subject.",
  syllabusUrl: "https://aktu.ac.in/syllabus%202023-2024.html",
  syllabusText: "Check your college’s current syllabus and match the subject code on your exam paper. The AKTU syllabus page lists the second-year scheme, and coverage can vary by branch and batch.",
  access: "You can browse folders and try these examples without an account. If you open a protected file, StudyKarle shows the access requirements before you proceed.",
  semesters: [
    { label: "Browse Semester 3 resources", path: "/explore/f/1FIE4q0FyuWEYCpy0VKliahvgMyCYDrim/sem-3" },
    { label: "Browse the available Semester 4 resources", path: "/explore/f/1LMH0QWBeb7FdxvCPQzapNJ_zxAeKRMV1/sem-4" },
  ],
  exercises: [
    {
      subject: "Data Structures (BCS301)",
      prompt: "Binary search starts on [3, 8, 12, 19, 25]. Which elements does it compare when searching for 19?",
      answer: "It compares 12, then 19. With zero-based indices, the first midpoint of 0–4 is index 2. Because 19 > 12, the next interval is 3–4 and its midpoint is index 3.",
      label: "Browse Data Structures notes and questions",
      path: "/explore/f/1jnmNfXj4YcT0m2FO9iR1ypkWo0mMJOI7/ds",
    },
    {
      subject: "Computer Organization and Architecture (BCS302)",
      prompt: "How many cycles do six instructions take in a four-stage pipeline with no stalls and one cycle per stage?",
      answer: "Nine cycles. The first instruction finishes after four cycles. The five remaining instructions finish one per cycle, so the total is 4 + 5 = 9.",
      label: "Browse COA notes and questions",
      path: "/explore/f/1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi/coa",
    },
    {
      subject: "Discrete Structures and Theory of Logic (BCS303)",
      prompt: "When is the implication P → Q false?",
      answer: "Only when P is true and Q is false. In the other three truth-table rows the implication is true. This is why P → Q is equivalent to ¬P ∨ Q.",
      label: "Browse DSTL notes and questions",
      path: "/explore/f/1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9/dstl",
    },
  ],
};

export const logicOperations = [
  { name: "Implication (P → Q)", symbol: "P → Q", evaluate: (p, q) => !p || q },
  { name: "Conjunction (P ∧ Q)", symbol: "P ∧ Q", evaluate: (p, q) => p && q },
  { name: "Disjunction (P ∨ Q)", symbol: "P ∨ Q", evaluate: (p, q) => p || q },
  { name: "Biconditional (P ↔ Q)", symbol: "P ↔ Q", evaluate: (p, q) => p === q },
];

export function truthRows({ evaluate }) {
  const values = [[true, true], [true, false], [false, true], [false, false]];
  return values.map(([p, q]) => [p, q, evaluate(p, q)].map((value) => value ? "T" : "F"));
}
