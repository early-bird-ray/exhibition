import type { ReactNode } from "react";
import styles from "./AppShell.module.css";

export type AppShellProps = {
  navigation: ReactNode;
  main: ReactNode;
  detail: ReactNode;
};

/** 디자인.md 3-Panel: 좌 네비 / 중 목록·검색 / 우 출처·상세 */
export function AppShell({ navigation, main, detail }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <nav className={styles.nav} aria-label="주 메뉴">
        {navigation}
      </nav>
      <section className={styles.main}>{main}</section>
      <aside className={styles.detail}>{detail}</aside>
    </div>
  );
}
