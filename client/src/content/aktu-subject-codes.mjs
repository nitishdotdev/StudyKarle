export { subjectCodeFinderPath } from "./academic-collections.mjs";

const aktu2023 = "https://fms.aktu.ac.in/Resources/aktu/pdf/syllabus/Syllabus2324/";

export const subjectCodeSchemes = {
  "2022-23": {
    label: "2022–23",
    scope: "Year 1 common",
    audience: "the common B.Tech first-year scheme, excluding Agriculture Engineering and Biotechnology",
    scheme: "https://aktu.ac.in/pdf/syllabus/syllabus2223/Syllabus_BTech_First_Yr_Common_other_than_AG_%26_BT_effective_from_2022_23_R.pdf",
  },
  "2026-27": {
    label: "2026–27",
    scope: "Year 1 CSE stream",
    audience: "the CSE-stream first-year scheme, including CSE (AI & ML), IT and other listed branches",
    scheme: "https://fms.aktu.ac.in/Resources/aktu/pdf/syllabus/Syllabus2627/CSE_Stream_AKTU_UG_B_Tech__Course_Structure_Syllabus_Evaluation_Scheme_Hyperlinked.pdf",
  },
  "2023-24": {
    label: "2023–24",
    scope: "Year 2 CSE and allied",
    audience: "CSE and allied branches, including CSE (AI & ML), in the combined AKTU scheme",
    scheme: aktu2023 + "B.Tech_2nd_Yr_CSE_v3.pdf",
    maths: aktu2023 + "Mathematics-III_Mathematics_IV_Mathematics_V.pdf#page=3",
  },
  "2019-20": {
    label: "2019–20",
    scope: "Year 2 legacy CSE, CS and CSIT",
    audience: "CSE, CS and CSIT in the older AKTU AICTE-model scheme",
    scheme: "https://aktu.ac.in/pdf/syllabus/syllabus1920/B.Tech%202nd%20Year%20CSE%20&%20CSIT%20AICTE%20Model%20Curriculum%202019-20.pdf",
    maths: "https://aktu.ac.in/pdf/syllabus/syllabus1920/Maths%20IV%20PDE&Prob%20Statistics.pdf#page=1",
  },
};

// The common 2022–23 and both Year 2 schemes list their semesters on
// pages 2 and 3. The 2026–27 CSE semester tables span pages 2–3 and 5–6.
const schemePages = { 1: 2, 2: 3, 3: 2, 4: 3 };
const slot = (code, scheme, semester, page = schemePages[semester]) => ({ code, scheme, semester, page });
const sem3 = (b, k) => [slot(b, "2023-24", 3), slot(k, "2019-20", 3)];
const sem4 = (b, k) => [slot(b, "2023-24", 4), slot(k, "2019-20", 4)];
const first = (code, semester) => slot(code, "2022-23", semester);
const commonPair = (sem1, sem2) => [first(sem1, 1), first(sem2, 2)];
const cseFirst = (code, semester, continued = false) =>
  slot(code, "2026-27", semester, (semester === 1 ? 2 : 5) + Number(continued));
const cseFirstPair = (sem1, sem2, continued) => [cseFirst(sem1, 1, continued), cseFirst(sem2, 2, continued)];
const yearTwoPair = (sem3, sem4) => [slot(sem3, "2023-24", 3), slot(sem4, "2023-24", 4)];

export const yearCollectionPaths = {
  1: "/explore/f/1UhQBvgWrPLqVmOQDW9w9KjzQ66wo8Ym7/year-1",
  2: "/explore/f/1v9GjQnJAO9pxnT7vIA53u4iqxpzhp_oc/year-2",
};

const folder = (id, slug) => "/explore/f/" + id + "/" + slug;
const subject = (id, name, aliases, rows, path) => ({ id, name, aliases, rows, path });

const yearOne = [
  subject("engineering-mathematics-i", "Engineering Mathematics I", "maths i math 1 maths 1 mathematics 1 m1",
    [first("BAS103", 1)], folder("18FKz2dsC50Lq0L18oH0Vq_9kgxLZK4tU", "maths-1")),
  subject("engineering-mathematics-ii", "Engineering Mathematics II", "maths ii math 2 maths 2 mathematics 2 m2",
    [first("BAS203", 2)], folder("1cbg9KOHXg6SWstncShOXhcqrNEeT9v-H", "math-2")),
  subject("engineering-physics", "Engineering Physics", "physics",
    commonPair("BAS101", "BAS201"), folder("1x4PkCTRuennYa4OZ-C5DMwvRmQIcjmTP", "physics")),
  subject("engineering-chemistry", "Engineering Chemistry", "chemistry",
    commonPair("BAS102", "BAS202"), folder("15jQZmEl0nisTkLSN2ZC88NglfkBldO1L", "chemistry")),
  subject("fundamentals-of-electrical-engineering", "Fundamentals of Electrical Engineering", "basic electrical fee",
    commonPair("BEE101", "BEE201"), folder("19uPdobmNPyoZMViJiU36IrUZj0I7Y366", "electrical")),
  subject("fundamentals-of-electronics-engineering", "Fundamentals of Electronics Engineering", "basic electronics",
    commonPair("BEC101", "BEC201"), folder("1sztG19erDJ6Q2zmar-ffcLC6Q-Gm7VYe", "electronics")),
  subject("programming-for-problem-solving", "Programming for Problem Solving", "pps",
    commonPair("BCS101", "BCS201"), folder("1DpzoABTobW-4CHbdckLyeAAJJp5Ly0zt", "pps")),
  subject("fundamentals-of-mechanical-engineering", "Fundamentals of Mechanical Engineering", "mechanics fme",
    commonPair("BME101", "BME201"), folder("1E5yM68xuur9E2ZfuoQd9YIFy-Djc-VQ1", "mechanics")),
  subject("environment-and-ecology", "Environment and Ecology", "evs environment studies",
    commonPair("BAS104", "BAS204"), folder("1vDjpp9dOEf4kOzjWOcqUs9t27gnLFT8y", "evs")),
  subject("soft-skills", "Soft Skills", "soft skill",
    commonPair("BAS105", "BAS205"), folder("1LRoooDid1l6tO1a05tYhCkSu-pElJzBK", "soft-skills")),
  // Lab codes are separate courses, not aliases for the linked theory notes.
  subject("physics-lab", "Engineering Physics Lab", "practical", commonPair("BAS151", "BAS251")),
  subject("chemistry-lab", "Engineering Chemistry Lab", "practical", commonPair("BAS152", "BAS252")),
  subject("electrical-lab", "Basic Electrical Engineering Lab", "practical bee", commonPair("BEE151", "BEE251")),
  subject("electronics-lab", "Basic Electronics Engineering Lab", "practical", commonPair("BEC151", "BEC251")),
  subject("pps-lab", "Programming for Problem Solving Lab", "practical pps", commonPair("BCS151", "BCS251")),
  subject("english-lab", "English Language Lab", "practical", commonPair("BAS155", "BAS255")),
  // Keep the 2026–27 titles separate. The older collection is not a syllabus
  // match merely because the discipline or course number looks similar.
  subject("calculus-and-linear-algebra-cse", "Calculus and Linear Algebra", "applied mathematics i maths 1",
    [cseFirst("AAS103D", 1)]),
  subject("numerical-methods-cse", "Numerical Methods", "applied mathematics ii maths 2",
    [cseFirst("AAS203D", 2)]),
  subject("quantum-physics-and-applications-cse", "Quantum Physics and Applications", "applied physics",
    cseFirstPair("AAS101E", "AAS201E")),
  subject("applied-chemistry-for-smart-systems-cse", "Applied Chemistry for Smart Systems", "applied chemistry",
    cseFirstPair("AAS102D", "AAS202D")),
  subject("programming-languages-cse", "Programming Languages", "programming",
    [cseFirst("ACS101", 1)]),
  subject("essentials-of-data-structure-cse", "Essentials of Data Structure", "data structures ds",
    [cseFirst("ACS201", 2)]),
  subject("electrical-engineering-cse", "Fundamentals of Electrical Engineering", "basic electrical fee",
    cseFirstPair("AEE101A", "AEE201A")),
  subject("electronics-engineering-cse", "Fundamentals of Electronics Engineering", "basic electronics",
    cseFirstPair("AEC101A", "AEC201A")),
  subject("indian-knowledge-system-cse", "Introduction to Indian Knowledge System", "iks",
    cseFirstPair("AAS104", "AAS204")),
  subject("communication-and-writing-cse", "Professional Communication & Technical Writing", "communication writing",
    cseFirstPair("AAS105", "AAS205")),
  subject("ai-and-prompt-engineering-cse", "Introduction to AI & Prompt Engineering", "artificial intelligence",
    cseFirstPair("AAI101", "AAI201")),
  subject("mechanical-engineering-cse", "Fundamentals of Mechanical Engineering", "mechanics fme",
    cseFirstPair("AME101A", "AME201A")),
  // The syllabus heading misspells the Semester 2 physics lab code.
  // Use the AAS251 code in the schedule, not a separate ASS251 record.
  subject("physics-lab-cse", "Applied Physics Lab", "quantum physics practical",
    cseFirstPair("AAS151", "AAS251")),
  subject("chemistry-lab-cse", "Applied Chemistry for Smart Systems Lab", "chemistry practical",
    cseFirstPair("AAS152D", "AAS252D")),
  subject("electrical-lab-cse", "Electrical Engineering Lab", "electrical practical",
    cseFirstPair("AEE151A", "AEE251A")),
  subject("electronics-lab-cse", "Electronics Engineering Lab", "electronics practical",
    cseFirstPair("AEC151A", "AEC251A")),
  subject("engineering-drawing-lab-cse", "Computer-Aided Engineering Drawing Lab", "caed practical",
    cseFirstPair("ACE151E", "ACE251E", true)),
  subject("design-thinking-lab-cse", "Innovation & Design Thinking Lab", "practical",
    cseFirstPair("AID151", "AID251", true)),
  subject("language-lab-cse", "Language Lab", "communication practical non-credit",
    cseFirstPair("AAS153", "AAS253", true)),
  subject("environment-and-sustainability-cse", "Environment & Sustainability", "environment studies non-credit",
    cseFirstPair("AAC101", "AAC201", true)),
  subject("general-proficiency-cse", "General Proficiency", "non-credit",
    cseFirstPair("AGP151", "AGP251", true)),
];

const yearTwo = [
  subject("data-structures", "Data Structures", "data structure ds",
    sem3("BCS301", "KCS301"), folder("1jnmNfXj4YcT0m2FO9iR1ypkWo0mMJOI7", "ds")),
  subject("computer-organization-and-architecture", "Computer Organization and Architecture", "computer organisation and architecture coa",
    sem3("BCS302", "KCS302"), folder("1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi", "coa")),
  subject("discrete-structures-and-theory-of-logic", "Discrete Structures and Theory of Logic", "discrete structures discrete maths dstl",
    sem3("BCS303", "KCS303"), folder("1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9", "dstl")),
  subject("mathematics-iv", "Mathematics IV", "maths iv mathematics 4 maths 4 m4", [
    slot("BAS303", "2023-24", 3), slot("BAS403", "2023-24", 4),
    slot("KAS302", "2019-20", 3), slot("KAS402", "2019-20", 4),
  ], folder("13wdKBRXiQQdzI3KcxXY_38zPyGcHl_eX", "m4")),
  subject("technical-communication", "Technical Communication", "tc",
    yearTwoPair("BAS301", "BAS401"), folder("17sI9GHU7Jqm17T2JRdxVdwLwcxNhoATL", "tc")),
  subject("universal-human-values-and-professional-ethics", "Universal Human Values and Professional Ethics", "uhv",
    yearTwoPair("BVE301", "BVE401"), folder("1rohugsK83exC5W9gprCo9iaf5r3ySxBE", "uhv")),
  subject("cyber-security", "Cyber Security", "cybersecurity",
    yearTwoPair("BCC301", "BCC401"), folder("18FebVpWpdxpbog3IV_gJfNAuJQtfM-CL", "cs")),
  subject("python-programming", "Python Programming", "python",
    yearTwoPair("BCC302", "BCC402"), folder("18yYQVCZELq0rpBS-Q8tSyyaQ9qKqq6Eb", "python")),
  subject("web-designing-workshop", "Web Designing Workshop", "web design lab",
    [slot("BCS353", "2023-24", 3)], folder("1zfpt6CtOVJs8-DtnciJFh1-VBzOcq3IA", "wd")),
  subject("ds-lab", "Data Structure Lab", "data structures ds practical", [slot("BCS351", "2023-24", 3)]),
  subject("ds-c-lab", "Data Structures Using C Lab", "data structure ds practical", [slot("KCS351", "2019-20", 3)]),
  subject("coa-lab", "Computer Organization and Architecture Lab", "coa practical", [slot("BCS352", "2023-24", 3)]),
  subject("co-lab", "Computer Organization Lab", "co practical", [slot("KCS352", "2019-20", 3)]),
  subject("logic-lab", "Discrete Structure and Logic Lab", "dstl practical", [slot("KCS353", "2019-20", 3)]),
  subject("operating-system", "Operating System", "os operating systems", [slot("BCS401", "2023-24", 4)]),
  subject("operating-systems", "Operating Systems", "os", [slot("KCS401", "2019-20", 4)]),
  subject("automata", "Theory of Automata and Formal Languages", "tafl toc",
    sem4("BCS402", "KCS402")),
  subject("java", "Object Oriented Programming with Java", "oops oop", [slot("BCS403", "2023-24", 4)]),
  subject("microprocessor", "Microprocessor", "mp", [slot("KCS403", "2019-20", 4)]),
  subject("os-lab", "Operating System Lab", "os practical", [slot("BCS451", "2023-24", 4)]),
  subject("systems-lab", "Operating Systems Lab", "os practical", [slot("KCS451", "2019-20", 4)]),
  subject("java-lab", "Object Oriented Programming with Java Lab", "oops oop practical", [slot("BCS452", "2023-24", 4)]),
  subject("microprocessor-lab", "Microprocessor Lab", "mp practical", [slot("KCS452", "2019-20", 4)]),
  subject("security-workshop", "Cyber Security Workshop", "cybersecurity lab", [slot("BCS453", "2023-24", 4)]),
  subject("python-lab", "Python Language Programming Lab", "practical", [slot("KCS453", "2019-20", 4)]),
];

// One subject group per label in a year; rows preserve the semester and scheme
// even when StudyKarle stores the matching material under one likely semester.
export const subjectsByCode = [
  ...yearOne.map((item) => ({ ...item, year: 1 })),
  ...yearTwo.map((item) => ({ ...item, year: 2 })),
];
