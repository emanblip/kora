import { cx } from '../lib/utils';

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="logo-svg">
      <rect width="40" height="40" rx="12" fill="#1A1712" />
      <path
        d="M20 7.2C21.15 14.1 23.9 16.85 30.8 18C23.9 19.15 21.15 21.9 20 28.8C18.85 21.9 16.1 19.15 9.2 18C16.1 16.85 18.85 14.1 20 7.2Z"
        fill="#FF5C2B"
      />
      <circle cx="28.8" cy="28.8" r="3.5" fill="#D8F36B" />
      <circle cx="11.3" cy="11.3" r="1.7" fill="#F8F3E8" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cx('wordmark', className)}>
      kora<span className="wordmark-dot">.</span>
    </span>
  );
}
