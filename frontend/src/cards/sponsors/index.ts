import { dishwave } from './dishwave';
import { glue } from './glue';
import { ladle } from './ladle';
import { otto } from './otto';
import { porcelain } from './porcelain';
import { radio } from './radio';
import type { Sponsor } from './types';

// The sponsors of the BOWL Open. All of them are made up for this game.
export const SPONSORS: readonly Sponsor[] = [glue, ladle, porcelain, otto, radio, dishwave];
export { bowlLogo, openScene } from './open';
