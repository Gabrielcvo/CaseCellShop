import type { ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'solid' | 'ghost';
}

export function Button({ variant = 'solid', className, ...rest }: Props) {
  const cls = [styles.btn, variant === 'ghost' ? styles.ghost : '', className].filter(Boolean).join(' ');
  return <button className={cls} {...rest} />;
}
