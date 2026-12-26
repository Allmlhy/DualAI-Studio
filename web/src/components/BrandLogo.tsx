import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
}

/**
 * Custom dual-color geometric emblem for DualAI Studio:
 * Two precision-chamfered interlocking facets in Blueprint Cobalt (Codex)
 * and Mineral Teal (Antigravity), meeting at a clean sync nexus.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false }) => {
  return (
    <div className="brand-lockup">
      <svg
        className="brand-mark"
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="8"
          fill="#FFFFFF"
          stroke="#D7DDE9"
          strokeWidth="1.2"
        />
        {/* Codex primary geometric facet */}
        <path
          d="M6.5 10.6L15.6 6L20.1 14.3L11 18.9L6.5 10.6Z"
          fill="#2558D9"
        />
        {/* Antigravity collaborator geometric facet */}
        <path
          d="M11.9 17.7L21 13.1L25.5 21.4L16.4 26L11.9 17.7Z"
          fill="#0D8A7E"
        />
        {/* Overlapping dual-sync diamond nexus */}
        <path
          d="M11.9 17.7L18.4 14.4L20.1 17.5L13.6 20.8L11.9 17.7Z"
          fill="#0F172A"
          fillOpacity="0.22"
        />
        {/* Precision highlight hairline */}
        <path
          d="M15.6 6L20.1 14.3"
          stroke="#FFFFFF"
          strokeOpacity="0.45"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
        <circle cx="16" cy="16" r="1.45" fill="#FFFFFF" />
      </svg>
      {!compact && (
        <div className="brand-text">
          <div className="brand-name-row">
            <span className="brand-name">DualAI</span>
            <span className="brand-tag">Studio</span>
          </div>
          <span className="brand-sub">本机双智能体控制台</span>
        </div>
      )}
    </div>
  );
};
