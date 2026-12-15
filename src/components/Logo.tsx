import { useUi } from "../store/ui";

const FILES = import.meta.glob<string>("../assets/logo/*.png", { eager: true, import: "default", query: "?url" });

/** The ring of points in the colour of the profile, same as the icon of the window. Drawn by scripts/art/icons.py. */
export function Logo() {
  const accent = useUi((s) => s.accent);
  const file = (size: number) => FILES[`../assets/logo/${accent}-${size}.png`];
  return <img alt="" width={34} height={34} draggable={false} src={file(34)} srcSet={`${file(34)} 1x, ${file(51)} 1.5x, ${file(68)} 2x`} className="shrink-0" />;
}
