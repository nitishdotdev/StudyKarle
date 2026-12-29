// Editorial records, not an alternative catalog. See docs/seo/study-guides.md.
// A file version is reviewed, not its filename alone. References are resolved
// against the current public subject tree, never against external Drive URLs.
const folder = (id, slug, parent) => ({ id, slug, parent, kind: "folder" });
const pdf = (id, slug, parent, modified) => ({ id, slug, parent, kind: "file", modified });
const yearOne = folder("1UhQBvgWrPLqVmOQDW9w9KjzQ66wo8Ym7", "year-1");
const physicsGroup = folder("1yMZ9kcDADmkvh5ERadbfzRU1-SlZjSIU", "sem-1-physics-group", yearOne);
const physicsNotes = folder("1Ve0eHIATYSsfDBD8iHJqJdG2fZDyuLBR", "notes", physicsGroup);
const year = folder("1v9GjQnJAO9pxnT7vIA53u4iqxpzhp_oc", "year-2");
const sem3 = folder("1FIE4q0FyuWEYCpy0VKliahvgMyCYDrim", "sem-3", year);
const sem4 = folder("1LMH0QWBeb7FdxvCPQzapNJ_zxAeKRMV1", "sem-4", year);
const coa = folder("1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi", "coa", sem3);
const notes = folder("1Cm35XzybZTvWEv1MVezxxnHDtq4e4QLo", "notes", coa);
const unit1 = folder("1HAaVsW7f8P9gzoyBohtDI75pdL_No371", "unit-1", notes);
const unit2 = folder("1njLOWrSPhqW0Dk1Rc2sXEdI6_Oonk1Na", "unit-2", notes);
const unit3 = folder("1YPnplWc3mhODZKzYBtUvFl_GIU4WZVyc", "unit-3", notes);
const unit4 = folder("1hq-W7MBW9MEocUAoH706_G_LPoMRhr9i", "unit-4", notes);
const unit5 = folder("1OTgth3Q8qYcmkfFE0IgcvC6FsmcSEILM", "unit-5", notes);
const coaQuestions = folder("1VbGYlHd-4qZqSuejA4ypnwonQz1TXtRW", "quesn", coa);
const ds = folder("1jnmNfXj4YcT0m2FO9iR1ypkWo0mMJOI7", "ds", sem3);
const dsNotes = folder("1LuDeRVAaj2CHOv29zowfJSmkCAMP8pCL", "notes", ds);
const dsQuestions = folder("11nTiupTAjO10IvyO4oJL039VWDjGzK2h", "quesn", ds);
const dstl = folder("1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9", "dstl", sem3);
const dstlQuestions = folder("1TUD6BcJyd7a6fJCTgL_UVNSiUBEP97OU", "quesn", dstl);
const maths = folder("13wdKBRXiQQdzI3KcxXY_38zPyGcHl_eX", "m4", sem3);
const mathsQuestions = folder("1tvYlRZXPYo107kEgCyGV088N-wO51phg", "quesn", maths);
const tc = folder("17sI9GHU7Jqm17T2JRdxVdwLwcxNhoATL", "tc", sem4);
const bitwise = pdf("1estzQUfJYkz0I4HCxUfDFk3ZmzfKZmAh", "unit-1-introduction-bitwise-learning-pdf", unit1, "2026-12-02T06:42:57.848Z");
const alu = pdf("1dBjTxpPqdgLf6mYrdvKkBEgYo-55UQ1a", "unit-2-notes-pdf", unit2, "2026-12-02T06:35:13.161Z");
const quantum = pdf("1-UhI7-SMfUlSLBy3XZYSOg01HUlhqHgh", "computer-organization-and-architecture-quantum-pdf", coa, "2026-12-02T06:31:25.077Z");
const multi = pdf("16zS1luPKZpkBu9VbXq-I9vX4T-lf3dGV", "coa-all-units-multiatoms-pdf", coa, "2026-12-02T06:31:14.509Z");
const subject = [coa, "COA subject and syllabus"];
const syllabus = [
  [unit1, "Unit 1 · Introduction: buses, registers, stacks and addressing"],
  [unit2, "Unit 2 · Arithmetic and logic unit: adders, multiplication and division"],
  [unit3, "Unit 3 · Control unit: instruction cycles and pipelining"],
  [unit4, "Unit 4 · Memory: cache mapping and virtual memory"],
  [unit5, "Unit 5 · Input/output: interrupts, DMA and serial communication"],
];

// Public university syllabi only. Do not embed, copy or deep-link to student files.
const university = "https://fms.aktu.ac.in/Resources/aktu/pdf/syllabus/Syllabus2324/";
const scheme = (page) => ({
  href: university + "B.Tech_2nd_Yr_CSE_v3.pdf#page=" + page,
  label: "AKTU CSE and allied scheme · 2023–24 (PDF)",
});

const records = [
  [physicsGroup, {
    sections: [{
      heading: "Semester 1 subject notes",
      text: "Choose a subject to open its notes collection directly. Use the question-paper collection separately for exam practice.",
      links: [
        [folder("18FKz2dsC50Lq0L18oH0Vq_9kgxLZK4tU", "maths-1", physicsNotes), "Mathematics I notes"],
        [folder("1x4PkCTRuennYa4OZ-C5DMwvRmQIcjmTP", "physics", physicsNotes), "Engineering Physics notes"],
        [folder("1sztG19erDJ6Q2zmar-ffcLC6Q-Gm7VYe", "electronics", physicsNotes), "Electronics Engineering notes"],
        [folder("1E5yM68xuur9E2ZfuoQd9YIFy-Djc-VQ1", "mechanics", physicsNotes), "Engineering Mechanics notes"],
        [folder("1LRoooDid1l6tO1a05tYhCkSu-pElJzBK", "soft-skills", physicsNotes), "Soft Skills notes"],
      ],
    }],
  }],
  [coa, {
    sections: [
      {
        heading: "AKTU COA syllabus and unit notes",
        source: scheme(6),
        text: "Start with Unit 1 on buses, registers, stacks and addressing, then use the unit list to work through the rest of the BCS302 theory syllabus. If your material is labelled KCS302, it follows an older AKTU scheme; compare the unit topics before using it for BCS302.",
        links: syllabus,
      },
      {
        heading: "BCS302 Unit 4 practice: trace direct-mapped cache hits",
        text: "Original practice, not an exam question. An empty direct-mapped cache has four lines and eight bytes per block. Read byte addresses 0, 4, 24, 32, 36 and 0 in that order. Predict each hit or miss. Answer: miss, hit, miss, miss, hit, miss. Divide an address by eight and round down to get its block number; the block number modulo four gives the line. Blocks 0 and 4 both map to line 0, so reading address 32 evicts block 0 even though some other lines are empty.",
        links: [],
        worksheet: { path: "https://studykarle-backend-4ppc.onrender.com/worksheets/bcs302-cache-mapping.html", label: "Open the printable BCS302 cache-mapping worksheet" },
      },
      {
        heading: "COA PYQs and practice",
        text: "The COA PYQ file is a unit-wise question collection, not a dated exam paper. Use the topic analysis to choose what to practise next.",
        links: [
          [pdf("1cQtEFrv_y3LR0oZRId7UoS5oaGDNtd4u", "coa-previous-year-questions-pdf", coaQuestions, "2026-12-02T06:31:59.441Z"), "Unit-wise previous questions"],
          [pdf("1iEsrY1Yxe3p5eXHHha6fXb-etMRtVt6Q", "topic-wise-coa-analysis-pdf", coa, "2026-12-02T06:31:23.846Z"), "Topic-wise COA analysis"],
          [coaQuestions, "Question banks and practice sets"],
          [folder("1JfqZWeIRbFj0Z3329RqBt2_j1yyZ8NZC", "assignment", coa), "COA assignments"],
        ],
      },
    ],
  }],
  [ds, {
    sections: [{
      heading: "BCS301 revision roadmap",
      source: scheme(4),
      text: "For Semester 3 under the 2023–24 scheme, begin with complexity, arrays and linked lists. Then trace stacks, queues and recursion in C. Work through searching, hashing and sorting before moving on to trees and graphs. After tracing a small example for each topic, pick a paper that matches your syllabus.",
      links: [
        [dsNotes, "Data Structures notes by topic"],
        [dsQuestions, "Choose a Data Structures exam paper by code and session"],
      ],
    }, {
      heading: "BCS301 Unit 2 practice: trace a circular queue",
      text: "Original practice, not an exam question. Start with an empty four-slot queue. Enqueue 12, 34 and 56; dequeue twice; then enqueue 78, 90 and 21. Which item comes out next, and which items follow? Answer: 56, 78, 90, 21 in that order. The last two inserts wrap around to the slots freed by 12 and 34. In a count-based implementation, increment each index using (index + 1) % capacity and keep a separate count: matching front and next-write indices can mean either full or empty.",
      links: [],
    }],
  }],
  [dsQuestions, {
    sections: [
      {
        heading: "DS PYQs by exam session",
        source: scheme(2),
        text: "KCS301 and BCS301 both refer to Data Structures in Semester 3. For the AKTU CSE scheme effective from 2023–24, start with BCS301. Check the syllabus before using an older KCS301 paper.",
        links: [
          [pdf("1wXzboRYbkBCuJEt0r-auVJzUI4SkTzFF", "march-2024-data-structures-question-paper-bcs-301-pdf", dsQuestions, "2026-12-02T06:32:52.793Z"), "2023–24 · BCS301"],
          [pdf("1sr8eGM7UO2i1AmO80p3Bj7AXF2vppgGy", "2023-data-structures-question-paper-kcs-301-pdf", dsQuestions, "2026-12-02T06:32:46.051Z"), "2022–23 · KCS301"],
        ],
      },
      {
        heading: "Extra practice, not exam papers",
        links: [
          [ds, "Try the original BCS301 circular queue exercise"],
          [dsNotes, "Data Structures notes"],
          [pdf("1FdN9HkooGAcn7ZPmF-oTFBgQ5md1n1Nf", "important-numericals-and-programs-pdf", dsQuestions, "2026-12-02T06:32:47.300Z"), "Numericals and programs"],
          [{ id: "1-tRGaVcOP4qbe1fplf0gjs9azaDRmxFK", slug: "question-bank", parent: dsQuestions, kind: "file", modified: "2026-12-02T06:32:48.565Z", format: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }, "DS question bank"],
        ],
      },
    ],
  }],
  [dstl, {
    sections: [
      {
        heading: "DSTL previous-year question papers",
        text: "These Semester 3 theory papers are separate from the question bank and important questions.",
        links: [
          [pdf("1E900jjD6CU-2hcOeCEDjc0jcIyLZkiGv", "2025-26-discrete-structures-and-theory-of-logic-bcs-303-pdf", dstlQuestions, "2026-12-02T06:32:36.477Z"), "2025–26 · BCS303 theory paper"],
          [pdf("1Dfxa9pNOLNPSgq5sW4RA8L2LRmehmZ_g", "2024-25-discrete-structures-and-theory-of-logic-bcs-303-pdf", dstlQuestions, "2026-12-02T06:32:21.842Z"), "2024–25 · BCS303 theory paper"],
        ],
      },
      {
        heading: "Revision by topic",
        text: "Under the 2023–24 BCS303 scheme, Unit 1 covers sets, relations and lattices; Unit 2 covers functions and Boolean algebra. Study logic in Unit 3, algebraic structures such as groups and rings in Unit 4, and graphs and counting in Unit 5. Original Unit 1 practice: Order 1, 2, 3, 4, 6 and 12 by divisibility. Find the meet and join of 4 and 6 before checking the answer. 4 and 6 are incomparable because neither divides the other. Their meet is 2 (greatest lower bound), and their join is 12 (least upper bound).",
        source: scheme(7),
        links: [
          [folder("1egbPBeYLUzlwR5kMMC1khiOXrFI11qGo", "notes", dstl), "DSTL notes by unit"],
          [dstlQuestions, "Practice questions and question bank"],
          [pdf("1iA24pxOJo-br3IP-DwJjwtMHETfs2ybF", "most-important-dstl-topics-pdf", dstl, "2026-12-02T06:31:19.925Z"), "Important DSTL topics"],
        ],
      },
    ],
  }],
  [maths, {
    sections: [
      {
        heading: "Which Mathematics IV paper should I use?",
        text: "The paper collection contains Semester 4 exams: BAS403 for 2023–24 and 2024–25, and KAS402 for 2021–22 and 2022–23. These are question papers, not worked solutions. The separate DPP solutions are for practice sets.",
        links: [
          [pdf("1nnTWbQhIJ2EL-552kBDy8FNtsRNdmaTW", "mathematics-iv-previous-year-questions-pdf", mathsQuestions, "2026-12-02T06:33:10.695Z"), "Mathematics IV past papers"],
        ],
      },
      {
        heading: "Plan your revision",
        text: "For BAS303 or BAS403, start with partial differential equations in Module 1 and their applications and Fourier transforms in Module 2. Then review statistical methods, probability distributions and hypothesis testing in Modules 3–5. Check the syllabus before using a KAS402 paper.",
        source: {
          href: university + "Mathematics-III_Mathematics_IV_Mathematics_V.pdf#page=3",
          label: "AKTU Mathematics IV syllabus · 2023–24 (PDF)",
        },
        links: [
          [folder("1QepyXDM3WOUWKhETTOqti-kyIbHno5pE", "notes", maths), "Unit-wise Mathematics IV notes"],
          [pdf("1ry3v8P6JtY0vSrdsAoaA-r6ErK1I3W1I", "mathematics-iv-formulae-pdf", maths, "2026-12-02T06:31:08.819Z"), "Formula sheet"],
          [folder("1CnoPhpmxmnd6NpYdTn0J5QVjPtaAYWcU", "assignment", maths), "Mathematics IV assignments"],
          [mathsQuestions, "Questions and separate practice sets"],
        ],
      },
      {
        heading: "Mathematics IV Module 1 practice: a first-order PDE",
        text: "StudyKarle practice example. This is not a past-paper solution. Let p and q be the partial derivatives of z with respect to x and y. Solve p + 2q = 0 given z(0, y) = y². Along a characteristic, dy/dx = 2 and dz/dx = 0. The quantities y − 2x and z stay constant. The point (x, y) lies on the same characteristic as (0, y − 2x), so z(x, y) = (y − 2x)². Check: p = −4(y − 2x) and q = 2(y − 2x), so p + 2q = 0. At x = 0, the formula gives y².",
        links: [],
      },
    ],
  }],
  [tc, {
    sections: [{
      heading: "Technical Communication exam practice",
      source: scheme(3),
      text: "These are revision questions, not past university papers. For a short answer, define a communication barrier. For a longer one, explain how you would overcome it in a team meeting.",
      links: [
        [folder("1nFzd_gO2j1yqrfL-7v09ciHdpqHBuLZg", "notes", tc), "Technical Communication notes"],
        [pdf("1wsk9CDEhPFWxEyjQf1ut9yx2si-0Ysxc", "important-tc-questions-pdf", tc, "2026-12-02T06:36:22.742Z"), "Revision topics and questions"],
        [pdf("1tMnhnkuUsJYRq8JJ2pj9j6I4ob4psVUl", "important-technical-communication-questions-pdf", tc, "2026-12-02T06:31:22.590Z"), "Two-mark and seven-mark practice"],
      ],
    }],
  }],
  [quantum, {
    summary: {
      intro: "This Quantum Series edition from Quantum Page uses the older AKTU KCS302 code for Computer Organization and Architecture. It is not the BCS302 syllabus.",
      topics: ["Units 1–2: computer organization and arithmetic logic.", "Units 3–5: control, memory and input/output."],
    },
    sections: [{
      heading: "Studying BCS302?",
      text: "For Semester 3, compare the topic list with your current syllabus. An older edition alone cannot establish the current exam pattern.",
      links: [subject, [notes, "COA notes by unit"]],
    }],
  }],
  [bitwise, {
    summary: {
      intro: "These Bitwise Learning notes introduce COA Unit 1 for AKTU BCS302, Semester 3. Trace how data travels between the processor, registers and memory.",
      topics: ["Functional units, bus connections and arbitration.", "Register transfers and stack organization.", "Addressing modes and how an instruction identifies its operand."],
    },
    sections: [{ heading: "Continue with COA", links: [syllabus[1], syllabus[2], subject] }],
  }],
  [alu, {
    summary: {
      intro: "These COA Unit 2 notes are RKGIT’s 60-page lecture deck on computer arithmetic for BCS302, Semester 3. This file is separate from the combined notes.",
      topics: ["Carry generation and binary addition.", "Signed multiplication, Booth’s algorithm and array multipliers.", "Division and floating-point arithmetic."],
    },
    sections: [{ heading: "Before and after Unit 2", links: [syllabus[0], syllabus[2], subject] }],
  }],
  [multi, {
    summary: {
      intro: "These handwritten MultiAtoms notes cover topics from all five Computer Organization and Architecture units. Use the BCS302 unit list to check individual topics.",
      topics: ["Buses, addressing modes and stack organization.", "Carry lookahead, Booth’s algorithm and division.", "Instruction cycles, cache memory, interrupts and DMA."],
    },
    sections: [{ heading: "Check your coverage", links: [subject, [notes, "Open the five COA unit folders"]] }],
  }],
];

module.exports = new Map(records.map(([target, guide]) => [target.id, { ...guide, target }]));
