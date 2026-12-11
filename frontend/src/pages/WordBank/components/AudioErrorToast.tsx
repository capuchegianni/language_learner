import React, { useEffect, useState } from 'react';
import { IconHazardAlert } from '../../../components/icons';

export interface AudioErrorToastProps {
  message: string | null;
  onDismiss: () => void;
}

const TOAST_EXIT_DURATION_MS = 250;

export const AudioErrorToast: React.FC<AudioErrorToastProps> = ({
  message,
  onDismiss,
}) => {
  const [renderedMessage, setRenderedMessage] = useState<string | null>(message);
  const [isClosing, setIsClosing] = useState<boolean>(false);

  useEffect(() => {
    if (message) {
      setRenderedMessage(message);
      setIsClosing(false);
      return;
    }

    if (!renderedMessage) {
      return;
    }

    setIsClosing(true);
    const timer = setTimeout(() => {
      setRenderedMessage(null);
      setIsClosing(false);
    }, TOAST_EXIT_DURATION_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [message, renderedMessage]);

  return (
    <div role="status" aria-live="polite">
      {renderedMessage && (
        <button
          type="button"
          className={`wordbank-audio-toast${isClosing ? ' is-closing' : ''}`}
          onClick={onDismiss}
          title="Click to dismiss"
          aria-label={`Audio unavailable: ${renderedMessage}. Click to dismiss.`}
        >
          <span className="wordbank-audio-toast-badge" aria-hidden="true">
            <IconHazardAlert size={16} />
          </span>
          <span className="wordbank-audio-toast-text">
            <span className="wordbank-audio-toast-title">Audio Unavailable</span>
            <span className="wordbank-audio-toast-desc">{renderedMessage}</span>
          </span>
        </button>
      )}
    </div>
  );
};
