import React from 'react';
import { getStatusMeta } from '../utils/status';

interface StatusBadgeProps {
  status: string;
  size?: 'xs' | 'sm' | 'md';
  showDot?: boolean;
  suffix?: string;
  titleOverride?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  size = 'sm',
  showDot = true,
  suffix,
  titleOverride,
}) => {
  const meta = getStatusMeta(status);
  const pulse = meta.key === 'working' || meta.key === 'starting';

  return (
    <span
      className={`status-badge tone-${meta.tone} size-${size}`}
      title={titleOverride ?? meta.description}
    >
      {showDot && (
        <span className={`status-dot${pulse ? ' is-pulsing' : ''}`} aria-hidden="true" />
      )}
      <span className="status-label">{meta.label}</span>
      {suffix && <span className="status-suffix">{suffix}</span>}
    </span>
  );
};
