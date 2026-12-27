import Image, { type StaticImageData } from "next/image";
import styles from "./Guide.module.css";

/** Corner radius in the app, in CSS pixels, of what a screenshot shows. */
const CORNERS = { card: 16, dialog: 28, form: 12 };

type ScreenshotProps = { image: StaticImageData; alt: string; of?: keyof typeof CORNERS };

/** A picture taken at two pixels per CSS pixel and cropped to one card or dialog, shown at most at its real size. */
export function Screenshot({ image, alt, of = "card" }: ScreenshotProps) {
  const width = image.width / 2;
  return (
    <span
      className={styles.screenshot}
      style={{ width, "--corner": CORNERS[of] / width } as React.CSSProperties}
    >
      {/** The files are already small WebP images; compressing them again blurs the text. */}
      <Image src={image} alt={alt} unoptimized />
    </span>
  );
}
