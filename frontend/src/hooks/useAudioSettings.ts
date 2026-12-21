import { useSyncExternalStore } from 'react';
import { getAudioSettings, subscribeAudioSettings } from '../constants/audioEngine';

// Volume settings for React components (updates when the settings are changed anywhere)
export function useAudioSettings() {
  return useSyncExternalStore(subscribeAudioSettings, getAudioSettings);
}
