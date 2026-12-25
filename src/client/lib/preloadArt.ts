/** Loads art before it is drawn. Pass the props of the <img> that will show it, so the browser picks the same file. */
export function preloadArt({ sizes, srcSet, src }: { sizes?: string; srcSet?: string; src: string }) {
  const image = new Image();
  if (sizes) image.sizes = sizes;
  if (srcSet) image.srcset = srcSet;
  image.src = src;
}
