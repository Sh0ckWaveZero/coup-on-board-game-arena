import { coinArt } from "../lib/cardArt";

import { SRGBColorSpace, TextureLoader } from "three";

export function loadSunCoinTexture(onLoad?: () => void) {
  const texture = new TextureLoader().load(coinArt, onLoad, undefined, () => {
    console.warn("The sun coin artwork failed to load.");
  });
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
