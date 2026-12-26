import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyText } from '../utils/format';

interface CopyButtonProps {
  value: string;
  label?: string;
  title?: string;
  compact?: boolean;
}

export const CopyButton: React.FC<CopyButtonProps> = ({
  value,
  label,
  title = '复制',
  compact = false,
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!value) return null;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyText(value);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1500);
  };

  return (
    <button
      type="button"
      className={`copy-btn${compact ? ' is-compact' : ''}${copied ? ' is-copied' : ''}`}
      onClick={handleCopy}
      title={copied ? '已复制' : title}
      aria-label={copied ? '已复制' : title}
    >
      {copied ? <Check size={compact ? 11 : 13} /> : <Copy size={compact ? 11 : 13} />}
      {label && <span>{copied ? '已复制' : label}</span>}
    </button>
  );
};
