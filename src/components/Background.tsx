/** Slowly drifting colour blobs that sit behind all glass. */
export function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="blob blob-a" style={{ background: "var(--blob-1)", width: "46vw", height: "46vw", left: "-8vw", top: "-14vw" }} />
      <div className="blob blob-b" style={{ background: "var(--blob-2)", width: "38vw", height: "38vw", right: "-6vw", top: "10vh" }} />
      <div className="blob blob-c" style={{ background: "var(--blob-3)", width: "40vw", height: "40vw", left: "22vw", bottom: "-18vw" }} />
      <div className="blob blob-a" style={{ background: "var(--blob-4)", width: "26vw", height: "26vw", right: "18vw", bottom: "-6vw", animationDelay: "-12s" }} />
    </div>
  );
}
