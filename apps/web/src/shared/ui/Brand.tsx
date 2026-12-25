export function Mark() {
  return (
    <span className="brand">
      <svg aria-hidden="true" viewBox="0 0 32 32" fill="none">
        <rect width="32" height="32" rx="10" fill="var(--primary)" />
        <path
          d="M6 15v3m5-8v12m5-16v20m5-14v9m5-7v3"
          stroke="white"
          strokeLinecap="round"
          strokeWidth="2.8"
        />
      </svg>
      AI 监测工作台
    </span>
  );
}
