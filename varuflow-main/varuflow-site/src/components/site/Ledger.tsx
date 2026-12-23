import { Link } from "@/i18n/navigation";
import { ModuleScene } from "@/components/film/ModuleScene";

/** Ruled lines on a list, each one a way further in. A module shows what it does in a small moving picture. */
export function Ledger({ entries }: { entries: { href: string; title: string; text: string; scene?: string }[] }) {
  return (
    <ul className="ledger">
      {entries.map((e) => (
        <li key={e.href}>
          <Link href={e.href}>
            <h3>{e.title}</h3>
            <p>{e.text}</p>
            {e.scene && <ModuleScene name={e.scene} />}
          </Link>
        </li>
      ))}
    </ul>
  );
}
