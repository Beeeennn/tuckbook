import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { imageUrl } from "./cloud";
export function PhotoImage({
  src,
  ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
  const [pair, set] = useState<{ src: string; url: string }>();
  const remote = src?.startsWith("snapestry:");
  useEffect(() => {
    if (!remote || !src) return;
    let active = true;
    function load() {
      imageUrl(src!).then(
        (url) => {
          if (active) set({ src: src!, url });
        },
        () => {
          if (active) set(undefined);
        },
      );
    }
    load();
    window.addEventListener("online", load);
    return () => {
      active = false;
      window.removeEventListener("online", load);
    };
  }, [src, remote]);
  return (
    <img
      {...props}
      src={remote ? (pair && pair.src === src ? pair.url : undefined) : src}
    />
  );
}
