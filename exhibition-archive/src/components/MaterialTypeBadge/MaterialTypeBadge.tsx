import type { MaterialType } from "../../types";
import { MATERIAL_TYPE_LABEL } from "../materialLabels";
import styles from "./MaterialTypeBadge.module.css";

const typeClass: Record<MaterialType, string> = {
  business_card: styles.business_card,
  brochure: styles.brochure,
  memo: styles.memo,
  pdf: styles.pdf,
};

export type MaterialTypeBadgeProps = {
  type: MaterialType;
  className?: string;
};

export function MaterialTypeBadge({ type, className }: MaterialTypeBadgeProps) {
  return (
    <span className={[styles.badge, typeClass[type], className].filter(Boolean).join(" ")}>
      {MATERIAL_TYPE_LABEL[type]}
    </span>
  );
}
