/** The label of a field that opens a menu. As with a native select, clicking it gives the field the focus without opening it. */
export function FieldLabel({
  id,
  htmlFor,
  children,
}: {
  id?: string;
  htmlFor: string;
  children: string;
}) {
  return (
    <label
      id={id}
      htmlFor={htmlFor}
      onClick={(event) => {
        event.preventDefault();
        event.currentTarget.control?.focus();
      }}
    >
      {children}
    </label>
  );
}
