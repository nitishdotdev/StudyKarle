import React from "react";
import { Link } from "react-router-dom";

const SUPPORT_URL = "https://www.instagram.com/nitishdotdev/";

export default function PaymentSupportFooter({ showContact }) {
  return (
    <p className="mt-5 text-center text-body-sm leading-relaxed text-text-secondary">
      Something went wrong? DM{" "}
      <a
        href={SUPPORT_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block py-1 font-semibold text-primary underline underline-offset-2 transition-colors duration-200 hover:text-primary hover:decoration-primary/40"
      >
        @nitishdotdev
      </a>{" "}
      with your code
      {showContact && (
        <Link to="/contact" className="mx-2 inline-flex min-h-[44px] items-center font-semibold text-primary underline">
          Contact &amp; Support
        </Link>
      )}
    </p>
  );
}

export { SUPPORT_URL };
