import React from "react";
import { Link } from "react-router-dom";
import { accessGuide } from "../content/access-guide.mjs";

export default function HowItWorksPage() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-8">
      <header className="space-y-4">
        <h1 className="font-headline-lg text-headline-lg text-text-primary">{accessGuide.heading}</h1>
        <p className="text-body-md text-text-secondary">{accessGuide.intro}</p>
      </header>
      <ol className="list-decimal space-y-5 pl-6">
        {accessGuide.steps.map(({ title, description, helper }) => (
          <li key={title}>
            <h2 className="font-semibold text-text-primary">{title}</h2>
            <p className="mt-1 text-text-secondary">{description}</p>
            {helper && (
              <p className="mt-1 text-text-secondary">
                {helper.question}{" "}
                <Link className="text-primary underline" to={helper.path} reloadDocument>{helper.label}</Link>.
              </p>
            )}
          </li>
        ))}
      </ol>
      <Link className="inline-block font-semibold text-primary underline" to="/explore">Browse Resources</Link>
    </main>
  );
}
