export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <header className="mb-6 flex items-end justify-between gap-4">
      <div>
        <h1 className="text-[34px] leading-[1.1] font-bold tracking-[-0.025em]">{title}</h1>
        {subtitle && <p className="mt-1.5 text-[15px] text-[var(--text-2)]">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}
