import { describe, expect, it } from 'vitest';
import { isBigEmoji } from '../../src/constants/chat';

describe('isBigEmoji', () => {
  it('shows emotes and up to three emoji big', () => {
    expect(isBigEmoji({ text: '🔥', emote: true })).toBe(true);
    expect(isBigEmoji({ text: '😂', emote: false })).toBe(true);
    expect(isBigEmoji({ text: '👏 👏 👏', emote: false })).toBe(true);
  });

  it('counts a combined emoji as one', () => {
    expect(isBigEmoji({ text: '👍🏽', emote: false })).toBe(true);
    expect(isBigEmoji({ text: '🇫🇮', emote: false })).toBe(true);
  });

  it('keeps text and longer emoji runs as normal messages', () => {
    expect(isBigEmoji({ text: 'GG 🔥', emote: false })).toBe(false);
    expect(isBigEmoji({ text: '😂😂😂😂', emote: false })).toBe(false);
    expect(isBigEmoji({ text: '123', emote: false })).toBe(false);
  });
});
