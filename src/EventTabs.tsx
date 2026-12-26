import { I } from "./ui";
export function EventTabs({
  tab,
  page,
}: {
  tab: string;
  page: (next: string) => void;
}) {
  return (
    <>
      {["Explore", "My scrapbook", "Post"].map((t, i) => (
        <button
          key={t}
          aria-pressed={tab === t}
          className={tab === t ? "chosen" : ""}
          onClick={() => page(t)}
        >
          <I n={i === 2 ? "camera" : i ? "book" : "grid"} />
          {t}
        </button>
      ))}
    </>
  );
}
