type TabsProps<Option extends string> = {
  /** Names the group for screen readers. */
  label: string;
  options: readonly Option[];
  value: Option;
  disabled?: boolean;
  onChange: (option: Option) => void;
};

/** A row of buttons that switches between a few views; the one in use is pressed. */
export function Tabs<Option extends string>({
  label,
  options,
  value,
  disabled,
  onChange,
}: TabsProps<Option>) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          disabled={disabled}
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
