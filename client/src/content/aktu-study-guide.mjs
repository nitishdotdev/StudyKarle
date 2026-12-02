export const guidePath = "/aktu-study-guide";

export const guide = {
  title: "AKTU B.Tech Study Guide | Notes, PYQs and Study Materials",
  description: "Browse AKTU engineering notes, previous-year question papers and study materials for maths, physics, chemistry, electronics, mechanics, PPS, COA and Data Structures.",
  heading: "AKTU B.Tech Study Guide",
  intro: "Find AKTU engineering notes, previous-year question papers (PYQs) and study materials by subject. Use the worked questions and mini-project brief for extra practice.",
  syllabusUrl: "https://aktu.ac.in/syllabus%202023-2024.html",
  syllabusText: "Check your college’s current syllabus and match the subject code on your exam paper. The linked syllabus is for second year. First-year groups and subject codes can vary by branch and batch.",
  access: "You can browse folders and try these examples without an account. If you open a protected file, StudyKarle shows the access requirements before you proceed.",
  semesters: [
    { label: "Semester 1 engineering notes", path: "/explore/f/1yMZ9kcDADmkvh5ERadbfzRU1-SlZjSIU/sem-1-physics-group" },
    { label: "Semester 2 engineering study material", path: "/explore/f/1JQ6t2kwySe4a0qv8evcWhdvrvG5s_97T/sem-2-chemistry-group" },
    { label: "Browse Semester 3 resources", path: "/explore/f/1FIE4q0FyuWEYCpy0VKliahvgMyCYDrim/sem-3" },
    { label: "Browse the available Semester 4 resources", path: "/explore/f/1LMH0QWBeb7FdxvCPQzapNJ_zxAeKRMV1/sem-4" },
  ],
  subjectGroups: [
    {
      heading: "Engineering mathematics",
      links: [
        { label: "Engineering Mathematics I notes", path: "/explore/f/18FKz2dsC50Lq0L18oH0Vq_9kgxLZK4tU/maths-1" },
        { label: "Engineering Mathematics II notes and PYQs", path: "/explore/f/1cbg9KOHXg6SWstncShOXhcqrNEeT9v-H/math-2" },
        { label: "Mathematics IV (M4) notes and formulae", path: "/explore/f/13wdKBRXiQQdzI3KcxXY_38zPyGcHl_eX/m4" },
      ],
    },
    {
      heading: "Engineering science and computing",
      links: [
        { label: "Engineering Physics notes and question papers", path: "/explore/f/1x4PkCTRuennYa4OZ-C5DMwvRmQIcjmTP/physics" },
        { label: "Engineering Chemistry notes and question papers", path: "/explore/f/15jQZmEl0nisTkLSN2ZC88NglfkBldO1L/chemistry" },
        { label: "Electronics Engineering notes and question banks", path: "/explore/f/1sztG19erDJ6Q2zmar-ffcLC6Q-Gm7VYe/electronics" },
        { label: "Mechanics and Mechanical Engineering notes", path: "/explore/f/1E5yM68xuur9E2ZfuoQd9YIFy-Djc-VQ1/mechanics" },
        { label: "Programming for Problem Solving (PPS) notes and lab material", path: "/explore/f/1DpzoABTobW-4CHbdckLyeAAJJp5Ly0zt/pps" },
        { label: "Data Structures (DS) notes", path: "/explore/f/1jnmNfXj4YcT0m2FO9iR1ypkWo0mMJOI7/ds" },
        { label: "Computer Organization and Architecture (COA) notes", path: "/explore/f/1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi/coa" },
        { label: "Discrete Structures and Theory of Logic (DSTL) notes", path: "/explore/f/1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9/dstl" },
      ],
    },
    {
      heading: "Previous-year question papers and practice",
      links: [
        { label: "First-year question papers and question banks", path: "/explore/f/1lOMa15ej4QYVY5Zfp-lyUqmFu7R4IWlx/question-papers" },
        { label: "Mathematics IV (M4) previous-year questions", path: "/explore/f/1tvYlRZXPYo107kEgCyGV088N-wO51phg/quesn" },
        { label: "Data Structures (DS) previous-year papers", path: "/explore/f/11nTiupTAjO10IvyO4oJL039VWDjGzK2h/quesn" },
        { label: "Computer Organization and Architecture (COA) PYQs", path: "/explore/f/1VbGYlHd-4qZqSuejA4ypnwonQz1TXtRW/quesn" },
        { label: "Discrete Structures and Theory of Logic (DSTL) PYQs", path: "/explore/f/1TUD6BcJyd7a6fJCTgL_UVNSiUBEP97OU/quesn" },
      ],
    },
  ],
  miniProject: {
    heading: "Engineering mini project: C study-material tracker",
    intro: "Build a small command-line program in C that tracks which notes and past papers you have revised. It gives you a practical exercise in PPS, arrays, structs and file handling.",
    steps: [
      "Define a record with a subject code, a title, a resource type and a completion status. Start with an array of up to 20 records.",
      "Add menu actions to create a record, list incomplete items by subject code and mark a record complete. Reject an empty subject or title and show a message when the list is full.",
      "Save the records to a text file and load them when the program restarts. Start with an empty list when the file is missing.",
      "Demonstrate adding one maths note and one previous-year paper, completing one item, and restarting the program. Submit the C source, sample input/output and a short explanation of your file format.",
    ],
  },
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
