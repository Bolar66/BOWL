import { useState } from 'react';

const COPIED_MS = 1800;

// Sending the link of a room: the share menu of a phone, or copying the link on a computer
export function useShareLink({ roomCode, path, message }: { roomCode: string; path: string; message: string }) {
  const [copied, setCopied] = useState(false);
  // If the browser does not let the app copy, the link is shown so that it can be copied by hand
  const [linkToCopy, setLinkToCopy] = useState<string | null>(null);
  const url = `${window.location.origin}${path}`;

  async function share() {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      // Cancelling the share is not an error
      await navigator.share({ title: 'BOWL', text: `${message} Room code ${roomCode}`, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      setLinkToCopy(url);
    }
  }

  return { share, copied, linkToCopy };
}
