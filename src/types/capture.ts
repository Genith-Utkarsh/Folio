export type PlatformId = 'chatgpt';

export type MessageRole = 'user' | 'assistant' | 'system';

export type ScrollSpeed = 'slow' | 'balanced' | 'fast';

export interface CapturedArtifact {
  id: string;
  title: string;
  kind: 'html-iframe' | 'code-canvas' | 'svg' | 'canvas-snapshot';
  /** Complete standalone HTML document when interactive */
  srcdoc?: string;
  /** Static fallback image data URL for PDF/Markdown */
  previewDataUrl?: string;
  /** Raw source code if available (HTML/React/SVG/Mermaid) */
  sourceCode?: string;
  language?: string;
  sourceUrl?: string;
}

export interface CapturedMessage {
  id: string;
  index: number;
  role: MessageRole;
  /** Clean, self-contained HTML snippet ready for studio/export */
  html: string;
  /** Plain text preview for selection lists */
  textPreview: string;
  /** Count of visual elements detected inside this message */
  stats: {
    svgs: number;
    canvases: number;
    images: number;
    tables: number;
    codeBlocks: number;
    mathBlocks: number;
  };
  artifacts: CapturedArtifact[];
}

export interface CapturedThread {
  captureId: string;
  platform: PlatformId;
  title: string;
  sourceUrl: string;
  capturedAt: string;
  hostTheme: 'light' | 'dark';
  messages: CapturedMessage[];
  /** Side-panel or sandboxed artifacts discovered on the page */
  pageArtifacts: CapturedArtifact[];
}

export interface SelectionItemSummary {
  id: string;
  index: number;
  role: MessageRole;
  textPreview: string;
  hasVisuals: boolean;
  visualBadges: string[];
}

export type RuntimeRequest =
  | { type: 'PING' }
  | { type: 'GET_THREAD_SUMMARY' }
  | { type: 'TOGGLE_SELECTION_MODE'; enabled?: boolean }
  | { type: 'CAPTURE_MESSAGES'; messageIds?: string[]; mode: 'all' | 'assistant' | 'selected' }
  | { type: 'AUTO_CAPTURE_THREAD'; mode: 'all' | 'assistant'; speed?: ScrollSpeed }
  | { type: 'RELOAD_AND_AUTO_CAPTURE'; tabId: number; mode: 'all' | 'assistant'; speed?: ScrollSpeed }
  | { type: 'COLLECT_SANDBOX_FRAMES'; tabId?: number }
  | { type: 'FETCH_FRAME_HTML'; url: string }
  | { type: 'CAPTURE_VISIBLE_TAB' }
  | { type: 'SAVE_AND_OPEN_STUDIO'; payload: CapturedThread }
  | { type: 'OPEN_STUDIO'; captureId: string };

export interface RuntimeResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}
