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

const formatMoney = (num: number) => new Intl.NumberFormat("vi-VN").format(num);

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
  ...rest
}: MoneyInputProps) {
  const numericValue =
    value === null || value === undefined || value === ""
      ? 0
      : Math.max(0, Math.floor(Number(value) || 0));

  const displayValue =
    allowEmpty && (value === "" || value === null || value === undefined || numericValue === 0)
      ? ""
      : formatMoney(numericValue);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, "");
    if (!digits) {
      onChange(0);
      return;
    }
    onChange(Number(digits));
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
      />
      {currency && <span className="money-input-suffix">{currency}</span>}
    </div>
  );
}
