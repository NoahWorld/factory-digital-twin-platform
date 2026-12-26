import "./header-accents.css";

function TitleWing() {
  return (
    <span className="header-wing">
      <i className="header-wing-plate" />
      <i className="header-wing-edge" />
      <i className="header-wing-fins" />
    </span>
  );
}

export function HeaderAccents({ type }: { type: string }) {
  switch (type) {
    case "title-wings":
      return (
        <>
          <TitleWing />
          <span className="header-keel" />
          <TitleWing />
        </>
      );
    case "ribbon-tag":
      return (
        <>
          <span className="header-ribbon-tail" />
          <span className="header-ribbon-tail" />
          <span className="header-ribbon-face" />
        </>
      );
    case "side-spine":
      return (
        <span className="header-spine">
          <i className="header-spine-scale" />
          <i className="header-spine-cursor" />
        </span>
      );
    case "chapter-rail":
      return (
        <span className="header-chapters">
          {Array.from({ length: 7 }, (_, index) => (
            <i key={index}>
              <b style={{ animationDelay: (index - 7) * 900 + "ms" }} />
            </i>
          ))}
        </span>
      );
    default:
      return null;
  }
}
