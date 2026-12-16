import React from "react";
import { Link } from "react-router-dom";

// The same records are rendered by the server for direct/no-JS visits.
export default function StudySections({ sections }) {
  if (!sections?.length) return null;
  return (
    <div className="mt-5 max-w-3xl space-y-5 text-body-md" data-study-guide="">
      {sections.map(({ heading, text, source, links }) => (
        <section key={heading}>
          <h2 className="mb-1 text-lg font-semibold text-text-primary">{heading}</h2>
          {text && <p className="text-text-secondary">{text}</p>}
          <ul className="mt-2 space-y-1">
            {links.map(({ path, label }) => (
              <li key={path}>
                <Link className="inline-block py-1 text-primary underline underline-offset-2" to={path}>{label}</Link>
              </li>
            ))}
          </ul>
          {source?.href?.startsWith("https://fms.aktu.ac.in/Resources/aktu/pdf/syllabus/") && (
            <a className="inline-block py-1 text-primary underline underline-offset-2" href={source.href} rel="noreferrer">
              {source.label}
            </a>
          )}
        </section>
      ))}
    </div>
  );
}
