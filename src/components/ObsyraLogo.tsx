import React from "react";

interface ObsyraLogoProps {
  showTagline?: boolean;
}

export const ObsyraLogo: React.FC<ObsyraLogoProps> = ({ showTagline = false }) => {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="8"
          fill="#111111"
          stroke="#333333"
          strokeWidth="1.25"
        />
        <path
          d="M16 6.5L25 16L16 25.5L7 16L16 6.5Z"
          stroke="#A0A0A0"
          strokeWidth="1.5"
        />
        <circle cx="16" cy="16" r="3.5" fill="#FFFFFF" />
        <circle cx="16" cy="16" r="1.4" fill="#000000" />
      </svg>
      <div className="min-w-0">
        <div className="font-[var(--font-display)] text-base font-bold tracking-[0.14em] text-[#FFFFFF] leading-none whitespace-nowrap">
          OBSYRA
        </div>
        {showTagline && (
          <p className="text-xs text-[#707070] mt-1 truncate">
            See Beyond Execution.
          </p>
        )}
      </div>
    </div>
  );
};
