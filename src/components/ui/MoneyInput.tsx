import type { InputHTMLAttributes } from "react";

type MoneyInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange"
> & {
  value: number | string | null | undefined;
  onChange: (value: number) => void;
  currency?: string;
  allowEmpty?: boolean;
};

const currencyFormatter = new Intl.NumberFormat("vi-VN");

function caretAfterDigits(text: string, count: number) {
  if (count === 0) return 0;
  for (let index = 0; index < text.length; index++) {
    if (/\d/.test(text[index]) && --count === 0) return index + 1;
  }
  return text.length;
}

/**
 * Text input that automatically formats numeric values as Vietnamese currency (e.g. 250.000)
 * while passing the raw integer value to onChange.
 */
export function MoneyInput({
  value,
  onChange,
  currency = "₫",
  allowEmpty = false,
  placeholder = "0",
  className = "",
  style,
  onKeyDown,
  ...rest
}: MoneyInputProps) {
  const numericValue =
    value === null || value === undefined || value === ""
      ? 0
      : Math.max(0, Math.floor(Number(value) || 0));

  const displayValue =
    allowEmpty && (value === "" || value === null || value === undefined || numericValue === 0)
      ? ""
      : currencyFormatter.format(numericValue);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    const precedingDigits = raw.slice(0, caret).replace(/\D/g, "").length;
    const amount = Number(raw.replace(/\D/g, ""));
    const accepted = Number.isSafeInteger(amount) && !/[-−]/.test(raw);
    const formatted = accepted ? (allowEmpty && amount === 0 ? "" : currencyFormatter.format(amount)) : displayValue;
    if (raw !== formatted) {
      input.value = formatted;
      const nextCaret = raw === "" ? formatted.length : caretAfterDigits(formatted, precedingDigits);
      input.setSelectionRange(nextCaret, nextCaret);
    }
    if (accepted) onChange(amount);
  };

  return (
    <div className="money-input-wrap" style={style}>
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        className={`money-input-field ${className}`.trim()}
        value={displayValue}
        placeholder={placeholder}
        onChange={handleChange}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
          const input = event.currentTarget;
          const caret = input.selectionStart;
          if (caret === null || caret !== input.selectionEnd) return;

          // Skip the grouping separator so the native key action deletes a digit.
          if (event.key === "Backspace" && input.value[caret - 1] === ".") {
            input.setSelectionRange(caret - 1, caret - 1);
          }
          if (event.key === "Delete" && input.value[caret] === ".") {
            input.setSelectionRange(caret + 1, caret + 1);
          }
        }}
      />
      {currency && <span aria-hidden="true" className="money-input-suffix">{currency}</span>}
    </div>
  );
}
