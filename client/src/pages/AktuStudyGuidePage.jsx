import React, { useState } from "react";
import { AnalyticsPreference } from "../components/seo/OrganicAnalytics";
import { Link } from "react-router-dom";
import { guide, logicOperations, truthRows } from "../content/aktu-study-guide.mjs";

function TruthTable() {
  const [operationIndex, setOperationIndex] = useState(0);
  const operation = logicOperations[operationIndex];

  return (
    <section className="space-y-3" aria-labelledby="truth-table-title">
      <h2 id="truth-table-title" className="font-headline-md text-headline-md">Two-variable truth table</h2>
      <label htmlFor="logic-operation" className="block font-semibold">Logical operation</label>
      <select
        id="logic-operation"
        className="w-full max-w-xs rounded-lg border border-border-subtle bg-white p-2"
        value={operationIndex}
        onChange={(event) => setOperationIndex(Number(event.target.value))}
      >
        {logicOperations.map(({ name }, index) => <option key={name} value={index}>{name}</option>)}
      </select>
      <table className="w-full max-w-xs border-collapse text-center">
        <caption className="mb-2 text-left">True (T) and false (F) values for {operation.symbol}</caption>
        <thead>
          <tr>{["P", "Q", operation.symbol].map((label) => <th key={label} scope="col" className="border border-border-subtle p-2">{label}</th>)}</tr>
        </thead>
        <tbody>
          {truthRows(operation).map(([p, q, result]) => (
            <tr key={p + q}>
              <td className="border border-border-subtle p-2">{p}</td>
              <td className="border border-border-subtle p-2">{q}</td>
              <td className="border border-border-subtle p-2">{result}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function AktuStudyGuidePage() {
  return (
    <main className="mx-auto max-w-4xl space-y-10 px-4 py-12 sm:px-8">
      <header className="space-y-4">
        <h1 className="font-headline-lg text-headline-lg text-text-primary">{guide.heading}</h1>
        <p className="text-body-md text-text-secondary">{guide.intro}</p>
      </header>

      <section className="space-y-3" aria-labelledby="materials">
        <h2 id="materials" className="font-headline-md text-headline-md">Find notes and question papers</h2>
        <p>{guide.syllabusText} <a className="text-primary underline" href={guide.syllabusUrl}>AKTU syllabus</a></p>
        <ul className="list-disc space-y-2 pl-5">
          {guide.semesters.map(({ path, label }) => (
            <li key={path}><Link className="text-primary underline" to={path}>{label}</Link></li>
          ))}
        </ul>
        {guide.subjectGroups.map(({ heading, links }) => (
          <section key={heading} className="space-y-2">
            <h3 className="font-semibold">{heading}</h3>
            <ul className="list-disc space-y-2 pl-5">
              {links.map(({ path, label }) => (
                <li key={path}><Link className="text-primary underline" to={path}>{label}</Link></li>
              ))}
            </ul>
          </section>
        ))}
        <p>{guide.access} <Link className="text-primary underline" to="/how-it-works">How access works</Link></p>
      </section>

      <section className="space-y-4" aria-labelledby="practice">
        <h2 id="practice" className="font-headline-md text-headline-md">Semester 3 practice questions</h2>
        {guide.exercises.map(({ subject, prompt, answer, path, label }) => (
          <article key={path} className="space-y-3 rounded-xl border border-border-subtle bg-white p-5">
            <h3 className="font-semibold text-text-primary">{subject}</h3>
            <p>{prompt}</p>
            <details>
              <summary className="cursor-pointer font-semibold">Worked answer</summary>
              <p className="mt-2">{answer}</p>
            </details>
            <Link className="inline-block font-semibold text-primary underline" to={path}>{label}</Link>
          </article>
        ))}
      </section>

      <TruthTable />

      <section className="space-y-3" aria-labelledby="mini-project">
        <h2 id="mini-project" className="font-headline-md text-headline-md">{guide.miniProject.heading}</h2>
        <p>{guide.miniProject.intro}</p>
        <ol className="list-decimal space-y-2 pl-5">
          {guide.miniProject.steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </section>
      <AnalyticsPreference />
    </main>
  );
}
