import { useId } from "react";

/** Three sheets of card cut along a rising line: time settling layer on layer. */
export function Logo({ size = 32 }: { size?: number }) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 64 64" className="shrink-0">
      <defs>
        <clipPath id={`c${id}`}>
          <rect width={64} height={64} rx={16} />
        </clipPath>
        <filter id={`s${id}`} x="-20%" y="-30%" width="140%" height="160%">
          <feDropShadow dx={-0.6} dy={-1.6} stdDeviation={1.7} floodColor="#000" floodOpacity={0.5} />
        </filter>
      </defs>
      <g clipPath={`url(#c${id})`}>
        <rect width={64} height={64} fill="var(--logo-1)" />
        <g strokeWidth={0.9} filter={`url(#s${id})`} transform="translate(0 -7)">
          <path d="M-2 45C8 43 11 33 21 32S33 22 42 18 53 7 66 4V76H-2Z" fill="var(--logo-2)" stroke="var(--logo-3)" strokeOpacity={0.7} />
        </g>
        <g strokeWidth={0.9} filter={`url(#s${id})`} transform="translate(0 -4)">
          <path d="M-2 58C11 57 15 46 26 45S39 34 47 32 57 22 66 20V76H-2Z" fill="var(--logo-3)" stroke="#fff" strokeOpacity={0.8} />
        </g>
        <g strokeWidth={0.9} filter={`url(#s${id})`}>
          <path d="M12 66C20 60 26 58 34 56S45 46 52 45 60 38 66 36V66Z" fill="var(--logo-4)" stroke="#fff" strokeOpacity={0.9} />
        </g>
      </g>
      <rect x={0.6} y={0.6} width={62.8} height={62.8} rx={15.4} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={1.2} />
    </svg>
  );
}
