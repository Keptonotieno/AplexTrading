import React from 'react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-7 h-7 rounded-md',
  md: 'w-9 h-9 rounded-lg',
  lg: 'w-10 h-10 rounded-xl',
} as const;

/**
 * Custom architectural fintech emblem representing precision price steps
 * and disciplined risk balance within a crisp framed mark.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 'md', className = '' }) => {
  return (
    <div
      className={`${SIZE_MAP[size]} bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 flex items-center justify-center shrink-0 border border-zinc-800 dark:border-zinc-200 shadow-[0_1px_2px_rgba(0,0,0,0.12)] ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M5 17.5H19"
          stroke="currentColor"
          strokeOpacity="0.35"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <rect x="5.5" y="12" width="2.75" height="3.5" rx="0.5" fill="currentColor" fillOpacity="0.55" />
        <rect x="10.625" y="8.5" width="2.75" height="7" rx="0.5" fill="currentColor" fillOpacity="0.82" />
        <rect x="15.75" y="5" width="2.75" height="10.5" rx="0.5" fill="#3B82F6" className="dark:fill-blue-600" />
        <path
          d="M6.8 9.2L11.9 6.2L17.1 3.6"
          stroke="#93C5FD"
          className="dark:stroke-blue-600"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
