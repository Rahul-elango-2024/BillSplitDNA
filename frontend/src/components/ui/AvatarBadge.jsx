export default function AvatarBadge({ name = "?", color = "#10B981", size = "md" }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  const sizeClass =
    size === "lg"
      ? "h-12 w-12 text-base"
      : size === "sm"
        ? "h-8 w-8 text-xs"
        : "h-10 w-10 text-sm";

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full font-bold text-white shadow-sm ${sizeClass}`}
      style={{ backgroundColor: color || "#10B981" }}
      aria-hidden="true"
    >
      {initials || "?"}
    </div>
  );
}
