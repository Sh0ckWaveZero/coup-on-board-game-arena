import { coinArt } from "../lib/cardArt";

import { SRGBColorSpace, TextureLoader } from "three";

export function loadSunCoinTexture(onLoad?: () => void) {
  const texture = new TextureLoader().load(coinArt, onLoad);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
