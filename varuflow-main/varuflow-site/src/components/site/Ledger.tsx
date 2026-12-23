import { Link } from "@/i18n/navigation";

/** Ruled lines on a list, each one a way further in. */
export function Ledger({ entries }: { entries: { href: string; title: string; text: string }[] }) {
  return (
    <ul className="ledger">
      {entries.map((e) => (
        <li key={e.href}>
          <Link href={e.href}>
            <h3>{e.title}</h3>
            <p>{e.text}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
