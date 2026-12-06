"use client";

import { useId } from "react";

interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = "" }: BrandLogoProps) {
  const baseId = useId();
  const noteGradId = `${baseId}-note`;
  const pdfGradId = `${baseId}-pdf`;
  const arrowGradId = `${baseId}-arrow`;

  return (
    <div className={`flex shrink-0 items-center gap-2.5 ${className}`.trim()}>
      <svg
        viewBox="0 0 38 32"
        width={36}
        height={30}
        fill="none"
        aria-hidden="true"
        className="h-[30px] w-[36px] shrink-0"
      >
        <defs>
          <linearGradient
            id={noteGradId}
            x1="3.5"
            y1="4.2"
            x2="19.5"
            y2="24.7"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#DFECFF" />
          </linearGradient>
          <linearGradient
            id={pdfGradId}
            x1="18.8"
            y1="6.8"
            x2="34.3"
            y2="26.3"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#F43F5E" />
            <stop offset="50%" stopColor="#EF4444" />
            <stop offset="100%" stopColor="#DC2626" />
          </linearGradient>
          <linearGradient
            id={arrowGradId}
            x1="10.2"
            y1="28.6"
            x2="24.5"
            y2="20.4"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#1D4ED8" />
            <stop offset="55%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#60A5FA" />
          </linearGradient>
        </defs>

        {/* Right red PDF sheet */}
        <g transform="rotate(7 26.5 16.5)">
          <path
            d="M21 6.8H29.5L34.3 11.6V24.1A2.2 2.2 0 0 1 32.1 26.3H21A2.2 2.2 0 0 1 18.8 24.1V9A2.2 2.2 0 0 1 21 6.8Z"
            fill={`url(#${pdfGradId})`}
          />
          <path
            d="M29.5 6.8V10.4A1.2 1.2 0 0 0 30.7 11.6H34.3Z"
            fill="#F8FAFC"
            fillOpacity="0.92"
          />
          {/* Crisp geometric vector "PDF" */}
          <path
            d="M21.6 20.3V15.6H23.1C23.9 15.6 24.3 16.1 24.3 16.9C24.3 17.7 23.9 18.2 23.1 18.2H21.6M25.9 20.3V15.6H27.1C28.2 15.6 28.8 16.5 28.8 17.95C28.8 19.4 28.2 20.3 27.1 20.3H25.9ZM30.5 20.3V15.6H32.7M30.5 17.9H32.3"
            stroke="#FFFFFF"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* Left note sheet with theme-adaptive border */}
        <g transform="rotate(-8 11.5 14.5)">
          <rect
            x="3.5"
            y="4.2"
            width="16"
            height="20.5"
            rx="2.6"
            fill={`url(#${noteGradId})`}
            stroke="var(--brand-note-stroke)"
            strokeWidth="1.1"
          />
          <rect x="6.4" y="8.4" width="10.2" height="2.1" rx="1.05" fill="#5B82C0" />
          <rect x="6.4" y="12.6" width="10.2" height="2.1" rx="1.05" fill="#5B82C0" />
          <rect x="6.4" y="16.8" width="6.8" height="2.1" rx="1.05" fill="#7CA0D8" />
        </g>

        {/* Curved conversion arrow with surface-matched cutout */}
        <path
          d="M10.2 28.6C12 24 15.4 21.7 19.1 21.5L18.6 19.2L24.5 22.7L19.3 27.1L19.6 24.7C16.3 24.8 13.3 26.2 10.2 28.6Z"
          fill="var(--bg-surface)"
          stroke="var(--bg-surface)"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M10.2 28.6C12 24 15.4 21.7 19.1 21.5L18.6 19.2L24.5 22.7L19.3 27.1L19.6 24.7C16.3 24.8 13.3 26.2 10.2 28.6Z"
          fill={`url(#${arrowGradId})`}
        />
      </svg>

      <span className="font-sans text-[1.125rem] font-bold tracking-tight text-[var(--fg-primary)]">
        Note<span className="text-[var(--accent)]">2</span>PDF
      </span>
    </div>
  );
}
