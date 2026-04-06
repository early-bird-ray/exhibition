import styles from "./FilterChip.module.css";

export type FilterChipProps = {
  label: string;
  selected?: boolean;
  onRemove?: () => void;
  onClick?: () => void;
};

export function FilterChip({ label, selected, onRemove, onClick }: FilterChipProps) {
  return (
    <span
      className={[styles.chip, selected && styles.selected].filter(Boolean).join(" ")}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      {label}
      {onRemove && (
        <button
          type="button"
          className={styles.remove}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`${label} 필터 제거`}
        >
          ×
        </button>
      )}
    </span>
  );
}
