import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { MotionGlobalConfig } from 'framer-motion';
import { afterEach } from 'vitest';

// Animaatiot ohitetaan: ikkunat ja painikkeet ilmestyvät ja poistuvat heti
MotionGlobalConfig.skipAnimations = true;

afterEach(() => cleanup());
