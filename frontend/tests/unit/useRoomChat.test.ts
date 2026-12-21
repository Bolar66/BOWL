import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUBBLE_MS, EMOTE_BUBBLE_MS, type ChatMessage } from '../../src/constants/chat';
import { sfx } from '../../src/constants/sound';
import { SLOWDOWN_NOTICE_MS, useRoomChat } from '../../src/hooks/useRoomChat';
import { FakeSocket } from './fakeSocket';

vi.mock('../../src/constants/sound', () => ({ sfx: { chat: vi.fn() } }));

const ME = 1, FRIEND = 2;
let nextId = 1;
const message = (over: Partial<ChatMessage> = {}): ChatMessage =>
  ({ id: nextId++, userId: FRIEND, username: 'Kaveri', text: 'Moi', emote: false, at: 0, ...over });

describe('useRoomChat', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

  function setup() {
    const socket = new FakeSocket();
    const { result, unmount } = renderHook(() => useRoomChat(socket, ME));
    return { socket, result, unmount };
  }

  it('counts messages from others as unread until the chat is opened', () => {
    const { socket, result } = setup();
    socket.receive('chat:message', message());
    socket.receive('chat:message', message({ text: 'Hei' }));
    expect(result.current.unread).toBe(2);
    expect(sfx.chat).toHaveBeenCalledTimes(2);
    act(() => result.current.open());
    expect(result.current.unread).toBe(0);
    socket.receive('chat:message', message());
    expect(result.current.unread).toBe(0);
  });

  it('an own message makes no sound and is not left unread', () => {
    const { socket, result } = setup();
    socket.receive('chat:message', message({ userId: ME, username: 'Minä', text: 'GG' }));
    expect(result.current.unread).toBe(0);
    expect(sfx.chat).not.toHaveBeenCalled();
    expect(result.current.lastMessage).toEqual({ name: 'Sinä', text: 'GG' });
  });

  it('an emote makes a sound but is not left unread', () => {
    const { socket, result } = setup();
    socket.receive('chat:message', message({ text: '🔥', emote: true }));
    expect(sfx.chat).toHaveBeenCalledOnce();
    expect(result.current.unread).toBe(0);
  });

  it('a bubble disappears, but a newer message is not removed by an old timer', () => {
    const { socket, result } = setup();
    socket.receive('chat:message', message({ text: 'eka' }));
    act(() => { vi.advanceTimersByTime(BUBBLE_MS - 100); });
    socket.receive('chat:message', message({ text: 'toka' }));
    act(() => { vi.advanceTimersByTime(200); });
    expect(result.current.bubbles[FRIEND]?.text).toBe('toka');
    act(() => { vi.advanceTimersByTime(BUBBLE_MS); });
    expect(result.current.bubbles[FRIEND]).toBeUndefined();
  });

  it('the bubble of an emote has a shorter life', () => {
    const { socket, result } = setup();
    socket.receive('chat:message', message({ text: '🔥', emote: true }));
    expect(result.current.bubbles[FRIEND]?.emote).toBe(true);
    act(() => { vi.advanceTimersByTime(EMOTE_BUBBLE_MS); });
    expect(result.current.bubbles[FRIEND]).toBeUndefined();
  });

  it('keeps the 30 latest messages', () => {
    const { socket, result } = setup();
    act(() => result.current.setHistory(Array.from({ length: 30 }, (_, i) => message({ text: `vanha ${i}` }))));
    socket.receive('chat:message', message({ text: 'uusin' }));
    expect(result.current.messages).toHaveLength(30);
    expect(result.current.messages[0]?.text).toBe('vanha 1');
    expect(result.current.messages[29]?.text).toBe('uusin');
  });

  it('tells for a moment that messages are sent too fast', () => {
    const { socket, result } = setup();
    socket.receive('chat:slowdown');
    expect(result.current.notice).toBe('Hidasta vähän — liian monta viestiä lyhyessä ajassa');
    act(() => { vi.advanceTimersByTime(SLOWDOWN_NOTICE_MS); });
    expect(result.current.notice).toBe('');
  });

  it('stops listening when the room is left', () => {
    const { socket, unmount } = setup();
    expect(socket.listenerCount()).toBe(2);
    unmount();
    expect(socket.listenerCount()).toBe(0);
  });
});
