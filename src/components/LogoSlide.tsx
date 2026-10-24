import { StableImage } from '../display/StableImage.tsx';

/** Supplied art or uploaded replacement, shown whole without overlays. */
export function LogoSlide({ imageUrl }: { imageUrl?: string }) {
  return (
    <section className="slide slide--logo">
      <StableImage src={imageUrl} alt="Purdue HIVE" />
    </section>
  );
}
