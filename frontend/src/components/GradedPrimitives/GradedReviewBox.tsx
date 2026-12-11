import React, { useMemo } from 'react';
import { StructuredCorrection } from '../../types';
import { IconApprovalCheck } from '../icons/IconApprovalCheck';
import { IconHazardAlert } from '../icons/IconHazardAlert';
import './GradedReviewBox.css';

const REGEXP_ESCAPE_RE = /[.*+?^${}()|[\]\\]/g;
const WORD_START_RE = /^[\p{L}\p{N}]/u;
const WORD_END_RE = /[\p{L}\p{N}]$/u;
const EMPTY_CORRECTIONS: StructuredCorrection[] = [];

export type GradedReviewStatus = 'correct' | 'mistake' | 'legacy' | 'neutral';
export type GradedReviewVariant = 'block' | 'multiline' | 'inline' | 'table-cell';

export function resolveGradedReviewStatus(
  isLegacy: boolean,
  corrections: StructuredCorrection[],
  text: string,
): GradedReviewStatus {
  if (isLegacy) return 'legacy';
  if (corrections.length > 0) return 'mistake';
  if (text.trim()) return 'correct';
  return 'neutral';
}

export interface TextSegment {
  text: string;
  correction?: StructuredCorrection;
}

function escapeRegExp(str: string): string {
  return str.replace(REGEXP_ESCAPE_RE, '\\$&');
}

function findMatchIndex(text: string, orig: string, searchFrom: number): number {
  const isWordStart = WORD_START_RE.test(orig);
  const isWordEnd = WORD_END_RE.test(orig);
  // Word boundary check supporting Unicode alphabets and ideographs
  const boundaryStart = isWordStart ? '(?:^|[^\\p{L}\\p{N}_])' : '';
  const boundaryEnd = isWordEnd ? '(?:$|[^\\p{L}\\p{N}_])' : '';
  const pattern = new RegExp(boundaryStart + '(' + escapeRegExp(orig) + ')' + boundaryEnd, 'iu');

  const slice = text.slice(searchFrom);
  const match = pattern.exec(slice);
  if (match) {
    const offsetInMatch = match[0].indexOf(match[1]);
    return searchFrom + match.index + offsetInMatch;
  }
  return -1;
}

export function splitTextByCorrections(
  text: string,
  corrections: StructuredCorrection[],
): TextSegment[] {
  if (corrections.length === 0) {
    return [{ text }];
  }

  if (!text.trim()) {
    return corrections.map((c) => ({
      text: c.original?.trim() || '(empty)',
      correction: c,
    }));
  }

  const matches: Array<{ start: number; end: number; correction: StructuredCorrection }> = [];
  const unmatched: StructuredCorrection[] = [];
  let cursor = 0;

  for (const c of corrections) {
    const orig = c.original?.trim();
    if (!orig) {
      unmatched.push(c);
      continue;
    }

    // Search sequentially from cursor position, fallback to beginning if not found after cursor
    let idx = findMatchIndex(text, orig, cursor);
    if (idx === -1 && cursor > 0) {
      idx = findMatchIndex(text, orig, 0);
    }

    if (idx !== -1) {
      matches.push({ start: idx, end: idx + orig.length, correction: c });
      cursor = Math.max(cursor, idx + orig.length);
    } else {
      unmatched.push(c);
    }
  }

  if (matches.length === 0) {
    if (corrections.length === 1) {
      return [{ text, correction: corrections[0] }];
    }
    return [
      { text },
      ...corrections.map((c) => ({
        text: c.original?.trim() || '(empty)',
        correction: c,
      })),
    ];
  }

  // Sort matches by start index
  matches.sort((a, b) => a.start - b.start);

  const segments: TextSegment[] = [];
  let lastIndex = 0;

  for (const m of matches) {
    if (m.start > lastIndex) {
      segments.push({ text: text.slice(lastIndex, m.start) });
    }
    if (m.start >= lastIndex) {
      segments.push({
        text: text.slice(m.start, m.end),
        correction: m.correction,
      });
      lastIndex = m.end;
    }
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex) });
  }

  for (const c of unmatched) {
    segments.push({
      text: c.original?.trim() || '(empty)',
      correction: c,
    });
  }

  return segments;
}

export interface GradedReviewBoxProps {
  text: string;
  corrections: StructuredCorrection[];
  status: GradedReviewStatus;
  onSelectCorrection: (correction: StructuredCorrection) => void;
  variant?: GradedReviewVariant;
  emptyPlaceholder?: string;
}

export const GradedReviewBox: React.FC<GradedReviewBoxProps> = ({
  text,
  corrections,
  status,
  onSelectCorrection,
  variant = 'block',
  emptyPlaceholder = '',
}) => {
  const isInline = variant === 'inline';
  const hasMistakes = status === 'mistake' && corrections.length > 0;
  const activeCorrections = hasMistakes ? corrections : EMPTY_CORRECTIONS;
  const segments = useMemo(
    () => splitTextByCorrections(text, activeCorrections),
    [text, activeCorrections],
  );
  const iconSize = isInline ? 14 : 18;
  const ContainerTag = isInline ? 'span' : 'div';
  const ContentTag = isInline ? 'span' : 'div';

  const boxClassName = [
    'graded-review-box',
    `graded-review-box--${variant}`,
    `graded-review-box--${status}`,
  ].join(' ');

  return (
    <ContainerTag className={boxClassName}>
      <ContentTag className="graded-review-box-content target-text">
        {!hasMistakes && !text.trim() && emptyPlaceholder ? (
          <span className="graded-review-box-empty">{emptyPlaceholder}</span>
        ) : (
          segments.map((seg, idx) => {
            if (!seg.correction) {
              return <span key={idx}>{seg.text}</span>;
            }
            const c = seg.correction;
            return (
              <span
                key={idx}
                className="graded-mistake-highlight"
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectCorrection(c);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectCorrection(c);
                  }
                }}
                title="Click to view correction details"
              >
                <span className="graded-mistake-original">{seg.text}</span>
                <span className="graded-mistake-expected">{c.expected}</span>
              </span>
            );
          })
        )}
      </ContentTag>

      {status === 'correct' ? (
        <span className="graded-review-box-icon graded-review-box-icon--correct" title="Correct">
          <IconApprovalCheck size={iconSize} />
        </span>
      ) : hasMistakes ? (
        <span
          className="graded-review-box-icon graded-review-box-icon--mistake"
          title={`${corrections.length} correction(s)`}
        >
          <IconHazardAlert size={iconSize} />
        </span>
      ) : null}
    </ContainerTag>
  );
};
