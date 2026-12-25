import { appName } from "../mobile/shared/brand";
import type { EventData, Photo, PostDraft } from "./domain";
import { postSheet } from "./design";
export { postPhotos, captions } from "./design";
import { jpeg } from "./art";
export async function generatePost(
  e: EventData,
  layout: PostDraft["layout"],
  photos: Photo[],
  hd: boolean,
) {
  const page = postSheet(e, layout, photos);
  const url = await jpeg(page, [e], hd ? 2160 : 1080, !hd);
  const file = new File(
    [await (await fetch(url)).blob()],
    `${appName}-post.jpg`,
    { type: "image/jpeg" },
  );
  return { url, file };
}
