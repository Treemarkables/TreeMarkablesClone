import { MARKETING_PHOTOS } from "@shared/marketingPhotos.generated";

/**
 * Responsive photograph for the marketing pages.
 * AVIF, then WebP, then JPEG. Below-the-fold images lazy-load.
 * The src path is the public JPEG already used on the page, so a missing
 * variant falls back to that file.
 */
export default function MarketingPicture({
  src,
  alt,
  sizes = "100vw",
  priority = false,
  className,
  imgClassName,
}: {
  src: string;
  alt: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
}) {
  const photo = MARKETING_PHOTOS[src];
  const imgClass = imgClassName || className;
  if (!photo) {
    return (
      <img
        src={src}
        alt={alt}
        className={imgClass}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
      />
    );
  }
  return (
    <picture className={className ? `block ${className}` : "block"}>
      <source type="image/avif" srcSet={photo.avifSrcSet} sizes={sizes} />
      <source type="image/webp" srcSet={photo.webpSrcSet} sizes={sizes} />
      <img
        src={photo.src}
        srcSet={photo.jpegSrcSet}
        sizes={sizes}
        alt={alt}
        width={photo.width}
        height={photo.height}
        className={imgClass}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
      />
    </picture>
  );
}
