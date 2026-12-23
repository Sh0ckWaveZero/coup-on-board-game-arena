import { SRGBColorSpace, TextureLoader } from "three";

export function loadSunCoinTexture(onLoad?: () => void) {
  const texture = new TextureLoader().load("assets/sun-coin.webp", onLoad);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
