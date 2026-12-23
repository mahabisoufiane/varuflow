/** The packing bench: a three-copy form (white, yellow, pink) lying on navy. */
export function Desk({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`desk ${className}`}>
      <div className="pad">{children}</div>
    </div>
  );
}
