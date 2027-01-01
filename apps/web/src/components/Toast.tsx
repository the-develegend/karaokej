import { useEffect, useRef } from 'react';

export function Toast({
  message,
  onDismiss,
  durationMs = 8000,
}: {
  message: string;
  onDismiss: () => void;
  durationMs?: number;
}) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    const timeout = window.setTimeout(() => onDismissRef.current(), durationMs);
    return () => window.clearTimeout(timeout);
  }, [message, durationMs]);

  return (
    <div className="toast toast-success" role="status" aria-live="polite">
      {message}
    </div>
  );
}
