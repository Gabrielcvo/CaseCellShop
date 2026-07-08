import type { ReactNode } from 'react';
import styles from './Alert.module.css';

type Variant = 'danger' | 'warning' | 'success' | 'info';

export function Alert({ variant, children }: { variant: Variant; children: ReactNode }) {
  return (
    <div role="alert" className={`${styles.alert} ${styles[variant]}`}>
      {children}
    </div>
  );
}
