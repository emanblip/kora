import type { CSSProperties } from 'react';
import type { SourceLike } from '../types';
import { cx } from '../lib/utils';

export function ProviderMark({
  provider,
  size = 32,
  className,
}: {
  provider: Pick<SourceLike, 'mark' | 'accent' | 'name'>;
  size?: number;
  className?: string;
}) {
  const style: CSSProperties = {
    width: size,
    height: size,
    background: provider.accent,
    fontSize: Math.max(10, Math.round(size * 0.43)),
    borderRadius: Math.round(size * 0.3),
  };
  return (
    <span className={cx('p-mark', className)} style={style} aria-hidden="true" title={provider.name}>
      {provider.mark}
    </span>
  );
}
