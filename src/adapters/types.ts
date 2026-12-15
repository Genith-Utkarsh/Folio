import type { MessageRole, PlatformId } from '../types/capture.js';

export interface MessageNode {
  id: string;
  index: number;
  role: MessageRole;
  /** The outer turn element (used for attaching selection UI checkboxes) */
  turnElement: HTMLElement;
  /** The inner content element to clone & normalize */
  contentElement: HTMLElement;
}

export interface CanvasPanelCandidate {
  id: string;
  title: string;
  element: HTMLElement;
}

export interface PlatformAdapter {
  readonly id: PlatformId;
  matches(url: string): boolean;
  getTitle(doc: Document): string;
  detectTheme(doc: Document): 'light' | 'dark';
  getMessages(doc: Document): MessageNode[];
  getSidePanels(doc: Document): CanvasPanelCandidate[];
}
