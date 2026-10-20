/** The approved 3840x2160 video-wall art, shown whole and untouched: no heading, status or honeycomb on top. */
export function LogoSlide() {
  return (
    <section className="slide slide--logo">
      <img className="logo-art" src={`${import.meta.env.BASE_URL}hive-video-wall-4k.png`} alt="Purdue HIVE, Hub for Innovation, Ventures and Entrepreneurship" width={3840} height={2160} />
    </section>
  );
}
