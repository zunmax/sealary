/** One of the <Steps> of a guide. */
export function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li>
      <h3>{title}</h3>
      {children}
    </li>
  );
}
