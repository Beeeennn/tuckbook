import { useState } from "react";
import { CropFrame } from "./CropFrame";
import { cropFor, photoWindow, type Piece } from "./design";
import type { PhotoCrop } from "./domain";

export function ScrapbookCrop({
  item,
  slot = 0,
  src,
  paper,
  editCaption = false,
  apply,
}: {
  item: Piece;
  slot?: number;
  src: string;
  paper: string;
  editCaption?: boolean;
  apply: (crop: PhotoCrop, caption: string) => void;
}) {
  const [crop, setCrop] = useState(() => cropFor(item, slot));
  const [caption, setCaption] = useState(item.style?.caption ?? "");
  const area = photoWindow(item, slot, caption);
  return (
    <form
      className="privateCrop"
      onSubmit={(ev) => {
        ev.preventDefault();
        apply(crop, caption);
      }}
    >
      <small>Only this frame changes. The event photo stays the same.</small>
      <CropFrame
        src={src}
        ratio={area.w / area.h}
        initial={crop}
        onFrame={setCrop}
        paper={
          item.type === "Polaroid"
            ? "#ffffff"
            : item.type.startsWith("Film ")
              ? "#23221e"
              : paper
        }
      />
      {editCaption && (
        <input
          name="caption"
          aria-label="Photo caption"
          placeholder="Photo caption"
          maxLength={48}
          value={caption}
          onChange={(ev) => setCaption(ev.target.value)}
        />
      )}
      <button className="primary">
        {editCaption ? "Apply framing & caption" : "Apply crop"}
      </button>
    </form>
  );
}
