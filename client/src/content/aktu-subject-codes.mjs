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

// Search by verified editorial labels rather than embedding provider IDs
// or guessing their opaque application mappings at build time.
const catalogSearch = (label) => "/explore/search?q=" + encodeURIComponent(label);
export const yearCollectionPaths = {
  1: catalogSearch("Year 1"),
  2: catalogSearch("Year 2"),
};

const subject = (id, name, aliases, rows, path) => ({ id, name, aliases, rows, path: path ? catalogSearch(name) : undefined });

const yearOne = [
  subject("engineering-mathematics-i", "Engineering Mathematics I", "maths i math 1 maths 1 mathematics 1 m1",
    [first("BAS103", 1)], "/explore"),
  subject("engineering-mathematics-ii", "Engineering Mathematics II", "maths ii math 2 maths 2 mathematics 2 m2",
    [first("BAS203", 2)], "/explore"),
  subject("engineering-physics", "Engineering Physics", "physics",
    commonPair("BAS101", "BAS201"), "/explore"),
  subject("engineering-chemistry", "Engineering Chemistry", "chemistry",
    commonPair("BAS102", "BAS202"), "/explore"),
  subject("fundamentals-of-electrical-engineering", "Fundamentals of Electrical Engineering", "basic electrical fee",
    commonPair("BEE101", "BEE201"), "/explore"),
  subject("fundamentals-of-electronics-engineering", "Fundamentals of Electronics Engineering", "basic electronics",
    commonPair("BEC101", "BEC201"), "/explore"),
  subject("programming-for-problem-solving", "Programming for Problem Solving", "pps",
    commonPair("BCS101", "BCS201"), "/explore"),
  subject("fundamentals-of-mechanical-engineering", "Fundamentals of Mechanical Engineering", "mechanics fme",
    commonPair("BME101", "BME201"), "/explore"),
  subject("environment-and-ecology", "Environment and Ecology", "evs environment studies",
    commonPair("BAS104", "BAS204"), "/explore"),
  subject("soft-skills", "Soft Skills", "soft skill",
    commonPair("BAS105", "BAS205"), "/explore"),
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
    sem3("BCS301", "KCS301"), "/explore"),
  subject("computer-organization-and-architecture", "Computer Organization and Architecture", "computer organisation and architecture coa",
    sem3("BCS302", "KCS302"), "/explore"),
  subject("discrete-structures-and-theory-of-logic", "Discrete Structures and Theory of Logic", "discrete structures discrete maths dstl",
    sem3("BCS303", "KCS303"), "/explore"),
  subject("mathematics-iv", "Mathematics IV", "maths iv mathematics 4 maths 4 m4", [
    slot("BAS303", "2023-24", 3), slot("BAS403", "2023-24", 4),
    slot("KAS302", "2019-20", 3), slot("KAS402", "2019-20", 4),
  ], "/explore"),
  subject("technical-communication", "Technical Communication", "tc",
    yearTwoPair("BAS301", "BAS401"), "/explore"),
  subject("universal-human-values-and-professional-ethics", "Universal Human Values and Professional Ethics", "uhv",
    yearTwoPair("BVE301", "BVE401"), "/explore"),
  subject("cyber-security", "Cyber Security", "cybersecurity",
    yearTwoPair("BCC301", "BCC401"), "/explore"),
  subject("python-programming", "Python Programming", "python",
    yearTwoPair("BCC302", "BCC402"), "/explore"),
  subject("web-designing-workshop", "Web Designing Workshop", "web design lab",
    [slot("BCS353", "2023-24", 3)], "/explore"),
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
