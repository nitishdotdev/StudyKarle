export const subjectCodeFinderPath = "/tools/aktu-subject-code-finder";

const aktu2023 = "https://fms.aktu.ac.in/Resources/aktu/pdf/syllabus/Syllabus2324/";

export const subjectCodeSchemes = {
  "2023-24": {
    label: "2023–24",
    audience: "CSE and allied branches, including CSE (AI & ML), in the combined AKTU scheme",
    scheme: aktu2023 + "B.Tech_2nd_Yr_CSE_v3.pdf",
    maths: aktu2023 + "Mathematics-III_Mathematics_IV_Mathematics_V.pdf#page=3",
  },
  "2019-20": {
    label: "2019–20",
    audience: "CSE, CS and CSIT in the older AKTU AICTE-model scheme",
    scheme: "https://aktu.ac.in/pdf/syllabus/syllabus1920/B.Tech%202nd%20Year%20CSE%20&%20CSIT%20AICTE%20Model%20Curriculum%202019-20.pdf",
    maths: "https://aktu.ac.in/pdf/syllabus/syllabus1920/Maths%20IV%20PDE&Prob%20Statistics.pdf#page=1",
  },
};

// Each code is specific to an effective scheme and semester. Older and newer
// versions are not interchangeable. Link to catalog pages, not PDF downloads.
const slot = (code, scheme, semester) => ({ code, scheme, semester });
const sem3 = (b, k) => [slot(b, "2023-24", 3), slot(k, "2019-20", 3)];

export const subjectsByCode = [
  {
    id: "data-structures",
    name: "Data Structures",
    aliases: "data structure ds",
    path: "/explore/f/1jnmNfXj4YcT0m2FO9iR1ypkWo0mMJOI7/ds",
    rows: sem3("BCS301", "KCS301"),
  },
  {
    id: "computer-organization-and-architecture",
    name: "Computer Organization and Architecture",
    aliases: "computer organisation and architecture coa",
    path: "/explore/f/1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi/coa",
    rows: sem3("BCS302", "KCS302"),
  },
  {
    id: "discrete-structures-and-theory-of-logic",
    name: "Discrete Structures and Theory of Logic",
    aliases: "discrete structures discrete maths dstl",
    path: "/explore/f/1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9/dstl",
    rows: sem3("BCS303", "KCS303"),
  },
  {
    id: "mathematics-iv",
    name: "Mathematics IV",
    aliases: "maths iv mathematics 4 maths 4 m4",
    path: "/explore/f/13wdKBRXiQQdzI3KcxXY_38zPyGcHl_eX/m4",
    rows: [
      slot("BAS303", "2023-24", 3),
      slot("BAS403", "2023-24", 4),
      slot("KAS302", "2019-20", 3),
      slot("KAS402", "2019-20", 4),
    ],
  },
];

export const schemePages = { 3: 2, 4: 3 };
