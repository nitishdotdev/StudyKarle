import React from "react";

function semesterEnd(value) {
  const date = value && new Date(value);
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleDateString("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" })
    : "the configured semester end date";
}

export default function SemesterOverview({ description, endsAt, children, paying }) {
  const benefits = [
    ["description", "All four academic years", "Protected notes, PDFs, question papers and worksheets."],
    ["calendar_month", "Semester validity", `Access until ${semesterEnd(endsAt)}`],
    ["verified_user", "Manual verification", "An administrator checks your payment proof before granting access."],
  ];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8 lg:gap-y-8 xl:gap-x-12">
      <header className="lg:pt-3">
        <p className="inline-flex items-center gap-2 rounded-xl bg-primary/5 px-3 py-2 text-label-sm font-semibold uppercase tracking-wide text-primary">
          <span className="material-symbols-outlined !text-lg" aria-hidden="true">lock</span>
          Semester access
        </p>
        <h1 className="mt-3 text-headline-lg font-bold sm:text-headline-xl lg:mt-6">
          Get StudyKarle access
        </h1>
        <p className="mt-3 text-body-md text-text-secondary sm:text-body-lg">{description}</p>
      </header>
      <div className="row-start-3 lg:row-start-2">
        <ul className="space-y-5">
          {benefits.map(([icon, title, detail]) => (
            <li key={icon} className="flex gap-4">
              <span aria-hidden="true" className="material-symbols-outlined !flex !h-12 !w-12 shrink-0 items-center justify-center rounded-xl bg-primary/5 text-primary">
                {icon}
              </span>
              <div>
                <strong>{title}</strong>
                <p className="mt-1 text-body-sm text-text-secondary">{detail}</p>
              </div>
            </li>
          ))}
        </ul>
        {paying && <StudyBooks />}
      </div>
      <div className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">{children}</div>
    </div>
  );
}

function StudyBooks() {
  return (
    <svg
      viewBox="0 0 320 144"
      aria-hidden="true"
      className="mx-auto mt-8 hidden w-64 max-w-full text-primary lg:block"
      fill="white"
      stroke="currentColor"
      strokeOpacity=".48"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <ellipse cx="160" cy="116" rx="146" ry="20" fill="currentColor" fillOpacity=".04" stroke="none" />
      <path d="M69 91q-15 11 0 26l91 9 95-18q-7-10 0-24l-88-6Z" />
      <path d="M160 126q-14-14 0-28l95-14M160 98l-91-7" />
      <path d="M83 65q-15 11 0 26l83 6 78-14q-7-12 0-25l-86-5Z" />
      <path d="M166 97q-13-11 0-25l78-14M166 72l-83-7" />
      <path d="M114 39v20q33 13 71 0V36" fill="currentColor" fillOpacity=".14" />
      <path d="m81 35 70-25 72 16-66 26Z" fill="currentColor" fillOpacity=".07" />
      <path d="M223 26v18l-3 11h6l-3-11" />
    </svg>
  );
}
