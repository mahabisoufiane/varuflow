/** What to do next, at the foot of a page. */
export function EndBand({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="end">
      <h2 className="large">{title}</h2>
      <p className="lead">{text}</p>
      <div className="buttons">{children}</div>
    </section>
  );
}
