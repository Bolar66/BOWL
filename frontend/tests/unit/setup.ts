import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { MotionGlobalConfig } from 'framer-motion';
import { afterEach } from 'vitest';

// Animations are skipped: dialogs and buttons appear and disappear at once
MotionGlobalConfig.skipAnimations = true;

afterEach(() => cleanup());
