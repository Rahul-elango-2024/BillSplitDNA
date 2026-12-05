const SYMBOLS = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  CAD: "CA$",
  AUD: "A$",
};

/**
 * Format a decimal string or number cleanly without introducing float drift.
 */
export function formatMoney(value, currency = "INR") {
  const raw = value === null || value === undefined || value === "" ? "0.00" : String(value);
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [intPart = "0", decPart = "00"] = unsigned.split(".");
  const paddedDec = (decPart + "00").slice(0, 2);

  const locale = currency === "INR" ? "en-IN" : "en-US";
  const formattedInt = Number(intPart || 0).toLocaleString(locale);
  const symbol = SYMBOLS[currency] || `${currency} `;

  return `${negative ? "-" : ""}${symbol}${formattedInt}.${paddedDec}`;
}
